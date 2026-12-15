import asyncio
import time
from dataclasses import dataclass
from typing import Protocol

import httpx


@dataclass
class SearchResult:
    title: str
    url: str
    snippet: str
    age: str | None = None


class SearchProvider(Protocol):
    name: str

    async def search(self, q: str, count: int = 8) -> list[SearchResult]: ...


class BraveSearch:
    """https://brave.com/search/api/ (paid/free-tier API; compliant with Brave's terms)."""
    name = "Brave Search API"

    def __init__(self, key: str, http: httpx.AsyncClient, min_interval: float = 1.1) -> None:
        self.key, self.http, self.min_interval = key, http, min_interval
        self._lock = asyncio.Lock()
        self._last = 0.0

    async def search(self, q: str, count: int = 8) -> list[SearchResult]:
        async with self._lock:  # serialise to respect rate limit
            wait = self.min_interval - (time.monotonic() - self._last)
            if wait > 0:
                await asyncio.sleep(wait)
            r = await self.http.get(
                "https://api.search.brave.com/res/v1/web/search",
                params={"q": q, "count": count},
                headers={"X-Subscription-Token": self.key, "Accept": "application/json"},
            )
            self._last = time.monotonic()
        r.raise_for_status()
        return [
            SearchResult(x.get("title", ""), x.get("url", ""), x.get("description", ""), x.get("age") or x.get("page_age"))
            for x in r.json().get("web", {}).get("results", [])
        ]


class TavilySearch:
    """https://tavily.com - free plan: 1,000 credits/month, no card. basic search = 1 credit."""
    name = "Tavily"

    def __init__(self, key: str, http: httpx.AsyncClient) -> None:
        self.key, self.http = key, http

    async def search(self, q: str, count: int = 8) -> list[SearchResult]:
        r = await self.http.post("https://api.tavily.com/search", headers={"Authorization": f"Bearer {self.key}"},
                                 json={"query": q, "max_results": min(count, 10), "search_depth": "basic", "include_answer": False})
        r.raise_for_status()
        return [SearchResult(x.get("title", ""), x.get("url", ""), x.get("content", ""), x.get("published_date")) for x in r.json().get("results", [])]


class SerperSearch:
    """https://serper.dev - Google results as JSON. 2,500 free queries at signup (one-off), no card.
    Best fit for `site:` and quoted-phrase queries."""
    name = "Serper (Google)"

    def __init__(self, key: str, http: httpx.AsyncClient) -> None:
        self.key, self.http = key, http

    async def search(self, q: str, count: int = 8) -> list[SearchResult]:
        r = await self.http.post("https://google.serper.dev/search", headers={"X-API-KEY": self.key}, json={"q": q, "num": min(count, 10)})
        r.raise_for_status()
        return [SearchResult(x.get("title", ""), x.get("link", ""), x.get("snippet", ""), x.get("date")) for x in r.json().get("organic", [])]


def get_search(settings, http) -> SearchProvider | None:
    """SEARCH_PROVIDER=serper|tavily|brave; blank = first provider that has a key (Serper, Tavily, Brave)."""
    order = [("serper", settings.serper_api_key, lambda: SerperSearch(settings.serper_api_key, http)),
             ("tavily", settings.tavily_api_key, lambda: TavilySearch(settings.tavily_api_key, http)),
             ("brave", settings.brave_api_key, lambda: BraveSearch(settings.brave_api_key, http, settings.search_min_interval))]
    want = (settings.search_provider or "").lower()
    for name, key, make in order:
        if key and want in ("", name):
            return make()
    return None
