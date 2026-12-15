"""Pure, offline email heuristics (no network). Fully unit-testable."""
import ipaddress
import re
from urllib.parse import urlparse

from .util import host_of, label_of, registrable

FREE_PROVIDERS = {
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "ymail.com", "outlook.com",
    "hotmail.com", "live.com", "msn.com", "aol.com", "icloud.com", "me.com", "proton.me", "protonmail.com",
    "rediffmail.com", "mail.com", "gmx.com", "yandex.com",
}
SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rebrand.ly", "ow.ly", "shorturl.at", "tiny.cc", "buff.ly"}
RISKY_TLDS = {"zip", "mov", "top", "xyz", "click", "work", "icu", "buzz", "loan", "gq", "tk", "cf", "ml"}
RISKY_EXT = {"exe", "scr", "js", "jse", "vbs", "bat", "cmd", "lnk", "iso", "img", "jar", "html", "htm", "docm", "xlsm", "pptm", "msi", "hta"}
BRAND_SUFFIX_WORDS = ("careers", "career", "jobs", "job", "hr", "hiring", "recruit", "recruitment", "talent", "apply", "support", "official", "team")

PATTERNS: dict[str, str] = {
    "payment_request": (
        r"(registration|processing|training|security|refundable|kit|equipment|background check|verification|interview|onboarding|laptop|visa)\s+(fee|fees|deposit|charge|charges|payment)"
        r"|pay\s+(a|the)?\s*(small\s+)?(fee|deposit)|send\s+(money|payment)|western union|moneygram|gift cards?|bitcoin|usdt|crypto(currency)?\s+(payment|wallet)"
        r"|processing fee|refundable deposit|buy\s+(your own\s+)?(laptop|equipment)\s+from"
    ),
    "sensitive_info_request": (
        r"aadhaar|aadhar|pan card|passport (copy|number|scan)|\bssn\b|social security|bank (account|details)|routing number|\bifsc\b"
        r"|credit card|debit card|\bcvv\b|\botp\b|one[- ]time password|driver'?s licen[sc]e|copy of (your )?(id|passport)"
    ),
    "urgency": r"\burgent(ly)?\b|immediately|within 24 hours|act now|limited slots?|last chance|today only|respond asap|final notice|expires (today|soon)",
    "offchannel_contact": r"telegram|whatsapp|signal app|wechat|hangouts|text (us|me) on|contact (me|us) (on|via) (telegram|whatsapp)",
    "no_interview_offer": r"without (an )?interview|no interview (required|needed)|selected directly|you have been (selected|shortlisted) (for|based)|offer letter (attached|enclosed).{0,40}(fee|pay)",
    "unrealistic_pay": r"earn\s+(up to\s+)?(\$|₹|rs\.?|inr|usd)\s?\d[\d,]*\s*(per|/|a)\s*(day|hour|week)|work from home.{0,80}(\$|₹|rs\.?|inr|usd)\s?\d{3,}[\d,]*\s*(per|/|a)\s*(day|hour|week)",
}
_COMPILED = {k: re.compile(v, re.I | re.S) for k, v in PATTERNS.items()}
RECRUIT_HINT = re.compile(r"\b(job|position|role|interview|hiring|recruit\w*|offer letter|career|vacancy|opening|candidate)\b", re.I)


def scan_text(text: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for key, pat in _COMPILED.items():
        hits = []
        for m in pat.finditer(text or ""):
            s = max(0, m.start() - 30)
            hits.append(re.sub(r"\s+", " ", text[s : m.end() + 30]).strip())
            if len(hits) >= 3:
                break
        if hits:
            out[key] = hits
    return out


def looks_like_recruitment(subject: str, body: str) -> bool:
    return bool(RECRUIT_HINT.search(f"{subject}\n{body[:3000]}"))


# ---- lookalike domains -------------------------------------------------------
def _normalize(label: str) -> str:
    s = label.lower().replace("rn", "m").replace("vv", "w").replace("-", "")
    return s.translate(str.maketrans({"0": "o", "1": "l", "3": "e", "5": "s", "$": "s", "!": "i"}))


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def lookalike(candidate: str, official: str) -> dict | None:
    """Return {kind, candidate, official} if `candidate` imitates `official`; else None."""
    c, o = registrable(candidate), registrable(official)
    if not c or not o or c == o:
        return None
    lc, lo = label_of(c), label_of(o)
    if c.startswith("xn--") or "xn--" in c or not c.isascii():
        return {"kind": "idn_homograph", "candidate": c, "official": o}
    if lc == lo:
        return {"kind": "tld_swap", "candidate": c, "official": o}
    if _normalize(lc) == _normalize(lo):
        return {"kind": "character_substitution", "candidate": c, "official": o}
    if len(lo) >= 5 and levenshtein(lc, lo) <= 2:
        return {"kind": "typosquat", "candidate": c, "official": o}
    stripped = re.sub(r"[-_]", "", lc)
    if lo in stripped and any(w in stripped for w in BRAND_SUFFIX_WORDS):
        return {"kind": "brand_plus_keyword", "candidate": c, "official": o}
    return None


# ---- links -------------------------------------------------------------------
def analyze_links(urls: list[str], sender_domain: str = "", official_domain: str = "") -> list[dict]:
    """Static analysis only — links are NEVER fetched."""
    out = []
    for u in dict.fromkeys(urls):
        try:
            p = urlparse(u)
        except ValueError:
            continue
        host = (p.hostname or "").lower()
        if not host or p.scheme not in ("http", "https"):
            continue
        flags = []
        reg = registrable(host)
        try:
            ipaddress.ip_address(host)
            flags.append("ip_address_host")
        except ValueError:
            pass
        if reg in SHORTENERS or host in SHORTENERS:
            flags.append("url_shortener")
        if "xn--" in host:
            flags.append("punycode")
        if "@" in (p.netloc or ""):
            flags.append("userinfo_in_url")
        if p.scheme == "http":
            flags.append("no_https")
        if host.rsplit(".", 1)[-1] in RISKY_TLDS:
            flags.append("risky_tld")
        for ref in (official_domain, sender_domain):
            if ref and reg != registrable(ref):
                la = lookalike(reg, ref)
                if la:
                    flags.append(f"lookalike_of:{la['official']}")
        out.append({"url": u.split("?")[0], "host": host, "domain": reg, "flags": flags})
    return out


def risky_attachments(names: list[str]) -> list[str]:
    bad = []
    for n in names:
        parts = n.lower().split(".")
        if len(parts) >= 2 and (parts[-1] in RISKY_EXT or (len(parts) >= 3 and parts[-2] in {"pdf", "doc", "docx", "xls", "xlsx", "jpg"} and parts[-1] in RISKY_EXT)):
            bad.append(n)
    return bad
