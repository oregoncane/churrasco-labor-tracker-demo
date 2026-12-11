/** The concept's schedule edits in layers (a), (b), (c), and the weekend-only program breakdown against (c). */
import { useMemo } from "react";
import * as C from "./lib/churrasco";
import { conceptLayers } from "./lib/concept-layers";
import { card } from "./ui";

const money2 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const saved = (n: number) => (n >= 0 ? `saves ${money2(n)}` : `adds ${money2(-n)}`);
const p2 = (n: number) => `${(n * 100).toFixed(2)}%`;
const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const th = "py-1 pr-2 text-right font-medium";
const td = "py-1 pr-2 text-right tabular-nums";

export function ConceptLayersPanel() {
  const L = useMemo(() => conceptLayers(), []);
  const k = L.kitchen;
  const kH = k.reduce((a, d) => a + d.savedHours, 0);
  const kD = k.reduce((a, d) => a + d.savedLabor, 0);
  const w = L.weekend;
  return (
    <section id="concept-layers" className={`${card} scroll-mt-4`} aria-labelledby="cl-h">
      <h2 id="cl-h" className="text-lg font-semibold">Schedule edits in layers, and what the program adds on top</h2>
      <p className={hint}>
        Each layer is your schedule with that edit, measured against the previous imported schedule (with training, 2-hour Fri/Sat host). Hourly staff including trainees; the all-in % adds the salaried managers ({money2(3744)}/week). &ldquo;Program vs this schedule&rdquo; is what the program schedule saves against that layer (negative = the program costs more).
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm" aria-label="Schedule edits in layers">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Layer</th>
              <th className={th}>Hourly hrs</th>
              <th className={th}>Hourly $</th>
              <th className={th}>All-in %</th>
              <th className={th}>Saved vs original (hrs / $ per week)</th>
              <th className={th}>Per year</th>
              <th className={th}>Program (hrs / $ / all-in)</th>
              <th className="py-1 text-right font-medium">Program vs this schedule</th>
            </tr>
          </thead>
          <tbody>
            {L.layers.map((l) => (
              <tr key={l.id} className={`border-t border-zinc-100 dark:border-zinc-800 ${l.id === "c" ? "bg-emerald-50 dark:bg-emerald-950/30" : ""}`}>
                <td className="py-1 pr-2 font-medium">{l.label}</td>
                <td className={td}>{l.hours}</td>
                <td className={td}>{money2(l.labor)}</td>
                <td className={td}>{p2(l.allInPct)}</td>
                <td className={td}>{l.id === "original" ? "\u2014" : `${l.savedHours}h / ${money2(l.savedLabor)}`}</td>
                <td className={td}>{l.id === "original" ? "\u2014" : money2(l.savedAnnual)}</td>
                <td className={td}>{l.programHours}h / {money2(l.programLabor)} / {p2(l.programAllInPct)}</td>
                <td className={`py-1 text-right tabular-nums ${l.programSavings >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{saved(l.programSavings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mt-4 text-sm font-semibold">Weekend kitchen cut to two cook shifts a day (dishwashers kept as they are)</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm" aria-label="Weekend kitchen cut by day">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className={th}>Cooks before (hrs / $)</th>
              <th className={th}>Cooks after (hrs / $)</th>
              <th className="py-1 text-right font-medium">Saved</th>
            </tr>
          </thead>
          <tbody>
            {k.map((d) => (
              <tr key={d.day} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1 pr-2 font-medium">{C.DAYS[d.day]}</td>
                <td className={td}>{d.yoursHours}h / {money2(d.yoursLabor)}</td>
                <td className={td}>{d.newHours}h / {money2(d.newLabor)}</td>
                <td className={`${td.replace("pr-2", "")} text-emerald-700 dark:text-emerald-400`}>{d.savedHours}h / {money2(d.savedLabor)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-zinc-200 font-semibold dark:border-zinc-700">
              <td className="py-1 pr-2">Fri&ndash;Sun</td>
              <td className={td}></td>
              <td className={td}></td>
              <td className="py-1 text-right tabular-nums">{Math.round(kH * 100) / 100}h / {money2(kD)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 className="mt-4 text-sm font-semibold">Weekend only (Fri&ndash;Sun): program vs your (c) schedule</h3>
      <div className="mt-2 grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Weekend program vs your schedule by day">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="py-1 pr-2 font-medium">Day</th>
                <th className={th}>Your hrs / $</th>
                <th className={th}>Program hrs / $</th>
                <th className="py-1 text-right font-medium">Program saves</th>
              </tr>
            </thead>
            <tbody>
              {w.days.map((d) => (
                <tr key={d.day} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="py-1 pr-2 font-medium">{C.DAYS[d.day]}</td>
                  <td className={td}>{d.yoursHours}h / {money2(d.yoursLabor)}</td>
                  <td className={td}>{d.programHours}h / {money2(d.programLabor)}</td>
                  <td className={`py-1 text-right tabular-nums ${d.savingsLabor >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{money2(d.savingsLabor)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-zinc-200 font-semibold dark:border-zinc-700">
                <td className="py-1 pr-2">Fri&ndash;Sun</td>
                <td className={td}>{w.yoursHours}h / {money2(w.yoursLabor)}</td>
                <td className={td}>{w.programHours}h / {money2(w.programLabor)}</td>
                <td className="py-1 text-right tabular-nums">{money2(w.savingsLabor)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Weekend program vs your schedule by position">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="py-1 pr-2 font-medium">Position (Fri&ndash;Sun)</th>
                <th className={th}>Your hrs</th>
                <th className={th}>Program hrs</th>
                <th className={th}>Change hrs</th>
                <th className="py-1 text-right font-medium">Change $</th>
              </tr>
            </thead>
            <tbody>
              {w.positions.map((p) => (
                <tr key={p.key} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="py-1 pr-2 font-medium">{p.label}</td>
                  <td className={td}>{p.yoursHours}</td>
                  <td className={td}>{p.programHours}</td>
                  <td className={td}>{p.deltaHours > 0 ? "+" : ""}{p.deltaHours}</td>
                  <td className="py-1 text-right tabular-nums">{p.deltaLabor > 0 ? "+" : ""}{money2(p.deltaLabor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
