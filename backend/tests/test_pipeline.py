"""End-to-end pipeline with all network providers stubbed (no keys needed)."""
from app.config import Settings
from app.models import EmailIn
from app.pipeline import new_report, run_investigation
from app.providers import intel


async def test_pipeline_flags_scammy_recruitment_email(monkeypatch):
    async def fake_rdap(http, d): return {"found": True, "registered": "2026-12-01T00:00:00Z", "age_days": 14, "registrar": "X"}
    async def fake_dns(d): return {"a": ["8.8.8.8"], "mx": [], "ns": [], "spf_record": None, "dmarc_record": None, "resolves": True}
    async def fake_crt(http, d): return {"certificates": 1, "first_seen": "2026-12-01"}
    async def fake_probe(d): return {"reachable": False, "reason": "dns_failure"}
    async def fake_us(http, k, d): return {"scans": 0, "malicious_verdicts": 0, "sample": []}
    for n, f in dict(rdap=fake_rdap, dns_info=fake_dns, crtsh=fake_crt, http_probe=fake_probe, urlscan=fake_us).items():
        monkeypatch.setattr(intel, n, f)
    email = EmailIn(sender_name="Priya HR", sender_email="hr@acme-careers.com", subject="Job offer - urgent",
                    body="You are selected without interview. Pay a refundable deposit and send your passport copy on Telegram.",
                    links=["https://bit.ly/x"], auth_headers={"Authentication-Results": "spf=fail; dkim=none; dmarc=fail"})
    rep = new_report()
    await run_investigation(rep, email, Settings(anthropic_api_key="", brave_api_key=""))
    assert rep.status == "done", rep.error
    keys = {i.key for i in rep.indicators}
    assert {"payment_request", "sensitive_info_request", "auth_fail", "young_domain_30"} <= keys
    assert rep.score["value"] >= 61, rep.score
    assert rep.modules["reddit"].status == "not_configured"
    assert rep.summary["generated_by"] == "rules"
    assert "not a legal determination" in rep.disclaimer
