import * as C from "./lib/churrasco";
import { CONCEPT_KIDS_SCENARIO, CONCEPT_MIX_SCENARIO, conceptScenarioOf, withConceptScenario } from "./lib/concept";
import { btnSm } from "./ui";

const money2 = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Guest types inside the daily guest forecast (kids' rodizio, comp children) and the adult average check. */
export function GuestTypesEditor({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const setArr = (k: "kidsRodizioByDay" | "compKidsByDay", i: number, v: number) => onChange({ ...S, [k]: C.DAYS.map((_, j) => (j === i ? Math.max(0, Math.round(v || 0)) : S[k][j])) });
  const plans = C.DAYS.map((_, d) => C.dayForecast(S, d));
  const sum = (f: (p: C.DayForecast) => number) => plans.reduce((a, p) => a + f(p), 0);
  const guests = sum((p) => p.arrivals.reduce((x, y) => x + y, 0));
  const sales = sum((p) => p.salesByHour.reduce((x, y) => x + y, 0));
  const kids = sum((p) => p.types.kids), comp = sum((p) => p.types.comp), adults = sum((p) => p.types.adults);
  const scenario = conceptScenarioOf(S);
  const cell = "w-16 rounded-md border border-zinc-300 px-1.5 py-1 text-right text-sm tabular-nums dark:border-zinc-600 dark:bg-zinc-900";
  const rows: [("kidsRodizioByDay" | "compKidsByDay"), string][] = [["kidsRodizioByDay", "Kids' rodizio"], ["compKidsByDay", "Comp children"]];
  return (
    <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800" id="guest-types">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">Guest types &amp; average check <span className="font-normal text-zinc-500">(kids are part of the daily guest numbers above, not added on top)</span></div>
        <div className="flex gap-1" role="group" aria-label="Concept guest scenario">
          <button type="button" className={`${btnSm} ${scenario === "kids" ? "ring-2 ring-emerald-500" : ""}`} onClick={() => onChange(withConceptScenario(S, "kids"))}>Adults $85 + 40 kids + 20 comp</button>
          <button type="button" className={`${btnSm} ${scenario === "mix" ? "ring-2 ring-emerald-500" : ""}`} onClick={() => onChange(withConceptScenario(S, "mix"))}>Previous: cover mix (~$79.82)</button>
        </div>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="text-sm" aria-label="Guest types by day">
          <thead><tr className="text-xs text-zinc-500"><th className="pr-3 text-left font-normal"></th>{C.DAY_SHORT.map((d) => <th key={d} className="px-1 text-right font-normal">{d}</th>)}<th className="pl-2 text-right font-normal">Week</th></tr></thead>
          <tbody>
            <tr><td className="pr-3">All guests</td>{plans.map((p, i) => <td key={i} className="px-1 text-right tabular-nums">{p.arrivals.reduce((x, y) => x + y, 0)}</td>)}<td className="pl-2 text-right font-medium tabular-nums">{guests}</td></tr>
            {rows.map(([k, label]) => (
              <tr key={k}>
                <td className="pr-3">{label}</td>
                {C.DAYS.map((d, i) => <td key={d} className="px-1 py-0.5 text-right"><input type="number" min={0} step={1} aria-label={`${label} ${d}`} className={cell} value={S[k][i]} onChange={(e) => setArr(k, i, Number(e.target.value))} /></td>)}
                <td className="pl-2 text-right font-medium tabular-nums">{S[k].reduce((a, b) => a + b, 0)}</td>
              </tr>
            ))}
            <tr><td className="pr-3">Adults / other</td>{plans.map((p, i) => <td key={i} className="px-1 text-right tabular-nums">{p.types.adults}</td>)}<td className="pl-2 text-right font-medium tabular-nums">{adults}</td></tr>
            <tr><td className="pr-3">Sales</td>{plans.map((p, i) => <td key={i} className="px-1 text-right tabular-nums">{money2(p.salesByHour.reduce((x, y) => x + y, 0))}</td>)}<td className="pl-2 text-right font-medium tabular-nums">{money2(sales)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
        <label className="text-xs text-zinc-600 dark:text-zinc-300">Adult average check (all-in)
          <div className="mt-1 flex items-center gap-1">
            <input type="number" min={0} step={0.5} aria-label="Adult average check" placeholder="from prices" className={cell} value={S.avgCheckOverride ?? ""} onChange={(e) => onChange({ ...S, avgCheckOverride: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
            {S.avgCheckOverride !== null ? <button type="button" className={btnSm} onClick={() => onChange({ ...S, avgCheckOverride: null })}>use prices</button> : <span className="text-zinc-500">prices: {money2(C.salesFor(S, 1, 8))}</span>}
          </div>
        </label>
        <label className="text-xs text-zinc-600 dark:text-zinc-300">Kids&rsquo; rodizio check (all-in; comp children $0)
          <input type="number" min={0} step={0.01} aria-label="Kids rodizio check" className={`${cell} mt-1 block`} value={S.kidsCheck} onChange={(e) => onChange({ ...S, kidsCheck: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Week: {adults} adults{S.avgCheckOverride !== null ? ` at ${money2(S.avgCheckOverride)}` : " at the price/cover-mix check"}, {kids} kids&rsquo; rodizio at {money2(S.kidsCheck)}, {comp} comp children at $0 = {guests} guests, {money2(sales)} sales ({money2(guests > 0 ? sales / guests : 0)} per guest). Kids and comp children count toward guests in the room, staffing and labor hours per guest. Concept scenarios: kids = {CONCEPT_KIDS_SCENARIO.kidsRodizioByDay.reduce((a, b) => a + b, 0)} kids + {CONCEPT_KIDS_SCENARIO.compKidsByDay.reduce((a, b) => a + b, 0)} comp inside 380; previous = cover mix {Math.round(C.fullShare(CONCEPT_MIX_SCENARIO.coverMix) * 100)}% full rodizio.
      </p>
    </div>
  );
}
