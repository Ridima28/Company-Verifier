import asyncio

from ..heuristics import FREE_PROVIDERS
from ..providers import intel
from .base import ind, result


async def run(ctx):
    s = ctx.settings
    domains = [d for d in dict.fromkeys([ctx.sender_domain, ctx.official_domain]) if d and d not in FREE_PROVIDERS]
    link_hosts = [d["domain"] for d in (ctx.results.get("email_checks").data.get("links", []) if ctx.results.get("email_checks") else [])][:8]
    all_domains = list(dict.fromkeys(domains + link_hosts))[:10]
    if not all_domains:
        return result("threat_intel", "skipped", "No domains to check.")
    if not (s.google_safe_browsing_key or s.virustotal_api_key):
        # urlscan search works unauthenticated with low limits, so still try it
        pass
    inds, data, tasks = [], {"checked_domains": all_domains, "services": {}}, []
    notes = []

    async def sb():
        if not s.google_safe_browsing_key:
            notes.append("Google Safe Browsing: GOOGLE_SAFE_BROWSING_KEY not set")
            return
        hits = await intel.safe_browsing(ctx.http, s.google_safe_browsing_key, [f"http://{d}/" for d in all_domains])
        data["services"]["safe_browsing"] = hits
        sid = ctx.sources.add("Google Safe Browsing", "https://transparencyreport.google.com/safe-browsing/search", "Phishing/malware listing of checked domains", "high")
        if hits:
            inds.append(ind("threat_safebrowsing", "Threat intelligence", "Listed by Google Safe Browsing: " + ", ".join(sorted({h['type'] for h in hits})), confidence="verified",
                            detail=", ".join(h["url"] for h in hits[:3]), why="Google flags the domain for phishing/malware.", sources=[sid]))

    async def vt():
        if not s.virustotal_api_key:
            notes.append("VirusTotal: VIRUSTOTAL_API_KEY not set")
            return
        res = {}
        for d in domains:  # sender/official only (free tier = 4 req/min)
            res[d] = await intel.virustotal(ctx.http, s.virustotal_api_key, d)
        data["services"]["virustotal"] = res
        for d, r in res.items():
            if not r.get("found"):
                continue
            sid = ctx.sources.add("VirusTotal", f"https://www.virustotal.com/gui/domain/{d}", f"Multi-engine reputation of {d}", "high")
            bad = r["stats"].get("malicious", 0) + r["stats"].get("suspicious", 0)
            if bad >= 3:
                inds.append(ind("threat_vt_high", "Threat intelligence", f"{bad} security vendors flag {d}", confidence="strong", why="Multiple independent engines classify it as malicious/suspicious.", sources=[sid]))
            elif bad >= 1:
                inds.append(ind("threat_vt_low", "Threat intelligence", f"{bad} vendor(s) flag {d}", confidence="weak", why="Few detections can be false positives.", sources=[sid]))

    async def us():
        res = {}
        for d in domains:
            res[d] = await intel.urlscan(ctx.http, s.urlscan_api_key, d)
        data["services"]["urlscan"] = res
        for d, r in res.items():
            sid = ctx.sources.add("urlscan.io", f"https://urlscan.io/search/#domain:{d}", f"Public scans of {d}", "high")
            if r["malicious_verdicts"]:
                inds.append(ind("threat_urlscan", "Threat intelligence", f"urlscan.io has {r['malicious_verdicts']} malicious verdict(s) for {d}", confidence="strong", sources=[sid]))

    outs = await asyncio.gather(sb(), vt(), us(), return_exceptions=True)
    errs = [f"{n}: {type(o).__name__}: {o}" for n, o in zip(("safe_browsing", "virustotal", "urlscan"), outs) if isinstance(o, Exception)]
    if not inds and data["services"] and not errs:
        inds.append(ind("clean_threat_intel", "Threat intelligence", "No listings found in the threat-intelligence services that were queried", "positive", "weak",
                        why="Absence of listings does not prove safety, especially for new domains."))
    status = "ok" if data["services"] else "not_configured"
    if status == "ok" and not (s.google_safe_browsing_key and s.virustotal_api_key):
        notes.append("Partial coverage")
    return result("threat_intel", status, "; ".join(notes + errs), data, inds)
