import asyncio

from ..providers import intel
from .base import ind, result


async def _one(ctx, domain: str, role: str):
    """role: 'sender' | 'official'"""
    out: dict = {"domain": domain, "role": role}
    inds = []
    rd, dn, ct, hp = await asyncio.gather(intel.rdap(ctx.http, domain), intel.dns_info(domain), intel.crtsh(ctx.http, domain), intel.http_probe(domain), return_exceptions=True)
    ok = lambda x: not isinstance(x, Exception)  # noqa: E731
    out["rdap"] = rd if ok(rd) else {"error": str(rd)}
    out["dns"] = dn if ok(dn) else {"error": str(dn)}
    out["certificates"] = ct if ok(ct) else {"error": "crt.sh unavailable"}
    out["website"] = hp if ok(hp) else {"error": str(hp)}
    s_rd = ctx.sources.add("RDAP / WHOIS (rdap.org)", f"https://rdap.org/domain/{domain}", f"Registration date, registrar for {domain}", "high")
    s_dn = ctx.sources.add("Public DNS", f"https://dnschecker.org/all-dns-records-of-domain.php?query={domain}", f"DNS records for {domain}", "high")
    s_ct = ctx.sources.add("crt.sh certificate transparency", f"https://crt.sh/?q={domain}", f"TLS certificate history for {domain}", "high")

    if role == "sender":
        age = out["rdap"].get("age_days") if ok(rd) else None
        if age is not None:
            if age < 30:
                inds.append(ind("young_domain_30", "Domain", f"Sender domain registered only {age} days ago", confidence="verified", detail=f"Registered {out['rdap']['registered']}",
                                why="Throwaway domains are typical of phishing and fake-recruiter campaigns.", sources=[s_rd]))
            elif age < 180:
                inds.append(ind("young_domain_180", "Domain", f"Sender domain is young ({age} days)", confidence="verified", detail=f"Registered {out['rdap']['registered']}",
                                why="Newly created domains deserve extra scrutiny, but many real startups are new.", sources=[s_rd]))
            elif age > 365 * 5:
                inds.append(ind("established_domain", "Domain", f"Sender domain registered {age // 365}+ years ago", "positive", "weak",
                                why="Age alone does not prove legitimacy (domains get hijacked or resold).", sources=[s_rd]))
        elif ok(rd):
            inds.append(ind("domain_age_unknown", "Domain", "Domain registration date unavailable via RDAP", "info", "missing",
                            why="Some registries redact dates; this is not treated as evidence of fraud.", sources=[s_rd]))
        if ok(dn) and not dn["mx"] and dn["resolves"] is not None:
            inds.append(ind("no_mx", "Domain", "Sender domain has no MX records", confidence="weak", why="A domain that sends mail but cannot receive it is unusual and may be spoofed.", sources=[s_dn]))
        if ok(hp) and not hp.get("reachable"):
            inds.append(ind("site_unreachable", "Domain", "Sender domain has no reachable website", confidence="weak", detail=hp.get("reason", ""),
                            why="Real companies usually operate a working website.", sources=[s_dn]))
        if ok(hp) and hp.get("tls_ok") is False:
            inds.append(ind("tls_problem", "Domain", "Sender website has an invalid TLS certificate", confidence="strong", sources=[s_ct]))
    return out, inds


async def run(ctx):
    targets = []
    from ..heuristics import FREE_PROVIDERS
    if ctx.sender_domain and ctx.sender_domain not in FREE_PROVIDERS:
        targets.append((ctx.sender_domain, "sender"))
    if ctx.official_domain and ctx.official_domain != ctx.sender_domain:
        targets.append((ctx.official_domain, "official"))
    if not targets:
        return result("domain_intel", "skipped", "Sender uses a free email provider and no official domain was identified.")
    outs = await asyncio.gather(*[_one(ctx, d, r) for d, r in targets])
    return result("domain_intel", data={"domains": [o[0] for o in outs]}, indicators=[i for o in outs for i in o[1]])
