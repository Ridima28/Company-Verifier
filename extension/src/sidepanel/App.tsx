import { AlertTriangle, FileDown, Loader2, Search, Settings, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as api from "./api";
import { CompanyPanel, EmailPanel, HrPanel, Overview, RedditPanel, ReputationPanel, RiskPanel, SourcesPanel } from "./panels";
import type { Config, ExtractedEmail, Report } from "./types";
import { Card, Notice, Pill, colorFor, fmt } from "./ui";

type Phase = "start" | "extracted" | "running" | "done";
const TABS = ["Overview", "Risk", "Company", "Email", "HR", "Reddit", "Reputation", "Sources"] as const;
const LABEL: Record<string, string> = { extraction: "Extract entities", official_domain: "Resolve official domain", email_checks: "Email authenticity", domain_intel: "Domain intelligence", threat_intel: "Threat intelligence", registry: "Company registries", reddit: "Reddit search", reputation: "Online reputation", recruitment: "HR verification", profile: "Company profile", ai_summary: "Summary" };

export default function App() {
  const [phase, setPhase] = useState<Phase>("start");
  const [email, setEmail] = useState<ExtractedEmail | null>(null);
  const [msgId, setMsgId] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [cfg, setCfg] = useState<Config>({ backendUrl: "", token: "" });
  const [providers, setProviders] = useState<{ name: string; configured: boolean; receives: string }[]>([]);
  const [history, setHistory] = useState<Report[]>([]);
  const poll = useRef<number>();

  useEffect(() => { api.getConfig().then((c) => { setCfg(c); if (!c.token) setShowSettings(true); }); api.getHistory().then(setHistory); return () => clearInterval(poll.current); }, []);
  useEffect(() => { if (showSettings && cfg.token) api.getProviders().then(setProviders).catch(() => setProviders([])); }, [showSettings]);

  const run = async (fn: () => Promise<void>) => { setErr(null); setBusy(true); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const read = () => run(async () => {
    const r = await api.readEmail();
    if (!r.ok || !r.email) throw new Error(r.error ?? "Could not read email");
    setEmail(r.email); setMsgId(r.messageId ?? null); setPhase("extracted");
  });

  const enableHeaders = () => run(async () => {
    if (!msgId || !email) throw new Error("No message id found for this email.");
    if (!(await chrome.permissions.request({ permissions: ["identity"] }))) throw new Error("Permission declined.");
    const r = await api.authHeaders(msgId);
    if (!r.ok) throw new Error(r.error);
    setEmail({ ...email, auth_headers: r.headers ?? {} });
  });

  const investigate = () => run(async () => {
    if (!email) return;
    const id = await api.startInvestigation(email);
    setPhase("running"); setTab("Overview");
    poll.current = window.setInterval(async () => {
      try {
        const rep = await api.getReport(id);
        setReport(rep);
        if (rep.status !== "running") {
          clearInterval(poll.current);
          if (rep.status === "done") { setPhase("done"); await api.saveHistory(rep); setHistory(await api.getHistory()); setEmail(null); } // raw email dropped from memory
          else { setErr(rep.error ?? "Investigation failed"); setPhase("start"); }
        }
      } catch (e) { clearInterval(poll.current); setErr((e as Error).message); setPhase("start"); }
    }, 1200);
  });

  const reset = () => { clearInterval(poll.current); setPhase("start"); setEmail(null); setReport(null); setErr(null); };

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between px-3 py-2.5 bg-ink text-white sticky top-0 z-10">
        <div className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} />Company Verifier</div>
        <div className="flex items-center gap-1">
          {phase !== "start" && <button onClick={reset} className="px-2 py-1 rounded hover:bg-white/10">New</button>}
          <button aria-label="Settings" onClick={() => setShowSettings((s) => !s)} className="p-1.5 rounded hover:bg-white/10"><Settings size={16} /></button>
        </div>
      </header>

      <main className="p-3">
        {err && <Notice><AlertTriangle size={13} className="inline mr-1" />{err}</Notice>}

        {showSettings && (
          <Card title="Settings">
            <label className="block mb-2">Backend URL<input className="w-full mt-1 rounded border border-paper-line px-2 py-1" value={cfg.backendUrl} onChange={(e) => setCfg({ ...cfg, backendUrl: e.target.value })} /></label>
            <label className="block mb-2">API token<input type="password" className="w-full mt-1 rounded border border-paper-line px-2 py-1" value={cfg.token} onChange={(e) => setCfg({ ...cfg, token: e.target.value })} /></label>
            <button className="rounded bg-signal text-white px-3 py-1.5" onClick={async () => { await api.saveConfig(cfg); setShowSettings(false); }}>Save settings</button>
            <h4 className="font-semibold mt-3 mb-1">Third-party services that may receive data</h4>
            <ul className="space-y-1">{providers.map((p) => <li key={p.name}><b>{p.name}</b> <Pill tone={p.configured ? "green" : "slate"}>{p.configured ? "enabled" : "not configured"}</Pill><div className="text-ink-soft">{p.receives}</div></li>)}</ul>
            <button className="mt-3 inline-flex items-center gap-1 text-red-800" onClick={async () => { await api.clearHistory(); setHistory([]); }}><Trash2 size={13} />Delete investigation history</button>
          </Card>
        )}

        {phase === "start" && (
          <>
            <Card title="Check the email you have open">
              <p className="mb-2">Open one email in Gmail, then read it. Only that message is read; nothing is collected in the background.</p>
              <ul className="list-disc pl-4 mb-3 text-ink-soft"><li>Sender, subject, body text, link URLs and attachment names are read from the open email.</li><li>You review what will be sent before anything leaves your browser.</li><li>Emails and phone numbers are redacted before any text reaches an AI provider.</li></ul>
              <button disabled={busy} onClick={read} className="w-full rounded bg-signal text-white py-2 font-medium disabled:opacity-60 inline-flex justify-center items-center gap-2">{busy ? <Loader2 className="animate-spin" size={15} /> : <Search size={15} />}Read this email</button>
            </Card>
            {history.length > 0 && <Card title="Recent investigations">{history.map((h) => <button key={h.id} onClick={() => { setReport(h); setPhase("done"); }} className="w-full text-left py-1.5 border-b border-paper-line last:border-0 flex justify-between"><span>{h.entities?.company_name ?? h.email.sender_domain}<span className="text-ink-faint"> · {fmt(h.created_at)}</span></span><b style={{ color: colorFor(h.score.value ?? 0) }}>{h.score.value}</b></button>)}</Card>}
          </>
        )}

        {phase === "extracted" && email && (
          <Card title="Review before investigating">
            <dl className="mb-2">
              <div className="py-0.5"><b>From:</b> {email.sender_name} &lt;{email.sender_email}&gt;</div>
              <div className="py-0.5"><b>Subject:</b> {email.subject}</div>
              <div className="py-0.5"><b>Body:</b> {email.body.length} characters · <b>Links:</b> {email.links.length} · <b>Attachments:</b> {email.attachments.length}</div>
              <div className="py-0.5"><b>Auth headers:</b> {Object.keys(email.auth_headers).length ? "included" : "not included"}</div>
            </dl>
            <pre className="max-h-32 overflow-auto bg-paper rounded p-2 whitespace-pre-wrap text-[11px] mb-3">{email.body.slice(0, 600)}{email.body.length > 600 ? "…" : ""}</pre>
            <p className="text-[11px] text-ink-faint mb-2">This is sent to your own backend (the recipient address is dropped). The backend does not store it permanently.</p>
            {!Object.keys(email.auth_headers).length && msgId && <button onClick={enableHeaders} className="w-full mb-2 rounded border border-signal text-signal py-1.5">Include SPF/DKIM/DMARC results (optional Gmail access)</button>}
            <button disabled={busy} onClick={investigate} className="w-full rounded bg-signal text-white py-2 font-medium disabled:opacity-60">Investigate Company</button>
          </Card>
        )}

        {phase === "running" && (
          <Card title="Investigating…">
            <ul className="space-y-1.5">
              {Object.keys(LABEL).map((k) => {
                const last = [...(report?.progress ?? [])].reverse().find((p) => p.module === k);
                const st = last?.status ?? "pending";
                return <li key={k} className="flex items-center gap-2">{st === "running" ? <Loader2 size={14} className="animate-spin text-signal" /> : <span className={`inline-block w-3.5 text-center ${st === "ok" ? "text-emerald-700" : st === "error" ? "text-red-700" : "text-ink-faint"}`}>{st === "ok" ? "✓" : st === "error" ? "!" : st === "pending" ? "·" : "–"}</span>}<span className={st === "pending" ? "text-ink-faint" : ""}>{LABEL[k]}</span>{last && st !== "ok" && st !== "running" && st !== "pending" && <span className="text-ink-faint text-[11px]">{st.replace("_", " ")}</span>}</li>;
              })}
            </ul>
          </Card>
        )}

        {phase === "done" && report && (
          <>
            <nav className="flex gap-1 overflow-x-auto pb-2 mb-1" role="tablist">
              {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-2.5 py-1 rounded-full whitespace-nowrap border ${tab === t ? "bg-ink text-white border-ink" : "bg-paper-card border-paper-line text-ink-soft"}`}>{t}</button>)}
            </nav>
            {tab === "Overview" && <Overview r={report} />}
            {tab === "Risk" && <RiskPanel r={report} />}
            {tab === "Company" && <CompanyPanel r={report} />}
            {tab === "Email" && <EmailPanel r={report} />}
            {tab === "HR" && <HrPanel r={report} />}
            {tab === "Reddit" && <RedditPanel r={report} />}
            {tab === "Reputation" && <ReputationPanel r={report} />}
            {tab === "Sources" && <SourcesPanel r={report} />}
            <button onClick={() => run(() => api.downloadPdf(report))} disabled={busy} className="w-full rounded bg-ink text-white py-2 inline-flex items-center justify-center gap-2"><FileDown size={15} />Download PDF report</button>
          </>
        )}
      </main>
    </div>
  );
}
