import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import type { Confidence, Source } from "./types";

export const BAND_COLORS = ["#1F8A63", "#C28A1E", "#D2691E", "#C2392F", "#7A2160"];
const bandFor = (v: number) => (v <= 20 ? 0 : v <= 40 ? 1 : v <= 60 ? 2 : v <= 80 ? 3 : 4);
export const colorFor = (v: number) => BAND_COLORS[bandFor(v)];

/** Semicircular dial: five coloured arcs mirror the 0–20…81–100 categories; the needle shows the score. */
export function Gauge({ value, size = 260 }: { value: number; size?: number }) {
  const r = 100, cx = 120, cy = 120;
  const pt = (v: number, rad = r) => { const a = Math.PI * (1 - v / 100); return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)]; };
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`; };
  const [nx, ny] = pt(value, 78);
  const edges = [0, 20, 40, 60, 80, 100];
  return (
    <svg viewBox="0 0 240 150" width={size} role="img" aria-label={`Risk score ${value} out of 100`}>
      {BAND_COLORS.map((c, i) => <path key={c} d={arc(edges[i] + (i ? 0.6 : 0), edges[i + 1] - 0.6)} stroke={c} strokeWidth={14} fill="none" opacity={bandFor(value) === i ? 1 : 0.28} />)}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#16233B" strokeWidth={3} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={6} fill="#16233B" />
      <text x={cx} y={cy + 24} textAnchor="middle" fontSize="30" fontWeight="700" fill={colorFor(value)}>{value}</text>
      <text x={14} y={142} fontSize="9" fill="#8592A8">0</text>
      <text x={218} y={142} fontSize="9" fill="#8592A8">100</text>
    </svg>
  );
}

const CONF: Record<Confidence, [string, string]> = {
  verified: ["Verified", "bg-emerald-100 text-emerald-900"], strong: ["Strong", "bg-sky-100 text-sky-900"], weak: ["Weak", "bg-amber-100 text-amber-900"],
  community: ["Unverified report", "bg-fuchsia-100 text-fuchsia-900"], missing: ["Missing data", "bg-slate-200 text-slate-700"],
};
export const ConfBadge = ({ c }: { c: Confidence }) => <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${CONF[c][1]}`}>{CONF[c][0]}</span>;
export const Pill = ({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "red" | "amber" }) => {
  const t = { slate: "bg-slate-200 text-slate-700", green: "bg-emerald-100 text-emerald-900", red: "bg-red-100 text-red-900", amber: "bg-amber-100 text-amber-900" }[tone];
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${t}`}>{children}</span>;
};

export const Card = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="rounded-lg border border-paper-line bg-paper-card p-3 mb-3">
    {title && <div className="flex items-center justify-between mb-2"><h3 className="font-semibold text-[13px]">{title}</h3>{right}</div>}
    {children}
  </section>
);

export const Notice = ({ children, tone = "amber" }: { children: ReactNode; tone?: "amber" | "blue" | "slate" }) => (
  <div className={`rounded border-l-4 px-2.5 py-2 mb-3 text-[12px] ${{ amber: "border-amber-500 bg-amber-50", blue: "border-signal bg-blue-50", slate: "border-slate-400 bg-slate-100" }[tone]}`}>{children}</div>
);

/** Clickable citation chips. Opens the original source. */
export function Cite({ ids, sources }: { ids: string[]; sources: Source[] }) {
  if (!ids?.length) return null;
  return (
    <span className="inline-flex gap-1 flex-wrap ml-1 align-middle">
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        const cls = "rounded border border-paper-line px-1 text-[10px] font-mono text-ink-soft";
        return s?.url ? <a key={id} href={s.url} target="_blank" rel="noreferrer noopener" title={`${s.name} — ${s.supports}`} className={`${cls} hover:bg-blue-50 hover:text-signal`}>{id}</a> : <span key={id} className={cls} title={s?.name}>{id}</span>;
      })}
    </span>
  );
}

export const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer noopener" className="text-signal hover:underline inline-flex items-center gap-1 break-all">{children}<ExternalLink size={11} /></a>
);

export const KV = ({ k, v, cite }: { k: string; v: ReactNode; cite?: ReactNode }) => (
  <div className="flex gap-2 py-1 border-b border-paper-line last:border-0"><dt className="w-28 shrink-0 text-ink-soft">{k}</dt><dd className="min-w-0 break-words">{v ?? "—"}{cite}</dd></div>
);

export const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "—");
