from app import heuristics as H
from app.email_auth import parse_auth
from app.models import Indicator
from app.redaction import redact
from app.risk import DEFAULT_WEIGHTS, classify, score_indicators
from app.providers.registry import name_score
from app.providers.reddit import classify as reddit_classify


def test_lookalike_kinds():
    assert H.lookalike("rnicrosoft.com", "microsoft.com")["kind"] == "character_substitution"
    assert H.lookalike("g00gle.com", "google.com")["kind"] == "character_substitution"
    assert H.lookalike("acme.co", "acme.com")["kind"] == "tld_swap"
    assert H.lookalike("acme-careers.com", "acme.com")["kind"] == "brand_plus_keyword"
    assert H.lookalike("accmee.com", "accme.com") is not None
    assert H.lookalike("acme.com", "acme.com") is None
    assert H.lookalike("totallydifferent.org", "acme.com") is None


def test_scan_text_flags_payment_and_sensitive():
    t = "Congrats! Pay a refundable deposit of $50 and send your Aadhaar card. Contact us on Telegram."
    hits = H.scan_text(t)
    assert {"payment_request", "sensitive_info_request", "offchannel_contact"} <= set(hits)
    assert H.scan_text("Thanks for applying. We will schedule an interview next week.") == {}


def test_links_never_fetched_and_flagged():
    out = H.analyze_links(["http://192.168.1.5/login", "https://bit.ly/abc?token=secret", "https://acme.com/jobs"], "acme.com", "acme.com")
    assert "ip_address_host" in out[0]["flags"]
    assert "url_shortener" in out[1]["flags"] and "token" not in out[1]["url"]
    assert out[2]["flags"] == []


def test_risky_attachments():
    assert H.risky_attachments(["offer.pdf.exe", "cv.pdf"]) == ["offer.pdf.exe"]


def test_auth_parse():
    a = parse_auth({"Authentication-Results": "mx.google.com; spf=pass x; dkim=fail; dmarc=pass", "From": "a@acme.com", "Reply-To": "b@evil.net"})
    assert a["spf"] == "pass" and a["dkim"] == "fail" and a["failed"] == ["dkim"] and a["reply_to_mismatch"]
    assert parse_auth({})["available"] is False


def test_redaction():
    r = redact("Mail me jane@x.com or +91 98765 43210, card 4111 1111 1111 1111, link https://a.com/p?token=abc", keep=[])
    assert "jane@x.com" not in r and "98765" not in r and "4111" not in r and "token" not in r


def test_score_is_weighted_and_missing_is_free():
    inds = [Indicator(key="payment_request", category="x", title="t", confidence="strong"),
            Indicator(key="auth_unavailable", category="x", title="t", direction="info", confidence="missing"),
            Indicator(key="registry_not_found", category="x", title="t", confidence="missing")]
    s, out = score_indicators(inds, DEFAULT_WEIGHTS)
    assert s == round(10 + 30 * 0.85) and out[1].points == 0 and out[2].points == 0


def test_positive_cap_and_dedupe():
    inds = [Indicator(key=k, category="x", title=k, direction="positive", confidence="verified") for k in ("registry_verified", "sender_domain_matches", "established_domain", "job_posting_found")]
    s, _ = score_indicators(inds, DEFAULT_WEIGHTS)
    assert s == 0  # 10 - 35 capped, floored at 0


def test_custom_weights():
    s, _ = score_indicators([Indicator(key="urgency", category="x", title="u", confidence="verified")], {"urgency": 50})
    assert s == 60 and classify(s) == "Elevated Risk"


def test_categories():
    assert [classify(x) for x in (0, 20, 21, 40, 41, 60, 61, 80, 81, 100)] == ["Low Risk"] * 2 + ["Moderate Risk"] * 2 + ["Elevated Risk"] * 2 + ["High Risk"] * 2 + ["Critical Risk"] * 2


def test_registry_name_score():
    assert name_score("Acme Technologies Pvt Ltd", "ACME LIMITED") > 0.85


def test_reddit_classify_marks_speculation_vs_evidence():
    raw = {"id": "1", "title": "Is Acme Corp recruiter a scam?", "selftext": "I paid $200 and filed a police report", "subreddit": "Scams", "created_utc": 1700000000, "permalink": "/r/Scams/x", "num_comments": 3, "score": 5}
    p = reddit_classify(raw, ["Acme Corp"])
    assert p and p.scam_language and p.evidence == "credible_evidence"
    assert reddit_classify(raw, ["Other Inc"]) is None


async def test_gemini_adapter_parses_json_and_skips_thoughts():
    import httpx
    from app.config import Settings
    from app.llm import GeminiLLM, make_llm

    def handler(req: httpx.Request) -> httpx.Response:
        assert req.headers["x-goog-api-key"] == "k" and "key=" not in str(req.url)
        parts = [{"text": "hidden", "thought": True}, {"text": '```json\n{"company_name": "Acme"}\n```'}]
        return httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})

    llm = GeminiLLM("k", "gemini-2.5-flash", httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    assert await llm.json_call("sys", "user") == {"company_name": "Acme"}
    assert make_llm(Settings(gemini_api_key="k")).name == "gemini"
    assert make_llm(Settings(gemini_api_key="k", llm_provider="none")) is None
    assert make_llm(Settings(anthropic_api_key="a")).name == "anthropic"
    assert make_llm(Settings()) is None


async def test_search_providers_parse_and_selection():
    import httpx
    from app.config import Settings
    from app.providers.search import SerperSearch, TavilySearch, get_search

    def h(req: httpx.Request) -> httpx.Response:
        if "serper" in str(req.url):
            assert req.headers["x-api-key"] == "k"
            return httpx.Response(200, json={"organic": [{"title": "T", "link": "https://a.com", "snippet": "S", "date": "1 day ago"}]})
        assert req.headers["authorization"] == "Bearer k"
        return httpx.Response(200, json={"results": [{"title": "T", "url": "https://a.com", "content": "S"}]})

    http = httpx.AsyncClient(transport=httpx.MockTransport(h))
    for cls in (SerperSearch, TavilySearch):
        r = (await cls("k", http).search("q"))[0]
        assert (r.title, r.url, r.snippet) == ("T", "https://a.com", "S")
    assert get_search(Settings(tavily_api_key="x"), http).name == "Tavily"
    assert get_search(Settings(tavily_api_key="x", serper_api_key="y"), http).name.startswith("Serper")
    assert get_search(Settings(tavily_api_key="x", serper_api_key="y", search_provider="tavily"), http).name == "Tavily"
    assert get_search(Settings(), http) is None
