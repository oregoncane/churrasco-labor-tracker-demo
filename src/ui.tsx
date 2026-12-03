/** Shared styling, formatting and chart pieces (from the Labor Tracker demo). */
import type { ReactNode } from "react";

export type Tone = "success" | "warning" | "danger";
type Cell = string | { text: string; tone?: Tone } | ReactNode;
export const money = (n: number) => {
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
export const signedMoney = (n: number) => (n > 0 ? "+" : "") + money(n);
export const pct = (n: number) => (n * 100).toFixed(1) + "%";
export const signedPct = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + (Math.abs(n) * 100).toFixed(1) + "%";
export const hoursLabel = (n: number) => {
  const rounded = Math.round(n * 10) / 10;
  const abs = Math.abs(rounded);
  const num = Number.isInteger(abs) ? abs.toLocaleString("en-US") : abs.toFixed(1);
  return (rounded < 0 ? "-" : "") + num + (abs === 1 ? " hr" : " hrs");
};
export const signedHours = (n: number) => (n > 0 ? "+" : "") + hoursLabel(n);
/** A round axis maximum at or above `value` (and at least `min`), in steps of 1, 2, 2.5 or 5 times a power of ten. */
export const niceCeiling = (value: number, min: number) => {
  if (value <= min) return min;
  const mag = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * mag >= value) return m * mag;
  return 10 * mag;
};

export const card = "rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-900";
export const btn =
  "inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700";
export const btnSm = "inline-flex items-center justify-center rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700";
export const btnPrimary =
  "inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";
export const field =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";
export const toneBadge: Record<Tone, string> = {
  success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  danger: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};
export const toneText: Record<Tone, string> = {
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-red-600 dark:text-red-400",
};

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
            value === o.value
              ? "bg-white text-emerald-700 shadow-sm dark:bg-zinc-950 dark:text-emerald-400"
              : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Metric({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: Tone }) {
  return (
    <div className={card}>
      <div className="text-sm text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums sm:text-3xl ${tone ? toneText[tone] : ""}`}>{value}</div>
      {detail && <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{detail}</div>}
    </div>
  );
}

export function DataTable({ columns, align, rows, minWidth }: { columns: string[]; align?: ("start" | "end")[]; rows: Cell[][]; minWidth: string }) {
  const a = (i: number) => (align?.[i] === "end" || (!align && i > 0) ? "text-right" : "text-left");
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          <tr>
            {columns.map((c, i) => (
              <th key={c} className={`py-2 pr-3 font-medium ${a(i)}`}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => {
                const isTone = typeof c === "object" && c !== null && "text" in (c as object) && !("props" in (c as object));
                return (
                  <td key={ci} className={`py-2 pr-3 tabular-nums ${a(ci)} ${ci === 0 ? "font-medium" : ""}`}>
                    {isTone ? (
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${(c as { tone?: Tone }).tone ? toneBadge[(c as { tone: Tone }).tone] : ""}`}>
                        {(c as { text: string }).text}
                      </span>
                    ) : (
                      (c as ReactNode)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <svg width="18" height="8" aria-hidden>
            <line x1="0" y1="4" x2="18" y2="4" stroke={i.color} strokeWidth="3" strokeDasharray={i.dashed ? "4 3" : undefined} />
          </svg>
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export const W = 600;
export const H = 260;
export const PAD = { l: 52, r: 12, t: 16, b: 28 };
export const innerW = W - PAD.l - PAD.r;
export const innerH = H - PAD.t - PAD.b;

export function Axes({ ceiling, format, labels, xAt }: { ceiling: number; format: (v: number) => string; labels: string[]; xAt: (i: number) => number }) {
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <g className="text-zinc-500 dark:text-zinc-400" fontSize="11">
      {ticks.map((t) => {
        const y = PAD.t + innerH * (1 - t);
        return (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="currentColor" strokeOpacity="0.18" />
            <text x={PAD.l - 6} y={y + 4} textAnchor="end" fill="currentColor">
              {format(ceiling * t).replace(/\.00$/, "")}
            </text>
          </g>
        );
      })}
      {labels.map((l, i) =>
        l ? (
          <text key={i} x={xAt(i)} y={H - 8} textAnchor="middle" fill="currentColor">
            {l}
          </text>
        ) : null,
      )}
    </g>
  );
}

export function path(values: number[], xAt: (i: number) => number, yAt: (v: number) => number) {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (Number.isNaN(v)) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)} `;
    pen = true;
  });
  return d;
}

export function LineChartSvg({
  forecast,
  labels,
  actual,
  reforecast,
  ceiling,
  format,
  nowIndex,
  nowLabel,
  tipLabels,
}: {
  forecast: number[];
  labels: string[];
  actual: number[];
  reforecast: number[];
  ceiling: number;
  format: (v: number) => string;
  nowIndex: number;
  nowLabel: string;
  /** Full hour names for tooltips (axis labels may skip hours). */
  tipLabels?: string[];
}) {
  const xAt = (i: number) => PAD.l + (innerW * i) / (forecast.length - 1);
  const yAt = (v: number) => PAD.t + innerH * (1 - Math.min(v, ceiling) / ceiling);
  const nx = xAt(nowIndex);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="Sales versus forecast chart">
        <Axes ceiling={ceiling} format={format} labels={labels} xAt={xAt} />
        <line x1={nx} x2={nx} y1={PAD.t} y2={PAD.t + innerH} className="stroke-zinc-400 dark:stroke-zinc-500" strokeDasharray="2 3" />
        <text x={Math.min(nx + 4, W - 70)} y={PAD.t + 10} fontSize="11" className="fill-zinc-600 dark:fill-zinc-300" fontWeight="600">
          {nowLabel}
        </text>
        <path d={path(forecast, xAt, yAt)} fill="none" className="stroke-zinc-400 dark:stroke-zinc-500" strokeWidth="2" />
        <path d={path(reforecast, xAt, yAt)} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="6 4" />
        <path d={path(actual, xAt, yAt)} fill="none" stroke="#059669" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {actual.map((v, i) =>
          Number.isNaN(v) ? null : (
            <circle key={i} cx={xAt(i)} cy={yAt(v)} r="3.5" fill="#059669">
              <title>{`${(tipLabels ?? labels)[i]} actual: ${format(v)}`}</title>
            </circle>
          ),
        )}
        {forecast.map((v, i) => (
          <circle key={`f${i}`} cx={xAt(i)} cy={yAt(v)} r="6" fill="transparent">
            <title>{`${(tipLabels ?? labels)[i]} forecast: ${format(v)}`}</title>
          </circle>
        ))}
      </svg>
      <Legend
        items={[
          { label: "Forecast", color: "#a1a1aa" },
          { label: "Actual", color: "#059669" },
          { label: "Re-forecast", color: "#f59e0b", dashed: true },
        ]}
      />
    </>
  );
}

export function ColumnChartSvg({
  labels,
  sched,
  actual,
  ceiling,
  format,
}: {
  labels: string[];
  sched: number[];
  actual: number[];
  ceiling: number;
  format: (v: number) => string;
}) {
  const slot = innerW / labels.length;
  const bw = Math.min(14, slot * 0.36);
  const cx = (i: number) => PAD.l + slot * (i + 0.5);
  const yAt = (v: number) => PAD.t + innerH * (1 - Math.min(v, ceiling) / ceiling);
  const bar = (x: number, v: number, cls: string, tip: string) => (
    <rect x={x} y={yAt(v)} width={bw} height={PAD.t + innerH - yAt(v)} rx="2" className={cls}>
      <title>{tip}</title>
    </rect>
  );
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="Labor by hour chart">
        <Axes ceiling={ceiling} format={format} labels={labels} xAt={cx} />
        {labels.map((l, i) => (
          <g key={l}>
            {bar(cx(i) - bw - 1, sched[i], "fill-zinc-300 dark:fill-zinc-600", `${l} scheduled: ${format(sched[i])}`)}
            {bar(cx(i) + 1, actual[i], "fill-emerald-600", `${l} actual: ${format(actual[i])}`)}
          </g>
        ))}
      </svg>
      <Legend
        items={[
          { label: "Scheduled", color: "#a1a1aa" },
          { label: "Actual", color: "#059669" },
        ]}
      />
    </>
  );
}
