import asyncio
import secrets
import time

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from .config import Settings, get_settings
from .models import EmailIn, Report
from .pipeline import new_report, run_investigation
from .report_pdf import build_pdf

app = FastAPI(title="Company Verifier API", version="0.1.0")
_s = get_settings()
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in _s.allowed_origins.split(",") if o.strip()],
                   allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"])

JOBS: dict[str, tuple[float, Report]] = {}  # in-memory only: emails are never written to disk


def auth(authorization: str = Header(default=""), s: Settings = Depends(get_settings)) -> None:
    tok = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(tok, s.api_token):
        raise HTTPException(401, "Invalid API token")


def _purge(ttl: int) -> None:
    now = time.time()
    for k in [k for k, (t, _) in JOBS.items() if now - t > ttl]:
        JOBS.pop(k, None)


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/v1/providers", dependencies=[Depends(auth)])
def providers(s: Settings = Depends(get_settings)):
    P = lambda name, ok, receives: {"name": name, "configured": ok, "receives": receives}  # noqa: E731
    return [
        P("Google Gemini (AI Studio)", bool(s.gemini_api_key) and s.llm_provider != "anthropic", "Redacted email text and public search snippets. Free-tier content may be used by Google to improve its products"),
        P("Anthropic (Claude)", bool(s.anthropic_api_key), "Redacted email text (emails/phones/IDs removed, URL queries stripped) and public search snippets"),
        P("Serper (Google results)", bool(s.serper_api_key), "Company name, recruiter name, job title, sender domain"),
        P("Tavily Search", bool(s.tavily_api_key), "Company name, recruiter name, job title, sender domain"),
        P("Brave Search API", bool(s.brave_api_key), "Company name, recruiter name, job title, sender domain"),
        P("GLEIF (LEI registry)", True, "Company name"),
        P("Reddit API", bool(s.reddit_client_id), "Company name, recruiter name, sender address/domain, short distinctive phrases"),
        P("Google Safe Browsing", bool(s.google_safe_browsing_key), "Sender/company/link domains (no paths or parameters)"),
        P("VirusTotal", bool(s.virustotal_api_key), "Sender and company domains"),
        P("urlscan.io", True, "Sender and company domains"),
        P("RDAP (rdap.org), crt.sh, public DNS", True, "Sender and company domains"),
        P("Companies House", bool(s.companies_house_api_key), "Company name"),
        P("OpenCorporates", bool(s.opencorporates_api_token), "Company name"),
        P("SEC EDGAR", True, "Company name"),
    ]


@app.post("/v1/investigations", dependencies=[Depends(auth)], status_code=202)
async def start(email: EmailIn, s: Settings = Depends(get_settings)):
    _purge(s.job_ttl_seconds)
    rep = new_report()
    JOBS[rep.id] = (time.time(), rep)
    asyncio.create_task(run_investigation(rep, email, s))  # email body lives only in this task's memory
    return {"id": rep.id}


@app.get("/v1/investigations/{rid}", dependencies=[Depends(auth)])
def get(rid: str):
    if rid not in JOBS:
        raise HTTPException(404, "Not found or expired")
    return JOBS[rid][1]


@app.delete("/v1/investigations/{rid}", dependencies=[Depends(auth)])
def delete(rid: str):
    JOBS.pop(rid, None)
    return {"deleted": True}


@app.post("/v1/report", dependencies=[Depends(auth)])
def report(rep: Report):
    return Response(build_pdf(rep), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="investigation-{rep.id[:8]}.pdf"'})
