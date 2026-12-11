/**
 * "Program schedule vs your schedule": build the tracker's recommended week for a concept (hours of service,
 * required shifts, a server at every open, the hourly guest curve, salaried managers fixed) as the leanest
 * schedule that still covers service and meets the all-in labor % target, then compare it with an imported
 * schedule: hourly hours and labor $, all-in labor %, savings a week and a year, and where the hours moved.
 *
 * The program schedule is the first rung of a ladder that meets the target. Rung 0 is the tracker's staffing
 * rules as written; each later rung relaxes one more thing, least harmful first. If no rung reaches the target,
 * the leanest rung is the closest feasible and the drivers of that floor are reported. Pure.
 */
import * as C from "./churrasco";
import type { ImportedShift } from "./schedule-import";
import { analyzeSchedule, priceShifts, weekStartOf } from "./schedule-compare";
import { shiftCost, shiftHours } from "./shift-summary";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const off = { weekday: false, weekend: false };

export type Rung = { id: string; label: string; detail: string; patch: Partial<C.Settings> };
/** Cumulative relaxations, least harmful first. Each rung includes everything above it. */
export const PROGRAM_RUNGS: Rung[] = [
  { id: "rules", label: "Staffing rules as written", detail: "2 gauchos + 2 servers per 50 guests in the room (25-guest steps), at least 2 of each, everyone also works the setup hour, host/busser/trainee/extra gaucho on weekends, a salad cook and dishwasher each service.", patch: {} },
  { id: "req", label: "Required setup shifts count toward the floor", detail: "A required prep gaucho or cook who is on the floor at open is one of the people the ratio asks for (and a required cook covers the salad table), so they aren't doubled.", patch: { requiredCoverage: true } },
  { id: "extras", label: "No trainee, host or busser", detail: "Servers seat and bus; no trainee gaucho. These are the weekend-only add-ons.", patch: { host: off, busser: off, trainee: off } },
  { id: "setup", label: "Floor staff start at open (no setup hour)", detail: "Gauchos, servers and the dishwasher start when the service opens; the required prep shifts and the salad cook cover setup.", patch: { floorSetup: false } },
  { id: "weekend", label: "No extra weekend gaucho or server", detail: "Weekend staffing follows the same ratio as weeknights.", patch: { weekendExtraGauchos: 0, weekendExtraServers: 0 } },
  { id: "min", label: "At least 1 gaucho + 1 server (ratio unchanged)", detail: "The minimum on the floor drops from 2 to 1; above 25 guests in the room the 2-per-50 ratio still adds people.", patch: { minGauchos: 1, minServers: 1 } },
  { id: "ratio", label: "1 gaucho + 1 server per 50 guests in the room", detail: "The leanest the tracker goes: half the ratio.", patch: { gauchosPerBlock: 1, serversPerBlock: 1 } },
];

export type Totals = { hourlyHours: number; hourlyLabor: number; trainingHours: number; trainingLabor: number; /** hourly + training */ staffHours: number; staffLabor: number; managerLabor: number; allInLabor: number; allInPct: number; hourlyOnlyPct: number };
export type DayComparison = {
  day: number;
  date: string;
  service: string;
  guestsLunch: number;
  guestsDinner: number;
  guests: number;
  salesLunch: number;
  salesDinner: number;
  sales: number;
  yours: { hours: number; labor: number; allInPct: number; hourlyOnlyPct: number };
  program: { hours: number; labor: number; allInPct: number; hourlyOnlyPct: number };
  /** Hours and labor $ you save (negative = the program adds). Hourly staff plus training. */
  savingsHours: number;
  savingsLabor: number;
  /** Guests in the room at the busiest hour, and who is on then. */
  peak: { hour: string; guests: number; yoursGauchos: number; programGauchos: number; yoursServers: number; programServers: number; rulesGauchos: number; rulesServers: number };
};
export type PositionChange = { key: string; label: string; yoursHours: number; programHours: number; yoursLabor: number; programLabor: number; deltaHours: number; deltaLabor: number; byDay: number[] };
export type LadderRow = { id: string; label: string; detail: string; hourlyHours: number; hourlyLabor: number; allInLabor: number; allInPct: number; /** Weekly and yearly $ saved against your schedule (hourly staff incl. trainees). */ savingsLabor: number; savingsAnnual: number; meets: boolean; chosen: boolean };
export type ProgramComparison = {
  weekStart: string;
  target: number;
  salaried: boolean;
  managerLabor: number;
  sales: number;
  guests: number;
  yours: Totals;
  program: Totals;
  savings: { hours: number; labor: number; annual: number; pctPoints: number };
  days: DayComparison[];
  positions: PositionChange[];
  ladder: LadderRow[];
  chosen: Rung;
  chosenIndex: number;
  /** Coverage added back on top of the chosen rung while the week stays at or under the target. */
  addBacks: string[];
  /** The chosen rung reaches the all-in target. */
  meetsTarget: boolean;
  notes: string[];
  changes: string[];
  drivers: string[];
  /** The program's shifts, as a schedule you can download. */
  shifts: ImportedShift[];
  settings: C.Settings;
};

const POS_LABEL = (key: string) => (key === "training" ? "Trainees" : C.positionLabel(key as C.PositionId).replace(" table cook", " cook"));
const money0 = (n: number) => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const hrs = (n: number) => `${r1(Math.abs(n))} hrs`;

function apply(S: C.Settings, rungIndex: number): C.Settings {
  return C.sanitizeSettings({ ...S, ...PROGRAM_RUNGS.slice(0, rungIndex + 1).reduce((a, r) => ({ ...a, ...r.patch }), {} as Partial<C.Settings>) });
}

const clock = (grid: number) => {
  const m = Math.round((10 + grid) * 60);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${((h + 11) % 12) + 1}${mm ? ":" + String(mm).padStart(2, "0") : ""}${h >= 12 ? "pm" : "am"}`;
};

const hasRequiredHost = (s: C.Settings) => (s.requiredShifts ?? []).some((r) => r.position === "host" && !r.openingServer);

export function compareProgram(S: C.Settings, imported: ImportedShift[], weekStartIn?: string): ProgramComparison {
  const weekStart = weekStartIn ?? weekStartOf(imported);
  const yoursA = analyzeSchedule(S, imported, weekStart);
  const priced = priceShifts(S, imported, weekStart);
  const salaried = S.managerWeeklySalary !== null && S.managerWeeklySalary !== undefined;
  // Managers are fixed: the same pay in both schedules, spread over the days by your manager hours.
  const managerByDay = yoursA.days.map((d) => d.mgmtLabor);
  const managerLabor = managerByDay.reduce((a, b) => a + b, 0);
  const sales = yoursA.week.sales;
  const target = S.targetPct;

  const evaluate = (Sx: C.Settings) => {
    const plan = C.planWeek(Sx, weekStart);
    const lines = plan.days.map((d) => d.lines);
    const hourlyHours = lines.reduce((a, l) => a + l.hourlyHours, 0);
    const hourlyLabor = lines.reduce((a, l) => a + l.hourly, 0);
    const trainingHours = lines.reduce((a, l) => a + l.trainingHours, 0);
    const trainingLabor = lines.reduce((a, l) => a + l.training, 0);
    const allIn = hourlyLabor + trainingLabor + managerLabor;
    return { plan, hourlyHours, hourlyLabor, trainingHours, trainingLabor, allIn, pct: sales > 0 ? allIn / sales : 0 };
  };
  const results = PROGRAM_RUNGS.map((_, i) => evaluate(apply(S, i)));
  let chosenIndex = results.findIndex((r) => r.pct <= target + 1e-9);
  const meetsTarget = chosenIndex >= 0;
  if (!meetsTarget) chosenIndex = results.length - 1;
  // Spend the headroom under the target on coverage, most valuable first, while the week stays at or under it.
  let Sp = apply(S, chosenIndex);
  let pr = results[chosenIndex];
  const addBacks: string[] = [];
  if (meetsTarget) {
    const addBackList: { label: string; patch: Partial<C.Settings> }[] = [
      { label: "extra weekend gaucho back", patch: { weekendExtraGauchos: S.weekendExtraGauchos } },
      { label: "extra weekend server back", patch: { weekendExtraServers: S.weekendExtraServers } },
      { label: "minimum of 2 servers back", patch: { minServers: S.minServers } },
      { label: "minimum of 2 gauchos back", patch: { minGauchos: S.minGauchos } },
      // With a required weekend dinner host (e.g. 5-8pm Fri-Sun) the rules' full weekend host is not added back: the
      // required host is the host both schedules agreed on.
      ...(hasRequiredHost(S) ? [] : [{ label: "weekend host back", patch: { host: S.host } }]),
      { label: "gauchos and servers work the setup hour again", patch: { floorSetup: S.floorSetup } },
    ];
    for (const ab of addBackList) {
      const cand = C.sanitizeSettings({ ...Sp, ...ab.patch });
      const r = evaluate(cand);
      if (r.allIn > pr.allIn + 0.01 && r.pct <= target + 1e-9) {
        Sp = cand;
        pr = r;
        addBacks.push(ab.label);
      }
    }
  }
  const ladder: LadderRow[] = PROGRAM_RUNGS.map((r, i) => ({ id: r.id, label: r.label, detail: r.detail, hourlyHours: r1(results[i].hourlyHours + results[i].trainingHours), hourlyLabor: r2(results[i].hourlyLabor + results[i].trainingLabor), allInLabor: r2(results[i].allIn), allInPct: results[i].pct, savingsLabor: 0, savingsAnnual: 0, meets: results[i].pct <= target + 1e-9, chosen: i === chosenIndex }));

  const totals = (hourlyHours: number, hourlyLabor: number, trainingHours: number, trainingLabor: number): Totals => ({
    hourlyHours: r2(hourlyHours),
    hourlyLabor: r2(hourlyLabor),
    trainingHours: r2(trainingHours),
    trainingLabor: r2(trainingLabor),
    staffHours: r2(hourlyHours + trainingHours),
    staffLabor: r2(hourlyLabor + trainingLabor),
    managerLabor: r2(managerLabor),
    allInLabor: r2(hourlyLabor + trainingLabor + managerLabor),
    allInPct: sales > 0 ? (hourlyLabor + trainingLabor + managerLabor) / sales : 0,
    hourlyOnlyPct: sales > 0 ? hourlyLabor / sales : 0,
  });
  const yw = yoursA.week;
  for (const l of ladder) {
    l.savingsLabor = r2(yw.hourlyLabor + yw.trainingLabor - l.hourlyLabor);
    l.savingsAnnual = r2(l.savingsLabor * 52);
  }
  const yours = totals(yw.hourlyHours, yw.hourlyLabor, yw.trainingHours, yw.trainingLabor);
  const program = totals(pr.hourlyHours, pr.hourlyLabor, pr.trainingHours, pr.trainingLabor);
  const savings = { hours: r2(yours.staffHours - program.staffHours), labor: r2(yours.staffLabor - program.staffLabor), annual: r2((yours.staffLabor - program.staffLabor) * 52), pctPoints: (yours.allInPct - program.allInPct) * 100 };

  // Per day.
  const days: DayComparison[] = C.DAYS.map((_, d) => {
    const ya = yoursA.days[d];
    const pd = pr.plan.days[d];
    const f = pd.forecast;
    const pl = pd.lines;
    const programLabor = pl.hourly + pl.training;
    const yoursLabor = ya.hourlyLabor + ya.trainingLabor;
    const mgr = managerByDay[d];
    // Peak: the grid hour with the most guests in the room.
    const inRoom = C.guestsInHouse(f.arrivals, S.dwellMinutes);
    const peakH = inRoom.reduce((best, g, h) => (g > inRoom[best] ? h : best), 0);
    const t = peakH + 0.5;
    const clockMin = (10 + t) * 60;
    const yoursOn = (pos: C.PositionId) => priced.filter((s) => s.day === d && !s.mgmt && !s.training && s.position === pos && s.start <= clockMin && s.end > clockMin).length;
    const progOn = (pos: C.PositionId) => pd.shifts.filter((s) => !s.onCall && !s.mgmt && !s.training && s.position === pos && s.start <= t && s.end > t).length;
    const rules = C.staffingNeed(S, d, inRoom);
    return {
      day: d,
      date: pd.date,
      service: C.describeService(C.serviceOf(S, d)),
      guestsLunch: f.service.lunch.guests,
      guestsDinner: f.service.dinner.guests,
      guests: pd.guests,
      salesLunch: r2(f.service.lunch.sales),
      salesDinner: r2(f.service.dinner.sales),
      sales: r2(pd.sales),
      yours: { hours: r2(ya.hourlyHours + ya.trainingHours), labor: r2(yoursLabor), allInPct: pd.sales > 0 ? (yoursLabor + mgr) / pd.sales : 0, hourlyOnlyPct: pd.sales > 0 ? ya.hourlyLabor / pd.sales : 0 },
      program: { hours: r2(pl.hourlyHours + pl.trainingHours), labor: r2(programLabor), allInPct: pd.sales > 0 ? (programLabor + mgr) / pd.sales : 0, hourlyOnlyPct: pd.sales > 0 ? pl.hourly / pd.sales : 0 },
      savingsHours: r2(ya.hourlyHours + ya.trainingHours - (pl.hourlyHours + pl.trainingHours)),
      savingsLabor: r2(yoursLabor - programLabor),
      peak: { hour: clock(peakH), guests: inRoom[peakH], yoursGauchos: yoursOn("gaucho"), programGauchos: progOn("gaucho"), yoursServers: yoursOn("server"), programServers: progOn("server"), rulesGauchos: rules.gaucho[peakH], rulesServers: rules.server[peakH] },
    };
  });

  // By position and day: hourly staff (managers excluded); trainees are their own line.
  const keyOf = (pos: C.PositionId, training: boolean) => (training ? "training" : pos);
  const acc = new Map<string, PositionChange>();
  const bucket = (k: string) => {
    let b = acc.get(k);
    if (!b) acc.set(k, (b = { key: k, label: POS_LABEL(k), yoursHours: 0, programHours: 0, yoursLabor: 0, programLabor: 0, deltaHours: 0, deltaLabor: 0, byDay: new Array(7).fill(0) }));
    return b;
  };
  for (const s of priced) {
    if (s.mgmt) continue;
    const b = bucket(keyOf(s.position, s.training));
    b.yoursHours += s.hours;
    b.yoursLabor += s.hours * s.rate;
    b.byDay[s.day] -= s.hours; // program minus yours, filled below
  }
  pr.plan.days.forEach((pd, d) => {
    for (const sh of pd.shifts) {
      if (sh.onCall || sh.mgmt) continue;
      const b = bucket(keyOf(sh.position, !!sh.training));
      const h = shiftHours(sh);
      b.programHours += h;
      b.programLabor += shiftCost(sh, C.NO_OT);
      b.byDay[d] += h;
    }
  });
  const positions = [...acc.values()].map((b) => ({ ...b, yoursHours: r2(b.yoursHours), programHours: r2(b.programHours), yoursLabor: r2(b.yoursLabor), programLabor: r2(b.programLabor), deltaHours: r2(b.programHours - b.yoursHours), deltaLabor: r2(b.programLabor - b.yoursLabor), byDay: b.byDay.map(r2) })).sort((a, b) => a.deltaLabor - b.deltaLabor);

  // Plain-language changes.
  const dayList = (byDay: number[], sign: 1 | -1) => byDay.map((v, i) => ({ v, i })).filter((x) => x.v * sign >= 1).sort((a, b) => b.v * sign - a.v * sign).slice(0, 4).map((x) => `${C.DAY_SHORT[x.i]} ${r1(Math.abs(x.v))}`).join(", ");
  const changes: string[] = [];
  for (const p of positions.filter((p) => p.deltaHours <= -1 || p.deltaLabor <= -25)) {
    const where = dayList(p.byDay, -1);
    changes.push(`${p.label}: shaved ${hrs(p.deltaHours)} (${money0(-p.deltaLabor)}) a week${where ? ` - ${where} hrs` : ""}.`);
  }
  for (const p of [...positions].reverse().filter((p) => p.deltaHours >= 1 || p.deltaLabor >= 25)) {
    const where = dayList(p.byDay, 1);
    changes.push(`${p.label}: added ${hrs(p.deltaHours)} (${money0(p.deltaLabor)}) a week${where ? ` - ${where} hrs` : ""}.`);
  }
  const hasReqHost = (S.requiredShifts ?? []).some((r) => r.position === "host" && !r.openingServer);
  const applied = PROGRAM_RUNGS.slice(1, chosenIndex + 1).map((r) => (r.id === "extras" && hasReqHost ? "no trainee, rules' weekend host or busser (the required weekend dinner host stays)" : r.label.toLowerCase()));
  const notes: string[] = [
    `Managers are ${salaried ? "salaried" : "paid their usual rate"}: ${money0(managerLabor)} a week in both schedules (${r1((managerLabor / Math.max(1, sales)) * 100)}% of sales), spread over the days by your manager hours, and the hours are not changed.`,
    `Program schedule = hours of service, required shifts, a server at every service open, the guest curve (dinner peak 5-7pm) and the lunch/dinner split, staffed from the tracker's rules${applied.length ? ` with these relaxations: ${applied.join("; ")}` : " as written"}${addBacks.length ? `; then, with the headroom under the target, ${addBacks.join(", ")}` : ""}.`,
    `Both schedules are priced at the same hourly rates (the file's rates by position). Savings compare hourly staff including trainees; the all-in % add the same managers' pay to each.`,
  ];

  // What drives the floor.
  const progShifts = pr.plan.days.flatMap((pd) => pd.shifts.filter((s) => !s.onCall && !s.mgmt));
  const sumBy = (f: (s: C.Shift) => boolean) => ({ h: progShifts.filter(f).reduce((a, s) => a + shiftHours(s), 0), c: progShifts.filter(f).reduce((a, s) => a + shiftCost(s, C.NO_OT), 0) });
  const req = sumBy((s) => !!s.required && s.position !== "host");
  const reqHost = sumBy((s) => !!s.required && s.position === "host");
  const dish = sumBy((s) => s.position === "dish" && !s.required);
  const salad = sumBy((s) => s.position === "salad" && !s.required);
  const floorPeople = sumBy((s) => (s.position === "gaucho" || s.position === "server") && !s.required);
  const pctOf2 = (n: number, d: number) => `${r1((n / Math.max(1, d)) * 100)}%`;
  const pctOf = (n: number) => `${r1((n / Math.max(1, sales)) * 100)}%`;
  const room = sales * target - managerLabor;
  const drivers: string[] = [
    `Weekly sales ${money0(sales)}; ${r1(target * 100)}% all-in is ${money0(sales * target)}. Salaried managers take ${money0(managerLabor)} (${pctOf(managerLabor)}), leaving ${money0(room)} for every hourly dollar.`,
    `Fixed before any guest-driven staffing: required prep shifts ${hrs(req.h)} / ${money0(req.c)} (${pctOf(req.c)}),${reqHost.h > 0 ? ` required weekend dinner host ${hrs(reqHost.h)} / ${money0(reqHost.c)},` : ""} dishwasher ${hrs(dish.h)} / ${money0(dish.c)}, salad cook at dinner ${hrs(salad.h)} / ${money0(salad.c)}.`,
    `Gauchos and servers on the floor (not required shifts): ${hrs(floorPeople.h)} / ${money0(floorPeople.c)} in the program schedule.`,
  ];
  // Weeknights (Mon-Thu) on their own: managers' pay plus the required prep shifts, as a share of those nights' sales.
  const nightSales = days.slice(0, 4).reduce((a, d) => a + d.sales, 0);
  const nightFixed = managerByDay.slice(0, 4).reduce((a, b) => a + b, 0) + pr.plan.days.slice(0, 4).reduce((a, pd) => a + pd.shifts.filter((x) => x.required && !x.onCall).reduce((b, x) => b + shiftCost(x, C.NO_OT), 0), 0);
  if (nightSales > 0) drivers.push(`Mon-Thu can't reach ${r1(target * 100)}% on their own: those nights sell ${money0(nightSales)}, and managers plus the required prep shifts alone are ${money0(nightFixed)} (${pctOf2(nightFixed, nightSales)}) before any gaucho, server, dishwasher or salad cook. Fri-Sun sales carry the week.`);
  const first = results[0];
  if (!meetsTarget) drivers.push(`Even the leanest rung is ${r1(pr.pct * 100)}% all-in against ${r1(target * 100)}%; the floor is set by the items above plus one gaucho and one server on whenever a service is open.`);
  else drivers.push(`The tracker's staffing rules as written would be ${money0(first.hourlyLabor + first.trainingLabor)} of hourly pay (${r1(first.pct * 100)}% all-in): ${money0(first.hourlyLabor + first.trainingLabor - (pr.hourlyLabor + pr.trainingLabor))} more than the program schedule. The rules, not the guest count, are what make 30% hard.`);

  // The program's shifts as a downloadable schedule (one row per shift, named by position/person).
  const toMin = (g: number) => Math.round((10 + g) * 60);
  const shifts: ImportedShift[] = pr.plan.days.flatMap((pd, d) =>
    pd.shifts
      .filter((s) => !s.onCall && !s.mgmt && s.end > s.start)
      .map((s) => ({ person: s.person ?? s.name, role: s.training ? "Server training" : s.position === "salad" ? "Line Cook" : C.positionLabel(s.position), position: s.position, training: !!s.training, mgmt: false, date: pd.date, start: toMin(s.start), end: toMin(s.end), wage: s.wage })),
  );

  return {
    weekStart,
    target,
    salaried,
    managerLabor: r2(managerLabor),
    sales: r2(sales),
    guests: yoursA.week.guests,
    yours,
    program,
    savings,
    days,
    positions,
    ladder,
    chosen: PROGRAM_RUNGS[chosenIndex],
    chosenIndex,
    addBacks,
    meetsTarget,
    notes,
    changes,
    drivers,
    shifts,
    settings: Sp,
  };
}
