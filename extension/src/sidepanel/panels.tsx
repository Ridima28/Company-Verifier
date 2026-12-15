import { AlertTriangle, CheckCircle2, Shield, ShieldCheck } from "lucide-react";
import { Card, ConfBadge, Cite, EmptyState, Ext, Gauge, KV, Notice, Pill, colorFor, fmt } from "./ui";
import type { Field, Indicator, ModuleResult, Report } from "./types";

const val = (f?: Field) => (f?.value == null || f.value === "" ? null : Array.isArray(f.value) ? f.value.join("; ") : String(f.value));
const statusTone = (s: string) => (s === "verified" ? "green" : s === "claimed" ? "amber" : "missing");

function ModuleStatusBanner({ m, label }: { m?: ModuleResult; label: string }) {
  if (!m || m.status === "ok") return null;
  if (m.status === "not_configured") {
    return (
      <EmptyState
        kind="not_configured"
        title={`${label} is not configured`}
        detail={m.note || "API credentials are not set on the backend. Missing coverage does not indicate safety."}
      />
    );
  }
  if (m.status === "error") {
    return (
      <EmptyState
        kind="error"
        title={`${label} check failed`}
        detail={m.note || "The provider returned an error. Results from this source are unavailable."}
      />
    );
  }
  return <EmptyState kind="skipped" title={`${label} skipped`} detail={m.note || "Not applicable for this email."} />;
}

function IndicatorRow({ i, r, maxPts = 35 }: { i: Indicator; r: Report; maxPts?: number }) {
  const isPos = i.direction === "positive" && i.points < 0;
  const isRisk = i.direction === "risk" && i.points > 0;
  const tone = isPos ? "text-band-low" : isRisk ? "text-band-high" : "text-ink-soft";
  const barColor = isPos ? "bg-band-low" : isRisk ? "bg-band-high" : "bg-ink-faint/40";
  const pct = i.points !== 0 ? Math.min(100, Math.max(6, (Math.abs(i.points) / maxPts) * 100)) : 0;

  return (
    <li className="py-2.5 border-b border-paper-line/70 last:border-0">
      <div className="flex items-start justify-between gap-2">
        <span className={`font-medium text-[12.5px] leading-snug min-w-0 flex-1 [overflow-wrap:anywhere] ${tone}`}>
          {i.title}
          <Cite ids={i.source_ids} sources={r.sources} />
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <ConfBadge c={i.confidence} />
          <span
            className={`font-mono text-[11px] font-semibold tabular-nums min-w-[2.5rem] text-right ${
              isRisk ? "text-band-high" : isPos ? "text-band-low" : "text-ink-faint"
            }`}
          >
            {i.points > 0 ? `+${i.points}` : i.points}
          </span>
        </span>
      </div>
      {i.points !== 0 && (
        <div className="mt-1.5 h-1.5 w-full rounded-full bg-paper-subtle overflow-hidden" aria-hidden="true">
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      {i.detail && <p className="text-[12px] text-ink-soft mt-1 [overflow-wrap:anywhere]">{i.detail}</p>}
      {i.why && <p className="text-[11px] text-ink-faint mt-0.5 [overflow-wrap:anywhere]">Why it matters: {i.why}</p>}
    </li>
  );
}

export function Overview({ r }: { r: Report }) {
  const f = r.profile.fields ?? {};
  const s = r.score;
  const hasScore = typeof s.value === "number";
  const scoreVal = s.value ?? 0;
  const risks = r.indicators.filter((i) => i.direction === "risk" && i.points > 0).sort((a, b) => b.points - a.points);
  const pos = r.indicators.filter((i) => i.direction === "positive" && i.points < 0).sort((a, b) => a.points - b.points);
  const maxPts = Math.max(30, ...r.indicators.map((i) => Math.abs(i.points)));
  const incompleteModules = Object.values(r.modules).filter((m) => m.status === "not_configured" || m.status === "error");
  const oneLineReason = r.summary.main_reasons?.[0] || s.meaning || "Automated verification summary.";
  const confLevel = s.confidence?.level ?? "Low";
  const confPct = s.confidence?.value != null ? `${Math.round(s.confidence.value * 100)}%` : "—";

  return (
    <>
      <section className="rounded-xl border border-paper-line bg-paper-card mb-3 shadow-sm overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{ backgroundColor: hasScore ? colorFor(scoreVal) : "rgb(var(--ink-faint))" }}
        />
        <div className="p-3.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Verdict Assessment</span>
            <Pill tone={confLevel === "High" ? "green" : confLevel === "Medium" ? "amber" : "missing"}>
              Confidence: {confLevel} ({confPct})
            </Pill>
          </div>

          <div className="flex flex-col items-center pt-1">
            <Gauge value={s.value} size={215} />
            <div
              className="text-[18px] font-bold tracking-tight -mt-1 text-center"
              style={{ color: hasScore ? colorFor(scoreVal) : "rgb(var(--ink-faint))" }}
            >
              {hasScore ? s.category ?? "Assessed" : "Score unavailable"}
            </div>
            <p className="text-[12.5px] text-ink-soft text-center mt-1 leading-snug max-w-[30ch] [overflow-wrap:anywhere]">
              {oneLineReason}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-paper-line/70">
            <div className="rounded-lg bg-paper-subtle border border-paper-line/70 px-2 py-1.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-ink-faint">Risk flags</div>
              <div className={`text-[14px] font-bold tabular-nums ${risks.length > 0 ? "text-band-high" : "text-ink"}`}>
                {risks.length}
              </div>
            </div>
            <div className="rounded-lg bg-paper-subtle border border-paper-line/70 px-2 py-1.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-ink-faint">Credibility</div>
              <div className={`text-[14px] font-bold tabular-nums ${pos.length > 0 ? "text-band-low" : "text-ink-soft"}`}>
                {pos.length}
              </div>
            </div>
            <div className="rounded-lg bg-paper-subtle border border-paper-line/70 px-2 py-1.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-ink-faint">Sources</div>
              <div className="text-[14px] font-bold tabular-nums text-ink">{r.sources.length}</div>
            </div>
          </div>

          {incompleteModules.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-2.5 py-2 flex items-start gap-2 text-[11.5px] text-amber-900 dark:text-amber-200">
              <AlertTriangle size={13} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                {incompleteModules.length} check{incompleteModules.length > 1 ? "s" : ""} unavailable (
                {incompleteModules.map((m) => m.name.replace(/_/g, " ")).join(", ")}). Missing checks do not lower risk.
              </span>
            </div>
          )}
        </div>
      </section>

      {(r.summary.narrative || (r.summary.main_reasons?.length ?? 0) > 0) && (
        <Card title="Analyst Brief" subtitle={r.summary.generated_by ? `Generated by ${r.summary.generated_by}` : undefined}>
          {r.summary.narrative && <p className="text-[12.5px] text-ink leading-relaxed [overflow-wrap:anywhere]">{r.summary.narrative}</p>}
          {(r.summary.main_reasons?.length ?? 0) > 1 && (
            <ul className="mt-2 space-y-1 text-[12px] text-ink-soft list-disc pl-4">
              {r.summary.main_reasons!.slice(0, 4).map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
          <p className="mt-2.5 pt-2 border-t border-paper-line/70 text-[11px] text-ink-faint leading-snug">{r.disclaimer}</p>
        </Card>
      )}

      <Card title="Entity Snapshot">
        <dl>
          <KV k="Company" v={r.entities?.company_name} />
          <KV
            k="Website"
            v={
              r.official_domain.domain ? (
                <Ext href={`https://${r.official_domain.domain}`}>{r.official_domain.domain}</Ext>
              ) : (
                <span className="text-ink-faint">Unresolved</span>
              )
            }
            cite={
              r.official_domain.basis ? (
                <span className="ml-1 text-[10.5px] text-ink-faint">({r.official_domain.basis.replace(/_/g, " ")})</span>
              ) : null
            }
          />
          <KV k="Country" v={val(f.country) ?? r.entities?.country} />
          <KV k="Industry" v={val(f.industry)} />
          <KV k="Founded" v={val(f.founded_year)} cite={<Cite ids={f.founded_year?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Registered" v={val(f.incorporation_date)} cite={<Cite ids={f.incorporation_date?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Employees" v={val(f.employee_estimate)} cite={<Cite ids={f.employee_estimate?.source_ids ?? []} sources={r.sources} />} />
          <KV k="Sender" v={`${r.email.sender_name ? `${r.email.sender_name} ` : ""}<${r.email.sender_email}>`} />
          <KV k="Checked" v={fmt(r.created_at)} />
        </dl>
      </Card>

      <Card
        title="Suspicious indicators"
        right={<Pill tone={risks.length ? "red" : "slate"}>{risks.length} found</Pill>}
      >
        {risks.length ? (
          <ul>
            {risks.slice(0, 6).map((i) => (
              <IndicatorRow key={i.key + i.title} i={i} r={r} maxPts={maxPts} />
            ))}
          </ul>
        ) : (
          <EmptyState
            kind="empty"
            title="No scored risk indicators triggered"
            detail={
              incompleteModules.length > 0
                ? "Note: some verification modules were not configured or failed, so risks covered by those sources could not be evaluated."
                : "No automated risk rules matched in the available evidence."
            }
          />
        )}
      </Card>

      <Card
        title="Positive credibility signals"
        right={<Pill tone={pos.length ? "green" : "missing"}>{pos.length} verified</Pill>}
      >
        {pos.length ? (
          <ul>
            {pos.map((i) => (
              <IndicatorRow key={i.key + i.title} i={i} r={r} maxPts={maxPts} />
            ))}
          </ul>
        ) : (
          <EmptyState
            kind="empty"
            title="No positive credibility signals established"
            detail="Missing or unavailable registry, domain, or web records score 0 points and do not confirm legitimacy."
          />
        )}
      </Card>
    </>
  );
}

export function RiskPanel({ r }: { r: Report }) {
  const cats = Array.from(new Set(r.indicators.map((i) => i.category)));
  const c = r.score.confidence;
  const scored = [...r.indicators].filter((i) => i.points !== 0).sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const maxAbs = Math.max(25, ...scored.map((i) => Math.abs(i.points)));
  const totalRiskPts = scored.filter((i) => i.points > 0).reduce((acc, i) => acc + i.points, 0);
  const totalPosPts = scored.filter((i) => i.points < 0).reduce((acc, i) => acc + i.points, 0);

  return (
    <>
      <Card title="Risk factor contributions" subtitle="How each rule moved the score from the baseline">
        <div className="grid grid-cols-3 gap-1.5 mb-3 text-center">
          <div className="rounded-lg border border-paper-line bg-paper-subtle px-2 py-1.5">
            <div className="text-[10px] uppercase text-ink-faint">Base</div>
            <div className="font-mono text-[13px] font-semibold tabular-nums text-ink">{r.score.base ?? 10}</div>
          </div>
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/25 px-2 py-1.5">
            <div className="text-[10px] uppercase text-band-high">Risk added</div>
            <div className="font-mono text-[13px] font-semibold tabular-nums text-band-high">+{Math.round(totalRiskPts * 10) / 10}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-2 py-1.5">
            <div className="text-[10px] uppercase text-band-low">Credibility</div>
            <div className="font-mono text-[13px] font-semibold tabular-nums text-band-low">{Math.round(totalPosPts * 10) / 10}</div>
          </div>
        </div>

        {scored.length === 0 ? (
          <EmptyState
            kind="empty"
            title="No scored factors"
            detail="No verified risk or credibility indicators carried non-zero points. The score remains near baseline."
          />
        ) : (
          <div className="space-y-2.5">
            {scored.map((i, idx) => {
              const isRisk = i.points > 0;
              const widthPct = Math.min(100, Math.max(8, (Math.abs(i.points) / maxAbs) * 100));
              return (
                <div key={`${i.key}-${idx}`} className="text-[12px]">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-ink font-medium truncate" title={i.title}>
                      {i.title}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                        isRisk ? "text-band-high" : "text-band-low"
                      }`}
                    >
                      {isRisk ? `+${i.points}` : i.points} pts
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-paper-subtle border border-paper-line/50 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isRisk ? "bg-band-high" : "bg-band-low"}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Confidence in this assessment">
        {c ? (
          <>
            <p className="mb-2.5 text-[12px] text-ink-soft">
              <b className="text-ink">{c.level}</b> (<span className="tabular-nums">{Math.round((c.value ?? 0) * 100)}%</span>) — based on completeness, evidence quality, source independence, and recency.
            </p>
            <div className="space-y-1.5">
              {Object.entries(c.factors).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 text-[11.5px]">
                  <span className="w-28 capitalize text-ink-soft shrink-0">{k.replace(/_/g, " ")}</span>
                  <div className="flex-1 h-2 rounded-full bg-paper-subtle border border-paper-line/60 overflow-hidden">
                    <div className="h-full rounded-full bg-signal" style={{ width: `${Math.round(v * 100)}%` }} />
                  </div>
                  <span className="w-9 text-right font-mono text-[11px] tabular-nums text-ink-faint">{Math.round(v * 100)}%</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <EmptyState kind="empty" title="Confidence unavailable" detail="Confidence breakdown was not returned for this report." />
        )}
        <p className="text-[11px] text-ink-faint mt-2.5 pt-2 border-t border-paper-line/70">
          Score = base {r.score.base ?? 10} + risk points − credibility points (capped at {r.score.positive_cap ?? -35}). Missing data scores 0.
        </p>
      </Card>

      {cats.map((cat) => {
        const catScore = r.score.by_category?.[cat] ?? 0;
        return (
          <Card
            key={cat}
            title={cat}
            right={
              <Pill tone={catScore > 0 ? "red" : catScore < 0 ? "green" : "slate"}>
                <span className="font-mono tabular-nums">
                  {catScore > 0 ? `+${catScore}` : catScore} pts
                </span>
              </Pill>
            }
          >
            <ul>
              {r.indicators
                .filter((i) => i.category === cat)
                .map((i, n) => (
                  <IndicatorRow key={i.key + n} i={i} r={r} maxPts={maxAbs} />
                ))}
            </ul>
          </Card>
        );
      })}

      <Card title="Recommended precautions">
        {(r.summary.precautions?.length ?? 0) > 0 ? (
          <ul className="list-disc pl-4 space-y-1.5 text-[12px] text-ink-soft">
            {r.summary.precautions!.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <EmptyState kind="empty" title="No specific precautions listed" detail="Always verify payment or sensitive requests through an independent official channel." />
        )}
      </Card>
    </>
  );
}

export function CompanyPanel({ r }: { r: Report }) {
  const fields = Object.entries(r.profile.fields ?? {});
  const recs = r.modules.registry?.data.records ?? [];
  const domains = r.modules.domain_intel?.data.domains ?? [];

  return (
    <>
      <ModuleStatusBanner m={r.modules.registry} label="Official company registry" />
      <ModuleStatusBanner m={r.modules.domain_intel} label="Domain intelligence" />

      <Card title="Company Profile">
        {fields.length === 0 ? (
          <EmptyState kind="empty" title="No profile fields available" detail="Neither registry records nor cited web snippets provided verified entity facts." />
        ) : (
          <dl>
            {fields.map(([k, f]) => (
              <KV
                key={k}
                k={k.replace(/_/g, " ")}
                v={val(f) ?? <span className="text-ink-faint italic">Unavailable</span>}
                cite={
                  <>
                    {val(f) ? (
                      <span className="ml-1.5">
                        <Pill tone={statusTone(f.status)}>{f.status}</Pill>
                      </span>
                    ) : (
                      <span className="ml-1.5">
                        <Pill tone="missing">unavailable</Pill>
                      </span>
                    )}
                    <Cite ids={f.source_ids} sources={r.sources} />
                  </>
                }
              />
            ))}
          </dl>
        )}
        {r.profile.notes && <p className="text-[11px] text-ink-faint mt-2">{r.profile.notes}</p>}
      </Card>

      <Card title="Official registry records">
        {recs.length === 0 ? (
          <EmptyState
            kind="empty"
            title="No registry record retrieved"
            detail="No matching entry was returned by configured government registries. Unlisted or private regional entities may require manual verification."
          />
        ) : (
          recs.map((x: any) => (
            <div key={x.number || x.name} className="py-2.5 border-b border-paper-line/70 last:border-0 text-[12px]">
              <div className="font-semibold text-ink flex items-center gap-1.5 flex-wrap">
                <span>{x.name}</span>
                <Pill tone={x.match_score >= 0.85 ? "green" : "amber"}>{Math.round(x.match_score * 100)}% match</Pill>
              </div>
              <div className="text-ink-soft mt-0.5">
                {x.provider} · #{x.number} · {x.status} · inc. {x.incorporated ?? "—"}
              </div>
              {x.address && <div className="text-ink-faint mt-0.5 [overflow-wrap:anywhere]">{x.address}</div>}
              {x.officers?.length > 0 && <div className="text-ink-soft mt-0.5">Officers: {x.officers.join("; ")}</div>}
              {x.url && (
                <div className="mt-1">
                  <Ext href={x.url}>Open registry</Ext>
                </div>
              )}
            </div>
          ))
        )}
      </Card>

      {domains.length === 0 ? (
        <Card title="Domain intelligence">
          <EmptyState kind="empty" title="No domain telemetry" detail="No sender or company domain could be inspected." />
        </Card>
      ) : (
        domains.map((d: any) => (
          <Card key={d.domain} title={`Domain · ${d.domain}`} right={<Pill tone="slate">{d.role}</Pill>}>
            <dl>
              <KV
                k="Registered"
                v={
                  d.rdap?.registered ? (
                    `${fmt(d.rdap.registered)} (${Math.floor((d.rdap.age_days ?? 0) / 30)} mo ago)`
                  ) : (
                    <span className="text-ink-faint">RDAP unavailable</span>
                  )
                }
              />
              <KV k="Registrar" v={d.rdap?.registrar} />
              <KV
                k="MX / SPF / DMARC"
                v={
                  d.dns?.error ? (
                    <span className="text-band-mod">DNS lookup failed</span>
                  ) : (
                    `${d.dns?.mx?.length ?? 0} MX · SPF ${d.dns?.spf_record ? "yes" : "no"} · DMARC ${d.dns?.dmarc_record ? "yes" : "no"}`
                  )
                }
              />
              <KV
                k="Website"
                v={
                  d.website?.reachable
                    ? `HTTP ${d.website.status}, TLS ${d.website.tls_ok ? "valid" : "unknown"}`
                    : `unreachable (${d.website?.reason ?? "n/a"})`
                }
              />
              <KV k="First cert" v={d.certificates?.first_seen} />
            </dl>
          </Card>
        ))
      )}
    </>
  );
}

export function EmailPanel({ r }: { r: Report }) {
  const m = r.modules.email_checks;
  const d = m?.data ?? {};
  const auth = d.auth ?? {};
  const chip = (k: string) => {
    const valStr = auth[k];
    const tone = valStr === "pass" ? "green" : valStr ? "red" : "missing";
    return (
      <Pill tone={tone}>
        {k.toUpperCase()}: {valStr ?? "not checked"}
      </Pill>
    );
  };
  const links = d.links ?? [];

  return (
    <>
      <ModuleStatusBanner m={m} label="Email checks" />

      <Card title="Sender vs official domain">
        <dl>
          <KV
            k="Sender domain"
            v={d.sender_domain}
            cite={
              d.free_provider ? (
                <span className="ml-1.5">
                  <Pill tone="amber">free provider</Pill>
                </span>
              ) : null
            }
          />
          <KV
            k="Official domain"
            v={d.official_domain ?? <span className="text-ink-faint">Unresolved</span>}
            cite={
              d.official_basis ? (
                <span className="ml-1 text-[10.5px] text-ink-faint">({d.official_basis.replace(/_/g, " ")})</span>
              ) : null
            }
          />
          {d.lookalike && <KV k="Lookalike" v={<Pill tone="red">{d.lookalike.kind.replace(/_/g, " ")}</Pill>} />}
        </dl>
      </Card>

      <Card title="Email Authentication">
        <div className="flex gap-1.5 flex-wrap">
          {chip("spf")}
          {chip("dkim")}
          {chip("dmarc")}
        </div>
        {!auth.available && (
          <Notice tone="slate">
            <span className="block mt-0.5">
              Authentication headers were not included. Enable optional Gmail header access on the review screen to check SPF/DKIM/DMARC.
            </span>
          </Notice>
        )}
        {auth.reply_to_mismatch && (
          <p className="mt-2 text-[12px] font-medium text-band-high flex items-center gap-1.5">
            <AlertTriangle size={13} className="shrink-0" />
            Reply-To domain differs from sender: {auth.reply_to_domain}
          </p>
        )}
      </Card>

      <Card title="Suspicious wording">
        {Object.keys(d.text_flags ?? {}).length === 0 ? (
          <p className="text-[12px] text-ink-soft flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-ink-faint shrink-0" />
            No known heuristic scam phrases matched.
          </p>
        ) : (
          <div className="space-y-2">
            {Object.entries(d.text_flags).map(([k, q]: any) => (
              <div key={k} className="rounded-lg border border-paper-line bg-paper-subtle p-2 text-[12px]">
                <div className="font-semibold text-band-high capitalize">{k.replace(/_/g, " ")}</div>
                <div className="text-ink-soft mt-0.5 italic [overflow-wrap:anywhere]">“{q[0]}”</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title={`Links (${links.length})`} subtitle="Analysed statically, never fetched">
        {links.length === 0 ? (
          <p className="text-[12px] text-ink-soft">No external links found in email body.</p>
        ) : (
          links.map((l: any) => (
            <div key={l.url} className="py-1.5 border-b border-paper-line/70 last:border-0 flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[11px] text-ink [overflow-wrap:anywhere]">{l.host}</span>
              <div className="flex gap-1 flex-wrap">
                {l.flags.map((f: string) => (
                  <Pill key={f} tone="red">
                    {f.replace(/_/g, " ")}
                  </Pill>
                ))}
              </div>
            </div>
          ))
        )}
      </Card>

      <Card title="Attachments (metadata only)">
        {(d.attachments ?? []).length ? (
          <ul className="space-y-1 text-[12px]">
            {d.attachments.map((a: any) => (
              <li key={a.name} className="font-mono text-[11.5px] text-ink [overflow-wrap:anywhere]">
                {a.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[12px] text-ink-soft">No attachments.</p>
        )}
      </Card>
    </>
  );
}

export function HrPanel({ r }: { r: Report }) {
  const m = r.modules.recruitment;
  if (!m || m.status === "skipped") {
    return (
      <EmptyState
        kind="skipped"
        title="HR verification skipped"
        detail="This message was not classified as a recruitment or job-offer email."
      />
    );
  }
  const d = m.data;
  return (
    <>
      <ModuleStatusBanner m={m} label="Recruitment verification" />
      <Card title="Recruitment claims">
        <dl>
          <KV k="Role" v={d.job_title} />
          <KV k="Recruiter" v={d.recruiter} />
          <KV k="Salary claim" v={d.salary_claim} />
          <KV
            k="Official posting"
            v={d.job_posting ? <Ext href={d.job_posting.url}>{d.job_posting.title}</Ext> : <span className="text-ink-faint">Not found via search</span>}
          />
          <KV
            k="Recruiter profile"
            v={d.recruiter_profile ? <Ext href={d.recruiter_profile.url}>{d.recruiter_profile.title}</Ext> : <span className="text-ink-faint">Not found via search</span>}
          />
        </dl>
      </Card>
      <Card title="Process red flags">
        {(d.red_flags ?? []).length ? (
          <div className="flex gap-1.5 flex-wrap">
            {d.red_flags.map((f: string) => (
              <Pill key={f} tone="red">
                {f.replace(/_/g, " ")}
              </Pill>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-ink-soft">No recruitment red-flag phrases found.</p>
        )}
      </Card>
      <Card title="Findings">
        {m.indicators.length ? (
          <ul>
            {m.indicators.map((i, n) => (
              <IndicatorRow key={n} i={i} r={r} />
            ))}
          </ul>
        ) : (
          <EmptyState kind="empty" title="No HR indicators generated" detail="No specific hiring risks or confirmations were scored." />
        )}
      </Card>
    </>
  );
}

export function ReputationPanel({ r }: { r: Report }) {
  const m = r.modules.reputation;
  const items = m?.data.results ?? [];
  const group = (title: string, f: (x: any) => boolean, note?: string) => {
    const xs = items.filter(f);
    return xs.length ? (
      <Card title={title} subtitle={note}>
        {xs.map((x: any) => (
          <div key={x.url} className="py-2 border-b border-paper-line/70 last:border-0 text-[12px]">
            <Ext href={x.url}>{x.title}</Ext>
            <div className="text-[11px] text-ink-faint mt-0.5">{x.site}</div>
            <p className="text-ink-soft mt-0.5 [overflow-wrap:anywhere]">{x.snippet}</p>
          </div>
        ))}
      </Card>
    ) : null;
  };
  return (
    <>
      <ModuleStatusBanner m={m} label="Online reputation search" />
      <Notice tone="slate">
        Findings come from search snippets. Open each source to verify context — warnings about third-party impersonators differ from complaints about the real company.
      </Notice>
      {group("Scam / fraud mentions", (x) => x.fraud_language)}
      {group("Employee reviews (not evidence of fraud)", (x) => x.employee_review)}
      {group("Other coverage", (x) => !x.fraud_language && !x.employee_review)}
      {m?.status === "ok" && items.length === 0 && (
        <EmptyState
          kind="empty"
          title="No relevant reputation snippets found"
          detail="Search queries returned no notable mentions. This is neutral and does not prove legitimacy."
        />
      )}
    </>
  );
}

export function SourcesPanel({ r }: { r: Report }) {
  const tone = (x: string) => (x === "official" || x === "high" ? "green" : x === "medium" ? "amber" : "slate") as "green" | "amber" | "slate";
  return (
    <Card title={`Evidence & sources (${r.sources.length})`}>
      {r.sources.length === 0 ? (
        <EmptyState kind="empty" title="No external sources recorded" detail="No cited sources were returned for this report." />
      ) : (
        r.sources.map((s) => (
          <div key={s.id} id={s.id} className="py-2.5 border-b border-paper-line/70 last:border-0 text-[12px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[10.5px] px-1 py-px rounded bg-paper-subtle border border-paper-line text-ink-soft">{s.id}</span>
              <span className="font-medium text-ink">{s.name}</span>
              <Pill tone={tone(s.reliability)}>{s.reliability.replace(/_/g, " ")}</Pill>
            </div>
            <div className="mt-1">
              {s.url ? <Ext href={s.url}>{s.url}</Ext> : <div className="text-[11px] text-ink-faint">Selected email (local analysis)</div>}
            </div>
            <div className="text-ink-soft mt-0.5 [overflow-wrap:anywhere]">Supports: {s.supports}</div>
            <div className="text-[11px] text-ink-faint mt-0.5">
              Published: {s.published ?? "n/a"} · Accessed: {fmt(s.accessed)}
            </div>
          </div>
        ))
      )}
    </Card>
  );
}

export { Shield, ShieldCheck };
