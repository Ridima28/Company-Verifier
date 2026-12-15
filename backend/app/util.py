import re
from datetime import datetime, timezone
from urllib.parse import urlparse

import tldextract

_ext = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def host_of(url_or_host: str) -> str:
    s = url_or_host.strip()
    if "://" not in s:
        s = "http://" + s
    try:
        return (urlparse(s).hostname or "").lower()
    except ValueError:
        return ""


def registrable(host: str) -> str:
    host = host_of(host)
    if not host:
        return ""
    e = _ext(host)
    if e.domain and e.suffix:
        return f"{e.domain}.{e.suffix}".lower()
    return host


def label_of(domain: str) -> str:
    e = _ext(domain)
    return (e.domain or domain).lower()


def email_domain(addr: str) -> str:
    m = re.search(r"@([A-Za-z0-9.\-]+)", addr or "")
    return m.group(1).lower() if m else ""


def parse_date(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except ValueError:
        return None
