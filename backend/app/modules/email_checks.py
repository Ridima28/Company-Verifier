from .. import heuristics as H
from ..email_auth import parse_auth
from ..util import email_domain, registrable
from .base import ind, result


async def run(ctx, llm_flags=None):
    e, sd = ctx.email, ctx.sender_domain
    inds, data = [], {}
    src = ctx.sources.add("Selected email (user-provided)", "", "Email content, headers and links analysed locally and by rules", "user_generated")

    # sender vs official domain
    data["sender_domain"], data["official_domain"], data["official_basis"] = sd, ctx.official_domain, ctx.official_basis
    free = sd in H.FREE_PROVIDERS
    data["free_provider"] = free
    if free:
        inds.append(ind("free_email_corporate", "Email authenticity", f"Sender uses a free email provider ({sd})", confidence="weak",
                        detail="Free providers are legitimate for small firms and freelancers; weigh with company size and other signals.",
                        why="Recruitment from large companies normally comes from a corporate domain.", sources=[src]))
    elif ctx.official_domain and ctx.official_basis in ("search", "claimed_in_email"):
        la = H.lookalike(sd, ctx.official_domain)
        if sd == ctx.official_domain or sd.endswith("." + ctx.official_domain):
            strong = ctx.official_basis == "search"
            inds.append(ind("sender_domain_matches", "Email authenticity", "Sender domain matches the company's official domain",
                            "positive", "strong" if strong else "weak", f"{sd} = {ctx.official_domain} (found via {ctx.official_basis.replace('_', ' ')})",
                            "A matching domain is necessary but not sufficient: it can still be spoofed or a compromised account.", [src]))
        elif la:
            data["lookalike"] = la
            inds.append(ind("lookalike_domain", "Email authenticity", f"Sender domain imitates {la['official']} ({la['kind'].replace('_', ' ')})", confidence="strong",
                            detail=f"{la['candidate']} vs {la['official']}", why="Lookalike domains are the standard technique for impersonating real companies.", sources=[src]))
        else:
            inds.append(ind("sender_domain_mismatch", "Email authenticity", "Sender domain differs from the company's official domain", confidence="weak",
                            detail=f"{sd} vs {ctx.official_domain}. Could be a subsidiary, an ATS/recruiting vendor, or a wrong website match.",
                            why="Verify the sender is genuinely authorised to recruit for the company.", sources=[src]))

    # authentication headers
    auth = parse_auth(e.auth_headers)
    data["auth"] = auth
    if not auth["available"]:
        inds.append(ind("auth_unavailable", "Email authenticity", "SPF/DKIM/DMARC results not available", "info", "missing",
                        "Enable the optional Gmail header access in the extension to include these checks.", "Missing data is not treated as evidence of fraud."))
    elif auth["failed"]:
        inds.append(ind("auth_fail", "Email authenticity", "Email authentication failed: " + ", ".join(f"{m.upper()}={auth[m]}" for m in auth["failed"]), confidence="verified",
                        why="Failed SPF/DKIM/DMARC means the message may not truly come from the claimed domain.", sources=[src]))
    elif auth["all_pass"]:
        inds.append(ind("auth_pass", "Email authenticity", "SPF, DKIM and DMARC all passed", "positive", "verified",
                        why="Shows the domain was not spoofed in transit; scammers can pass these checks with domains they own.", sources=[src]))
    if auth["reply_to_mismatch"]:
        inds.append(ind("reply_to_mismatch", "Email authenticity", f"Reply-To goes to a different domain ({auth['reply_to_domain']})", confidence="strong",
                        why="Replies are silently redirected away from the visible sender.", sources=[src]))

    # content heuristics
    text = f"{e.subject}\n{e.body}"
    hits = H.scan_text(text)
    data["text_flags"] = hits
    meta = {
        "payment_request": ("Requests payment or fees", "strong", "Legitimate employers do not charge candidates for registration, training, equipment or background checks."),
        "sensitive_info_request": ("Requests sensitive identity/financial information", "strong", "Requests for ID or bank data before a verified offer are a common identity-theft tactic."),
        "urgency": ("Pressure / urgency language", "weak", "Artificial urgency is used to stop victims from verifying."),
        "offchannel_contact": ("Pushes conversation to chat apps (Telegram/WhatsApp…)", "weak", "Moving off official channels avoids company oversight."),
        "no_interview_offer": ("Offer without a real selection process", "weak", "Unrealistic hiring process."),
        "unrealistic_pay": ("Unrealistically high pay for little work", "weak", "Common bait in task and job scams."),
    }
    for k, quotes in hits.items():
        t, c, why = meta[k]
        inds.append(ind(k, "Recruitment red flags", t, confidence=c, detail=" … ".join(f"“{q}”" for q in quotes), why=why, sources=[src]))

    # links (static analysis only)
    links = H.analyze_links(e.links, sd, ctx.official_domain or "")
    data["links"] = links
    bad = [l for l in links if l["flags"] and l["flags"] != ["no_https"]]
    if bad:
        inds.append(ind("suspicious_links", "Links", f"{len(bad)} link(s) with risk flags",
                        confidence="strong" if any(f.startswith("lookalike") or f in ("ip_address_host", "userinfo_in_url", "punycode") for l in bad for f in l["flags"]) else "weak",
                        detail="; ".join(f"{l['host']}: {', '.join(l['flags'])}" for l in bad[:5]),
                        why="Links were analysed statically and never opened.", sources=[src]))

    # attachments (metadata only)
    risky = H.risky_attachments([a.name for a in e.attachments])
    data["attachments"] = [a.model_dump() for a in e.attachments]
    if risky:
        inds.append(ind("risky_attachment", "Attachments", "Potentially executable/risky attachment type: " + ", ".join(risky), confidence="strong",
                        why="Only filenames/types were inspected; nothing was opened.", sources=[src]))

    # LLM flags (capped, weak)
    for f in (llm_flags or []):
        inds.append(ind("llm_flag", "AI observations", str(f.get("title"))[:120], confidence="weak", detail=str(f.get("detail", ""))[:300],
                        why="AI-generated observation; unverified.", sources=[src]))
    return result("email_checks", data=data, indicators=inds)
