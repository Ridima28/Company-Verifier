"""Domain & threat-intelligence lookups. Email links are NEVER fetched; only the sender/company domain root is probed."""
import asyncio
import ipaddress
import socket
import ssl
from datetime import datetime, timezone

import dns.asyncresolver
import httpx

from ..util import parse_date


# ---------- RDAP ----------
async def rdap(http: httpx.AsyncClient, domain: str) -> dict:
    r = await http.get(f"https://rdap.org/domain/{domain}", follow_redirects=True)
    if r.status_code == 404:
        return {"found": False}
    r.raise_for_status()
    d = r.json()
    ev = {e.get("eventAction"): e.get("eventDate") for e in d.get("events", [])}
    registrar = None
    for ent in d.get("entities", []):
        if "registrar" in ent.get("roles", []):
            for item in (ent.get("vcardArray") or [None, []])[1]:
                if item[0] == "fn":
                    registrar = item[3]
    created = parse_date(ev.get("registration"))
    age_days = (datetime.now(timezone.utc) - created).days if created else None
    return {"found": True, "registered": ev.get("registration"), "expires": ev.get("expiration"), "last_changed": ev.get("last changed"),
            "registrar": registrar, "status": d.get("status", []), "age_days": age_days}


# ---------- DNS ----------
async def dns_info(domain: str) -> dict:
    res = dns.asyncresolver.Resolver()
    res.lifetime = 5

    async def q(name: str, rtype: str) -> list[str]:
        try:
            ans = await res.resolve(name, rtype)
            return [a.to_text() for a in ans]
        except Exception:  # noqa: BLE001 - NXDOMAIN/NoAnswer/timeouts all mean "no data"
            return []

    a, aaaa, mx, ns, txt, dmarc = await asyncio.gather(
        q(domain, "A"), q(domain, "AAAA"), q(domain, "MX"), q(domain, "NS"), q(domain, "TXT"), q(f"_dmarc.{domain}", "TXT"))
    return {"a": a, "aaaa": aaaa, "mx": mx, "ns": ns,
            "spf_record": next((t for t in txt if "v=spf1" in t), None),
            "dmarc_record": next((t for t in dmarc if "v=DMARC1" in t), None), "resolves": bool(a or aaaa)}


# ---------- certificate transparency ----------
async def crtsh(http: httpx.AsyncClient, domain: str) -> dict:
    r = await http.get("https://crt.sh/", params={"q": domain, "output": "json"}, timeout=20)
    r.raise_for_status()
    rows = r.json()
    dates = sorted(x["not_before"] for x in rows if x.get("not_before"))
    return {"certificates": len(rows), "first_seen": dates[0] if dates else None}


# ---------- safe HTTP probe (SSRF-guarded, no JS, no body parsing) ----------
def _public_ip(ip: str) -> bool:
    a = ipaddress.ip_address(ip)
    return not (a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast or a.is_unspecified)


async def http_probe(domain: str) -> dict:
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(domain, 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        return {"reachable": False, "reason": "dns_failure"}
    if not all(_public_ip(i[4][0]) for i in infos):
        return {"reachable": False, "reason": "non_public_address_blocked"}
    out: dict = {"reachable": False, "tls_ok": None, "redirects": []}
    url = f"https://{domain}/"
    async with httpx.AsyncClient(timeout=8, follow_redirects=False, headers={"User-Agent": "CompanyVerifier/0.1 (+domain check)"}) as c:
        for _ in range(4):
            try:
                r = await c.get(url)
            except httpx.ConnectError as e:
                if isinstance(getattr(e, "__cause__", None), ssl.SSLError) or "CERTIFICATE" in str(e).upper():
                    out["tls_ok"] = False
                out["reason"] = "connect_error"
                return out
            except httpx.HTTPError as e:
                out["reason"] = type(e).__name__
                return out
            out.update(reachable=True, status=r.status_code, final_url=url)
            if out["tls_ok"] is None and url.startswith("https"):
                out["tls_ok"] = True
            if r.is_redirect and r.headers.get("location"):
                nxt = str(httpx.URL(url).join(r.headers["location"]))
                out["redirects"].append(nxt)
                host = httpx.URL(nxt).host
                try:
                    if not all(_public_ip(i[4][0]) for i in await loop.getaddrinfo(host, 443, type=socket.SOCK_STREAM)):
                        out["reason"] = "redirect_to_non_public_blocked"
                        return out
                except socket.gaierror:
                    return out
                url = nxt
                continue
            out["title"] = None
            break
    return out


# ---------- threat intel ----------
async def safe_browsing(http: httpx.AsyncClient, key: str, urls: list[str]) -> list[dict]:
    body = {
        "client": {"clientId": "company-verifier", "clientVersion": "0.1"},
        "threatInfo": {"threatTypes": ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
                       "platformTypes": ["ANY_PLATFORM"], "threatEntryTypes": ["URL"], "threatEntries": [{"url": u} for u in urls]},
    }
    r = await http.post("https://safebrowsing.googleapis.com/v4/threatMatches:find", params={"key": key}, json=body)
    r.raise_for_status()
    return [{"url": m["threat"]["url"], "type": m["threatType"]} for m in r.json().get("matches", [])]


async def virustotal(http: httpx.AsyncClient, key: str, domain: str) -> dict:
    r = await http.get(f"https://www.virustotal.com/api/v3/domains/{domain}", headers={"x-apikey": key})
    if r.status_code == 404:
        return {"found": False}
    r.raise_for_status()
    a = r.json()["data"]["attributes"]
    return {"found": True, "stats": a.get("last_analysis_stats", {}), "reputation": a.get("reputation"), "categories": a.get("categories", {})}


async def urlscan(http: httpx.AsyncClient, key: str, domain: str) -> dict:
    headers = {"API-Key": key} if key else {}
    r = await http.get("https://urlscan.io/api/v1/search/", params={"q": f"domain:{domain}", "size": 20}, headers=headers)
    r.raise_for_status()
    res = r.json().get("results", [])
    mal = [x for x in res if (x.get("verdicts", {}).get("overall", {}) or {}).get("malicious")]
    return {"scans": len(res), "malicious_verdicts": len(mal), "sample": [x.get("result") for x in mal[:3]]}
