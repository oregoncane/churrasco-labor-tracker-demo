import * as C from "./lib/churrasco";
import { conceptScenarioOf, withConceptScenario, type ConceptScenario } from "./lib/concept";
import { btnSm } from "./ui";

const money2 = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SCEN: [ConceptScenario, string][] = [
  ["service", "Lunch/dinner split + lunch prices + salaried managers"],
  ["kids", "Previous: $85 adults + kids, no split"],
  ["mix", "Original: cover mix (~$79.82)"],
];

/** Guest types inside the daily guest forecast (kids' rodizio, comp children), the lunch/dinner split, and the checks. */
export function GuestTypesEditor({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const setArr = <K extends "kidsRodizioByDay" | "compKidsByDay">(k: K, i: number, v: number) => onChange({ ...S, [k]: C.DAYS.map((_, j) => (j === i ? Math.max(0, Math.round(v || 0)) : S[k][j])) });
  const setNullable = (k: "lunchGuestsByDay" | "lunchRodizioByDay", i: number, raw: string, whole: boolean) =>
    onChange({ ...S, [k]: C.DAYS.map((_, j) => (j === i ? (raw === "" ? null : Math.max(0, whole ? Math.round(Number(raw) || 0) : Number(raw) || 0)) : S[k][j])) });
  const plans = C.DAYS.map((_, d) => C.dayForecast(S, d));
  const tot = (f: (p: C.DayForecast) => number) => plans.reduce((a, p) => a + f(p), 0);
  const guests = tot((p) => p.arrivals.reduce((x, y) => x + y, 0));
  const sales = tot((p) => p.salesByHour.reduce((x, y) => x + y, 0));
  const kids = tot((p) => p.types.kids), comp = tot((p) => p.types.comp), adults = tot((p) => p.types.adults);
  const scenario = conceptScenarioOf(S);
  const cell = "w-16 rounded-md border border-zinc-300 px-1.5 py-1 text-right text-sm tabular-nums dark:border-zinc-600 dark:bg-zinc-900";
  const num = "px-1 text-right tabular-nums";
  const wk = "pl-2 text-right font-medium tabular-nums";
  const row = (label: string, f: (p: C.DayForecast, i: number) => React.ReactNode, total?: React.ReactNode) => (
    <tr><td className="whitespace-nowrap pr-3">{label}</td>{plans.map((p, i) => <td key={i} className={num}>{f(p, i)}</td>)}<td className={wk}>{total ?? ""}</td></tr>
  );
  const inputRow = (label: string, k: "kidsRodizioByDay" | "compKidsByDay") => (
    <tr><td className="whitespace-nowrap pr-3">{label}</td>{C.DAYS.map((d, i) => <td key={d} className="px-1 py-0.5 text-right"><input type="number" min={0} step={1} aria-label={`${label} ${d}`} className={cell} value={S[k][i]} onChange={(e) => setArr(k, i, Number(e.target.value))} /></td>)}<td className={wk}>{S[k].reduce((a, b) => a + b, 0)}</td></tr>
  );
  const open = (i: number) => !!C.serviceOf(S, i).lunch && !!C.serviceOf(S, i).dinner;
  return (
    <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800" id="guest-types">
      <div className="text-sm font-medium">Guest types, lunch/dinner split &amp; checks <span className="font-normal text-zinc-500">(kids and the lunch split are part of the daily guest numbers above, not added on top)</span></div>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Concept guest scenario">
        {SCEN.map(([id, label]) => (
          <button key={id} type="button" className={`${btnSm} ${scenario === id ? "ring-2 ring-emerald-500" : ""}`} onClick={() => onChange(withConceptScenario(S, id))}>{label}</button>
        ))}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="text-sm" aria-label="Guest types by day">
          <thead><tr className="text-xs text-zinc-500"><th className="pr-3 text-left font-normal"></th>{C.DAY_SHORT.map((d) => <th key={d} className="px-1 text-right font-normal">{d}</th>)}<th className="pl-2 text-right font-normal">Week</th></tr></thead>
          <tbody>
            {row("All guests", (p) => p.arrivals.reduce((x, y) => x + y, 0), guests)}
            <tr>
              <td className="whitespace-nowrap pr-3">Lunch guests</td>
              {C.DAYS.map((d, i) => <td key={d} className="px-1 py-0.5 text-right">{open(i) ? <input type="number" min={0} step={1} aria-label={`Lunch guests ${d}`} placeholder="curve" className={cell} value={S.lunchGuestsByDay[i] ?? ""} onChange={(e) => setNullable("lunchGuestsByDay", i, e.target.value, true)} /> : <span className="text-zinc-400">{plans[i].service.lunch.guests || "\u2014"}</span>}</td>)}
              <td className={wk}>{tot((p) => p.service.lunch.guests)}</td>
            </tr>
            {row("Dinner guests", (p) => p.service.dinner.guests || "\u2014", tot((p) => p.service.dinner.guests))}
            {inputRow("Kids' rodizio", "kidsRodizioByDay")}
            {inputRow("Comp children", "compKidsByDay")}
            {row("Adults / other", (p) => p.types.adults, adults)}
            <tr>
              <td className="whitespace-nowrap pr-3">Lunch rodizio price</td>
              {C.DAYS.map((d, i) => <td key={d} className="px-1 py-0.5 text-right">{C.serviceOf(S, i).lunch ? <input type="number" min={0} step={0.05} aria-label={`Lunch rodizio price ${d}`} placeholder="dinner" className={cell} value={S.lunchRodizioByDay[i] ?? ""} onChange={(e) => setNullable("lunchRodizioByDay", i, e.target.value, false)} /> : <span className="text-zinc-400">{"\u2014"}</span>}</td>)}
              <td className={wk}></td>
            </tr>
            {row("Adult check, lunch", (p) => (p.service.lunch.guests ? money2(p.service.lunch.adultCheck) : "\u2014"))}
            {row("Adult check, dinner", (p) => (p.service.dinner.guests ? money2(p.service.dinner.adultCheck) : "\u2014"))}
            {row("Kids' check, lunch / dinner", (p) => `${p.service.lunch.guests ? money2(p.service.lunch.kidsCheck) : "\u2014"} / ${p.service.dinner.guests ? money2(p.service.dinner.kidsCheck) : "\u2014"}`)}
            {row("Sales, lunch", (p) => (p.service.lunch.guests ? money2(p.service.lunch.sales) : "\u2014"), money2(tot((p) => p.service.lunch.sales)))}
            {row("Sales, dinner", (p) => (p.service.dinner.guests ? money2(p.service.dinner.sales) : "\u2014"), money2(tot((p) => p.service.dinner.sales)))}
            {row("Sales, day", (p) => money2(p.salesByHour.reduce((x, y) => x + y, 0)), money2(sales))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
        <label className="text-xs text-zinc-600 dark:text-zinc-300">Adult average check (all-in, dinner)
          <div className="mt-1 flex items-center gap-1">
            <input type="number" min={0} step={0.5} aria-label="Adult average check" placeholder="from prices" className={cell} value={S.avgCheckOverride ?? ""} onChange={(e) => onChange({ ...S, avgCheckOverride: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
            {S.avgCheckOverride !== null ? <button type="button" className={btnSm} onClick={() => onChange({ ...S, avgCheckOverride: null })}>use prices</button> : <span className="text-zinc-500">prices: {money2(C.salesFor(S, 1, 8))}</span>}
          </div>
        </label>
        <label className="text-xs text-zinc-600 dark:text-zinc-300">Kids&rsquo; rodizio check (all-in, dinner; comp $0)
          <input type="number" min={0} step={0.01} aria-label="Kids rodizio check" className={`${cell} mt-1 block`} value={S.kidsCheck} onChange={(e) => onChange({ ...S, kidsCheck: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Week: {adults} adults, {kids} kids&rsquo; rodizio, {comp} comp children = {guests} guests, {money2(sales)} sales ({money2(guests > 0 ? sales / guests : 0)} per guest). Lunch adults pay the lunch rodizio price plus the same drinks/dessert add-on dinner implies (adult check minus the dinner rodizio price); lunch kids pay half the lunch price plus the same kids&rsquo; add-on as dinner. Kids and comp children are split between lunch and dinner in proportion to the guests in each, and count toward guests in the room, staffing and labor hours per guest.
      </p>
    </div>
  );
}
