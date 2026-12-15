# Company Verifier — AI Company Verification & Email Fraud Intelligence (MVP)

Chrome Extension (Manifest V3, React + TS + Tailwind) + FastAPI backend. Select a Gmail message, investigate the
company/sender, get an evidence-based 0–100 risk assessment with clickable citations and a PDF report.

## Architecture

```
Gmail tab ──(user clicks "Read this email"; activeTab + on-demand injection)──► background service worker
                                                                                   │ extracted email (+ optional auth headers via Gmail API metadata scope)
Side panel (React) ◄────────── review screen: user sees exactly what will be sent ─┘
      │ POST /v1/investigations  (Bearer token; recipient address dropped)
      ▼
FastAPI backend ── in-memory job (email never written to disk, TTL 1h) ──────────────────────────────┐
  1. LLM entity extraction (REDACTED text; email wrapped as untrusted data; JSON-schema validated)      │
  2. Official-domain resolution (search, independent of the email's own claims)                         │
  3. email_checks (offline rules: lookalike domains, SPF/DKIM/DMARC, payment/PII requests, links, files)│
  4. in parallel: domain_intel (RDAP, DNS, crt.sh, safe probe) · threat_intel (Safe Browsing, VirusTotal,│
     urlscan) · registry (Companies House, OpenCorporates, SEC; India MCA = stub) · reddit · reputation │
     · recruitment (careers page, recruiter profile)                                                    │
  5. profile (registry = verified; cited web snippets = claimed; else "unavailable" — never invented)   │
  6. risk engine: weight × evidence-confidence → score, category, confidence (LLM never sets the score) │
  7. LLM narrative (or deterministic fallback)  ◄───────────────────────────────────────────────────────┘
      ▲ poll GET /v1/investigations/{id}          POST /v1/report → PDF (reportlab)
```

Folders: `backend/app/{modules,providers}` (add a provider = one file), `backend/tests`, `extension/src`.

## Quick start

```bash
# backend
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in API_TOKEN + the keys you have
uvicorn app.main:app --reload --port 8000
python -m pytest        # 15 tests, no network/keys needed

# extension
cd extension && npm install && npm run build   # or: npm run dev (watch)
```
1. `chrome://extensions` → Developer mode → **Load unpacked** → `extension/dist`. Copy the extension ID.
2. Put `ALLOWED_ORIGINS=chrome-extension://<ID>` in `backend/.env`, restart the backend.
3. Open Gmail → open an email → click the extension icon → ⚙ Settings: backend URL + the `API_TOKEN` → Read this email.

### Optional: SPF/DKIM/DMARC from Gmail
Gmail's page does not expose authentication results. To enable: create a Google Cloud OAuth client (type **Chrome extension**,
your extension ID), enable the Gmail API, add scope `gmail.metadata` (headers only, no bodies), and put the client ID in
`extension/public/manifest.json` → `oauth2.client_id`. Add a fixed `"key"` to the manifest so the ID stays stable.
Then use "Include SPF/DKIM/DMARC results" on the review screen (requests the optional `identity` permission at that moment).

## API keys

| Service | Env var | Cost | Needed for | Get it |
|---|---|---|---|---|
| Google Gemini (default) | `GEMINI_API_KEY` | free tier (rate-limited) | entity extraction, profile facts, narrative | aistudio.google.com/apikey |
| Anthropic (alternative) | `ANTHROPIC_API_KEY` | paid | same, set `LLM_PROVIDER=anthropic` | console.anthropic.com |
| Serper (recommended) | `SERPER_API_KEY` | 2,500 free queries at signup, no card | web search (Google results; best for `site:` / quoted queries) | serper.dev |
| Tavily (alternative) | `TAVILY_API_KEY` | 1,000 free credits/month, no card | same | tavily.com |
| Brave (optional) | `BRAVE_API_KEY` | $5/month credit, **card required** | same | brave.com/search/api |
| Reddit Data API | `REDDIT_CLIENT_ID/SECRET` | free (approval + terms apply) | Reddit module | reddit.com/prefs/apps |
| Google Safe Browsing | `GOOGLE_SAFE_BROWSING_KEY` | free (non-commercial) | phishing/malware listing | Google Cloud Console |
| VirusTotal | `VIRUSTOTAL_API_KEY` | free tier (4 req/min) / paid | domain reputation | virustotal.com |
| urlscan.io | `URLSCAN_API_KEY` | optional (works keyless, limited) | prior scans | urlscan.io |
| Companies House | `COMPANIES_HOUSE_API_KEY` | free | UK registry | developer.company-information.service.gov.uk |
| OpenCorporates (optional) | `OPENCORPORATES_API_TOKEN` | free only for public-benefit/open-data projects; commercial plans paid | extra global registry | opencorporates.com/api_accounts/new |
| GLEIF | none | free, keyless | entities with an LEI (mostly larger/listed firms) | built in |
| SEC EDGAR | `SEC_USER_AGENT` | free | US public companies | contact email in UA |
| RDAP, DNS, crt.sh | none | free | domain intel | — |

## What is and isn't implemented (honest status)

* **Implemented & tested offline:** extraction, redaction, heuristics, auth parsing, scoring, pipeline orchestration, PDF, API auth. Extension type-checks and builds.
* **Implemented, needs your keys & live testing:** Brave, Reddit, Safe Browsing, VirusTotal, urlscan, Companies House, OpenCorporates, SEC, Anthropic. Not exercised against live services in this build; response parsing follows each provider's documented schema — expect to tweak.
* **Not implemented:** India MCA (no public API — `IndiaMCA` is a stub to wire to a licensed provider such as Surepass/Signzy/Tofler), ASIC / Corporations Canada / ACRA / EU registers, US state registries, Outlook adapter, Glassdoor/Indeed/Trustpilot/BBB APIs (reputation uses search snippets only; those sites forbid scraping), company logo, employee-growth trends, LinkedIn data (only public search snippets).
* **Gmail selectors** (`h2.hP`, `.adn`, `.a3s`, `span.gD`) are undocumented DOM and can change; they live in one function in `background.ts`. For Outlook add another extractor and dispatch on hostname.
* Reddit's Data API terms restrict use; confirm your use case is permitted before shipping.

## Scoring

`score = 10 + Σ risk points − min(35, Σ credibility points)`, clamped 0–100. Points = weight × multiplier
(verified 1.0, strong 0.85, community 0.5, weak 0.4, missing 0). Each rule counts once. Override weights with `WEIGHTS_FILE` (JSON `{"payment_request": 40}`).
Confidence = completeness 40% + evidence quality 30% + source independence 20% + recency 10%.
Registry-not-found, no Reddit posts, missing headers etc. never raise the score.

## Security & privacy

Minimal permissions (`sidePanel, storage, activeTab, scripting`; `identity` optional, asked at use). No persistent content script, no host
permissions. Email text is redacted before the LLM and wrapped as untrusted data; LLM output is schema-validated, has no tools and can't set the score.
Email links are never fetched (static analysis only); only sender/company domain roots are probed, with an SSRF guard. API keys live only in the backend `.env`.
Backend is bearer-token protected with CORS limited to your extension origin; jobs are in-memory with a TTL and deletable (`DELETE /v1/investigations/{id}`; Settings → delete history).
**Before production:** TLS in front of the backend, per-user auth + rate limiting, and review each provider's terms.

*Automated risk assessment — not a legal determination that any company is fraudulent.*
