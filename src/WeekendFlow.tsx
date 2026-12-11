/** Weekend gaucho/server recommendations by guest flow (Fri-Sun), next to the savings panel. */
import { useMemo } from "react";
import * as C from "./lib/churrasco";
import { weekStartOf } from "./lib/schedule-compare";
import type { ImportedShift } from "./lib/schedule-import";
import { clockLabel, weekendFlow, type CoverageStatus, type FlowShift } from "./lib/weekend-flow";
import { btn, card, money } from "./ui";

const money2 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number, unit: "h" | "$") => (n === 0 ? "0" : `${n > 0 ? "+" : "-"}${unit === "$" ? money2(Math.abs(n)) : `${Math.abs(n)}h`}`);
const span = (s: FlowShift | null) => (s ? `${clockLabel(s.start)}\u2013${clockLabel(s.end)}` : "\u2014");
const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";

const cell = (status: CoverageStatus) =>
  status === "over"
    ? "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
    : status === "under"
      ? "bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200"
      : status === "after-close"
        ? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        : "";

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function WeekendFlowPanel({ settings: S, shifts }: { settings: C.Settings; shifts: ImportedShift[] }) {
  const w = useMemo(() => weekendFlow(S, shifts, weekStartOf(shifts)), [S, shifts]);
  const csv = () => {
    const rows: (string | number)[][] = [["Section", "Day", "Shift / half hour", "Your shift", "Recommended shift", "Change hrs", "Change $", "Note", "Open", "Guests seated", "Ratio need (each)", "Your gauchos", "Your servers", "Recommended gauchos", "Recommended servers"]];
    for (const d of w.days) {
      for (const c of d.changes) rows.push(["Shift", C.DAYS[d.day], c.label, span(c.yours), span(c.recommended), c.deltaHours, c.deltaLabor, c.note, "", "", "", "", "", "", ""]);
      rows.push(["Shift", C.DAYS[d.day], "Day total (gauchos + servers)", `${d.yoursHours}h ${money2(d.yoursLabor)}`, `${d.recommendedHours}h ${money2(d.recommendedLabor)}`, r(d.recommendedHours - d.yoursHours), r(d.recommendedLabor - d.yoursLabor), "", "", "", "", "", "", "", ""]);
      for (const h of d.halves) rows.push(["Half hour", C.DAYS[d.day], h.label, "", "", "", "", h.open ? "" : "closed", h.open ? "open" : "closed", h.seated, h.need, h.yours.gaucho, h.yours.server, h.recommended.gaucho, h.recommended.server]);
    }
    download("weekend-gaucho-server-flow.csv", rows.map((r) => r.map((x) => (/[",]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x))).join(",")).join("\n") + "\n");
  };
  return (
    <section id="weekend-flow" className={`${card} scroll-mt-4`} aria-labelledby="wf-h">
      <h2 id="wf-h" className="text-lg font-semibold">Weekend gauchos &amp; servers by guest flow (Fri&ndash;Sun)</h2>
      <p className={hint}>
        Recommended gaucho and server shifts from the hourly guest curve: the lunch windows, dinner peaking 5&ndash;7pm and tapering to close. They keep the required prep gaucho 9am&ndash;3pm and put a server on at the lunch open. At dinner one gaucho and one server start at the 4pm open, and a second of each comes on at 5pm for the peak; all four stay to close, so the 2 + 2 per ~50 guests ratio holds from 5pm on. Change $ is recommended minus yours (negative = saved), at {money2(w.rate)}/hr.
      </p>
      <div className="mt-3 grid gap-4 lg:grid-cols-3">
        {w.days.map((d) => (
          <div key={d.date} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold">{C.DAYS[d.day]}</h3>
              <span className={`text-sm font-medium tabular-nums ${d.savedLabor >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                {d.savedLabor >= 0 ? "Saves" : "Adds"} {money2(Math.abs(d.savedLabor))} &middot; {Math.abs(d.savedHours)}h
              </span>
            </div>
            <table className="mt-2 w-full text-xs" aria-label={`${C.DAYS[d.day]} gaucho and server shifts`}>
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-1 font-medium">Shift</th>
                  <th className="py-1 pr-1 font-medium">Yours</th>
                  <th className="py-1 pr-1 font-medium">Recommended</th>
                  <th className="py-1 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {d.changes.map((c) => (
                  <tr key={c.label} className="border-t border-zinc-100 align-top dark:border-zinc-800">
                    <td className="py-1 pr-1 font-medium">{c.label}</td>
                    <td className="py-1 pr-1 tabular-nums">{span(c.yours)}</td>
                    <td className="py-1 pr-1 tabular-nums">
                      {span(c.recommended)}
                      <div className="text-[10px] text-zinc-500">{c.note}</div>
                    </td>
                    <td className={`py-1 text-right tabular-nums ${c.deltaLabor < 0 ? "text-emerald-700 dark:text-emerald-400" : c.deltaLabor > 0 ? "text-red-700 dark:text-red-400" : ""}`}>
                      {signed(c.deltaHours, "h")}
                      <div>{signed(c.deltaLabor, "$")}</div>
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-zinc-200 font-semibold dark:border-zinc-700">
                  <td className="py-1 pr-1">Total</td>
                  <td className="py-1 pr-1 tabular-nums">{d.yoursHours}h &middot; {money2(d.yoursLabor)}</td>
                  <td className="py-1 pr-1 tabular-nums">{d.recommendedHours}h &middot; {money2(d.recommendedLabor)}</td>
                  <td className="py-1 text-right tabular-nums">{signed(d.recommendedHours - d.yoursHours, "h")}<div>{signed(d.recommendedLabor - d.yoursLabor, "$")}</div></td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm">
        Weekend total, gauchos + servers: the recommended shifts {w.savedHours >= 0 ? "cut" : "add"} {Math.abs(w.savedHours)}h and {w.savedLabor >= 0 ? "save" : "add"} {money2(Math.abs(w.savedLabor))} against your schedule.
      </p>

      <h3 className="mt-5 text-sm font-semibold">Half hour by half hour: guests seated vs gauchos / servers on the floor</h3>
      <p className="mt-1 text-xs text-zinc-500">
        Guests seated = arrivals over the last 90 minutes (dwell). &ldquo;Need&rdquo; = the written ratio, 2 gauchos + 2 servers per 50 guests in 25-guest steps, at least 2 while a service is open.{" "}
        <span className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">amber</span> = over the ratio (idle labor),{" "}
        <span className="rounded bg-red-100 px-1 text-red-900 dark:bg-red-950/50 dark:text-red-200">red</span> = under the ratio. Grey = staff on while closed (after close / between services).
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[48rem] text-xs" aria-label="Half-hour coverage vs guests seated">
          <thead>
            <tr className="text-right text-zinc-500">
              <th className="py-1 pr-2 text-left font-medium">Half hour</th>
              {w.days.map((d) => (
                <th key={d.date} colSpan={3} className="border-l border-zinc-200 py-1 pr-2 text-center font-medium dark:border-zinc-700">{C.DAYS[d.day]}</th>
              ))}
            </tr>
            <tr className="text-right text-zinc-500">
              <th />
              {w.days.map((d) => (
                <FragmentHead key={d.date} />
              ))}
            </tr>
          </thead>
          <tbody>
            {w.days[0].halves.map((_, i) => (
              <tr key={i} className="border-t border-zinc-100 text-right tabular-nums dark:border-zinc-800">
                <td className="py-0.5 pr-2 text-left">{w.days[0].halves[i].label}</td>
                {w.days.map((d) => {
                  const h = d.halves[i];
                  return [
                    <td key={`${d.date}-s`} className="border-l border-zinc-200 py-0.5 pr-2 dark:border-zinc-700">{h.open ? h.seated : <span className="text-zinc-400">closed</span>}</td>,
                    <td key={`${d.date}-y`} className="py-0.5 pr-2">
                      <span className={`rounded px-1 ${cell(h.yoursStatus.gaucho)}`}>{h.yours.gaucho}</span> / <span className={`rounded px-1 ${cell(h.yoursStatus.server)}`}>{h.yours.server}</span>
                    </td>,
                    <td key={`${d.date}-r`} className="py-0.5 pr-2">
                      <span className={`rounded px-1 ${cell(h.recommendedStatus.gaucho)}`}>{h.recommended.gaucho}</span> / <span className={`rounded px-1 ${cell(h.recommendedStatus.server)}`}>{h.recommended.server}</span>
                    </td>,
                  ];
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3">
        <button className={btn} onClick={csv}>Download weekend flow CSV</button>
      </div>
    </section>
  );
}

const r = (n: number) => Math.round(n * 100) / 100;
const FragmentHead = () => (
  <>
    <th className="border-l border-zinc-200 py-1 pr-2 font-normal dark:border-zinc-700">Seated</th>
    <th className="py-1 pr-2 font-normal">Yours G / S</th>
    <th className="py-1 pr-2 font-normal">Recommended G / S</th>
  </>
);
