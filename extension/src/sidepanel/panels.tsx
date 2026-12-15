import { Card, ConfBadge, Cite, Ext, Gauge, KV, Notice, Pill, colorFor, fmt } from "./ui";
import type { Field, Indicator, Report } from "./types";

const val = (f?: Field) => (f?.value == null || f.value === "" ? null : Array.isArray(f.value) ? f.value.join("; ") : String(f.value));
const statusTone = (s: string) => (s === "verified" ? "green" : s === "claimed" ? "amber" : "slate");

function IndicatorRow({ i, r }: { i: Indicator; r: Report }) {
  const tone = i.direction === "positive" ? "text-emerald-800" : i.direction === "risk" && i.points > 0 ? "text-red-800" : "text-ink-soft";
  return (
    <li className="py-2 border-b border-paper-line last:border-0">
      <div className="flex items-start justify-between gap-2">
        <span className={`font-medium ${tone}`}>{i.title}<Cite ids={i.source_ids} sources={r.sources} /></span>
        <span className="flex items-center gap-1.5 shrink-0"><ConfBadge c={i.confidence} /><span className="font-mono text-[11px] w-10 text-right">{i.points > 0 ? "+" : ""}{i.points}</span></span>
      </div>
      {i.detail && <p className="text-ink-soft mt-0.5">{i.detail}</p>}
      {i.why && <p className="text-ink-faint mt-0.5">Why it matters: {i.why}</p>}
    </li>
  );
}

export function Overview({ r }: { r: Report }) {
  const f = r.profile.fields ?? {};
  const s = r.score;
  const risks = r.indicators.filter((i) => i.direction === "risk" && i.points > 0).sort((a, b) => b.points - a.points);
  const pos = r.indicators.filter((i) => i.direction === "positive" && i.points < 0);
  return (
    <>
      <Card>
        <div className="flex flex-col items-center">
          <Gauge value={s.value ?? 0} />
          <div className="text-lg font-semibold -mt-1" style={{ color: colorFor(s.value ?? 0) }}>{s.category}</div>
          <div className="text-ink-soft text-center">{s.meaning}</div>
          <div className="mt-2"><Pill tone={s.confidence?.level === "High" ? "green" : s.confidence?.level === "Medium" ? "amber" : "slate"}>Evidence confidence: {s.confidence?.level}</Pill></div>
        </div>
        <p className="mt-3">{r.summary.narrative}</p>
        <p className="mt-2 text-[11px] text-ink-faint">{r.disclaimer}</p>
      </Card>
      <Card title="Company">
        <dl>
          <KV k="Company" v={r.entities?.company_name} />
          <KV k="Official website" v={r.official_domain.domain ? <Ext href={`https://${r.official_domain.domain}`}>{r.official_domain.domain}</Ext> : null} cite={r.official_domain.basis ? <span className="ml-1 text-[11px] text-ink-faint">({r.official_domain.basis.replace(/_/g, " ")})</span> : null} />
          <KV k="Country" v={val(f.country) ?? r.entities?.country} />
          <KV k="Industry" v={val(f.industry)} />
          <KV k="Founded" v={val(f.founded_year)} cite={<Cite ids={f.founded_year?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Registered" v={val(f.incorporation_date)} cite={<Cite ids={f.incorporation_date?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Employees (est.)" v={val(f.employee_estimate)} cite={<Cite ids={f.employee_estimate?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Email sender" v={`${r.email.sender_name} <${r.email.sender_email}>`} />
          <KV k="Investigated" v={fmt(r.created_at)} />
        </dl>
        <p className="text-[11px] text-ink-faint mt-1">Logo is not shown: no verified logo source is integrated.</p>
      </Card>
      <Card title="Suspicious indicators"><ul>{risks.length ? risks.slice(0, 6).map((i) => <IndicatorRow key={i.key + i.title} i={i} r={r} />) : <li className="text-ink-soft">None detected.</li>}</ul></Card>
      <Card title="Positive credibility indicators"><ul>{pos.length ? pos.map((i) => <IndicatorRow key={i.key} i={i} r={r} />) : <li className="text-ink-soft">None established.</li>}</ul></Card>
    </>
  );
}

export function RiskPanel({ r }: { r: Report }) {
  const cats = Array.from(new Set(r.indicators.map((i) => i.category)));
  const c = r.score.confidence;
  return (
    <>
      <Card title="Confidence in this assessment">
        <p className="mb-2">{c?.level} ({Math.round((c?.value ?? 0) * 100)}%) — based on completeness, evidence quality, source independence and recency.</p>
        {c && Object.entries(c.factors).map(([k, v]) => (
          <div key={k} className="flex items-center gap-2 py-0.5"><span className="w-28 capitalize text-ink-soft">{k.replace("_", " ")}</span><div className="flex-1 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-signal" style={{ width: `${v * 100}%` }} /></div></div>
        ))}
        <p className="text-[11px] text-ink-faint mt-2">Score = base {r.score.base ?? 10} + risk points − credibility points (capped). Points = rule weight × evidence-confidence multiplier. Missing data scores 0. Weights are configurable on the backend.</p>
      </Card>
      {cats.map((cat) => (
        <Card key={cat} title={cat} right={<span className="font-mono text-[11px]">{(r.score.by_category?.[cat] ?? 0) > 0 ? "+" : ""}{r.score.by_category?.[cat] ?? 0}</span>}>
          <ul>{r.indicators.filter((i) => i.category === cat).map((i, n) => <IndicatorRow key={i.key + n} i={i} r={r} />)}</ul>
        </Card>
      ))}
      <Card title="Precautions"><ul className="list-disc pl-4 space-y-1">{(r.summary.precautions ?? []).map((p) => <li key={p}>{p}</li>)}</ul></Card>
    </>
  );
}

export function CompanyPanel({ r }: { r: Report }) {
  const fields = Object.entries(r.profile.fields ?? {});
  const recs = r.modules.registry?.data.records ?? [];
  return (
    <>
      {r.modules.registry && r.modules.registry.status !== "ok" && <Notice>Registry check: {r.modules.registry.note || r.modules.registry.status}</Notice>}
      <Card title="Profile">
        <dl>{fields.map(([k, f]) => (
          <KV key={k} k={k.replace(/_/g, " ")} v={val(f) ?? <span className="text-ink-faint">Unavailable</span>} cite={<>{val(f) && <span className="ml-1"><Pill tone={statusTone(f.status)}>{f.status}</Pill></span>}<Cite ids={f.source_ids} sources={r.sources} /></>} />
        ))}</dl>
        <p className="text-[11px] text-ink-faint mt-2">{r.profile.notes}</p>
      </Card>
      <Card title="Official registry records">
        {recs.length === 0 ? <p className="text-ink-soft">No registry record retrieved.</p> : recs.map((x: any) => (
          <div key={x.number} className="py-2 border-b border-paper-line last:border-0">
            <div className="font-medium">{x.name} <Pill tone={x.match_score >= 0.85 ? "green" : "amber"}>{Math.round(x.match_score * 100)}% name match</Pill></div>
            <div className="text-ink-soft">{x.provider} · #{x.number} · {x.status} · inc. {x.incorporated ?? "—"}</div>
            <div className="text-ink-soft">{x.address}</div>
            {x.officers?.length > 0 && <div className="text-ink-soft">Officers: {x.officers.join("; ")}</div>}
            {x.url && <Ext href={x.url}>Open registry</Ext>}
          </div>
        ))}
      </Card>
      {(r.modules.domain_intel?.data.domains ?? []).map((d: any) => (
        <Card key={d.domain} title={`Domain · ${d.domain} (${d.role})`}>
          <dl>
            <KV k="Registered" v={d.rdap?.registered ? `${fmt(d.rdap.registered)} (${Math.floor((d.rdap.age_days ?? 0) / 30)} months ago)` : null} />
            <KV k="Registrar" v={d.rdap?.registrar} />
            <KV k="MX / SPF / DMARC" v={d.dns?.error ? "lookup failed" : `${d.dns?.mx?.length ?? 0} MX · SPF ${d.dns?.spf_record ? "yes" : "no"} · DMARC ${d.dns?.dmarc_record ? "yes" : "no"}`} />
            <KV k="Website" v={d.website?.reachable ? `HTTP ${d.website.status}, TLS ${d.website.tls_ok ? "valid" : "unknown"}` : `unreachable (${d.website?.reason ?? "n/a"})`} />
            <KV k="First certificate" v={d.certificates?.first_seen} />
          </dl>
        </Card>
      ))}
    </>
  );
}

export function EmailPanel({ r }: { r: Report }) {
  const d = r.modules.email_checks?.data ?? {};
  const auth = d.auth ?? {};
  const chip = (k: string) => <Pill tone={auth[k] === "pass" ? "green" : auth[k] ? "red" : "slate"}>{k.toUpperCase()}: {auth[k] ?? "n/a"}</Pill>;
  const links = d.links ?? [];
  return (
    <>
      <Card title="Sender vs official domain">
        <dl>
          <KV k="Sender domain" v={d.sender_domain} cite={d.free_provider ? <span className="ml-1"><Pill tone="amber">free provider</Pill></span> : null} />
          <KV k="Official domain" v={d.official_domain} cite={d.official_basis ? <span className="ml-1 text-[11px] text-ink-faint">({d.official_basis.replace(/_/g, " ")})</span> : null} />
          {d.lookalike && <KV k="Lookalike" v={<Pill tone="red">{d.lookalike.kind.replace(/_/g, " ")}</Pill>} />}
        </dl>
      </Card>
      <Card title="Authentication"><div className="flex gap-1.5 flex-wrap">{chip("spf")}{chip("dkim")}{chip("dmarc")}</div>{!auth.available && <p className="text-ink-soft mt-2">Headers not available. Enable header access on the Investigate screen to include SPF/DKIM/DMARC.</p>}{auth.reply_to_mismatch && <p className="mt-2 text-red-800">Reply-To domain differs from sender: {auth.reply_to_domain}</p>}</Card>
      <Card title="Suspicious wording">
        {Object.keys(d.text_flags ?? {}).length === 0 ? <p className="text-ink-soft">No known scam phrases matched.</p> : Object.entries(d.text_flags).map(([k, q]: any) => <div key={k} className="py-1"><b>{k.replace(/_/g, " ")}</b><div className="text-ink-soft">“{q[0]}”</div></div>)}
      </Card>
      <Card title={`Links (${links.length}) — analysed statically, never opened`}>
        {links.length === 0 ? <p className="text-ink-soft">No links.</p> : links.map((l: any) => (
          <div key={l.url} className="py-1 border-b border-paper-line last:border-0"><span className="font-mono text-[11px] break-all">{l.host}</span> {l.flags.map((f: string) => <Pill key={f} tone="red">{f.replace(/_/g, " ")}</Pill>)}</div>
        ))}
      </Card>
      <Card title="Attachments (metadata only)">{(d.attachments ?? []).length ? d.attachments.map((a: any) => <div key={a.name}>{a.name}</div>) : <p className="text-ink-soft">None.</p>}</Card>
    </>
  );
}

export function HrPanel({ r }: { r: Report }) {
  const m = r.modules.recruitment;
  if (!m || m.status === "skipped") return <Notice tone="slate">This email does not look like a recruitment message, so HR verification was skipped.</Notice>;
  const d = m.data;
  return (
    <>
      {m.status !== "ok" && <Notice>{m.note}</Notice>}
      <Card title="Recruitment claims">
        <dl><KV k="Role" v={d.job_title} /><KV k="Recruiter" v={d.recruiter} /><KV k="Salary claim" v={d.salary_claim} />
          <KV k="Official posting" v={d.job_posting ? <Ext href={d.job_posting.url}>{d.job_posting.title}</Ext> : "Not found via search"} />
          <KV k="Recruiter profile" v={d.recruiter_profile ? <Ext href={d.recruiter_profile.url}>{d.recruiter_profile.title}</Ext> : "Not found via search"} /></dl>
      </Card>
      <Card title="Process red flags">{(d.red_flags ?? []).length ? <div className="flex gap-1 flex-wrap">{d.red_flags.map((f: string) => <Pill key={f} tone="red">{f.replace(/_/g, " ")}</Pill>)}</div> : <p className="text-ink-soft">No red-flag phrases found.</p>}</Card>
      <Card title="Findings"><ul>{m.indicators.map((i, n) => <IndicatorRow key={n} i={i} r={r} />)}</ul></Card>
    </>
  );
}

export function RedditPanel({ r }: { r: Report }) {
  const m = r.modules.reddit;
  const posts = m?.data.posts ?? [];
  return (
    <>
      <Notice tone="blue">Reddit posts are user-generated reports, not verified evidence. A lack of posts does not prove a company is legitimate.</Notice>
      {m && m.status !== "ok" && <Notice>{m.note || m.status}</Notice>}
      {posts.map((p: any) => (
        <Card key={p.id}>
          <Ext href={p.url}>{p.title}</Ext>
          <div className="text-ink-soft mt-0.5">r/{p.subreddit} · {p.created} · {p.num_comments} comments</div>
          <p className="mt-1">{p.summary}</p>
          <div className="flex gap-1 mt-1.5 flex-wrap">
            <Pill tone={p.evidence === "credible_evidence" ? "amber" : "slate"}>{p.evidence === "credible_evidence" ? "contains concrete evidence" : "speculation / no evidence"}</Pill>
            {p.similar_reports && <Pill tone="red">others report similar messages</Pill>}
            {p.scam_language && <Pill tone="red">scam language</Pill>}
            <Pill>matched: {p.matched_terms.slice(0, 2).join(", ")}</Pill>
          </div>
        </Card>
      ))}
      {m?.status === "ok" && posts.length === 0 && <Card><p className="text-ink-soft">No matching posts for: {(m.data.queries ?? []).join(" · ")}</p></Card>}
    </>
  );
}

export function ReputationPanel({ r }: { r: Report }) {
  const m = r.modules.reputation;
  const items = m?.data.results ?? [];
  const group = (title: string, f: (x: any) => boolean, note?: string) => {
    const xs = items.filter(f);
    return xs.length ? <Card title={title}>{note && <p className="text-[11px] text-ink-faint mb-1">{note}</p>}{xs.map((x: any) => <div key={x.url} className="py-1.5 border-b border-paper-line last:border-0"><Ext href={x.url}>{x.title}</Ext><div className="text-ink-faint">{x.site}</div><p className="text-ink-soft">{x.snippet}</p></div>)}</Card> : null;
  };
  return (
    <>
      {m && m.status !== "ok" && <Notice>{m.note || m.status}</Notice>}
      <Notice tone="slate">Findings come from search-result snippets. Open each source to confirm context — a warning about impersonators is not a complaint about the company itself.</Notice>
      {group("Scam / fraud mentions", (x) => x.fraud_language)}
      {group("Employee reviews (not evidence of fraud)", (x) => x.employee_review)}
      {group("Other coverage", (x) => !x.fraud_language && !x.employee_review)}
      {m?.status === "ok" && items.length === 0 && <Card><p className="text-ink-soft">Nothing relevant found. This does not prove legitimacy.</p></Card>}
    </>
  );
}

export function SourcesPanel({ r }: { r: Report }) {
  const tone = (x: string) => (x === "official" || x === "high" ? "green" : x === "medium" ? "amber" : "slate") as "green" | "amber" | "slate";
  return (
    <Card title={`Evidence & sources (${r.sources.length})`}>
      {r.sources.map((s) => (
        <div key={s.id} id={s.id} className="py-2 border-b border-paper-line last:border-0">
          <div className="flex items-center gap-2"><span className="font-mono text-[11px] text-ink-soft">{s.id}</span><span className="font-medium">{s.name}</span><Pill tone={tone(s.reliability)}>{s.reliability.replace("_", " ")}</Pill></div>
          {s.url ? <Ext href={s.url}>{s.url}</Ext> : <div className="text-ink-faint">Selected email (local analysis)</div>}
          <div className="text-ink-soft">Supports: {s.supports}</div>
          <div className="text-ink-faint">Published: {s.published ?? "n/a"} · Accessed: {fmt(s.accessed)}</div>
        </div>
      ))}
    </Card>
  );
}
