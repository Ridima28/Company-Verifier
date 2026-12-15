from fastapi.testclient import TestClient

from app.main import app
from app.models import EmailIn
from app.pipeline import new_report
from app.report_pdf import build_pdf
from app.risk import assess, load_weights

c = TestClient(app)


def test_auth_required():
    assert c.get("/v1/providers").status_code == 401
    assert c.get("/health").json() == {"ok": True}


def test_pdf_builds_from_minimal_report():
    rep = new_report()
    rep.status = "done"
    assess(rep, load_weights())
    rep.summary = {"narrative": "n", "precautions": ["p"]}
    assert build_pdf(rep)[:4] == b"%PDF"
