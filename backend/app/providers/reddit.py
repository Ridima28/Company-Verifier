"""Reddit via the official OAuth API (app-only). Requires an approved app: https://www.reddit.com/prefs/apps
Review Reddit's Data API terms before production use."""
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

import httpx

SUBREDDITS = ["Scams", "IsThisAScam", "recruitinghell", "jobs", "JobScams", "phishing", "cybersecurity_help", "india", "developersIndia", "Indian_Academia"]
SCAM_WORDS = re.compile(r"scam|fraud|fake|phish|fishy|suspicious|not legit|is this legit|red flag|too good to be true|advance[- ]fee|fake check|identity theft|impersonat|ghost(ed)? job", re.I)
CREDIBLE = re.compile(r"(lost|paid|sent|transferred|deposit(ed)?)\s+(about\s+)?(\$|₹|rs\.?|usd|inr)?\s?[\d,]{3,}|police|cyber ?crime|\bftc\b|\bic3\b|reported (it|them|the)|screenshot|whois|header|same (email|message|text)", re.I)
SIMILAR = re.compile(r"(got|received|get|getting) (the |a )?(same|similar|exact)|same (email|message|text|scam)|me too|also (got|received)", re.I)


@dataclass
class RedditPost:
    id: str
    title: str
    subreddit: str
    created: str
    url: str
    selftext: str
    num_comments: int
    score: int
    matched_terms: list[str] = field(default_factory=list)
    scam_language: bool = False
    similar_reports: bool = False
    evidence: str = "speculation"  # "credible_evidence" | "speculation"
    summary: str = ""


class RedditClient:
    def __init__(self, cid: str, secret: str, ua: str, http: httpx.AsyncClient):
        self.cid, self.secret, self.ua, self.http = cid, secret, ua, http
        self._tok: tuple[str, float] | None = None

    async def _token(self) -> str:
        if self._tok and self._tok[1] > time.time() + 30:
            return self._tok[0]
        r = await self.http.post("https://www.reddit.com/api/v1/access_token", auth=(self.cid, self.secret),
                                 data={"grant_type": "client_credentials"}, headers={"User-Agent": self.ua})
        r.raise_for_status()
        j = r.json()
        self._tok = (j["access_token"], time.time() + j.get("expires_in", 3600))
        return self._tok[0]

    async def search(self, query: str, limit: int = 15) -> list[dict]:
        tok = await self._token()
        r = await self.http.get("https://oauth.reddit.com/search", params={"q": query, "limit": limit, "sort": "relevance", "t": "all", "type": "link"},
                                headers={"Authorization": f"bearer {tok}", "User-Agent": self.ua})
        r.raise_for_status()
        return [c["data"] for c in r.json()["data"]["children"]]


def classify(raw: dict, terms: list[str]) -> RedditPost | None:
    text = f"{raw.get('title', '')}\n{raw.get('selftext', '')}"
    low = text.lower()
    matched = [t for t in terms if t and t.lower() in low]
    if not matched:
        return None
    body = raw.get("selftext", "") or ""
    p = RedditPost(
        id=raw["id"], title=raw.get("title", ""), subreddit=raw.get("subreddit", ""),
        created=datetime.fromtimestamp(raw.get("created_utc", 0), timezone.utc).date().isoformat(),
        url="https://www.reddit.com" + raw.get("permalink", ""), selftext=body[:600], num_comments=raw.get("num_comments", 0),
        score=raw.get("score", 0), matched_terms=matched, scam_language=bool(SCAM_WORDS.search(text)),
        similar_reports=bool(SIMILAR.search(text)) or raw.get("num_comments", 0) >= 10 and bool(SCAM_WORDS.search(text)),
        evidence="credible_evidence" if CREDIBLE.search(text) else "speculation",
    )
    p.summary = (re.sub(r"\s+", " ", body)[:220] + ("…" if len(body) > 220 else "")) or "(link/title-only post)"
    return p
