import { AlertCircle, ExternalLink, HelpCircle, Info, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { Confidence, Source } from "./types";

export const BAND_COLORS = [
  "rgb(var(--band-low))",
  "rgb(var(--band-mod))",
  "rgb(var(--band-elev))",
  "rgb(var(--band-high))",
  "rgb(var(--band-crit))",
];

export const bandFor = (v: number) => (v <= 20 ? 0 : v <= 40 ? 1 : v <= 60 ? 2 : v <= 80 ? 3 : 4);
export const colorFor = (v: number) => BAND_COLORS[bandFor(v)];

/** Semicircular dial: five coloured arcs mirror the 0–20…81–100 categories; the needle shows the score. */
export function Gauge({ value, size = 220 }: { value?: number | null; size?: number }) {
  const hasVal = typeof value === "number" && !Number.isNaN(value);
  const clamped = hasVal ? Math.max(0, Math.min(100, value)) : 0;
  const r = 94, cx = 120, cy = 114;
  const pt = (v: number, rad = r) => {
    const a = Math.PI * (1 - v / 100);
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
  };
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a), [x2, y2] = pt(b);
    return `M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const [nx, ny] = pt(clamped, 74);
  const edges = [0, 20, 40, 60, 80, 100];

  return (
    <svg
      viewBox="0 0 240 144"
      width={size}
      className="max-w-full h-auto select-none"
      role="img"
      aria-label={hasVal ? `Risk score ${clamped} out of 100` : "Risk score unavailable"}
    >
      <path d={arc(0, 100)} stroke="rgb(var(--paper-line))" strokeWidth={16} strokeLinecap="round" fill="none" opacity={0.45} />
      {BAND_COLORS.map((c, i) => (
        <path
          key={i}
          d={arc(edges[i] + (i ? 0.8 : 0), edges[i + 1] - 0.8)}
          stroke={c}
          strokeWidth={13}
          strokeLinecap="butt"
          fill="none"
          opacity={hasVal && bandFor(clamped) === i ? 1 : 0.25}
        />
      ))}
      {hasVal && (
        <>
          <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="rgb(var(--ink))" strokeWidth={3} strokeLinecap="round" />
          <circle cx={cx} cy={cy} r={6} fill="rgb(var(--ink))" />
          <circle cx={cx} cy={cy} r={2.2} fill="rgb(var(--paper-card))" />
        </>
      )}
      <text
        x={cx}
        y={cy + 24}
        textAnchor="middle"
        fontSize="30"
        fontWeight="700"
        style={{ fontVariantNumeric: "tabular-nums" }}
        fill={hasVal ? colorFor(clamped) : "rgb(var(--ink-faint))"}
      >
        {hasVal ? clamped : "—"}
      </text>
      <text x={18} y={136} fontSize="10" fontWeight="500" fill="rgb(var(--ink-faint))">0</text>
      <text x={212} y={136} fontSize="10" fontWeight="500" fill="rgb(var(--ink-faint))">100</text>
    </svg>
  );
}

const CONF: Record<Confidence, [string, string]> = {
  verified: ["Verified", "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60"],
  strong: ["Strong", "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60"],
  weak: ["Weak", "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60"],
  community: ["Unverified", "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-950/50 dark:text-fuchsia-300 dark:border-fuchsia-800/60"],
  missing: ["Missing data", "bg-paper-subtle text-ink-faint border-dashed border-paper-line"],
};

export const ConfBadge = ({ c }: { c: Confidence }) => (
  <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap leading-none ${CONF[c][1]}`}>
    {CONF[c][0]}
  </span>
);

export const Pill = ({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "slate" | "green" | "red" | "amber" | "blue" | "missing";
}) => {
  const t = {
    slate: "bg-paper-subtle text-ink-soft border-paper-line",
    green: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
    red: "bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60",
    amber: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
    blue: "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60",
    missing: "bg-paper-subtle text-ink-faint border-dashed border-paper-line",
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10.5px] font-medium leading-none ${t}`}>{children}</span>;
};

export const Card = ({
  title,
  subtitle,
  children,
  right,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  right?: ReactNode;
  className?: string;
}) => (
  <section className={`rounded-xl border border-paper-line bg-paper-card p-3.5 mb-3 shadow-sm ${className}`}>
    {(title || right) && (
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          {title && <h3 className="font-semibold text-[13px] tracking-tight text-ink leading-snug">{title}</h3>}
          {subtitle && <p className="text-[11px] text-ink-faint mt-0.5">{subtitle}</p>}
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
    )}
    {children}
  </section>
);

export const Notice = ({
  children,
  tone = "amber",
}: {
  children: ReactNode;
  tone?: "amber" | "blue" | "slate" | "red";
}) => {
  const styles = {
    amber: "border-amber-500 bg-amber-50/90 text-amber-950 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-500/80",
    blue: "border-signal bg-blue-50/90 text-slate-900 dark:bg-blue-950/40 dark:text-blue-100",
    slate: "border-ink-faint bg-paper-subtle text-ink-soft",
    red: "border-red-600 bg-red-50/90 text-red-950 dark:bg-red-950/45 dark:text-red-200 dark:border-red-500",
  }[tone];
  return <div className={`rounded-lg border border-paper-line border-l-4 px-3 py-2.5 mb-3 text-[12px] leading-relaxed ${styles}`}>{children}</div>;
};

export function EmptyState({
  kind = "empty",
  title,
  detail,
}: {
  kind?: "empty" | "not_configured" | "error" | "skipped";
  title: string;
  detail: string;
}) {
  const cfg = {
    empty: {
      icon: <HelpCircle size={15} className="text-ink-faint shrink-0 mt-0.5" />,
      box: "border-dashed border-paper-line bg-paper-subtle/70",
      badge: <Pill tone="missing">No data</Pill>,
    },
    not_configured: {
      icon: <Info size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
      box: "border-amber-200 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/25",
      badge: <Pill tone="amber">Not configured</Pill>,
    },
    error: {
      icon: <ShieldAlert size={15} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />,
      box: "border-red-200 bg-red-50/60 dark:border-red-800/60 dark:bg-red-950/25",
      badge: <Pill tone="red">Check failed</Pill>,
    },
    skipped: {
      icon: <AlertCircle size={15} className="text-ink-faint shrink-0 mt-0.5" />,
      box: "border-paper-line bg-paper-subtle/70",
      badge: <Pill tone="slate">Skipped</Pill>,
    },
  }[kind];

  return (
    <div className={`rounded-lg border p-3 mb-3 ${cfg.box}`}>
      <div className="flex items-start gap-2">
        {cfg.icon}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-medium text-[12px] text-ink">{title}</span>
            {cfg.badge}
          </div>
          <p className="text-[11.5px] text-ink-soft mt-1 leading-relaxed">{detail}</p>
        </div>
      </div>
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3 mt-3">
      <div className="rounded-xl border border-paper-line bg-paper-card p-3.5 shadow-sm">
        <div className="flex flex-col items-center py-2">
          <div className="w-36 h-20 rounded-t-full bg-paper-subtle border border-paper-line motion-safe:animate-pulse" />
          <div className="h-4 w-28 rounded bg-paper-subtle mt-3 motion-safe:animate-pulse" />
          <div className="h-3 w-48 rounded bg-paper-subtle mt-2 motion-safe:animate-pulse" />
        </div>
      </div>
      <div className="rounded-xl border border-paper-line bg-paper-card p-3.5 shadow-sm space-y-2.5">
        <div className="h-3.5 w-32 rounded bg-paper-subtle motion-safe:animate-pulse" />
        <div className="h-3 w-full rounded bg-paper-subtle motion-safe:animate-pulse" />
        <div className="h-3 w-5/6 rounded bg-paper-subtle motion-safe:animate-pulse" />
        <div className="h-3 w-2/3 rounded bg-paper-subtle motion-safe:animate-pulse" />
      </div>
    </div>
  );
}

/** Clickable citation chips. Opens the original source. */
export function Cite({ ids, sources }: { ids: string[]; sources: Source[] }) {
  if (!ids?.length) return null;
  return (
    <span className="inline-flex gap-1 flex-wrap ml-1 align-middle">
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        const cls = "rounded border border-paper-line bg-paper-subtle px-1 py-px text-[10px] font-mono text-ink-soft";
        return s?.url ? (
          <a
            key={id}
            href={s.url}
            target="_blank"
            rel="noreferrer noopener"
            title={`${s.name} — ${s.supports}`}
            className={`${cls} hover:border-signal hover:text-signal`}
          >
            {id}
          </a>
        ) : (
          <span key={id} className={cls} title={s?.name}>
            {id}
          </span>
        );
      })}
    </span>
  );
}

export const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer noopener"
    className="text-signal hover:underline inline-flex items-center gap-1 [overflow-wrap:anywhere] max-w-full"
  >
    <span>{children}</span>
    <ExternalLink size={11} className="shrink-0" />
  </a>
);

export const KV = ({ k, v, cite }: { k: string; v: ReactNode; cite?: ReactNode }) => (
  <div className="flex gap-2 py-1.5 border-b border-paper-line/70 last:border-0 text-[12px]">
    <dt className="w-24 shrink-0 text-ink-faint font-medium">{k}</dt>
    <dd className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">
      {v ?? <span className="text-ink-faint">—</span>}
      {cite}
    </dd>
  </div>
);

export const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "—");
