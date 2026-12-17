# Company Verifier
### AI-Powered Company Verification & Email Fraud Intelligence

Company Verifier is a privacy-first Chrome extension that analyzes Gmail messages to detect phishing, company impersonation, recruitment scams, and suspicious business communications.

It combines AI-powered entity extraction, independent company verification, domain intelligence, and threat detection to generate an explainable **0–100 risk score** with clickable evidence and downloadable PDF reports.

## Features

- **Email Analysis:** Detect phishing, suspicious links, payment requests, and impersonation.
- **Company Verification:** Check company legitimacy using independent registries and web sources.
- **Domain Intelligence:** Analyze RDAP, DNS, domain age, and SSL certificates.
- **Threat Detection:** Integrate Google Safe Browsing, VirusTotal, and urlscan.io.
- **AI Intelligence:** Extract entities and generate evidence-based investigation summaries.
- **Risk Scoring:** Deterministic 0–100 assessment with separate confidence scoring.
- **PDF Reports:** Generate downloadable investigation reports with citations.

## Architecture

```text
Gmail
  │
  ▼
Chrome Extension (React + TypeScript)
  │
  ▼
Review & User Approval
  │
  ▼
FastAPI Backend
  │
  ├── AI Entity Extraction
  ├── Company Verification
  ├── Email Security Analysis
  ├── Domain Intelligence
  ├── Threat Intelligence
  ├── Corporate Registry Checks
  ├── Evidence Aggregation
  ├── Risk Scoring
  └── AI Investigation Summary
  │
  ▼
Risk Assessment + PDF Report
```

## Technology Stack

| Component | Technology |
|---|---|
| Extension | Chrome Manifest V3 |
| Frontend | React, TypeScript, Tailwind CSS |
| Backend | Python, FastAPI |
| AI | Google Gemini / Anthropic |
| Search | Serper / Tavily / Brave |
| Threat Intelligence | Safe Browsing, VirusTotal, urlscan.io |
| Registries | Companies House, OpenCorporates, SEC, GLEIF |
| Reporting | ReportLab |

## Getting Started

### Prerequisites
- Python 3.11+
- Node.js and npm
- Google Chrome

### 1. Backend Setup

```bash
cd backend

python -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt

cp .env.example .env
```

Configure your API keys in `.env`.

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

### 2. Extension Setup

```bash
cd extension

npm install
npm run build
```

### 3. Install Extension

1. Open `chrome://extensions`.
2. Enable Developer Mode.
3. Click **Load unpacked**.
4. Select `extension/dist`.
5. Copy the extension ID.
6. Add it to `ALLOWED_ORIGINS` in `backend/.env`.
7. Configure the backend URL and API token in extension settings.

Open Gmail, select an email, and click **Read this email**.

## API Configuration

| Service | Environment Variable |
|---|---|
| Google Gemini 2.5 Flash | `GEMINI_API_KEY`, `GEMINI_MODEL` |
| Anthropic | `ANTHROPIC_API_KEY` |
| Serper | `SERPER_API_KEY` |
| Tavily | `TAVILY_API_KEY` |
| Brave Search | `BRAVE_API_KEY` |
| Google Safe Browsing | `GOOGLE_SAFE_BROWSING_KEY` |
| VirusTotal | `VIRUSTOTAL_API_KEY` |
| Companies House | `COMPANIES_HOUSE_API_KEY` |
| OpenCorporates | `OPENCORPORATES_API_TOKEN` |
| SEC EDGAR | `SEC_USER_AGENT` |
| Infyner | `INFYNER_KEY` |
| Backend Authentication | `API_TOKEN` |
| Chrome Extension CORS | `ALLOWED_ORIGINS` |

## Risk Assessment

Risk score:

```text
Score = 10 + Risk Points - Credibility Points
```

Evidence confidence determines the weight of each finding. The final score is clamped between 0 and 100.

| Score | Risk Level |
|---|---|
| 0–19 | Low |
| 20–39 | Guarded |
| 40–59 | Moderate |
| 60–79 | High |
| 80–100 | Critical |

Missing information does not automatically increase risk. The LLM never determines the final score.

## Privacy & Security

- User approval before email transmission.
- Sensitive information redacted before LLM processing.
- Recipient address excluded from submitted data.
- No persistent email content storage.
- In-memory investigation jobs with one-hour TTL.
- Minimal Chrome permissions.
- Bearer-token API authentication.
- SSRF protection for domain probes.
- Email links are never automatically fetched.


## Implementation Status

**Implemented:**
- Email extraction and redaction.
- AI entity extraction.
- Authentication parsing.
- Risk scoring and confidence.
- Investigation orchestration.
- PDF generation.
- API authentication.
- Chrome extension build.

**Implemented, live testing required:**
- External AI and search providers.
- Threat intelligence integrations.
- Corporate registry integrations.

**Not implemented:**
- India MCA integration (stub only).
- Outlook support.
- Additional international registries.
- Direct Glassdoor, Indeed, and Trustpilot APIs.

## Disclaimer

Company Verifier provides automated security intelligence, not a legal determination of fraud. Risk assessments are informational and should be evaluated alongside independent verification.

---

**Built to make business communications safer through explainable AI and independent verification.**