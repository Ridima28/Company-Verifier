"""Transparent, configurable, evidence-weighted scoring. No LLM is involved in the number."""
import json
from pathlib import Path

from .models import Indicator, ModuleResult, Report

BASE_SCORE = 10.0
POSITIVE_CAP = -25.0
STACK_BONUS = 5.0      # extra points for each additional independent red flag (max 4 extra)
STACK_MAX_EXTRA = 4
OFFSET_SHARE = 0.5     # credibility may cancel at most half of the total score

# Points for a FULLY verified indicator. Actual points = weight x confidence multiplier.
DEFAULT_WEIGHTS: dict[str, float] = {
    # risk
    "lookalike_domain": 28, "sender_domain_mismatch": 14, "free_email_corporate": 8, "auth_fail": 14,
    "reply_to_mismatch": 10, "payment_request": 45, "sensitive_info_request": 30, "urgency": 6,
    "offchannel_contact": 8, "no_interview_offer": 8, "unrealistic_pay": 10, "suspicious_links": 10,
    "risky_attachment": 14, "young_domain_30": 18, "young_domain_180": 8, "no_mx": 6, "site_unreachable": 5,
    "tls_problem": 5, "registry_not_found": 8, "registry_inactive": 18, "threat_safebrowsing": 35,
    "threat_vt_high": 28, "threat_vt_low": 8, "threat_urlscan": 20, "reddit_domain_match": 35,
    "reddit_reports_multiple": 40, "reddit_report_single": 22, "reputation_fraud_reports": 22, "llm_flag": 8,
    # positive (negative points)
    "registry_verified": -8, "sender_domain_matches": -10, "auth_pass": -4, "established_domain": -5,
    "job_posting_found": -8, "recruiter_profile_found": -4, "official_presence": -3, "clean_threat_intel": -2,
}
CONF_MULT = {"verified": 1.0, "strong": 0.85, "weak": 0.6, "community": 0.5, "missing": 0.0}
CORE_MODULES = ["email_checks", "domain_intel", "threat_intel", "registry", "reddit", "reputation", "recruitment"]
CATEGORIES = [(20, "Low Risk"), (40, "Moderate Risk"), (60, "Elevated Risk"), (80, "High Risk"), (100, "Critical Risk")]
CATEGORY_TEXT = {
    "Low Risk": "No significant warning indicators identified.",
    "Moderate Risk": "Some inconsistencies require verification.",
    "Elevated Risk": "Multiple warning indicators identified.",
    "High Risk": "Significant suspicious indicators.",
    "Critical Risk": "Strong evidence of fraud, impersonation, or malicious activity.",
}


def load_weights(path: str = "") -> dict[str, float]:
    w = dict(DEFAULT_WEIGHTS)
    if path and Path(path).exists():
        w.update({k: float(v) for k, v in json.loads(Path(path).read_text()).items()})
    return w


def classify(score: int) -> str:
    for cap, name in CATEGORIES:
        if score <= cap:
            return name
    return "Critical Risk"


def score_indicators(indicators: list[Indicator], weights: dict[str, float]) -> tuple[int, list[Indicator], dict]:
    """score = base + risk points + stacking bonus - credibility offset, never below base + the worst single finding.

    * Credibility signals (e.g. a registry record) prove a company EXISTS, not that this email is genuine, so they can
      offset at most OFFSET_SHARE of the score and can never erase the single worst finding.
    * Several independent red flags corroborate each other, so each extra one adds a stacking bonus.
    * Missing data / info indicators contribute 0.
    """
    total_pos = total_risk = 0.0
    risk_pts: list[float] = []
    llm_seen = 0
    seen_keys: set[str] = set()
    for ind in indicators:
        pts = weights.get(ind.key, 0.0) * CONF_MULT.get(ind.confidence, 0.0)
        if ind.direction == "info":
            pts = 0.0
        if ind.key == "llm_flag":
            llm_seen += 1
            if llm_seen > 2:
                pts = 0.0
        elif ind.key in seen_keys:
            pts = 0.0  # each rule counts once
        seen_keys.add(ind.key)
        ind.points = round(pts, 1)
        if pts < 0:
            total_pos += pts
        elif pts > 0:
            total_risk += pts
            risk_pts.append(pts)
    stacking = STACK_BONUS * min(max(len(risk_pts) - 1, 0), STACK_MAX_EXTRA)
    gross = BASE_SCORE + total_risk + stacking
    offset = min(-total_pos, -POSITIVE_CAP, OFFSET_SHARE * gross)
    floor = BASE_SCORE + max(risk_pts) if risk_pts else 0.0
    raw = max(gross - offset, floor)
    score = int(max(0, min(100, round(raw))))
    detail = {"base": BASE_SCORE, "risk_points": round(total_risk, 1), "stacking_bonus": round(stacking, 1),
              "credibility_offset": round(-offset, 1), "worst_finding_floor_applied": bool(floor > gross - offset), "red_flag_count": len(risk_pts)}
    return score, indicators, detail


def confidence(report_modules: dict[str, ModuleResult], indicators: list[Indicator], sources: list) -> dict:
    ok = sum(1 for m in CORE_MODULES if report_modules.get(m) and report_modules[m].status == "ok")
    coverage = ok / len(CORE_MODULES)
    real = [i for i in indicators if i.direction != "info" and i.confidence != "missing"]
    strength = (sum(1 for i in real if i.confidence in ("verified", "strong")) / len(real)) if real else 0.0
    domains = {s.url.split("/")[2] for s in sources if s.url.startswith("http") and len(s.url.split("/")) > 2}
    independence = min(len(domains), 8) / 8
    dated = [s for s in sources if s.published]
    recency = 0.5 if not sources else 0.5 * (1 - len(dated) / len(sources)) + 1.0 * (len(dated) / len(sources))
    value = 0.4 * coverage + 0.3 * strength + 0.2 * independence + 0.1 * recency
    level = "Low" if value < 0.35 else "Medium" if value < 0.65 else "High"
    return {
        "level": level, "value": round(value, 2),
        "factors": {"completeness": round(coverage, 2), "evidence_quality": round(strength, 2),
                    "independence": round(independence, 2), "recency": round(recency, 2)},
        "modules_ok": ok, "modules_total": len(CORE_MODULES),
    }


def assess(report: Report, weights: dict[str, float]) -> None:
    inds = [i for m in report.modules.values() for i in m.indicators]
    value, inds, detail = score_indicators(inds, weights)
    cat = classify(value)
    by_cat: dict[str, float] = {}
    for i in inds:
        by_cat[i.category] = round(by_cat.get(i.category, 0) + i.points, 1)
    report.indicators = inds
    report.score = {
        "value": value, "category": cat, "meaning": CATEGORY_TEXT[cat], "base": BASE_SCORE,
        "positive_cap": POSITIVE_CAP, "by_category": by_cat, "breakdown": detail,
        "confidence": confidence(report.modules, inds, report.sources),
        "model": "rule-based, configurable weights; LLM does not set the score",
    }
    if report.score["confidence"]["level"] == "Low" and cat in ("Low Risk", "Moderate Risk"):
        report.score["caveat"] = ("Few checks could be completed, so this result is based on limited evidence. "
                                  "A low score here means 'nothing found yet', not 'verified safe'.")