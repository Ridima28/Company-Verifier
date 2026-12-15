from ..llm import extract_profile


async def build(ctx) -> dict:
    """Company profile. Registry data = 'verified'; snippet-sourced values = 'claimed' with citations; else 'unavailable'."""
    ent = ctx.entities
    F = {k: {"value": None, "status": "unavailable", "source_ids": []} for k in (
        "official_name", "trading_names", "website", "country", "hq_location", "registered_address", "industry", "registration_number",
        "legal_structure", "registration_status", "founded_year", "incorporation_date", "founders", "ceo", "key_executives",
        "employee_estimate", "major_offices", "hr_leadership", "milestones", "acquisitions", "contact_details")}
    reg = ctx.results.get("registry")
    recs = (reg.data.get("records") if reg else None) or []
    if recs and recs[0]["match_score"] >= 0.85:
        r = recs[0]
        sid = [r["source_id"]]
        for k, v in (("official_name", r["name"]), ("registration_number", r["number"]), ("registration_status", r["status"]), ("incorporation_date", r["incorporated"]),
                     ("registered_address", r["address"]), ("legal_structure", r["company_type"]), ("country", r["jurisdiction"])):
            if v:
                F[k] = {"value": v, "status": "verified", "source_ids": sid}
        if r["officers"]:
            F["key_executives"] = {"value": r["officers"], "status": "verified", "source_ids": sid}
    if ctx.official_domain:
        F["website"] = {"value": ctx.official_domain, "status": "claimed" if ctx.official_basis != "search" else "claimed", "source_ids": []}
    if ctx.search and ent.company_name:
        snippets = []
        for q in (f'"{ent.company_name}" company founded founders CEO headquarters employees', f'"{ent.company_name}" about us company profile'):
            try:
                for r in await ctx.search.search(q, 6):
                    sid = ctx.sources.add(r.title[:70], r.url, "Public web profile of the company (snippet)", "medium", r.age)
                    snippets.append((sid, r.title, r.snippet))
            except Exception:  # noqa: BLE001
                pass
        extra = await extract_profile(ctx.llm, ent.company_name, snippets)
        for k, v in extra.items():
            if k in F and F[k]["status"] != "verified":
                F[k] = {"value": v["value"], "status": "claimed", "source_ids": v["source_ids"]}
    return {"fields": F, "notes": "verified = from an official registry; claimed = stated by a cited public web source but not independently verified; unavailable = not found (never estimated)."}
