/**
 * The concept's schedule edits in layers, each against the original imported schedule, and what the program still
 * adds or saves on top of the combined edit:
 *  (a) training hours removed and a 3-hour weekend dinner host 5-8pm Fri-Sun;
 *  (b) the weekend kitchen cut to two cook shifts a day (Fri 9-3 & 5-9, Sat 9-3 & 2-8, Sun 9-3 & 2-7; dishwashers unchanged);
 *  (c) both.
 * Plus a weekend-only (Fri-Sun) breakdown of the program vs your (c) schedule, by position. Pure.
 */
import * as C from "./churrasco";
import { conceptSettings, conceptScheduleCsv, withConceptScheduleVariant, type ConceptScheduleVariant } from "./concept";
import { parseScheduleCsv } from "./schedule-import";
import { priceShifts } from "./schedule-compare";
import { compareProgram } from "./program-schedule";

export type LayerRow = {
  id: "original" | "a" | "b" | "c";
  variant: ConceptScheduleVariant;
  label: string;
  hours: number;
  labor: number;
  allInPct: number;
  /** Saved against the original imported schedule (positive = saved). */
  savedHours: number;
  savedLabor: number;
  savedAnnual: number;
  programHours: number;
  programLabor: number;
  programAllInPct: number;
  /** Program savings against this layer's schedule (positive = program saves). */
  programSavings: number;
  programSavingsAnnual: number;
};
export type WeekendBreakdown = {
  days: { day: number; yoursHours: number; programHours: number; yoursLabor: number; programLabor: number; savingsLabor: number }[];
  yoursHours: number;
  programHours: number;
  yoursLabor: number;
  programLabor: number;
  savingsLabor: number;
  positions: { key: string; label: string; yoursHours: number; programHours: number; yoursLabor: number; programLabor: number; deltaHours: number; deltaLabor: number }[];
};
export type KitchenDay = { day: number; yoursHours: number; yoursLabor: number; newHours: number; newLabor: number; savedHours: number; savedLabor: number };
export type ConceptLayers = { layers: LayerRow[]; weekend: WeekendBreakdown; kitchen: KitchenDay[] };

const r2 = (n: number) => Math.round(n * 100) / 100;

const LAYER_DEFS: { id: LayerRow["id"]; variant: ConceptScheduleVariant; label: string }[] = [
  { id: "original", variant: "original", label: "Your previous imported schedule (with training, 2-hour Fri/Sat host)" },
  { id: "a", variant: "edited", label: "(a) Training hours out + 3-hour weekend host 5-8pm" },
  { id: "b", variant: "kitchen", label: "(b) Weekend kitchen cut to 2 cook shifts a day" },
  { id: "c", variant: "both", label: "(c) Both combined" },
];

export function conceptLayers(): ConceptLayers {
  const base = conceptSettings();
  const run = (v: ConceptScheduleVariant) => {
    const S = withConceptScheduleVariant(base, v);
    return { S, c: compareProgram(S, parseScheduleCsv(conceptScheduleCsv(v)).shifts) };
  };
  const runs = new Map(LAYER_DEFS.map((l) => [l.id, run(l.variant)]));
  const o = runs.get("original")!.c;
  const layers: LayerRow[] = LAYER_DEFS.map((l) => {
    const c = runs.get(l.id)!.c;
    return {
      id: l.id,
      variant: l.variant,
      label: l.label,
      hours: c.yours.staffHours,
      labor: c.yours.staffLabor,
      allInPct: c.yours.allInPct,
      savedHours: r2(o.yours.staffHours - c.yours.staffHours),
      savedLabor: r2(o.yours.staffLabor - c.yours.staffLabor),
      savedAnnual: r2((o.yours.staffLabor - c.yours.staffLabor) * 52),
      programHours: c.program.staffHours,
      programLabor: c.program.staffLabor,
      programAllInPct: c.program.allInPct,
      programSavings: c.savings.labor,
      programSavingsAnnual: c.savings.annual,
    };
  });

  const c = runs.get("c")!.c;
  const wk = c.days.filter((d) => d.day >= 4);
  const sum = (f: (d: (typeof wk)[number]) => number) => r2(wk.reduce((a, d) => a + f(d), 0));
  const weekend: WeekendBreakdown = {
    days: wk.map((d) => ({ day: d.day, yoursHours: d.yours.hours, programHours: d.program.hours, yoursLabor: r2(d.yours.labor), programLabor: r2(d.program.labor), savingsLabor: r2(d.savingsLabor) })),
    yoursHours: sum((d) => d.yours.hours),
    programHours: sum((d) => d.program.hours),
    yoursLabor: sum((d) => d.yours.labor),
    programLabor: sum((d) => d.program.labor),
    savingsLabor: sum((d) => d.savingsLabor),
    positions: [],
  };
  // Position weekend hours: the priced shifts of each schedule, Fri-Sun only.
  const acc = new Map<string, WeekendBreakdown["positions"][number]>();
  const bucket = (k: string) => {
    let b = acc.get(k);
    if (!b) acc.set(k, (b = { key: k, label: k === "training" ? "Trainees" : C.positionLabel(k as C.PositionId).replace(" table cook", " cook"), yoursHours: 0, programHours: 0, yoursLabor: 0, programLabor: 0, deltaHours: 0, deltaLabor: 0 }));
    return b;
  };
  const Sc = runs.get("c")!.S;
  for (const x of priceShifts(Sc, parseScheduleCsv(conceptScheduleCsv("both")).shifts, c.weekStart)) {
    if (x.mgmt || x.day < 4) continue;
    const b = bucket(x.training ? "training" : x.position);
    b.yoursHours += x.hours;
    b.yoursLabor += x.hours * x.rate;
  }
  // The program's shifts carry the rates the comparison prices them at.
  for (const x of priceShifts(Sc, c.shifts, c.weekStart)) {
    if (x.mgmt || x.day < 4) continue;
    const b = bucket(x.training ? "training" : x.position);
    b.programHours += x.hours;
    b.programLabor += x.hours * x.rate;
  }
  weekend.positions = [...acc.values()]
    .map((b) => ({ ...b, yoursHours: r2(b.yoursHours), programHours: r2(b.programHours), yoursLabor: r2(b.yoursLabor), programLabor: r2(b.programLabor), deltaHours: r2(b.programHours - b.yoursHours), deltaLabor: r2(b.programLabor - b.yoursLabor) }))
    .sort((a, b) => a.deltaLabor - b.deltaLabor);

  // Kitchen (cooks) per weekend day, original -> kitchen cut (dishwashers excluded: kept as they are).
  const orig = parseScheduleCsv(conceptScheduleCsv("original")).shifts;
  const cut = parseScheduleCsv(conceptScheduleCsv("kitchen")).shifts;
  const cookSum = (list: typeof orig, date: string) => {
    const xs = list.filter((s) => s.date === date && s.position === "salad");
    return { h: xs.reduce((a, s) => a + (s.end - s.start) / 60, 0), d: xs.reduce((a, s) => a + ((s.end - s.start) / 60) * (s.wage ?? base.wages.salad), 0) };
  };
  const kitchen: KitchenDay[] = [4, 5, 6].map((day) => {
    const date = new Date(Date.parse("2026-12-07T00:00:00Z") + day * 86_400_000).toISOString().slice(0, 10);
    const y = cookSum(orig, date);
    const n = cookSum(cut, date);
    return { day, yoursHours: r2(y.h), yoursLabor: r2(y.d), newHours: r2(n.h), newLabor: r2(n.d), savedHours: r2(y.h - n.h), savedLabor: r2(y.d - n.d) };
  });
  return { layers, weekend, kitchen };
}
