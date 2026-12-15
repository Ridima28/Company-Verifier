import re

from .util import email_domain, registrable


def _ci(headers: dict[str, str]) -> dict[str, str]:
    return {k.lower(): v for k, v in headers.items()}


def parse_auth(headers: dict[str, str]) -> dict:
    """Parse SPF/DKIM/DMARC verdicts from Authentication-Results (as stamped by the receiving server)."""
    h = _ci(headers)
    ar = " ".join(h.get(k, "") for k in ("authentication-results", "arc-authentication-results")).strip()
    res: dict = {"spf": None, "dkim": None, "dmarc": None, "available": bool(ar or h.get("received-spf"))}
    for mech in ("spf", "dkim", "dmarc"):
        m = re.search(rf"\b{mech}=(\w+)", ar, re.I)
        res[mech] = m.group(1).lower() if m else None
    if res["spf"] is None and h.get("received-spf"):
        res["spf"] = h["received-spf"].split()[0].lower()
    frm = email_domain(h.get("from", ""))
    reply_to = email_domain(h.get("reply-to", ""))
    return_path = email_domain(h.get("return-path", ""))
    res["reply_to_mismatch"] = bool(reply_to and frm and registrable(reply_to) != registrable(frm))
    res["return_path_mismatch"] = bool(return_path and frm and registrable(return_path) != registrable(frm))
    res["reply_to_domain"] = reply_to or None
    res["failed"] = [m for m in ("spf", "dkim", "dmarc") if res[m] in ("fail", "softfail", "none", "permerror", "temperror", "neutral")]
    res["all_pass"] = all(res[m] == "pass" for m in ("spf", "dkim", "dmarc"))
    return res
