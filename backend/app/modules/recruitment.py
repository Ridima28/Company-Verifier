from ..util import registrable
from .base import ind, result


async def run(ctx):
    e = ctx.entities
    if not e.is_recruitment:
        return result("recruitment", "skipped", "Email does not appear to be recruitment-related.")
    data, inds = {"job_title": e.job_title, "recruiter": e.recruiter_name, "salary_claim": e.salary_text}, []
    tf = ctx.results.get("email_checks")
    data["red_flags"] = [k for k in (tf.data.get("text_flags", {}) if tf else {})]
    if not ctx.search:
        return result("recruitment", "not_configured", "Search provider not configured; official job posting and recruiter could not be verified.", data,
                      [ind("job_unverified", "HR verification", "Job posting and recruiter not verified (no search provider)", "info", "missing")])
    # official careers page
    if ctx.official_domain and ctx.official_basis == "search" and e.job_title:
        try:
            res = await ctx.search.search(f'site:{ctx.official_domain} (careers OR jobs) "{e.job_title}"', 5)
            hit = next((r for r in res if registrable(r.url) == ctx.official_domain), None)
            if hit:
                sid = ctx.sources.add("Company careers page: " + hit.title[:60], hit.url, "Job posting on the official domain", "medium")
                exact = e.job_title.lower() in f"{hit.title} {hit.snippet}".lower()
                data["job_posting"] = {"url": hit.url, "title": hit.title}
                inds.append(ind("job_posting_found", "HR verification", "Matching job posting found on the official website", "positive", "strong" if exact else "weak", why="Role exists on the company's own domain.", sources=[sid]))
            else:
                inds.append(ind("job_posting_missing", "HR verification", "No matching posting found on the official domain via search", "info", "missing",
                                why="Roles may be unlisted, internal, or not indexed. Check the careers page manually."))
        except Exception as ex:  # noqa: BLE001
            data["job_posting_error"] = type(ex).__name__
    # recruiter public profile
    if e.recruiter_name and e.company_name:
        try:
            res = await ctx.search.search(f'site:linkedin.com/in "{e.recruiter_name}" "{e.company_name}"', 5)
            hit = next((r for r in res if "linkedin.com/in" in r.url and e.recruiter_name.split()[0].lower() in r.title.lower() and e.company_name.split()[0].lower() in f"{r.title} {r.snippet}".lower()), None)
            if hit:
                sid = ctx.sources.add("LinkedIn (public search result): " + hit.title[:60], hit.url, "Recruiter public professional profile", "medium")
                data["recruiter_profile"] = {"url": hit.url, "title": hit.title}
                inds.append(ind("recruiter_profile_found", "HR verification", "Recruiter has a public profile that mentions the company", "positive", "weak",
                                "Only a name/company match in a search snippet — it does not confirm this email's sender is that person.", sources=[sid]))
            else:
                inds.append(ind("recruiter_profile_missing", "HR verification", "No public recruiter profile found", "info", "missing", why="Many recruiters have no indexed profile."))
        except Exception as ex:  # noqa: BLE001
            data["recruiter_error"] = type(ex).__name__
    return result("recruitment", "ok", "", data, inds)
