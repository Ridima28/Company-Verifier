import asyncio
from dataclasses import asdict

from ..providers.reddit import RedditClient, classify
from .base import ind, result


async def run(ctx):
    s, e = ctx.settings, ctx.entities
    if not (s.reddit_client_id and s.reddit_client_secret):
        return result("reddit", "not_configured", "REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET not set.",
                      indicators=[ind("reddit_unavailable", "Community reports", "Reddit was not searched", "info", "missing", why="Not searched ≠ no reports.")])
    rc = RedditClient(s.reddit_client_id, s.reddit_client_secret, s.reddit_user_agent, ctx.http)
    sender_email = ctx.email.sender_email.lower()
    strong_terms = [t for t in (sender_email, ctx.sender_domain if ctx.sender_domain not in __import__("app.heuristics", fromlist=["x"]).FREE_PROVIDERS else "", ctx.official_domain if ctx.official_basis == "claimed_in_email" else "") if t]
    name_terms = [t for t in (e.company_name, e.recruiter_name) if t and len(t) > 3]
    queries = []
    if strong_terms:
        queries += [f'"{t}"' for t in strong_terms[:2]]
    if e.company_name:
        queries += [f'"{e.company_name}" scam', f'"{e.company_name}" fake job offer']
    if e.recruiter_name:
        queries.append(f'"{e.recruiter_name}" "{e.company_name or ""}" recruiter'.strip())
    if e.job_title and e.company_name:
        queries.append(f'"{e.job_title}" "{e.company_name}" scam')
    queries += [f'"{p}"' for p in e.distinctive_phrases[:2]]
    queries = list(dict.fromkeys(queries))[:8]
    outs = await asyncio.gather(*[rc.search(q) for q in queries], return_exceptions=True)
    errors = [f"{type(o).__name__}: {o}" for o in outs if isinstance(o, Exception)]
    if len(errors) == len(outs):
        return result("reddit", "error", "; ".join(errors[:2]))
    terms = strong_terms + name_terms + [p for p in e.distinctive_phrases]
    posts = {}
    for o in outs:
        if isinstance(o, Exception):
            continue
        for raw in o:
            p = classify(raw, terms)
            if p and p.id not in posts:
                posts[p.id] = p
    plist = sorted(posts.values(), key=lambda p: (-(p.scam_language), -p.num_comments))[:12]
    for p in plist:
        ctx.sources.add(f"r/{p.subreddit}: {p.title[:70]}", p.url, "User-reported discussion (unverified)", "user_generated", p.created)
    sid = lambda p: ctx.sources.add(f"r/{p.subreddit}: {p.title[:70]}", p.url, "User-reported discussion (unverified)", "user_generated", p.created)  # noqa: E731
    scam_posts = [p for p in plist if p.scam_language]
    domain_hits = [p for p in scam_posts if any(t in p.matched_terms for t in strong_terms)]
    inds = []
    if domain_hits:
        inds.append(ind("reddit_domain_match", "Community reports", f"{len(domain_hits)} Reddit post(s) report scam/suspicion about this sender address/domain", "risk", "community",
                        detail="; ".join(p.title[:80] for p in domain_hits[:3]), why="Unverified user reports that match the exact sender identifiers.", sources=[sid(p) for p in domain_hits[:5]]))
    elif len(scam_posts) >= 3:
        inds.append(ind("reddit_reports_multiple", "Community reports", f"{len(scam_posts)} Reddit posts discuss scams involving this company name", "risk", "community",
                        detail="Could be about impersonation of the real company rather than the company itself.", why="Recurring unverified reports.", sources=[sid(p) for p in scam_posts[:5]]))
    elif scam_posts:
        inds.append(ind("reddit_report_single", "Community reports", f"{len(scam_posts)} Reddit post(s) raise scam concerns", "risk", "community",
                        detail="; ".join(p.title[:80] for p in scam_posts), why="Isolated user report; may be speculation.", sources=[sid(p) for p in scam_posts]))
    else:
        inds.append(ind("reddit_none", "Community reports", "No matching Reddit scam discussions found", "info", "missing",
                        why="A lack of Reddit discussion does NOT prove legitimacy."))
    return result("reddit", "ok", "; ".join(errors), {"queries": queries, "posts": [asdict(p) for p in plist]}, inds)
