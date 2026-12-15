"""Redact sensitive data before any text is sent to an LLM provider."""
import re

_PATTERNS = [
    (re.compile(r"\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b"), "[EMAIL]"),
    (re.compile(r"(?<!\w)(\+?\d[\d\s().-]{8,}\d)(?!\w)"), "[PHONE]"),
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[SSN]"),
    (re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b"), "[IBAN]"),
    (re.compile(r"\b\d{4}\s?\d{4}\s?\d{4}\b"), "[ID_NUMBER]"),
    (re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"), "[PAN]"),
    (re.compile(r"\b(?:\d[ -]?){13,19}\b"), "[CARD]"),
]
_URL = re.compile(r"https?://[^\s<>\"')]+")


def _strip_url(m: re.Match) -> str:
    u = m.group(0)
    return u.split("?")[0].split("#")[0]  # drop tokens / tracking params


def redact(text: str, keep: list[str] | None = None) -> str:
    """Redact PII. `keep` = literal strings (e.g. sender domain) to leave intact."""
    placeholders: dict[str, str] = {}
    for i, k in enumerate(keep or []):
        if k:
            tag = f"\x00K{i}\x00"
            placeholders[tag] = k
            text = text.replace(k, tag)
    text = _URL.sub(_strip_url, text)
    for pat, repl in _PATTERNS:
        text = pat.sub(repl, text)
    for tag, k in placeholders.items():
        text = text.replace(tag, k)
    return text
