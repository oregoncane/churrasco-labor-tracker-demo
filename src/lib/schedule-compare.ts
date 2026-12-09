/**
 * Test a real schedule against the tracker: for each day and the week, the forecast guests and sales,
 * the hours and labor you scheduled, the hours the labor % and SPLH targets suggest, over/under,
 * labor % and SPLH of your schedule, overtime under the chosen state's rule, and which positions are
 * over or under what the staffing rules ask for. Pure.
 */
import * as C from "./churrasco";
import { blendedRate, dayBudget, weekBudget, type DayBudget, type ProductivityTarget } from "./labor-budget";
import { weekPay, type DayHours } from "./overtime";
import type { ImportedShift } from "./schedule-import";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const isoAdd = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Grid hour h covers [10am + h, 11am + h): hours of the day it runs from and to. */
const GRID_START = 10;

export type PricedShift = ImportedShift & { hours: number; rate: number; rateSource: "file" | "default" | "salaried-default"; day: number };
export type PositionDay = { position: C.PositionId; scheduled: number; needed: number; short: number; extra: number; outside: number; peakNeeded: number; peakScheduled: number; training: number; status: "ok" | "under" | "over" | "mixed" | "none" };
export type DayAnalysis = {
  day: number;
  date: string;
  closed: boolean;
  service: string;
  guests: number;
  sales: number;
  /** Hours scheduled: everyone except management and training (the day view), and the other lines. */
  hourlyHours: number;
  mgmtHours: number;
  trainingHours: number;
  totalHours: number;
  hourlyLabor: number;
  mgmtLabor: number;
  trainingLabor: number;
  totalLabor: number;
  overtimeHours: number;
  overtimePremium: number;
  budget: DayBudget;
  /** Hours the tracker's own staffing rules would schedule (hourly staff), for comparison. */
  rulePlanHours: number;
  laborPct: number;
  allInPct: number;
  splh: number;
  allInSplh: number;
  positions: PositionDay[];
};
export type PersonWeek = { name: string; role: string; hours: number; days: number; rate: number; rateSource: string; exempt: boolean; overtime: number; double: number; premium: number; status: "ok" | "near" | "overtime" };
export type ScheduleAnalysis = {
  weekStart: string;
  days: DayAnalysis[];
  week: DayAnalysis & { budget: ReturnType<typeof weekBudget> };
  people: PersonWeek[];
  rule: string;
  rate: number;
  defaultRatePeople: string[];
  findings: string[];
  targets: { laborPct: number; splh: number; hoursPerGuest: number; productivity: ProductivityTarget; excludeMgmt: boolean; /** Managers are on a fixed weekly salary. */ salaried?: boolean; /** Labor hours per guest counts hourly staff only. */ hourlyHrsScope?: boolean };
};

/** The Monday on or before the earliest shift date. */
export function weekStartOf(shifts: ImportedShift[]): string {
  const first = shifts.map((s) => s.date).sort()[0];
  return first ? C.mondayOf(first) : C.mondayOf(new Date().toISOString().slice(0, 10));
}

export function priceShifts(S: C.Settings, shifts: ImportedShift[], weekStart: string): PricedShift[] {
  const out: PricedShift[] = [];
  for (const s of shifts) {
    const day = Math.round((Date.parse(`${s.date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);
    if (day < 0 || day > 6) continue;
    const fallback = s.mgmt ? S.wages.manager : s.training ? S.traineeWage : S.wages[s.position];
    const rate = s.wage && s.wage > 0 ? s.wage : fallback;
    out.push({ ...s, hours: (s.end - s.start) / 60, rate, rateSource: s.wage && s.wage > 0 ? "file" : s.mgmt ? "salaried-default" : "default", day });
  }
  return out;
}

/** Person-hours on each grid hour (10am-10pm) from a set of shifts, as fractional overlaps. */
function gridHours(shifts: PricedShift[]): { grid: number[]; outside: number } {
  const grid = new Array(C.CLOSE).fill(0);
  let outside = 0;
  for (const s of shifts) {
    const a = s.start / 60;
    const b = s.end / 60;
    let inside = 0;
    for (let h = 0; h < C.CLOSE; h++) {
      const o = Math.max(0, Math.min(b, GRID_START + h + 1) - Math.max(a, GRID_START + h));
      grid[h] += o;
      inside += o;
    }
    outside += b - a - inside;
  }
  return { grid, outside };
}

export function analyzeSchedule(S: C.Settings, imported: ImportedShift[], weekStartIn?: string): ScheduleAnalysis {
  const weekStart = weekStartIn ?? weekStartOf(imported);
  const priced = priceShifts(S, imported, weekStart);
  const plan = C.planWeek(S, weekStart);
  const policy = C.otPolicyOf(S);
  // Salaried managers: hours and rates count hourly staff only; manager (and training) pay is fixed labor $ that
  // still counts in the all-in labor % target. Otherwise the "leave manager & training out" setting decides.
  const salaried = S.managerWeeklySalary !== null && S.managerWeeklySalary !== undefined;
  const exclude = S.budgetExcludeMgmt || salaried;
  const kind = (s: PricedShift) => (s.mgmt ? "mgmt" : s.training ? "training" : "hourly");

  // Weekly pay per person (overtime by the state rule; managers are salaried = exempt).
  const byPerson = new Map<string, PricedShift[]>();
  for (const s of priced) byPerson.set(s.person, [...(byPerson.get(s.person) ?? []), s]);
  const people: PersonWeek[] = [];
  const otByDay = new Map<number, { hours: number; premium: number; kind: Record<string, number> }>();
  for (const [name, list] of byPerson) {
    const hours = list.reduce((a, s) => a + s.hours, 0);
    const rate = hours > 0 ? list.reduce((a, s) => a + s.rate * s.hours, 0) / hours : 0;
    const exempt = list.every((s) => s.mgmt);
    const days: DayHours[] = list.map((s) => ({ date: s.date, hours: s.hours }));
    const w = weekPay(days, rate, policy, { exempt });
    const hypo = exempt ? weekPay(days, rate, policy) : w;
    for (const d of w.days) {
      const di = Math.round((Date.parse(`${d.date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);
      const prem = d.overtime * rate * 0.5 + d.double * rate;
      if (d.overtime + d.double > 0) {
        const cur = otByDay.get(di) ?? { hours: 0, premium: 0, kind: {} };
        cur.hours += d.overtime + d.double;
        cur.premium += prem;
        const k = list.some((s) => kind(s) === "hourly") ? "hourly" : kind(list[0]);
        cur.kind[k] = (cur.kind[k] ?? 0) + prem;
        otByDay.set(di, cur);
      }
    }
    const hOt = hypo.overtime + hypo.double;
    people.push({
      name,
      role: [...new Set(list.map((s) => s.role))].join(" + "),
      hours: r2(hours),
      days: new Set(list.map((s) => s.date)).size,
      rate: r2(rate),
      rateSource: list.every((s) => s.rateSource === "file") ? "from file" : list.some((s) => s.rateSource === "file") ? "partly default" : exempt ? "salaried (default rate)" : "tracker default",
      exempt,
      overtime: r2(hOt),
      double: r2(hypo.double),
      premium: r2(hypo.premium),
      status: hOt > 0 ? "overtime" : hours >= 36 ? "near" : "ok",
    });
  }
  people.sort((a, b) => b.hours - a.hours);

  // All-in: the average rate includes managers and training, so hours by labor % pays for everyone.
  const rated = exclude ? priced.filter((s) => kind(s) === "hourly") : priced;
  const rate = blendedRate(rated.map((s) => ({ hours: s.hours, rate: s.rate })), S.wages.server);
  const t = C.budgetTargetsOf(S, exclude && !salaried);
  const weekMgrHours = priced.filter((s) => kind(s) === "mgmt").reduce((a, s) => a + s.hours, 0);

  const days: DayAnalysis[] = C.DAYS.map((_, d) => {
    const dp = plan.days[d];
    const mine = priced.filter((s) => s.day === d);
    const sum = (f: (s: PricedShift) => number, k?: string) => mine.filter((s) => !k || kind(s) === k).reduce((a, s) => a + f(s), 0);
    const ot = otByDay.get(d) ?? { hours: 0, premium: 0, kind: {} as Record<string, number> };
    const hourlyHours = sum((s) => s.hours, "hourly");
    const mgmtHours = sum((s) => s.hours, "mgmt");
    const trainingHours = sum((s) => s.hours, "training");
    const hourlyLabor = sum((s) => s.hours * s.rate, "hourly") + (ot.kind.hourly ?? 0);
    const mgmtLabor = salaried ? (weekMgrHours > 0 ? (S.managerWeeklySalary! * sum((s) => s.hours, "mgmt")) / weekMgrHours : 0) : sum((s) => s.hours * s.rate, "mgmt");
    const trainingLabor = sum((s) => s.hours * s.rate, "training") + (ot.kind.training ?? 0);
    const countedHours = exclude ? hourlyHours : hourlyHours + mgmtHours + trainingHours;
    const fixedCost = salaried ? mgmtLabor + trainingLabor : 0;
    const fixedHours = salaried && S.hpgScope === "all" ? mgmtHours + trainingHours : 0;
    const budget = dayBudget({ label: C.DAY_SHORT[d], sales: dp.sales, guests: dp.guests, rate, scheduled: countedHours, closed: dp.closed && mine.length === 0, fixedCost, fixedHours }, t);
    const totalLabor = hourlyLabor + mgmtLabor + trainingLabor;
    const totalHours = hourlyHours + mgmtHours + trainingHours;
    // Position coverage against the staffing rules.
    const guestsIn = C.guestsInHouse(dp.forecast.arrivals, S.dwellMinutes);
    const need = C.staffingNeedHours(S, d, guestsIn);
    const positions: PositionDay[] = C.POSITIONS.map((p) => {
      const floor = mine.filter((s) => s.position === p.id && !s.training);
      const { grid, outside } = gridHours(floor);
      const trn = mine.filter((s) => s.position === p.id && s.training).reduce((a, s) => a + s.hours, 0);
      const n = need[p.id];
      const window = n.map((x) => x > 0);
      let needed = 0, short = 0, extra = 0, scheduled = 0;
      for (let h = 0; h < C.CLOSE; h++) {
        scheduled += grid[h];
        if (!window[h]) { continue; }
        needed += n[h];
        short += Math.max(0, n[h] - grid[h]);
        extra += Math.max(0, grid[h] - n[h]);
      }
      const gridOutsideWindow = grid.reduce((a, g, h) => a + (window[h] ? 0 : g), 0);
      const out = outside + gridOutsideWindow;
      scheduled += outside;
      const over = extra + out >= 1.5;
      const under = short >= 1;
      const status: PositionDay["status"] = needed === 0 && scheduled === 0 && trn === 0 ? "none" : under && over ? "mixed" : under ? "under" : over ? "over" : "ok";
      return { position: p.id, scheduled: r2(scheduled), needed: r2(needed), short: r2(short), extra: r2(extra), outside: r2(out), peakNeeded: Math.max(0, ...n), peakScheduled: r1(Math.max(0, ...grid)), training: r2(trn), status };
    });
    return {
      day: d,
      date: dp.date,
      closed: dp.closed,
      service: C.describeService(C.serviceOf(S, d)),
      guests: dp.guests,
      sales: r2(dp.sales),
      hourlyHours: r2(hourlyHours),
      mgmtHours: r2(mgmtHours),
      trainingHours: r2(trainingHours),
      totalHours: r2(totalHours),
      hourlyLabor: r2(hourlyLabor),
      mgmtLabor: r2(mgmtLabor),
      trainingLabor: r2(trainingLabor),
      totalLabor: r2(totalLabor),
      overtimeHours: r2(ot.hours),
      overtimePremium: r2(ot.premium),
      budget,
      rulePlanHours: r2(exclude ? dp.lines.hourlyHours : dp.lines.totalHours),
      laborPct: dp.sales > 0 ? (exclude && !salaried ? hourlyLabor : hourlyLabor + trainingLabor + mgmtLabor) / dp.sales : 0,
      allInPct: dp.sales > 0 ? totalLabor / dp.sales : 0,
      splh: countedHours > 0 ? dp.sales / countedHours : 0,
      allInSplh: totalHours > 0 ? dp.sales / totalHours : 0,
      positions,
    };
  });

  const wk = weekBudget(days.map((d) => d.budget));
  const tot = (f: (d: DayAnalysis) => number) => days.reduce((a, d) => a + f(d), 0);
  const sales = tot((d) => d.sales);
  const counted = tot((d) => (exclude ? d.hourlyHours : d.totalHours));
  const hourlyLabor = tot((d) => d.hourlyLabor);
  const allLabor = tot((d) => d.totalLabor);
  const week: ScheduleAnalysis["week"] = {
    day: -1,
    date: weekStart,
    closed: false,
    service: "Week",
    guests: tot((d) => d.guests),
    sales: r2(sales),
    hourlyHours: r2(tot((d) => d.hourlyHours)),
    mgmtHours: r2(tot((d) => d.mgmtHours)),
    trainingHours: r2(tot((d) => d.trainingHours)),
    totalHours: r2(tot((d) => d.totalHours)),
    hourlyLabor: r2(hourlyLabor),
    mgmtLabor: r2(tot((d) => d.mgmtLabor)),
    trainingLabor: r2(tot((d) => d.trainingLabor)),
    totalLabor: r2(allLabor),
    overtimeHours: r2(tot((d) => d.overtimeHours)),
    overtimePremium: r2(tot((d) => d.overtimePremium)),
    budget: wk,
    rulePlanHours: r2(tot((d) => d.rulePlanHours)),
    laborPct: sales > 0 ? (exclude && !salaried ? hourlyLabor : allLabor) / sales : 0,
    allInPct: sales > 0 ? allLabor / sales : 0,
    splh: counted > 0 ? sales / counted : 0,
    allInSplh: tot((d) => d.totalHours) > 0 ? sales / tot((d) => d.totalHours) : 0,
    positions: C.POSITIONS.map((p) => {
      const rows = days.map((d) => d.positions.find((x) => x.position === p.id)!);
      const sm = (f: (x: PositionDay) => number) => r2(rows.reduce((a, x) => a + f(x), 0));
      const short = sm((x) => x.short), extra = sm((x) => x.extra), outside = sm((x) => x.outside), needed = sm((x) => x.needed), scheduled = sm((x) => x.scheduled);
      const under = short >= 2, over = extra + outside >= 3;
      return { position: p.id, scheduled, needed, short, extra, outside, peakNeeded: Math.max(...rows.map((x) => x.peakNeeded)), peakScheduled: Math.max(...rows.map((x) => x.peakScheduled)), training: sm((x) => x.training), status: needed === 0 && scheduled === 0 ? "none" : under && over ? "mixed" : under ? "under" : over ? "over" : "ok" };
    }),
  };

  const defaultRatePeople = people.filter((p) => !p.exempt && p.rateSource !== "from file").map((p) => p.name);
  const rule = C.otRuleOf(S);
  const analysis: ScheduleAnalysis = { weekStart, days, week, people, rule, rate, defaultRatePeople, findings: [], targets: { ...t, hoursPerGuest: t.hoursPerGuest ?? 0, productivity: t.productivity ?? "splh", excludeMgmt: exclude && !salaried, salaried, hourlyHrsScope: salaried && S.hpgScope === "hourly" } };
  analysis.findings = findingsFor(analysis, S);
  return analysis;
}

const money0 = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const hrs = (n: number) => `${r1(n)} hrs`;
const pct1 = (n: number) => `${(n * 100).toFixed(1)}%`;
const hpg = (hours: number, guests: number) => (guests > 0 ? (hours / guests).toFixed(2) : "n/a");

/** Plain-language takeaways, most important first. */
export function findingsFor(a: ScheduleAnalysis, S: C.Settings): string[] {
  const out: string[] = [];
  const open = a.days.filter((d) => !d.closed || d.hourlyHours > 0);
  const w = a.week;
  const hourlyScope = a.targets.excludeMgmt || !!a.targets.salaried;
  const schedWeek = hourlyScope ? w.hourlyHours : w.totalHours;
  // 1. Week vs suggested.
  if (w.budget.suggested > 0) {
    const v = w.budget.variance ?? 0;
    const scopeLabel = a.targets.salaried ? `hourly staff only; managers salaried at ${money0(S.managerWeeklySalary ?? 0)}/week, fixed` : a.targets.excludeMgmt ? "hourly only, excl. manager & training" : "all-in, incl. manager & training";
    const prod = a.targets.productivity;
    const prodText = [prod !== "hpg" ? `SPLH ${money0(w.splh)} vs ${money0(a.targets.splh)}` : "", prod !== "splh" && a.targets.hoursPerGuest > 0 ? `labor hours per guest ${hpg(a.targets.salaried && S.hpgScope === "all" ? w.totalHours : schedWeek, w.guests)} vs ${a.targets.hoursPerGuest}` : ""].filter(Boolean).join("; ");
    const bound = [w.budget.pctBoundDays ? `${w.budget.pctBoundDays} days bound by labor %` : "", w.budget.splhBoundDays ? `${w.budget.splhBoundDays} by SPLH` : "", w.budget.hpgBoundDays ? `${w.budget.hpgBoundDays} by labor hours per guest` : ""].filter(Boolean).join(", ");
    out.push(`Week: ${hrs(schedWeek)} scheduled (${scopeLabel}) vs ${hrs(w.budget.suggested)} suggested (${bound}): ${v > 0 ? `${hrs(v)} over` : `${hrs(-v)} under`}. Labor is ${pct1(w.laborPct)} of sales against a ${pct1(a.targets.laborPct)} ${a.targets.excludeMgmt ? "hourly-only" : "all-in"} target${a.targets.salaried ? " (managers' fixed salary included)" : ""}${prodText ? `; ${prodText}` : ""}.`);
  }
  // 2. Biggest over / under days.
  const ranked = open.filter((d) => d.budget.variance !== null && d.budget.binding !== "closed").sort((x, y) => (y.budget.variance ?? 0) - (x.budget.variance ?? 0));
  if (ranked.length) {
    const most = ranked[0];
    if ((most.budget.variance ?? 0) > 1) out.push(`Most over: ${C.DAYS[most.day]} ${hrs(most.budget.variance ?? 0)} over (${hrs(most.budget.scheduled ?? 0)} scheduled vs ${hrs(most.budget.suggested)} for ${money0(most.sales)} of sales, labor ${pct1(most.laborPct)}).`);
    const least = ranked[ranked.length - 1];
    if ((least.budget.variance ?? 0) < -1) out.push(`Most under: ${C.DAYS[least.day]} ${hrs(-(least.budget.variance ?? 0))} under (${hrs(least.budget.scheduled ?? 0)} scheduled vs ${hrs(least.budget.suggested)}; labor ${pct1(least.laborPct)}). That is room, but check the floor still meets the gaucho ratio.`);
  }
  // 3. Overtime.
  const ot = a.people.filter((p) => p.status === "overtime" && !p.exempt);
  const near = a.people.filter((p) => p.status === "near" && !p.exempt);
  const exempt = a.people.filter((p) => p.exempt && p.overtime > 0);
  if (ot.length) out.push(`Overtime (${a.rule.split(":")[0]}): ${ot.map((p) => `${p.name} ${hrs(p.hours)}`).join(", ")} - ${hrs(ot.reduce((s, p) => s + p.overtime + p.double, 0))} of overtime, ${money0(ot.reduce((s, p) => s + p.premium, 0))} premium.`);
  else out.push(`No hourly overtime under the ${a.rule.split(":")[0]} rule (weekly 40${/day/.test(a.rule) ? " plus its daily rules" : ", no daily overtime"})${near.length ? `; ${near.map((p) => `${p.name} is at ${hrs(p.hours)}`).join(", ")} - close to 40` : ""}.`);
  if (exempt.length) out.push(`${exempt.map((p) => `${p.name} (${hrs(p.hours)}, ${p.days} days)`).join(" and ")} would be ${hrs(exempt.reduce((s, p) => s + p.overtime, 0))} of overtime if paid hourly; treated as salaried, so no overtime is costed.`);
  // 4. Positions.
  const worst = (status: "under" | "over") => {
    const rows: { day: string; pos: string; v: number }[] = [];
    for (const d of a.days) for (const p of d.positions) if (p.status === status || p.status === "mixed") rows.push({ day: C.DAY_SHORT[d.day], pos: C.positionLabel(p.position).replace(" table cook", ""), v: status === "under" ? p.short : p.extra + p.outside });
    return rows.filter((r) => r.v >= 1).sort((x, y) => y.v - x.v).slice(0, 4);
  };
  const u = worst("under");
  if (u.length) out.push(`Short vs the staffing rules: ${u.map((r) => `${r.pos} ${r.day} (${hrs(r.v)} short)`).join(", ")}.`);
  const o = worst("over");
  if (o.length) out.push(`Extra vs the staffing rules (including time before setup and after close): ${o.map((r) => `${r.pos} ${r.day} (${hrs(r.v)})`).join(", ")}.`);
  const mg = a.week.positions.find((p) => p.position === "manager");
  if (mg && mg.scheduled > 0 && mg.outside > 3) out.push(`Managers are scheduled ${hrs(mg.scheduled)} against ${hrs(mg.needed)} of open-hours coverage, with ${hrs(mg.outside)} outside service hours; ${a.targets.salaried ? `salaried at ${money0(a.week.mgmtLabor)} a week, fixed (not reducible), and it counts in the all-in labor %.` : `a salaried manager doesn't change labor % in the hourly view but is ${money0(a.week.mgmtLabor)} at the default rate in the all-in figure.`}`);
  if (a.defaultRatePeople.length) out.push(`${a.defaultRatePeople.join(", ")} ${a.defaultRatePeople.length === 1 ? "has" : "have"} no wage in the file, so the tracker's default rate is used.`);
  void S;
  return out;
}
