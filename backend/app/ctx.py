from dataclasses import dataclass, field

import httpx

from .config import Settings
from .models import EmailIn, Entities, ModuleResult, Reliability, Source
from .util import now_iso


class SourceBook:
    def __init__(self) -> None:
        self._by_url: dict[str, Source] = {}
        self.items: list[Source] = []

    def add(self, name: str, url: str, supports: str, reliability: Reliability, published: str | None = None) -> str:
        key = url or f"{name}|{supports}"
        if key in self._by_url:
            s = self._by_url[key]
            if supports not in s.supports:
                s.supports += f"; {supports}"
            return s.id
        s = Source(id=f"S{len(self.items) + 1}", name=name, url=url, published=published, accessed=now_iso(),
                   supports=supports, reliability=reliability)
        self._by_url[key] = s
        self.items.append(s)
        return s.id


@dataclass
class Ctx:
    settings: Settings
    http: httpx.AsyncClient
    email: EmailIn
    entities: Entities
    sources: SourceBook
    search: object | None = None  # providers.search.SearchProvider
    llm: object | None = None  # llm.LLM
    sender_domain: str = ""
    official_domain: str | None = None
    official_basis: str = ""  # "search" | "claimed_in_email" | ""
    results: dict[str, ModuleResult] = field(default_factory=dict)
