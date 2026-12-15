import re
from urllib.parse import urlparse

from ..providers.reddit import SCAM_WORDS
from ..util import registrable
from .base import ind, result

SCAM_DBS = {"scamadviser.com", "scam-detector.com", "ripoffreport.com", "scamwatch.gov.au", "consumerfraudreporting.org", "complaintsboard.com", "mouthshut.com", "pissedconsumer.com"}
REVIEW = {"trustpilot.com": "Trustpilot", "glassdoor.com": "Glassdoor", "glassdoor.co.in": "Glassdoor", "indeed.com": "Indeed", "ambitionbox.com": "AmbitionBox", "bbb.org": "BBB", "sitejabber.com": "Sitejabber"}
EMPLOYEE_SITES = {"glassdoor.com", "glassdoor.co.in", "indeed.com", "ambitionbox.com"}
FRAUD_TERMS = re.compile(r"scam|fraud|fake (job|offer|recruit|company|hr)|phish|impersonat|advance fee|asking (for )?(money|fee)|took (my )?money|ponzi", re.I)


def classify(r, company: str) -> dict | None:
    dom = registrable(r.url)
    text = f"{r.title} {r.snippet}"
    if company.lower() not in text.lower() and company.lower().split()[0] not in text.lower():
        return None
    kind = "scam_database" if dom in SCAM_DBS else "review_site" if dom in REVIEW else "other"
    fraud = bool(FRAUD_TERMS.search(text))
    return {"title": r.title, "url": r.url, "snippet": r.snippet[:260], "domain": dom, "kind": kind,
            "site": REVIEW.get(dom, dom), "fraud_language": fraud, "employee_review": dom in EMPLOYEE_SITES and not fraud, "age": r.age}


async def run(ctx):
    name = ctx.entities.company_name
    if not ctx.search:
        return result("reputation", "not_configured", "No search provider configured (set SERPER_API_KEY or TAVILY_API_KEY).",
                      indicators=[ind("reputation_unavailable", "Online reputation", "Online reputation was not searched", "info", "missing")])
    if not name:
        return result("reputation", "skipped", "No company name identified.")
    queries = [f'"{name}" scam OR fraud OR "fake job"', f'"{name}" reviews trustpilot OR glassdoor OR indeed', f'"{name}" fake recruitment warning impersonation', f'"{name}" news']
    if ctx.sender_domain and ctx.sender_domain not in __import__("app.heuristics", fromlist=["x"]).FREE_PROVIDERS:
        queries.append(f'"{ctx.sender_domain}" scam')
    items, seen, errors = [], set(), []
    for q in queries:
        try:
            for r in await ctx.search.search(q, 8):
                if r.url in seen:
                    continue
                seen.add(r.url)
                c = classify(r, name)
                if c:
                    items.append(c)
        except Exception as ex:  # noqa: BLE001
            errors.append(f"{type(ex).__name__}")
    if errors and not items and len(errors) >= len(queries):
        return result("reputation", "error", "Search failed: " + ", ".join(set(errors)))
    for c in items:
        rel = "medium" if c["kind"] in ("review_site", "scam_database") else "low"
        c["source_id"] = ctx.sources.add(f"{c['site']}: {c['title'][:60]}", c["url"], "Reputation / complaint search result (snippet only)", rel, c["age"])
    fraud = [c for c in items if c["fraud_language"]]
    fraud_domains = {c["domain"] for c in fraud}
    inds = []
    if fraud:
        inds.append(ind("reputation_fraud_reports", "Online reputation", f"{len(fraud)} result(s) from {len(fraud_domains)} site(s) mention scam/fraud together with the company", "risk",
                        "strong" if len(fraud_domains) >= 2 and any(c["kind"] == "scam_database" for c in fraud) else "weak",
                        detail="; ".join(c["title"][:70] for c in fraud[:3]) + ". Based on search snippets — open the sources to confirm context (may be warnings about impersonators).",
                        why="Possible complaints or warnings. Employee dissatisfaction is excluded from this indicator.", sources=[c["source_id"] for c in fraud[:5]]))
    social = [c for c in items if c["domain"] in ("linkedin.com", "wikipedia.org")]
    if social and not fraud:
        inds.append(ind("official_presence", "Online reputation", "Established public web presence (LinkedIn/Wikipedia)", "positive", "weak",
                        why="Presence can be copied by impersonators; it only supports that the company exists.", sources=[c["source_id"] for c in social[:2]]))
    if not fraud:
        inds.append(ind("reputation_none", "Online reputation", "No scam/fraud mentions found in the results searched", "info", "missing", why="Absence of complaints does not prove legitimacy."))
    return result("reputation", "ok", ", ".join(set(errors)), {"queries": queries, "results": items}, inds)
