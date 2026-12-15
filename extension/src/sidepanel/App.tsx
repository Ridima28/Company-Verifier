import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  FileDown,
  Loader2,
  Lock,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import * as api from "./api";
import { CompanyPanel, EmailPanel, HrPanel, Overview, ReputationPanel, RiskPanel, SourcesPanel } from "./panels";
import type { Config, ExtractDiagnostics, ExtractedEmail, ReadEmailErrorCode, Report } from "./types";
import { Card, Notice, Pill, ReportSkeleton, colorFor, fmt } from "./ui";

type Phase = "start" | "extracted" | "running" | "done";
const TABS = ["Overview", "Risk", "Company", "Email", "HR", "Reputation", "Sources"] as const;
const LABEL: Record<string, string> = {
  extraction: "Extract entities",
  official_domain: "Resolve official domain",
  email_checks: "Email authenticity",
  domain_intel: "Domain intelligence",
  threat_intel: "Threat intelligence",
  registry: "Company registries",
  reputation: "Online reputation",
  recruitment: "HR verification",
  profile: "Company profile",
  ai_summary: "Summary",
};

const ERROR_TITLES: Record<ReadEmailErrorCode, string> = {
  NO_GMAIL_TAB: "No Gmail tab found",
  SCRIPT_INJECTION_FAILED: "Gmail tab permission or injection failed",
  NO_OPEN_EMAIL: "No opened email in Gmail",
  SELECTORS_FAILED: "Gmail DOM selectors failed",
};

function DiagnosticsBox({ d }: { d: ExtractDiagnostics }) {
  const fieldRows = Object.entries(d.fields) as [string, { found: boolean; selector: string | null; count?: number }][];
  return (
    <details className="mt-2 rounded-md border border-paper-line bg-paper-card/90 text-ink p-2 text-[11px]" open>
      <summary className="cursor-pointer font-semibold flex items-center justify-between select-none">
        <span>DOM Diagnostics (view: {d.view})</span>
        <ChevronDown size={13} className="text-ink-faint" />
      </summary>
      <div className="mt-2 space-y-2">
        {d.url && <div className="font-mono text-[10.5px] text-ink-faint [overflow-wrap:anywhere]">{d.url}</div>}
        <div className="grid grid-cols-3 gap-1 text-[10.5px]">
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">div.adn:</span> <b className="tabular-nums">{d.counts.divAdn}</b>
          </div>
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">msg-id:</span> <b className="tabular-nums">{d.counts.dataMessageId}</b>
          </div>
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">listitem:</span> <b className="tabular-nums">{d.counts.roleListitem}</b>
          </div>
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">.a3s:</span> <b className="tabular-nums">{d.counts.a3s}</b>
          </div>
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">list rows:</span> <b className="tabular-nums">{d.counts.listRows}</b>
          </div>
          <div className="rounded bg-paper-subtle px-1.5 py-1 border border-paper-line/60">
            <span className="text-ink-faint">expanded:</span> <b className="tabular-nums">{d.counts.visibleMessages}</b>
          </div>
        </div>
        <ul className="divide-y divide-paper-line/60 border border-paper-line/70 rounded bg-paper-subtle/60">
          {fieldRows.map(([name, info]) => (
            <li key={name} className="px-2 py-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-ink">
                {info.found ? (
                  <Check size={12} className="text-band-low shrink-0" />
                ) : (
                  <X size={12} className="text-band-high shrink-0" />
                )}
                <span>{name}</span>
              </span>
              <span className="font-mono text-[10px] text-ink-faint truncate max-w-[160px]" title={info.selector ?? "not matched"}>
                {info.found ? info.selector ?? "matched" : "not found"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

export default function App() {
  const [phase, setPhase] = useState<Phase>("start");
  const [email, setEmail] = useState<ExtractedEmail | null>(null);
  const [msgId, setMsgId] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [err, setErr] = useState<string | null>(null);
  const [errCode, setErrCode] = useState<ReadEmailErrorCode | null>(null);
  const [errDiagnostics, setErrDiagnostics] = useState<ExtractDiagnostics | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [cfg, setCfg] = useState<Config>({ backendUrl: "", token: "" });
  const [connStatus, setConnStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [providers, setProviders] = useState<{ name: string; configured: boolean; receives: string }[]>([]);
  const [history, setHistory] = useState<Report[]>([]);
  const poll = useRef<number>();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    api.getConfig().then((c) => {
      setCfg(c);
      if (!c.token) setShowSettings(true);
    });
    api.getHistory().then(setHistory);
    return () => clearInterval(poll.current);
  }, []);

  useEffect(() => {
    if (showSettings && cfg.token) {
      api.getProviders().then(setProviders).catch(() => setProviders([]));
    }
  }, [showSettings, cfg.token]);

  const clearErr = () => {
    setErr(null);
    setErrCode(null);
    setErrDiagnostics(null);
  };

  const run = async (fn: () => Promise<void>) => {
    clearErr();
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const read = () =>
    run(async () => {
      const r = await api.readEmail();
      if (!r?.ok || !r.email) {
        setErrCode(r?.errorCode ?? null);
        setErrDiagnostics(r?.diagnostics ?? null);
        throw new Error(r?.error ?? "Could not read email");
      }
      setEmail(r.email);
      setMsgId(r.messageId ?? null);
      setPhase("extracted");
    });

  const enableHeaders = () =>
    run(async () => {
      if (!msgId || !email) throw new Error("No message id found for this email.");
      if (!(await chrome.permissions.request({ permissions: ["identity"] }))) {
        throw new Error("Permission declined.");
      }
      const r = await api.authHeaders(msgId);
      if (!r.ok) throw new Error(r.error);
      setEmail({ ...email, auth_headers: r.headers ?? {} });
    });

  const investigate = () =>
    run(async () => {
      if (!email) return;
      const id = await api.startInvestigation(email);
      setReport(null);
      setPhase("running");
      setTab("Overview");
      poll.current = window.setInterval(async () => {
        try {
          const rep = await api.getReport(id);
          setReport(rep);
          if (rep.status !== "running") {
            clearInterval(poll.current);
            if (rep.status === "done") {
              setPhase("done");
              await api.saveHistory(rep);
              setHistory(await api.getHistory());
              setEmail(null); // raw email dropped from memory
            } else {
              setErr(rep.error ?? "Investigation failed");
              setPhase("start");
            }
          }
        } catch (e) {
          clearInterval(poll.current);
          setErr((e as Error).message);
          setPhase("start");
        }
      }, 1200);
    });

  const reset = () => {
    clearInterval(poll.current);
    setPhase("start");
    setEmail(null);
    setReport(null);
    clearErr();
  };

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[next]);
    tabRefs.current[next]?.focus();
    tabRefs.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const stepKeys = Object.keys(LABEL);
  const extOrigin = api.getExtensionOrigin();
  const doneSteps = stepKeys.filter((k) => {
    const last = [...(report?.progress ?? [])].reverse().find((p) => p.module === k);
    return last && last.status !== "running" && last.status !== "pending";
  }).length;
  const progressPct = Math.round((doneSteps / stepKeys.length) * 100);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900 dark:bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-signal/25 border border-signal/50 flex items-center justify-center shrink-0">
            <ShieldCheck size={16} className="text-blue-300" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-[13.5px] leading-tight truncate">Company Verifier</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 leading-tight">Email Threat Intel</div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {phase !== "start" && (
            <button
              onClick={reset}
              className="px-2.5 py-1 text-[12px] font-medium rounded-md border border-slate-700 hover:bg-white/10"
            >
              New
            </button>
          )}
          <button
            aria-label="Settings"
            aria-expanded={showSettings}
            onClick={() => setShowSettings((s) => !s)}
            className={`p-1.5 rounded-md hover:bg-white/10 ${showSettings ? "bg-white/15" : ""}`}
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="p-3 flex-1">
        {err && (
          <Notice tone="red">
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[12.5px]">
                  {errCode ? ERROR_TITLES[errCode] : "Something went wrong"}
                </div>
                <p className="mt-0.5 [overflow-wrap:anywhere]">{err}</p>
                {errDiagnostics && <DiagnosticsBox d={errDiagnostics} />}
              </div>
            </div>
          </Notice>
        )}

        {showSettings && (
          <Card title="Settings" subtitle="Backend connection & third-party disclosures">
            <label className="block mb-2.5 text-[12px] font-medium text-ink-soft">
              Backend URL
              <input
                className="w-full mt-1 rounded-lg border border-paper-line bg-paper-subtle text-ink px-2.5 py-1.5 text-[12.5px]"
                value={cfg.backendUrl}
                onChange={(e) => setCfg({ ...cfg, backendUrl: e.target.value })}
              />
            </label>
            <label className="block mb-3 text-[12px] font-medium text-ink-soft">
              API token
              <input
                type="password"
                className="w-full mt-1 rounded-lg border border-paper-line bg-paper-subtle text-ink px-2.5 py-1.5 text-[12.5px]"
                value={cfg.token}
                onChange={(e) => setCfg({ ...cfg, token: e.target.value })}
              />
            </label>
            {extOrigin && (
              <div className="mb-3 rounded-lg border border-paper-line/80 bg-paper-subtle p-2 text-[11px]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-ink-soft">Extension origin (for ALLOWED_ORIGINS)</span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-signal font-medium hover:underline"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(extOrigin);
                      setCopiedOrigin(true);
                      setTimeout(() => setCopiedOrigin(false), 1500);
                    }}
                  >
                    {copiedOrigin ? <Check size={11} /> : <Copy size={11} />}
                    {copiedOrigin ? "Copied" : "Copy"}
                  </button>
                </div>
                <code className="block font-mono text-[10.5px] text-ink [overflow-wrap:anywhere]">{extOrigin}</code>
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                className="rounded-lg bg-signal text-white px-3.5 py-1.5 text-[12.5px] font-medium hover:opacity-95"
                onClick={async () => {
                  await api.saveConfig(cfg);
                  setShowSettings(false);
                }}
              >
                Save settings
              </button>
              <button
                type="button"
                className="rounded-lg border border-paper-line bg-paper-subtle text-ink px-3 py-1.5 text-[12px] font-medium hover:border-signal"
                onClick={async () => {
                  await api.saveConfig(cfg);
                  const res = await api.testConnection(cfg);
                  setConnStatus(res);
                  if (res.ok) api.getProviders().then(setProviders).catch(() => setProviders([]));
                }}
              >
                Test connection
              </button>
            </div>
            {connStatus && (
              <p className={`mt-2 text-[11.5px] font-medium ${connStatus.ok ? "text-band-low" : "text-band-high"}`}>
                {connStatus.message}
              </p>
            )}

            <h4 className="font-semibold text-[12px] mt-4 mb-1.5 text-ink">
              Third-party services that may receive data
            </h4>
            {providers.length === 0 ? (
              <p className="text-[11.5px] text-ink-faint">Save valid backend URL and token to load configured providers.</p>
            ) : (
              <ul className="space-y-1.5">
                {providers.map((p) => (
                  <li key={p.name} className="rounded-lg border border-paper-line/70 bg-paper-subtle/60 p-2 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-ink">{p.name}</b>
                      <Pill tone={p.configured ? "green" : "missing"}>{p.configured ? "enabled" : "not configured"}</Pill>
                    </div>
                    <div className="text-ink-soft mt-0.5 [overflow-wrap:anywhere]">{p.receives}</div>
                  </li>
                ))}
              </ul>
            )}

            <button
              className="mt-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-band-high hover:underline"
              onClick={async () => {
                await api.clearHistory();
                setHistory([]);
              }}
            >
              <Trash2 size={13} />
              Delete investigation history
            </button>
          </Card>
        )}

        {phase === "start" && (
          <>
            <Card title="Inspect open Gmail message" subtitle="On-demand extraction · zero background scraping">
              <p className="mb-2.5 text-[12.5px] text-ink-soft leading-relaxed">
                Open a single email in Gmail, then click below to extract and inspect its sender, company, links, and domain signals.
              </p>
              <ul className="space-y-1.5 mb-3.5 text-[12px] text-ink-soft bg-paper-subtle border border-paper-line/70 rounded-lg p-2.5">
                <li className="flex items-start gap-2">
                  <Lock size={13} className="text-signal shrink-0 mt-0.5" />
                  <span>Sender, subject, body text, links, and attachment names are read only when you click.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={13} className="text-band-low shrink-0 mt-0.5" />
                  <span>You review the extracted payload before anything is sent to your backend.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck size={13} className="text-signal shrink-0 mt-0.5" />
                  <span>Personal emails and phone numbers are redacted prior to LLM processing.</span>
                </li>
              </ul>
              <button
                disabled={busy}
                onClick={read}
                className="w-full rounded-lg bg-signal text-white py-2.5 px-3 font-semibold text-[13px] disabled:opacity-60 inline-flex justify-center items-center gap-2 shadow-sm hover:opacity-95"
              >
                {busy ? <Loader2 className="motion-safe:animate-spin" size={15} /> : <Search size={15} />}
                {busy ? "Reading Gmail…" : "Read this email"}
              </button>
            </Card>

            {history.length > 0 && (
              <Card title="Recent investigations" subtitle="Stored locally without raw email bodies">
                <div className="divide-y divide-paper-line/70">
                  {history.map((h) => {
                    const sc = h.score.value;
                    return (
                      <button
                        key={h.id}
                        onClick={() => {
                          setReport(h);
                          setTab("Overview");
                          setPhase("done");
                        }}
                        className="w-full text-left py-2 flex items-center justify-between gap-2 hover:bg-paper-subtle/80 rounded px-1 -mx-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[12.5px] text-ink truncate">
                            {h.entities?.company_name ?? h.email.sender_domain}
                          </div>
                          <div className="text-[11px] text-ink-faint truncate">{fmt(h.created_at)}</div>
                        </div>
                        <span
                          className="font-mono text-[13px] font-bold tabular-nums px-2 py-0.5 rounded bg-paper-subtle border border-paper-line shrink-0"
                          style={{ color: typeof sc === "number" ? colorFor(sc) : "rgb(var(--ink-faint))" }}
                        >
                          {typeof sc === "number" ? sc : "—"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            )}
          </>
        )}

        {phase === "extracted" && email && (
          <Card title="Review before investigating" subtitle="Verify what will be sent to your backend">
            <dl className="mb-2.5 text-[12px] space-y-1 bg-paper-subtle border border-paper-line/70 rounded-lg p-2.5">
              <div className="[overflow-wrap:anywhere]">
                <b className="text-ink-faint">From:</b> {email.sender_name} &lt;{email.sender_email}&gt;
              </div>
              <div className="[overflow-wrap:anywhere]">
                <b className="text-ink-faint">Subject:</b> {email.subject || <span className="text-ink-faint">(no subject)</span>}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5 text-[11.5px] text-ink-soft">
                <span>
                  <b>Body:</b> <span className="tabular-nums">{email.body.length}</span> chars
                </span>
                <span>
                  <b>Links:</b> <span className="tabular-nums">{email.links.length}</span>
                </span>
                <span>
                  <b>Attachments:</b> <span className="tabular-nums">{email.attachments.length}</span>
                </span>
              </div>
              <div className="text-[11.5px]">
                <b className="text-ink-faint">Auth headers:</b>{" "}
                {Object.keys(email.auth_headers).length ? (
                  <Pill tone="green">included</Pill>
                ) : (
                  <Pill tone="missing">not included</Pill>
                )}
              </div>
            </dl>

            <pre className="max-h-32 overflow-auto bg-paper-subtle border border-paper-line rounded-lg p-2.5 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[11px] text-ink-soft mb-3">
              {email.body.slice(0, 600)}
              {email.body.length > 600 ? "…" : ""}
            </pre>

            <p className="text-[11px] text-ink-faint mb-3 leading-snug">
              Sent to your configured backend (your recipient address is stripped). Held in backend memory only during this session.
            </p>

            {!Object.keys(email.auth_headers).length && msgId && (
              <button
                onClick={enableHeaders}
                disabled={busy}
                className="w-full mb-2 rounded-lg border border-signal text-signal py-1.5 px-3 text-[12px] font-medium hover:bg-signal/10 disabled:opacity-60"
              >
                Include SPF/DKIM/DMARC results (optional Gmail access)
              </button>
            )}

            <button
              disabled={busy}
              onClick={investigate}
              className="w-full rounded-lg bg-signal text-white py-2.5 px-3 font-semibold text-[13px] disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95"
            >
              {busy ? <Loader2 className="motion-safe:animate-spin" size={15} /> : <ShieldCheck size={15} />}
              {busy ? "Starting investigation…" : "Investigate Company"}
            </button>
          </Card>
        )}

        {phase === "running" && (
          <>
            <Card
              title="Investigating company…"
              subtitle={`${doneSteps} of ${stepKeys.length} checks completed`}
              right={<span className="font-mono text-[11.5px] font-semibold tabular-nums text-signal">{progressPct}%</span>}
            >
              <div className="h-2 w-full rounded-full bg-paper-subtle border border-paper-line/70 overflow-hidden mb-3">
                <div
                  className="h-full rounded-full bg-signal motion-safe:transition-all motion-safe:duration-300"
                  style={{ width: `${Math.max(6, progressPct)}%` }}
                />
              </div>

              <ul className="space-y-1.5">
                {stepKeys.map((k) => {
                  const last = [...(report?.progress ?? [])].reverse().find((p) => p.module === k);
                  const st = last?.status ?? "pending";
                  return (
                    <li
                      key={k}
                      className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[12px] ${
                        st === "running" ? "bg-signal/10 border border-signal/30" : ""
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {st === "running" ? (
                          <Loader2 size={14} className="motion-safe:animate-spin text-signal shrink-0" />
                        ) : (
                          <span
                            className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold shrink-0 ${
                              st === "ok"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : st === "error"
                                  ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                                  : "text-ink-faint"
                            }`}
                          >
                            {st === "ok" ? "✓" : st === "error" ? "!" : st === "pending" ? "·" : "–"}
                          </span>
                        )}
                        <span className={`truncate ${st === "pending" ? "text-ink-faint" : "text-ink font-medium"}`}>{LABEL[k]}</span>
                      </span>
                      {last && st !== "ok" && st !== "running" && st !== "pending" && (
                        <Pill tone={st === "error" ? "red" : st === "not_configured" ? "amber" : "slate"}>
                          {st.replace(/_/g, " ")}
                        </Pill>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
            <ReportSkeleton />
          </>
        )}

        {phase === "done" && report && (
          <>
            <nav
              className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2.5 mb-1 sticky top-[52px] z-10 bg-paper pt-1"
              role="tablist"
              aria-label="Investigation sections"
            >
              {TABS.map((t, idx) => (
                <button
                  key={t}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  role="tab"
                  id={`tab-${t}`}
                  aria-selected={tab === t}
                  aria-controls={`panel-${t}`}
                  tabIndex={tab === t ? 0 : -1}
                  onKeyDown={(e) => onTabKeyDown(e, idx)}
                  onClick={() => setTab(t)}
                  className={`px-2.5 py-1 rounded-full text-[12px] font-medium whitespace-nowrap border shrink-0 motion-safe:transition-colors ${
                    tab === t
                      ? "bg-signal text-white border-signal shadow-sm"
                      : "bg-paper-card border-paper-line text-ink-soft hover:text-ink"
                  }`}
                >
                  {t}
                </button>
              ))}
            </nav>

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              {tab === "Overview" && <Overview r={report} />}
              {tab === "Risk" && <RiskPanel r={report} />}
              {tab === "Company" && <CompanyPanel r={report} />}
              {tab === "Email" && <EmailPanel r={report} />}
              {tab === "HR" && <HrPanel r={report} />}
              {tab === "Reputation" && <ReputationPanel r={report} />}
              {tab === "Sources" && <SourcesPanel r={report} />}
            </div>

            <button
              onClick={() => run(() => api.downloadPdf(report))}
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white py-2.5 px-3 font-medium text-[12.5px] inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 mt-1"
            >
              <FileDown size={15} />
              Download PDF report
            </button>
          </>
        )}
      </main>
    </div>
  );
}
