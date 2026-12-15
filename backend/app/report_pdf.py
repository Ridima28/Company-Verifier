import io

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .models import Report

COL = {"Low Risk": "#1B7F5C", "Moderate Risk": "#B7791F", "Elevated Risk": "#C05621", "High Risk": "#C53030", "Critical Risk": "#7B1E5B"}


def _esc(s) -> str:
    return str(s if s is not None else "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_pdf(r: Report) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm, title="Company Investigation Report")
    ss = getSampleStyleSheet()
    H1, H2, B = ss["Title"], ParagraphStyle("h2", parent=ss["Heading2"], textColor=colors.HexColor("#14213D"), spaceBefore=10), ParagraphStyle("b", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=B, fontSize=8, textColor=colors.HexColor("#555555"))
    el = []

    def P(t, st=B):
        el.append(Paragraph(t, st))

    def table(rows, widths=None, head=True):
        t = Table([[Paragraph(_esc(c), small) for c in row] for row in rows], colWidths=widths, repeatRows=1 if head else 0)
        st = [("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E0")), ("VALIGN", (0, 0), (-1, -1), "TOP")]
        if head:
            st.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E8F0")))
        t.setStyle(TableStyle(st))
        el.append(t)

    ent, sc = r.entities, r.score or {}
    P("Company &amp; Email Investigation Report", H1)
    P(f"Investigation ID {r.id} · generated {_esc(r.created_at)} (UTC)", small)
    P("1. Investigation summary", H2)
    cat = sc.get("category", "n/a")
    P(f'<font size="16" color="{COL.get(cat, "#000")}"><b>{sc.get("value", "n/a")}/100 — {cat}</b></font> &nbsp; Evidence confidence: <b>{_esc(sc.get("confidence", {}).get("level"))}</b>')
    P(_esc(r.summary.get("narrative", "")))
    P(f"<b>Email:</b> from {_esc(r.email.get('sender_name'))} &lt;{_esc(r.email.get('sender_email'))}&gt; · subject: {_esc(r.email.get('subject'))} · {_esc(r.email.get('date'))}")
    P(f"<b>Company identified:</b> {_esc(ent.company_name if ent else '')} · official domain: {_esc(r.official_domain.get('domain'))} ({_esc(r.official_domain.get('basis'))})")

    fields = (r.profile or {}).get("fields", {})
    P("2–5. Company profile, registration, history, employees &amp; HR", H2)
    table([["Field", "Value", "Status", "Sources"]] + [[k.replace("_", " "), v["value"] if not isinstance(v["value"], list) else "; ".join(map(str, v["value"])) if v["value"] else "", v["status"], ", ".join(v["source_ids"])] for k, v in fields.items()], [38 * mm, 78 * mm, 22 * mm, 30 * mm])
    P(_esc((r.profile or {}).get("notes", "")), small)

    def section(title, cats):
        P(title, H2)
        rows = [["Indicator", "Confidence", "Points", "Why it matters / detail", "Src"] ] + [
            [i.title, i.confidence, f"{i.points:+}", f"{i.why} {i.detail}".strip(), ",".join(i.source_ids)] for i in r.indicators if i.category in cats]
        table(rows, [52 * mm, 20 * mm, 14 * mm, 70 * mm, 12 * mm]) if len(rows) > 1 else P("No findings in this category.", small)

    section("6. Email authenticity analysis", {"Email authenticity", "Recruitment red flags", "Links", "Attachments", "AI observations"})
    section("7. Website, domain &amp; threat intelligence", {"Domain", "Threat intelligence"})
    P("8. Reddit discussions (user-generated, unverified)", H2)
    posts = (r.modules.get("reddit").data.get("posts") if r.modules.get("reddit") else None) or []
    table([["Title", "Subreddit", "Date", "Evidence", "Summary"]] + [[p["title"], "r/" + p["subreddit"], p["created"], p["evidence"], p["summary"]] for p in posts], [48 * mm, 22 * mm, 18 * mm, 22 * mm, 58 * mm]) if posts else P("No matching posts found (or Reddit not searched). Absence of posts does not prove legitimacy.", small)
    section("9. Other online reputation findings", {"Online reputation", "HR verification", "Registration"})
    P("10–13. Fraud risk score, indicators &amp; confidence", H2)
    P(f"Score model: {_esc(sc.get('model'))}. Base {sc.get('base')}; positives capped at {sc.get('positive_cap')}. Confidence factors: {_esc(sc.get('confidence', {}).get('factors'))}.")
    P("<b>Positive indicators</b>")
    for i in r.indicators:
        if i.direction == "positive":
            P(f"• {_esc(i.title)} ({i.confidence}, {i.points:+})", small)
    P("<b>Negative indicators</b>")
    for i in r.indicators:
        if i.direction == "risk" and i.points > 0:
            P(f"• {_esc(i.title)} ({i.confidence}, {i.points:+})", small)
    P("<b>Missing / unavailable information (not counted as risk)</b>")
    for i in r.indicators:
        if i.confidence == "missing":
            P(f"• {_esc(i.title)}", small)
    P("14. Sources and citations", H2)
    table([["ID", "Source", "URL", "Published", "Accessed", "Reliability"]] + [[s.id, s.name, s.url or "(user-provided email)", s.published or "—", s.accessed[:10], s.reliability] for s in r.sources], [10 * mm, 38 * mm, 66 * mm, 18 * mm, 18 * mm, 20 * mm])
    P("15. Recommended precautions", H2)
    for t in r.summary.get("precautions", []):
        P("• " + _esc(t))
    P("Disclaimer", H2)
    P(_esc(r.disclaimer), small)
    doc.build(el)
    return buf.getvalue()
