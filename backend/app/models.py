from typing import Any, Literal

from pydantic import BaseModel, Field

Confidence = Literal["verified", "strong", "weak", "community", "missing"]
Direction = Literal["risk", "positive", "info"]
Reliability = Literal["official", "high", "medium", "low", "user_generated"]


class Attachment(BaseModel):
    name: str
    mime: str = ""
    size: int | None = None


class EmailIn(BaseModel):
    sender_name: str = ""
    sender_email: str
    recipient_email: str = ""
    subject: str = ""
    date: str = ""
    body: str = Field(default="", max_length=60_000)
    links: list[str] = Field(default_factory=list, max_length=100)
    attachments: list[Attachment] = Field(default_factory=list, max_length=30)
    auth_headers: dict[str, str] = Field(default_factory=dict)  # Authentication-Results, Reply-To ...


class Entities(BaseModel):
    company_name: str | None = None
    website: str | None = None
    country: str | None = None
    job_title: str | None = None
    salary_text: str | None = None
    recruiter_name: str | None = None
    phones: list[str] = Field(default_factory=list)
    addresses: list[str] = Field(default_factory=list)
    distinctive_phrases: list[str] = Field(default_factory=list)
    is_recruitment: bool = False
    extraction: Literal["llm", "heuristic"] = "heuristic"


class Source(BaseModel):
    id: str
    name: str
    url: str
    published: str | None = None
    accessed: str
    supports: str
    reliability: Reliability


class Indicator(BaseModel):
    key: str
    category: str
    title: str
    detail: str = ""
    why: str = ""
    direction: Direction = "risk"
    confidence: Confidence = "weak"
    source_ids: list[str] = Field(default_factory=list)
    points: float = 0.0  # filled by the risk engine


class ModuleResult(BaseModel):
    name: str
    status: Literal["ok", "not_configured", "error", "skipped"] = "ok"
    note: str = ""
    data: dict[str, Any] = Field(default_factory=dict)
    indicators: list[Indicator] = Field(default_factory=list)


class Report(BaseModel):
    id: str
    created_at: str
    status: Literal["running", "done", "error"] = "running"
    error: str | None = None
    progress: list[dict[str, Any]] = Field(default_factory=list)
    email: dict[str, Any] = Field(default_factory=dict)
    entities: Entities | None = None
    official_domain: dict[str, Any] = Field(default_factory=dict)
    profile: dict[str, Any] = Field(default_factory=dict)
    modules: dict[str, ModuleResult] = Field(default_factory=dict)
    indicators: list[Indicator] = Field(default_factory=list)
    sources: list[Source] = Field(default_factory=list)
    score: dict[str, Any] = Field(default_factory=dict)
    summary: dict[str, Any] = Field(default_factory=dict)
    disclaimer: str = (
        "This is an automated risk assessment based on publicly available information and heuristics. "
        "It is not a legal determination that any company or person is fraudulent. Verify independently "
        "through official channels before sharing money or personal information."
    )
