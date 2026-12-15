import asyncio
import traceback
import uuid

import httpx

from . import llm as llm_mod
from . import risk
from .config import Settings
from .ctx import Ctx, SourceBook
from .models import EmailIn, Entities, ModuleResult, Report
from .modules import domain_intel, email_checks, official, profile, recruitment, reddit, registry, reputation, threat_intel
from .providers.search import get_search
from .util import email_domain, now_iso, registrable


def new_report() -> Report:
    return Report(id=uuid.uuid4().hex, created_at=now_iso())


def _step(rep: Report, module: str, status: str, msg: str = "") -> None:
    rep.progress.append({"module": module, "status": status, "message": msg, "ts": now_iso()})


async def _safe(rep: Report, ctx: Ctx, name: str, coro) -> None:
    _step(rep, name, "running")
    try:
        res: ModuleResult = await coro
    except Exception as ex:  # noqa: BLE001 - one failing provider must not kill the investigation
        traceback.print_exc()
        res = ModuleResult(name=name, status="error", note=f"{type(ex).__name__}: {ex}")
    ctx.results[name] = res
    rep.modules[name] = res
    _step(rep, name, res.status, res.note[:160])


async def run_investigation(rep: Report, email: EmailIn, settings: Settings) -> None:
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout, headers={"User-Agent": "CompanyVerifier/0.1"}) as http:
            llm = llm_mod.make_llm(settings)
            sd = registrable(email_domain(email.sender_email))
            rep.email = {"sender_name": email.sender_name, "sender_email": email.sender_email, "sender_domain": sd, "subject": email.subject,
                         "date": email.date, "link_count": len(email.links), "attachment_count": len(email.attachments)}
            _step(rep, "extraction", "running")
            ent, llm_flags = await llm_mod.extract_entities(llm, email, sd)
            _step(rep, "extraction", "ok", f"entities via {ent.extraction}")
            rep.entities = ent
            ctx = Ctx(settings=settings, http=http, email=email, entities=ent, sources=SourceBook(), search=get_search(settings, http), llm=llm, sender_domain=sd)
            _step(rep, "official_domain", "running")
            await official.resolve(ctx)
            rep.official_domain = {"domain": ctx.official_domain, "basis": ctx.official_basis}
            _step(rep, "official_domain", "ok", ctx.official_domain or "not identified")

            await _safe(rep, ctx, "email_checks", email_checks.run(ctx, llm_flags))
            await asyncio.gather(
                _safe(rep, ctx, "domain_intel", domain_intel.run(ctx)),
                _safe(rep, ctx, "threat_intel", threat_intel.run(ctx)),
                _safe(rep, ctx, "registry", registry.run(ctx)),
                _safe(rep, ctx, "reddit", reddit.run(ctx)),
                _safe(rep, ctx, "reputation", reputation.run(ctx)),
                _safe(rep, ctx, "recruitment", recruitment.run(ctx)),
            )
            _step(rep, "profile", "running")
            try:
                rep.profile = await profile.build(ctx)
            except Exception as ex:  # noqa: BLE001
                rep.profile = {"fields": {}, "notes": f"Profile unavailable: {type(ex).__name__}"}
            _step(rep, "profile", "ok")

            rep.sources = ctx.sources.items
            risk.assess(rep, risk.load_weights(settings.weights_file))
            _step(rep, "ai_summary", "running")
            rep.summary = await llm_mod.summarize(llm, rep.score, rep.indicators) or llm_mod.deterministic_summary(rep.score, rep.indicators)
            _step(rep, "ai_summary", "ok", rep.summary["generated_by"])
            rep.status = "done"
    except Exception as ex:  # noqa: BLE001
        traceback.print_exc()
        rep.status, rep.error = "error", f"{type(ex).__name__}: {ex}"
