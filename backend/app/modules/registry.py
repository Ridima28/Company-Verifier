import asyncio
from dataclasses import asdict

from ..providers.registry import NotConfigured, providers_for
from .base import ind, result


async def run(ctx):
    name = ctx.entities.company_name
    if not name:
        return result("registry", "skipped", "No company name could be identified from the email.")
    tld = (ctx.official_domain or ctx.sender_domain or "").rsplit(".", 1)[-1]
    provs, notes = providers_for(ctx.entities.country, tld, ctx.settings, ctx.http)
    if not provs:
        return result("registry", "not_configured", "; ".join(notes),
                      indicators=[ind("registry_unavailable", "Registration", "No official registry could be queried", "info", "missing",
                                      "; ".join(notes), "Not being able to check is not evidence of fraud.")])
    outs = await asyncio.gather(*[p.lookup(name) for p in provs], return_exceptions=True)
    records, errors = [], []
    for p, o in zip(provs, outs):
        if isinstance(o, NotConfigured):
            notes.append(str(o))
        elif isinstance(o, Exception):
            errors.append(f"{p.name}: {type(o).__name__}")
        else:
            records += o
    records.sort(key=lambda r: -r.match_score)
    for r in records[:5]:
        r_sid = ctx.sources.add(f"{r.provider}: {r.name}", r.url, f"Registration record ({r.number})", "official")
        r.__dict__["source_id"] = r_sid
    best = records[0] if records else None
    inds = []
    if best and best.match_score >= 0.85:
        inactive = any(w in (best.status or "").lower() for w in ("dissolved", "struck", "liquidat", "inactive", "closed", "removed"))
        if inactive:
            inds.append(ind("registry_inactive", "Registration", f"Registry lists '{best.name}' as {best.status}", confidence="verified",
                            why="A dissolved/inactive entity is not a legitimate employer today (or its name is being reused).", sources=[best.__dict__["source_id"]]))
        else:
            inds.append(ind("registry_verified", "Registration", f"Found in {best.provider}: {best.name} ({best.number})", "positive", "verified",
                            f"Status: {best.status}; incorporated {best.incorporated}", "Official registry record exists. It does not prove this email genuinely came from the company.", [best.__dict__["source_id"]]))
    elif not errors:
        inds.append(ind("registry_not_found", "Registration", "No confident registry match for the company name", confidence="weak",
                        detail=f"Queried: {', '.join(p.name for p in provs)}. The company may use a different legal name, operate in another jurisdiction, or be a sole proprietorship.",
                        why="Treated as a weak signal only."))
    return result("registry", "ok" if not errors or records else "error", "; ".join(notes + errors),
                  {"records": [asdict(r) | {"source_id": r.__dict__.get("source_id")} for r in records[:5]], "providers": [p.name for p in provs]}, inds)
