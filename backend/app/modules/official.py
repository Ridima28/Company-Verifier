"""Resolve the company's OFFICIAL domain independently of the email, using search results."""
from ..providers.search import SearchResult
from ..util import registrable

AGGREGATORS = {
    "linkedin.com", "facebook.com", "twitter.com", "x.com", "instagram.com", "youtube.com", "wikipedia.org", "glassdoor.com",
    "indeed.com", "naukri.com", "crunchbase.com", "bloomberg.com", "zoominfo.com", "trustpilot.com", "reddit.com", "ambitionbox.com",
    "yelp.com", "bbb.org", "opencorporates.com", "dnb.com", "tofler.in", "zaubacorp.com", "wellfound.com", "apollo.io", "rocketreach.co",
}


async def resolve(ctx) -> None:
    ent = ctx.entities
    claimed = registrable(ent.website) if ent.website else ""
    if ctx.search and ent.company_name:
        try:
            res: list[SearchResult] = await ctx.search.search(f'"{ent.company_name}" official website', 8)
        except Exception:  # noqa: BLE001
            res = []
        for r in res:
            d = registrable(r.url)
            if d and d not in AGGREGATORS:
                ctx.official_domain, ctx.official_basis = d, "search"
                ctx.sources.add(f"Search result: {r.title[:60]}", r.url, "Candidate official website of the company", "medium")
                return
    if claimed and claimed != ctx.sender_domain:
        ctx.official_domain, ctx.official_basis = claimed, "claimed_in_email"
    elif claimed:
        ctx.official_domain, ctx.official_basis = claimed, "claimed_in_email_same_as_sender"
