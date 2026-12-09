/**
 * Live shift view for a churrascaria: guests and sales vs forecast in real time, the gaucho/server
 * ratio, send home and call in, labor $ or hours by department, and the manager/training toggle.
 */
import { useEffect, useMemo, useState } from "react";
import NotificationCard from "./NotificationCard";
import type { DemoAlert } from "./notifications";
import { buildPeriods, hourCost, shiftCost, shiftHours, summaryUrl, worksAt, type DayFigures, type ShiftSnapshot, type SnapshotAction, type SnapshotFlag } from "./lib/shift-summary";
import * as C from "./lib/churrasco";
import * as P from "./lib/passador";
import { coverFigures } from "./lib/prime";
import {
  btn,
  btnPrimary,
  btnSm,
  card,
  ColumnChartSvg,
  DataTable,
  field,
  hoursLabel,
  LineChartSvg,
  Metric,
  money,
  niceCeiling,
  pct,
  Segmented,
  signedHours,
  signedMoney,
  signedPct,
  toneBadge,
  toneText,
  type Tone,
} from "./ui";

type Scenario = "normal" | "slow" | "rush";
type LaborUnit = "dollars" | "hours";
type ChartView = "hourly" | "cumulative";
type Alert = { title: string; detail: string; meta: string; tone: Tone };
type Live = C.Shift;

const SCALES: Record<Scenario, number> = { normal: 1, slow: 0.75, rush: 1.3 };
const SCENARIO_LABEL: Record<Scenario, string> = { normal: "Normal day", slow: "Slow day (-25%)", rush: "Rush (+30%)" };
/** How the sample day actually ran against the guest forecast, hour by hour, on a normal day. */
const PATTERN = [1, 0.95, 0.9, 0.96, 0.85, 1, 0.9, 0.92, 0.9, 0.94, 0.97, 1];
const START_NOW = 8; // 6pm: lunch is in the books, dinner is building
const FLOOR_POSITIONS: C.PositionId[] = ["gaucho", "server"];
const SEND_RANK: Partial<Record<C.PositionId, number>> = { busser: 0, host: 1, server: 2, gaucho: 2 };

const MEAT_DEMO = "https://oregoncane.github.io/churrasco-meat-cost-demo/";
const money2 = (n: number) => "$" + n.toFixed(2);
const count = (n: number) => Math.round(n).toLocaleString("en-US");
const spanLabel = (s: { start: number; end: number; onCall?: boolean }) => (s.onCall && s.end <= s.start ? "On call" : `${C.hourName(s.start)}\u2013${C.hourName(s.end)}`);

/** Sample history: how each past day of the month ran against its plan (0.90-1.06 of forecast). */
const historyFactor = (iso: string) => 0.9 + ((Number(iso.slice(8, 10)) * 37) % 17) / 100;

/** Per-day figures for the week/month to date: the built plan for that weekday, with sample actuals for past days. */
export function churrascoDayFigures(S: C.Settings): (iso: string, wd: number) => DayFigures {
  return (iso, wd) => {
    const p = C.dayPlan(S, wd, iso); // that date's plan: hours of service and any guest adjustments
    const f = historyFactor(iso);
    const flex = 1 + (f - 1) * 0.3; // labor flexes a little with business (send-homes, call-ins)
    const sched = { hourly: p.lines.hourly, manager: p.lines.manager, training: p.lines.training };
    return {
      forecastSales: p.sales,
      actualSales: p.sales * f,
      forecastGuests: p.guests,
      actualGuests: Math.round(p.guests * f),
      gauchoHours: p.gauchoHours,
      labor: { hourly: p.lines.hourly * flex, manager: p.lines.manager, training: p.lines.training },
      schedLabor: sched,
    };
  };
}

/** The date of `day` (Mon = 0) in the current week, as YYYY-MM-DD. */
function dateForWeekday(day: number): string {
  const d = new Date();
  const mondayOffset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - mondayOffset + day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ChurrascoDemo({ settings: S, day, onDay }: { settings: C.Settings; day: number; onDay: (d: number) => void }) {
  const CLOSE = C.CLOSE;
  const [now, setNow] = useState(START_NOW);
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [exclude, setExclude] = useState(true);
  const [meatPerGuest, setMeatPerGuest] = useState(S.meatCostPerGuest);
  const [unit, setUnit] = useState<LaborUnit>("dollars");
  const [chartView, setChartView] = useState<ChartView>("hourly");
  const [starts, setStarts] = useState<Record<string, number>>({});
  const [ends, setEnds] = useState<Record<string, number>>({});
  const [trainingIds, setTrainingIds] = useState<Record<string, boolean>>({});
  const [actions, setActions] = useState<SnapshotAction[]>([]);
  const [flags, setFlags] = useState<SnapshotFlag[]>([]);

  // Every shift carries its person's state overtime line (otAt / dtAt) from the week plan.
  const ot = C.NO_OT;
  const date = dateForWeekday(day);
  const otRule = C.otRuleOf(S);
  const dayClose = C.dayCloseOf(S, day) || CLOSE;
  const closedToday = C.isClosedDay(S, day);
  const fcst = useMemo(() => C.dayForecast(S, day, date), [S, day, date]);
  const byDollars = unit === "dollars";
  const target = exclude ? S.dayTargetPct : S.targetPct;
  const targetLabel = pct(target);

  // ---- schedule: scheduled spans, then actual spans after send-home / call-in
  const base = useMemo(() => C.dayPlan(S, day, date).shifts, [S, day, date]);
  const shifts: Live[] = base.map((sh) => ({ ...sh, training: trainingIds[sh.id] ?? !!sh.training }));
  const actual: Live[] = shifts.map((sh) => ({ ...sh, start: starts[sh.id] ?? sh.start, end: ends[sh.id] ?? sh.end }));
  const inDay = (sh: Live) => !(exclude && C.isExcluded(sh));
  const dayActual = actual.filter(inDay);
  const daySched = shifts.filter(inDay);
  const cost = (list: Live[], from = -Infinity, to = CLOSE) => list.reduce((a, sh) => a + shiftCost(sh, ot, from, to), 0);
  const hrs = (list: Live[], from = -Infinity, to = CLOSE) => list.reduce((a, sh) => a + shiftHours(sh, from, to), 0);
  const laborAt = (list: Live[], h: number) => list.reduce((a, sh) => a + hourCost(sh, h, ot), 0);
  const headsAt = (list: Live[], h: number) => list.reduce((a, sh) => a + (worksAt(sh, h) ? 1 : 0), 0);

  // ---- guests and sales
  const fcstGuests = fcst.arrivals;
  const scale = SCALES[scenario];
  const actGuests = fcstGuests.map((g, h) => Math.round(g * scale * PATTERN[h]));
  const fcstSales = fcst.salesByHour;
  const actSales = actGuests.map((g, h) => (fcstGuests[h] > 0 ? (fcst.salesByHour[h] * g) / fcstGuests[h] : C.salesFor(S, g, h)));
  const sumTo = (a: number[], from: number, to: number) => a.slice(from, to).reduce((x, y) => x + y, 0);

  const salesToDate = sumTo(actSales, 0, now);
  const forecastToDate = sumTo(fcstSales, 0, now);
  const guestsToDate = sumTo(actGuests, 0, now);
  const guestFcstToDate = sumTo(fcstGuests, 0, now);
  const salesRatio = forecastToDate > 0 ? salesToDate / forecastToDate : 1;
  const guestRatio = guestFcstToDate > 0 ? guestsToDate / guestFcstToDate : 1;
  const variancePct = forecastToDate > 0 ? salesToDate / forecastToDate - 1 : 0;
  const guestVarPct = guestFcstToDate > 0 ? guestsToDate / guestFcstToDate - 1 : 0;
  const projSalesAt = (h: number) => fcstSales[h] * salesRatio;
  const projGuestsAt = (h: number) => Math.round(fcstGuests[h] * guestRatio);
  const projEodSales = salesToDate + fcstSales.slice(now).reduce((a, _, i) => a + projSalesAt(now + i), 0);
  const projEodGuests = guestsToDate + fcstGuests.slice(now).reduce((a, _, i) => a + projGuestsAt(now + i), 0);
  const forecastEodSales = sumTo(fcstSales, 0, CLOSE);
  const forecastEodGuests = sumTo(fcstGuests, 0, CLOSE);

  // Guests seated each hour (actuals so far, re-forecast after) and what the ratio asks for.
  const arrivals = fcstGuests.map((_, h) => (h < now ? actGuests[h] : projGuestsAt(h)));
  const house = C.guestsInHouse(arrivals, S.dwellMinutes);
  const need = C.staffingNeed(S, day, house);
  const floorAt = (list: Live[], p: C.PositionId, h: number) => list.filter((sh) => sh.position === p && !sh.training && worksAt(sh, h)).length;

  // ---- labor: day view (toggle) and all-in
  const dayLaborToDate = cost(dayActual, 0, now);
  const daySchedToDate = cost(daySched, 0, now);
  const dayHoursToDate = hrs(dayActual, 0, now);
  const daySchedHoursToDate = hrs(daySched, 0, now);
  const projDayLabor = cost(dayActual);
  const schedDayLabor = cost(daySched);
  const projDayHours = hrs(dayActual);
  const schedDayHours = hrs(daySched);
  const allInToDate = cost(actual, 0, now);
  const projAllIn = cost(actual);
  const allInHours = hrs(actual);
  const excludedCost = projAllIn - projDayLabor;
  const dayPctToDate = salesToDate > 0 ? dayLaborToDate / salesToDate : 0;
  const allInPctToDate = salesToDate > 0 ? allInToDate / salesToDate : 0;
  const projDayPct = projEodSales > 0 ? projDayLabor / projEodSales : 0;
  const projAllInPct = projEodSales > 0 ? projAllIn / projEodSales : 0;
  const splh = dayHoursToDate > 0 ? salesToDate / dayHoursToDate : 0;
  const schedSplh = daySchedHoursToDate > 0 ? forecastToDate / daySchedHoursToDate : 0;
  const guestsPerLaborHour = dayHoursToDate > 0 ? guestsToDate / dayHoursToDate : 0;

  // ---- labor tied to covers: gaucho hours exclude trainees; prime cost is always all-in labor + meat
  const gauchoHrsToDate = C.gauchoHoursOf(actual, -Infinity, now);
  const gauchoHrsEod = C.gauchoHoursOf(actual);
  const gauchoHrsSched = C.gauchoHoursOf(shifts);
  const coverToDate = coverFigures({ guests: guestsToDate, sales: salesToDate, labor: allInToDate, gauchoHours: gauchoHrsToDate, meatPerGuest });
  const coverEod = coverFigures({ guests: projEodGuests, sales: projEodSales, labor: projAllIn, gauchoHours: gauchoHrsEod, meatPerGuest });
  const coverSched = coverFigures({ guests: forecastEodGuests, sales: forecastEodSales, labor: cost(shifts), gauchoHours: gauchoHrsSched, meatPerGuest });
  const dayLaborPerGuestEod = projEodGuests > 0 ? projDayLabor / projEodGuests : 0;
  const laborPerGuestEod = exclude ? dayLaborPerGuestEod : coverEod.laborPerGuest;
  const primeTone: Tone | undefined = projEodGuests > 0 ? (coverEod.primePct > S.primeTargetPct ? "warning" : "success") : undefined;

  // ---- passador pace: skewers by hour and cut for the closed hours (sample counts from the guest model)
  const gauchoFloor = C.HOUR_LABELS.map((_, h) => floorAt(actual, "gaucho", h));
  const paceHours = P.paceByHour(S, day, house, gauchoFloor, now);
  const pace = P.summarizePace(S, paceHours);
  const paceGuide = P.paceGuidance(S, paceHours, house, now);
  const paceTone: Tone | undefined = pace.skewers === 0 ? undefined : pace.perGauchoHour > S.paceMax ? "warning" : pace.perGauchoHour >= S.paceMin ? "success" : undefined; // slow lunch and lull hours pull the day average down; hour by hour is where light shows

  // ---- actions
  const sendHome = (id: string) => {
    setEnds((p) => ({ ...p, [id]: now }));
    setActions((a) => [...a, { hour: now, kind: "send-home", shiftId: id }]);
  };
  const callIn = (id: string) => {
    setStarts((p) => ({ ...p, [id]: now }));
    setEnds((p) => ({ ...p, [id]: Math.max(now, dayClose) }));
    setActions((a) => [...a, { hour: now, kind: "call-in", shiftId: id }]);
  };
  const changeScenario = (v: Scenario) => {
    setScenario(v);
    setFlags([]);
  };
  const resetAll = () => {
    setNow(START_NOW);
    setScenario("normal");
    setStarts({});
    setEnds({});
    setTrainingIds({});
    setActions([]);
    setFlags([]);
    setMeatPerGuest(S.meatCostPerGuest);
  };
  const remaining = (sh: Live) => ({ cost: shiftCost(sh, ot, now, CLOSE), hours: shiftHours(sh, now, CLOSE) });
  const callInCost = (sh: Live) => {
    const span = { ...sh, start: now, end: Math.max(now, dayClose) };
    return { cost: shiftCost(span, ot), hours: shiftHours(span) };
  };
  const counts = (sh: Live) => inDay(sh); // does this shift move the day-view number?

  // ---- alerts
  const alerts: Alert[] = [];
  const inService = now > 0 && now < CLOSE;
  const label = (p: C.PositionId) => (p === "gaucho" ? "Gauchos" : "Servers");
  const ratioText = `${S.gauchosPerBlock} gauchos and ${S.serversPerBlock} servers per ${S.guestsPerBlock} guests`;
  let callInShown = false;
  if (inService) {
    for (const p of FLOOR_POSITIONS) {
      const n = need[p][now];
      const on = floorAt(actual, p, now);
      if (on >= n) continue;
      const cand = actual.find((sh) => sh.onCall && sh.position === p && starts[sh.id] === undefined);
      let detail = `${count(house[now])} guests in the dining room at ${C.hourName(now)}. ${ratioText} calls for ${n} ${label(p).toLowerCase()}; ${on} on the floor.`;
      if (cand) {
        const c = callInCost(cand);
        const newPct = projEodSales > 0 ? (projDayLabor + (counts(cand) ? c.cost : 0)) / projEodSales : 0;
        detail += ` Calling in ${cand.name.replace(" (on call)", "")} to close costs ${hoursLabel(c.hours)} / ${money(c.cost)} and puts day labor at ${pct(newPct)}.`;
        callInShown = true;
      } else detail += " No one is left on call for that position.";
      alerts.push({ title: `${label(p)} short for the room`, detail, meta: `${on} of ${n}`, tone: "danger" });
    }
  }
  if (inService && variancePct <= -0.08) {
    let best: { sh: Live; cost: number; hours: number; rank: number } | undefined;
    for (const sh of actual) {
      const rank = SEND_RANK[sh.position];
      if (rank === undefined || sh.training || C.isExcluded(sh) || !worksAt(sh, now)) continue;
      // Gauchos and servers can only go if the ratio still holds for every hour they would have worked.
      if (sh.position === "gaucho" || sh.position === "server") {
        let ok = true;
        for (let h = now; h < sh.end; h++) if (floorAt(actual, sh.position, h) - 1 < need[sh.position][h]) ok = false;
        if (!ok) continue;
      }
      const r = remaining(sh);
      if (r.cost <= 0) continue;
      if (!best || rank < best.rank || (rank === best.rank && r.cost > best.cost)) best = { sh, rank, ...r };
    }
    const tone: Tone = variancePct <= -0.2 ? "danger" : "warning";
    alerts.push(
      best
        ? {
            title: `Sales ${pct(Math.abs(variancePct))} under forecast`,
            detail: `Guests are ${signedPct(guestVarPct)} vs forecast. Sending home ${best.sh.name} at ${C.hourName(now)} saves ${hoursLabel(best.hours)} / ${money(best.cost)} and brings day labor to ${pct(projEodSales > 0 ? (projDayLabor - best.cost) / projEodSales : 0)}${best.sh.position === "gaucho" || best.sh.position === "server" ? " while the gaucho ratio still holds" : ""}.`,
            meta: signedPct(variancePct),
            tone,
          }
        : {
            title: `Sales ${pct(Math.abs(variancePct))} under forecast`,
            detail: `Day labor is projected at ${pct(projDayPct)} against a ${targetLabel} target, but everyone left is needed to keep ${ratioText}.`,
            meta: signedPct(variancePct),
            tone,
          },
    );
  }
  if (inService && variancePct >= 0.1 && !callInShown) {
    const cand = actual.find((sh) => sh.onCall && starts[sh.id] === undefined);
    if (cand) {
      const c = callInCost(cand);
      const newPct = projEodSales > 0 ? (projDayLabor + c.cost) / projEodSales : 0;
      alerts.push({
        title: "Busier than forecast",
        detail: `Guests are ${signedPct(guestVarPct)} vs forecast. Calling in ${cand.name.replace(" (on call)", "")} from ${C.hourName(now)} to close costs ${hoursLabel(c.hours)} / ${money(c.cost)} and keeps day labor at ${pct(newPct)}.`,
        meta: signedPct(variancePct),
        tone: "warning",
      });
    }
  }
  let bestOt: { a: Alert; cost: number } | undefined;
  for (const sh of actual) {
    if (sh.end <= now) continue;
    let otH = 0;
    let first = -1;
    let c = 0;
    // Overtime starts a fixed number of hours into the shift (or at its start, for a 7th straight day).
    const otStart = sh.start + Math.max(0, sh.otAt ?? ot);
    const otEnd = sh.end;
    if (otEnd > otStart) {
      first = otStart;
      const from = Math.max(otStart, now);
      if (otEnd > from) {
        otH = otEnd - from;
        c = shiftCost(sh, ot, from, otEnd) - otH * sh.wage;
      }
    }
    if (otH <= 0) continue;
    const why = (sh.otAt ?? ot) <= 0 ? "a 7th straight day" : (sh.weekBefore ?? 0) + (sh.otAt ?? ot) >= 40 ? "40 hours this week" : `${sh.otAt} hours today`;
    const a: Alert = {
      title: first >= now ? `${sh.name} approaches overtime` : `${sh.name} is in overtime`,
      detail: first >= now ? `${sh.name} hits overtime (${why}) at ${C.hourName(first)}. Cutting them then avoids ${hoursLabel(otH)} of premium pay (${money(c)} extra).` : `${hoursLabel(otH)} of overtime left through close if they stay (${why}; ${money(c)} premium).`,
      meta: first >= now ? `At ${C.hourName(first)}` : money(c),
      tone: "warning",
    };
    if (!bestOt || c > bestOt.cost) bestOt = { a, cost: c };
  }
  if (bestOt) alerts.push(bestOt.a);
  if (alerts.length === 0) {
    const over = projDayPct > target;
    alerts.push({
      title: over ? "Projected labor is over target" : "Labor is tracking on target",
      detail: `${exclude ? "Day labor (excl. mgmt & training)" : "Labor (all-in)"} is projected at ${pct(projDayPct)} against a ${targetLabel} target on ${money(projEodSales)} of re-forecast sales; all-in it is ${pct(projAllInPct)}.`,
      meta: pct(projDayPct),
      tone: over ? "warning" : "success",
    });
  }

  // Premium cuts running hot and gauchos stretched also raise a live alert (and land in the shift summary's timeline).
  for (const g of paceGuide) if (g.kind === "hot" || g.kind === "tempo") alerts.push({ title: g.title, detail: g.detail, meta: g.meta, tone: g.tone });

  const flagKey = alerts.filter((a) => a.tone !== "success").map((a) => a.title).join("|");
  useEffect(() => {
    if (now <= 0 || now > CLOSE) return;
    const fresh = alerts.filter((a) => a.tone !== "success").map((a) => ({ hour: now, title: a.title, detail: a.detail, tone: a.tone }));
    if (!fresh.length) return;
    setFlags((prev) => {
      const add = fresh.filter((f) => !prev.some((p) => p.hour === f.hour && p.title === f.title));
      return add.length ? [...prev, ...add] : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, scenario, flagKey]);

  const openSummary = () => {
    const snap: ShiftSnapshot = {
      v: 1,
      kind: "churrasco",
      restaurant: "Sample Churrascaria",
      date,
      dayLabel: C.DAYS[day],
      now,
      hours: C.HOUR_LABELS.map((l, h) => ({
        label: l,
        forecastSales: Math.round(fcstSales[h] * 100) / 100,
        actualSales: h < now ? Math.round(actSales[h] * 100) / 100 : null,
        forecastGuests: fcstGuests[h],
        actualGuests: h < now ? actGuests[h] : null,
      })),
      closeLabel: C.CLOSE_LABEL,
      departments: C.DEPARTMENTS.map((d) => ({ id: d.id, label: d.label })),
      shifts: shifts.map((sh) => ({
        id: sh.id,
        name: sh.name,
        role: C.positionLabel(sh.position),
        dept: sh.dept,
        wage: sh.wage,
        start: sh.start,
        end: sh.end,
        ...(sh.onCall ? { onCall: true } : {}),
        ...(sh.mgmt ? { mgmt: true } : {}),
        ...(sh.training ? { training: true } : {}),
        ...(Number.isFinite(sh.otAt) ? { otAt: Math.min(99, sh.otAt!) } : { otAt: 99 }),
        ...(Number.isFinite(sh.dtAt) ? { dtAt: Math.min(99, sh.dtAt!) } : { dtAt: 99 }),
      })),
      actions,
      flags,
      targetPct: S.targetPct,
      otRule,
      dayExcludesMgmtTraining: exclude,
      scenario: SCENARIO_LABEL[scenario],
      periods: buildPeriods(date, churrascoDayFigures(S)),
      laborBudget: { mode: "pct", pct: S.targetPct },
      meatCostPerGuest: meatPerGuest,
      ...(pace.skewers > 0 ? { pace: P.paceSnapshot(S, pace) } : {}),
    };
    window.open(summaryUrl(window.location.href, snap), "_blank", "noopener");
  };

  const autoAlert: DemoAlert | null =
    scenario !== "normal" && inService && (projDayPct > target || alerts[0].tone === "danger")
      ? { title: alerts[0].title, body: alerts[0].detail, tag: "churrasco-" + scenario }
      : null;

  // ---- charts
  const labels = C.HOUR_LABELS.map((l, i) => (i % 2 === 1 ? l : ""));
  const cum = (a: number[]) => a.map((_, i) => a.slice(0, i + 1).reduce((x, y) => x + y, 0));
  const series = (fc: number[], act: number[], proj: (h: number) => number) => {
    const forecast = chartView === "hourly" ? fc : cum(fc);
    const actualLine = fc.map((_, i) => (i >= now ? NaN : chartView === "hourly" ? act[i] : sumTo(act, 0, i + 1)));
    const re = fc.map((_, i) => {
      if (i < now - 1) return NaN;
      if (i === now - 1) return actualLine[i];
      if (chartView === "hourly") return proj(i);
      let c = sumTo(act, 0, now);
      for (let j = now; j <= i; j++) c += proj(j);
      return c;
    });
    const ceil = niceCeiling(Math.max(...forecast, ...actualLine.filter(Number.isFinite), ...re.filter(Number.isFinite)) * 1.05, 10);
    return { forecast, actualLine, re, ceil };
  };
  const salesSeries = series(fcstSales, actSales, projSalesAt);
  const guestSeries = series(fcstGuests, actGuests, projGuestsAt);
  const nowIndex = now === 0 ? 0 : now >= CLOSE ? CLOSE - 1 : now;
  const nowLabel = now === 0 ? "Open" : now >= CLOSE ? "Closed" : "Now " + C.hourName(now);
  const laborSched = C.HOUR_LABELS.map((_, h) => (byDollars ? laborAt(daySched, h) : headsAt(daySched, h)));
  const laborAct = C.HOUR_LABELS.map((_, h) => (byDollars ? laborAt(dayActual, h) : headsAt(dayActual, h)));
  const laborCeil = niceCeiling(Math.max(...laborSched, ...laborAct) * 1.1, byDollars ? 200 : 8);
  const unitFmt = (n: number) => (byDollars ? money(n) : hoursLabel(n));
  const signedUnit = (n: number) => (byDollars ? signedMoney(n) : signedHours(n));

  // ---- department lines (training on its own line)
  type Line = { id: string; label: string; match: (s: Live) => boolean; excluded: boolean };
  const lines: Line[] = [
    { id: "gauchos", label: "Gauchos", match: (s) => s.dept === "gauchos" && !s.training, excluded: false },
    { id: "foh", label: "FOH (servers, host, busser)", match: (s) => s.dept === "foh" && !s.training, excluded: false },
    { id: "kitchen", label: "Kitchen (salad table, dish)", match: (s) => s.dept === "kitchen" && !s.training, excluded: false },
    { id: "mgmt", label: "Mgmt", match: (s) => s.dept === "mgmt" && !s.training, excluded: true },
    { id: "training", label: "Training", match: (s) => !!s.training, excluded: true },
  ];
  const lineVal = (list: Live[], l: Line) => {
    const f = list.filter(l.match);
    return byDollars ? cost(f) : hrs(f);
  };
  const deptRows = lines.map((l) => {
    const sched = lineVal(shifts, l);
    const act = lineVal(actual, l);
    const off = exclude && l.excluded;
    return [
      off ? { text: `${l.label} \u00b7 left out of day labor`, tone: undefined } : l.label,
      unitFmt(sched),
      unitFmt(act),
      act - sched === 0 ? "\u2014" : { text: signedUnit(act - sched), tone: act - sched > 0 ? ("warning" as Tone) : ("success" as Tone) },
    ];
  });
  const dayTotSched = byDollars ? schedDayLabor : schedDayHours;
  const dayTotAct = byDollars ? projDayLabor : projDayHours;
  const allSched = byDollars ? cost(shifts) : hrs(shifts);
  const allAct = byDollars ? projAllIn : allInHours;

  const fieldLabel = "mb-1 block text-sm text-zinc-600 dark:text-zinc-400";
  const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
  const dayTone: Tone | undefined = projEodSales > 0 ? (projDayPct > target ? "warning" : "success") : undefined;
  const allTone: Tone | undefined = projEodSales > 0 ? (projAllInPct > S.targetPct ? "warning" : "success") : undefined;

  const toc = [
    ["Run the shift", "clock"],
    ["Shift snapshot", "snapshot"],
    ["Guests & sales vs forecast", "sales"],
    [byDollars ? "Labor cost by hour" : "Labor hours by hour", "labor"],
    ["Labor by department", "dept"],
    ["Labor per guest & prime cost", "prime"],
    ["Gaucho coverage", "coverage"],
    ["Passador pace", "pace"],
    ["Today's schedule", "today"],
    ["Alerts", "alerts"],
  ];

  return (
    <div className="space-y-6 pb-6 sm:space-y-8">
      <nav aria-label="Live shift sections" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {toc.map(([l, id]) => (
          <a key={id} href={`#${id}`} className="text-emerald-700 hover:underline dark:text-emerald-400">{l}</a>
        ))}
      </nav>

      <section id="clock" className={`${card} scroll-mt-4`} aria-labelledby="clock-h">
        <h2 id="clock-h" className="text-lg font-semibold">Run the shift</h2>
        <p className={hint}>
          Pick a day and the clock starts at 6pm, with lunch in the books and dinner building. Advance the hour to reveal actual guests and sales. The schedule comes from the Schedule Builder above, using the gaucho ratio. Wages are loaded rates.
        </p>
        <p role="status" className={`mt-3 rounded-xl px-3 py-2 text-sm ${closedToday ? "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" : "bg-zinc-50 text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300"}`}>
          <strong>{C.DAYS[day]} {date.slice(5).replace("-", "/")}:</strong> {closedToday ? "closed (no guests or shifts). Pick another day or change the hours of service." : C.describeService(C.serviceOf(S, day))}
          {fcst.labels.length ? ` \u00b7 adjusted: ${fcst.labels.join(", ")}` : fcst.adjusted.day || fcst.adjusted.AM || fcst.adjusted.PM ? " \u00b7 guests adjusted" : ""}
          {" \u00b7 "}Overtime: {otRule}
        </p>
        <div className="mt-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,9rem)_auto_auto_auto]">
          <label className="text-sm">
            <span className={fieldLabel}>Day</span>
            <select className={field} value={String(day)} onChange={(e) => onDay(Number(e.target.value))}>
              {C.DAYS.map((d, i) => (
                <option key={d} value={i}>{d}{C.isWeekend(i) ? " (weekend)" : ""}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className={fieldLabel}>Current time</span>
            <select className={field} value={String(now)} onChange={(e) => setNow(Number(e.target.value))}>
              {C.HOUR_LABELS.map((h, i) => (
                <option key={h} value={i}>{h}{i === 0 ? " (setup)" : ""}</option>
              ))}
              <option value={String(CLOSE)}>{C.CLOSE_LABEL} close</option>
            </select>
          </label>
          <button className={btnPrimary} disabled={now >= CLOSE} onClick={() => setNow((n) => Math.min(CLOSE, n + 1))}>Advance 1 hour</button>
          <button className={btn} disabled={now >= CLOSE} onClick={() => setNow(CLOSE)}>Jump to close</button>
          <button className={btn} onClick={resetAll}>Reset</button>
        </div>
        <div className="mt-4">
          <Segmented<Scenario>
            label="Guest scenario"
            options={[
              { value: "normal", label: "Normal day" },
              { value: "slow", label: "Slow -25%" },
              { value: "rush", label: "Rush +30%" },
            ]}
            value={scenario}
            onChange={changeScenario}
          />
        </div>
        <label className="mt-4 flex items-start gap-3 rounded-xl border border-zinc-200 p-3 text-sm dark:border-zinc-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={exclude} onChange={(e) => setExclude(e.target.checked)} />
          <span>
            <span className="font-medium">Leave manager and training labor out of the day view</span>
            <span className="block text-zinc-600 dark:text-zinc-400">
              Day labor $, labor % and the send-home math use hourly staff only ({money(excludedCost)} of manager and training labor set aside today). Weekly and monthly breakdowns always include both, on their own lines.
            </span>
          </span>
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40">
          <button className={btnPrimary} onClick={openSummary}>Shift summary</button>
          <span className="text-sm text-emerald-900 dark:text-emerald-200">
            One page on labor vs schedule, guests and sales vs forecast and how you reacted ({actions.length} {actions.length === 1 ? "action" : "actions"} so far). Opens in a new tab with a link you can share.
          </span>
        </div>
      </section>

      <NotificationCard autoAlert={autoAlert} autoKey={`${day}-${scenario}`} card={card} btn={btn} btnPrimary={btnPrimary} />

      <section id="snapshot" className="scroll-mt-4" aria-labelledby="snap-h">
        <h2 id="snap-h" className="text-lg font-semibold">Shift snapshot</h2>
        <p className={`${hint} mb-3`} aria-live="polite">
          {C.DAYS[day]}, {now >= CLOSE ? "closed" : C.hourName(now)} &middot; {SCENARIO_LABEL[scenario]} &middot; {count(projEodGuests)} guests projected ({count(forecastEodGuests)} forecast)
        </p>
        <div className="mb-3 flex flex-col gap-1 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900 dark:bg-zinc-900">
          <div className="text-sm text-zinc-600 dark:text-zinc-400">Projected end of day</div>
          <div className="text-base font-semibold sm:text-lg" aria-label="Day labor and all-in labor">
            {exclude ? (
              <>
                <span className={dayTone ? toneText[dayTone] : ""}>Day labor (excl. mgmt &amp; training) {pct(projDayPct)}</span>
                <span className="mx-2 text-zinc-400">|</span>
                <span className={allTone ? toneText[allTone] : ""}>All-in {pct(projAllInPct)}</span>
              </>
            ) : (
              <span className={allTone ? toneText[allTone] : ""}>All-in labor {pct(projAllInPct)} <span className="text-sm font-normal text-zinc-500">(day view includes manager and training)</span></span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Metric label="Guests to date" value={count(guestsToDate)} detail={now === 0 ? "Advance the clock" : `vs ${count(guestFcstToDate)} forecast (${signedPct(guestVarPct)})`} tone={now === 0 ? undefined : guestVarPct < 0 ? "warning" : "success"} />
          <Metric label="Sales to date" value={money(salesToDate)} detail={now === 0 ? "Advance the clock" : `vs ${money(forecastToDate)} (${signedPct(variancePct)})`} tone={now === 0 ? undefined : variancePct < 0 ? "warning" : "success"} />
          {byDollars ? (
            <Metric label={exclude ? "Day labor % to date" : "Labor % to date"} value={salesToDate > 0 ? pct(dayPctToDate) : "\u2014"} detail={`All-in ${salesToDate > 0 ? pct(allInPctToDate) : "\u2014"} \u00b7 Sched ${forecastToDate > 0 ? pct(daySchedToDate / forecastToDate) : "\u2014"}`} tone={salesToDate > 0 ? (dayPctToDate > target ? "warning" : "success") : undefined} />
          ) : (
            <Metric label="Hours to date" value={hoursLabel(dayHoursToDate)} detail={`Scheduled ${hoursLabel(daySchedHoursToDate)}`} />
          )}
          <Metric label="Sales per labor hour" value={dayHoursToDate > 0 ? money(splh) : "\u2014"} detail={`Sched ${money(schedSplh)} \u00b7 ${guestsPerLaborHour.toFixed(1)} guests/labor hr`} />
          {byDollars ? (
            <Metric label="Projected labor $" value={money(projDayLabor)} detail={`${exclude ? `+ ${money(excludedCost)} mgmt & training = ${money(projAllIn)} all-in` : `Scheduled ${money(schedDayLabor)}`}`} tone={dayTone} />
          ) : (
            <Metric label="Projected hours" value={hoursLabel(projDayHours)} detail={`${signedHours(projDayHours - schedDayHours)} vs ${hoursLabel(schedDayHours)} scheduled`} tone={projDayHours > schedDayHours ? "warning" : projDayHours < schedDayHours ? "success" : undefined} />
          )}
        </div>
      </section>

      <section id="sales" className={`${card} scroll-mt-4`} aria-labelledby="sales-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="sales-h" className="text-lg font-semibold">Guests &amp; sales vs forecast</h2>
          <Segmented<ChartView> label="Chart view" options={[{ value: "hourly", label: "By hour" }, { value: "cumulative", label: "Running total" }]} value={chartView} onChange={setChartView} />
        </div>
        <p className={hint}>
          Sales = {C.fullShare(S.coverMix) < 1 ? `guests \u00d7 the cover mix (${money(C.avgCoverPrice(S, 8))} average food price)` : <>rodizio guests &times; {money(S.rodizioPrice)}</>}{S.lunchPricing ? ` (${money(S.lunchPrice)} at lunch)` : ""}{S.addOnEnabled ? ` + ${money(S.addOnPerGuest)} bar & add-ons per guest` : ""}. Projected: {money(projEodSales)} vs {money(forecastEodSales)} forecast.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="mt-3 text-sm font-medium">Sales</h3>
            <LineChartSvg forecast={salesSeries.forecast} labels={labels} actual={salesSeries.actualLine} reforecast={salesSeries.re} ceiling={salesSeries.ceil} format={(v) => "$" + Math.round(v / 100) / 10 + "k"} nowIndex={nowIndex} nowLabel={nowLabel} tipLabels={C.HOUR_LABELS} />
          </div>
          <div>
            <h3 className="mt-3 text-sm font-medium">Guests</h3>
            <LineChartSvg forecast={guestSeries.forecast} labels={labels} actual={guestSeries.actualLine} reforecast={guestSeries.re} ceiling={guestSeries.ceil} format={(v) => count(v)} nowIndex={nowIndex} nowLabel={nowLabel} tipLabels={C.HOUR_LABELS} />
          </div>
        </div>
      </section>

      <section id="labor" className={`${card} scroll-mt-4`} aria-labelledby="labor-h">
        <h2 id="labor-h" className="text-lg font-semibold">{byDollars ? "Labor cost by hour" : "Labor hours by hour"}</h2>
        <p className={hint}>{exclude ? "Hourly staff only (manager and training left out of the day view)." : "Everyone on the clock, manager and training included."}</p>
        <ColumnChartSvg labels={labels} sched={laborSched} actual={laborAct} ceiling={laborCeil} format={(v) => (byDollars ? "$" + Math.round(v) : String(v))} />
      </section>

      <section id="dept" className={`${card} scroll-mt-4`} aria-labelledby="dept-h">
        <h2 id="dept-h" className="text-lg font-semibold">Labor by department</h2>
        <p className={hint}>Scheduled vs projected end of day, after send-homes and call-ins.</p>
        <div className="mt-3">
          <DataTable
            columns={["Department", "Scheduled", "Projected", "Variance"]}
            align={["start", "end", "end", "end"]}
            minWidth="28rem"
            rows={[
              ...deptRows,
              ...(exclude ? [[<strong key="d">Day labor (excl. mgmt &amp; training)</strong>, unitFmt(dayTotSched), unitFmt(dayTotAct), signedUnit(dayTotAct - dayTotSched)]] : []),
              [<strong key="a">All-in</strong>, unitFmt(allSched), unitFmt(allAct), signedUnit(allAct - allSched)],
            ]}
          />
        </div>
      </section>

      <section id="prime" className={`${card} scroll-mt-4`} aria-labelledby="prime-h">
        <h2 id="prime-h" className="text-lg font-semibold">Labor per guest &amp; prime cost</h2>
        <p className={hint}>
          Labor tied to covers, next to meat cost per guest. Gaucho hours are paid hours for gauchos on the floor (trainees and setup included in cost, trainees left out of the count). Prime cost is always all-in labor plus meat, per guest.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <label className="text-sm">
            <span className={fieldLabel}>Meat cost per guest</span>
            <span className="relative block w-36">
              <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-zinc-500">$</span>
              <input type="number" inputMode="decimal" min={0} step={0.1} className={`${field} pl-6`} value={meatPerGuest} onChange={(e) => setMeatPerGuest(Math.max(0, Number(e.target.value) || 0))} aria-label="Meat cost per guest" />
            </span>
          </label>
          <p className="max-w-xl text-xs text-zinc-500 dark:text-zinc-400">
            Sample default {money(S.meatCostPerGuest)} is the <a href={MEAT_DEMO} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">Churrasco Meat Cost demo</a>&rsquo;s default mix. Type the cost per guest from your own meat tracker. It resets with the shift; set a standing default in the staffing rules.
          </p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Guests per gaucho-hour" value={gauchoHrsToDate > 0 ? coverToDate.guestsPerGauchoHour.toFixed(1) : "\u2014"} detail={`To date \u00b7 Sched ${coverSched.guestsPerGauchoHour.toFixed(1)} \u00b7 Proj. ${coverEod.guestsPerGauchoHour.toFixed(1)} (${hoursLabel(gauchoHrsEod)} of gauchos)`} />
          <Metric label={exclude ? "Day labor per guest" : "Labor per guest (all-in)"} value={projEodGuests > 0 ? money2(laborPerGuestEod) : "\u2014"} detail={`Projected day \u00b7 ${exclude ? `All-in ${money2(coverEod.laborPerGuest)} \u00b7 ` : ""}Sched all-in ${money2(coverSched.laborPerGuest)}`} tone={dayTone} />
          <Metric label="Meat cost per guest" value={money2(meatPerGuest)} detail={coverEod.salesPerGuest > 0 ? `${pct(meatPerGuest / coverEod.salesPerGuest)} of ${money2(coverEod.salesPerGuest)} sales per guest` : undefined} />
          <Metric label="Prime cost per guest" value={projEodGuests > 0 ? money2(coverEod.primePerGuest) : "\u2014"} detail={`${pct(coverEod.primePct)} of sales \u00b7 target ${pct(S.primeTargetPct)} \u00b7 to date ${money2(coverToDate.primePerGuest)}`} tone={primeTone} />
        </div>
        <div className="mt-3">
          <DataTable
            columns={["Per guest", "To date", "Scheduled", "Projected"]}
            align={["start", "end", "end", "end"]}
            minWidth="26rem"
            rows={[
              ["Labor (all-in)", money2(coverToDate.laborPerGuest), money2(coverSched.laborPerGuest), money2(coverEod.laborPerGuest)],
              ["Meat", money2(meatPerGuest), money2(meatPerGuest), money2(meatPerGuest)],
              [<strong key="p">Prime cost</strong>, <strong key="a">{money2(coverToDate.primePerGuest)}</strong>, <strong key="b">{money2(coverSched.primePerGuest)}</strong>, <strong key="c">{money2(coverEod.primePerGuest)}</strong>],
              ["Prime cost % of sales", pct(coverToDate.primePct), pct(coverSched.primePct), pct(coverEod.primePct)],
            ]}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{now < CLOSE ? "To date runs high on labor per guest and low on guests per gaucho-hour while the dinner rush is still ahead; scheduled and projected are full-day figures. " : ""}The shift summary carries these figures, and the week-to-date and month-to-date cards show the same numbers.</p>
      </section>

      <section id="coverage" className={`${card} scroll-mt-4`} aria-labelledby="cov-h">
        <h2 id="cov-h" className="text-lg font-semibold">Gaucho coverage</h2>
        <p className={hint}>
          {ratioText}, in steps of {S.stepGuests} guests{C.isWeekend(day) && (S.weekendExtraGauchos || S.weekendExtraServers) ? `, plus ${S.weekendExtraGauchos} gaucho and ${S.weekendExtraServers} server extra on weekends` : ""}. Guests in the room assume a {S.dwellMinutes}-minute stay. Trainees don't count toward the ratio.
        </p>
        <div className="mt-3">
          <DataTable
            columns={["Hour", "Arrivals", "In the room", "Gauchos", "Servers", byDollars ? "Labor $" : "Staff on"]}
            align={["start", "end", "end", "end", "end", "end"]}
            minWidth="34rem"
            rows={C.HOUR_LABELS.map((l, h) => {
              const g = floorAt(actual, "gaucho", h);
              const sv = floorAt(actual, "server", h);
              const cell = (on: number, n: number) => (on < n ? { text: `${on} / ${n}`, tone: "danger" as Tone } : `${on} / ${n}`);
              return [
                h === now && now < CLOSE ? <strong key={l}>{l} (now)</strong> : l,
                h < now ? `${count(actGuests[h])} (fcst ${count(fcstGuests[h])})` : `${count(arrivals[h])} proj.`,
                count(house[h]),
                cell(g, need.gaucho[h]),
                cell(sv, need.server[h]),
                byDollars ? money(laborAt(dayActual, h)) : String(headsAt(dayActual, h)),
              ];
            })}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">On the floor / needed by the ratio.</p>
      </section>

      <section id="pace" className={`${card} scroll-mt-4`} aria-labelledby="pace-h">
        <h2 id="pace-h" className="text-lg font-semibold">Passador pace</h2>
        <p className={hint}>
          Skewers served per gaucho per hour, and how often each cut goes around the room. Healthy tempo is {S.paceMin}&ndash;{S.paceMax} skewers per gaucho-hour (editable in the staffing rules). Premium cuts are planned lower while the room is still filling so value and core cuts lead, and a premium cut running {Math.round(P.HOT_OVER * 100)}% over its plan is flagged. Skewer counts here are sample data from the guest model; a real install would feed in a skewer tally.
        </p>
        {now <= 0 || pace.skewers === 0 ? (
          <p className="mt-3 rounded-xl bg-zinc-50 p-3 text-sm text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">Advance the clock to see skewers served.</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Metric label="Skewers per gaucho-hour" value={pace.perGauchoHour.toFixed(1)} detail={`Band ${S.paceMin}\u2013${S.paceMax} \u00b7 ${count(pace.skewers)} skewers in ${hoursLabel(pace.gauchoHours)}`} tone={paceTone} />
              <Metric label="Premium share of skewers" value={pct(pace.premiumShare)} detail={`Plan ${pct(pace.premiumPlanShare)} \u00b7 picanha, filet, ancho, lamb chops`} tone={pace.premiumShare > pace.premiumPlanShare * (1 + P.HOT_OVER) ? "warning" : "success"} />
              <Metric label="Premium cuts running hot" value={String(pace.cuts.filter((r) => r.cut.tier === "premium" && r.status === "hot").length)} detail={pace.cuts.filter((r) => r.cut.tier === "premium" && r.status === "hot").map((r) => r.cut.name).join(", ") || "None over plan"} tone={pace.cuts.some((r) => r.cut.tier === "premium" && r.status === "hot") ? "warning" : "success"} />
              <Metric label="Avg cost per skewer" value={money2(pace.cuts.reduce((a, r) => a + r.skewers * P.costPerSkewer(r.cut), 0) / Math.max(1, pace.skewers))} detail={`Plan ${money2(pace.cuts.reduce((a, r) => a + r.plan * P.costPerSkewer(r.cut), 0) / Math.max(1, pace.cuts.reduce((a, r) => a + r.plan, 0)))} \u00b7 raw meat on ~${P.OZ_PER_SKEWER} oz carved`} />
            </div>
            <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800" aria-label="Pace guidance" aria-live="polite">
              {paceGuide.map((g) => (
                <li key={g.title} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div>
                    <div className="font-medium">{g.title}</div>
                    <div className="text-sm text-zinc-600 dark:text-zinc-400">{g.detail}</div>
                  </div>
                  <span className={`shrink-0 self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${toneBadge[g.tone]}`}>{g.meta}</span>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-medium">Rotation by cut</h3>
            <DataTable
              columns={["Cut", "Tier", "Cost / skewer", "Skewers", "Per 100 guests / hr", "Plan", "Status"]}
              align={["start", "start", "end", "end", "end", "end", "end"]}
              minWidth="42rem"
              rows={pace.cuts.map((r) => [
                r.cut.name,
                P.TIER_LABEL[r.cut.tier],
                money2(P.costPerSkewer(r.cut)),
                String(r.skewers),
                r.per100.toFixed(1),
                r.plan100.toFixed(1),
                r.status === "hot" ? { text: r.cut.tier === "premium" ? "Running hot" : "Over plan", tone: r.cut.tier === "premium" ? ("danger" as Tone) : ("warning" as Tone) } : r.status === "slow" ? { text: "Slow", tone: "warning" as Tone } : { text: "On pace", tone: "success" as Tone },
              ])}
            />
            <h3 className="mt-4 text-sm font-medium">Pace by hour</h3>
            <DataTable
              columns={["Hour", "In the room", "Gauchos", "Skewers", "Per gaucho-hr", "Premium share (plan)"]}
              align={["start", "end", "end", "end", "end", "end"]}
              minWidth="36rem"
              rows={paceHours.map((r) => [
                r.label + (r.filling ? " \u00b7 filling" : ""),
                count(r.house),
                String(r.gauchos),
                String(r.skewers),
                r.skewers === 0 ? "\u2014" : r.perGauchoHour > S.paceMax ? { text: r.perGauchoHour.toFixed(1), tone: r.tone ?? ("warning" as Tone) } : r.perGauchoHour < S.paceMin && r.gauchos > S.minGauchos ? { text: r.perGauchoHour.toFixed(1), tone: "warning" as Tone } : r.perGauchoHour.toFixed(1),
                r.skewers === 0 ? "\u2014" : r.premiumShare > r.premiumPlanShare * (1 + P.HOT_OVER) ? { text: `${pct(r.premiumShare)} (${pct(r.premiumPlanShare)})`, tone: "warning" as Tone } : `${pct(r.premiumShare)} (${pct(r.premiumPlanShare)})`,
              ])}
            />
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Rotation = skewers of a cut per hour per 100 guests in the room. Setup and empty hours have no pace.</p>
          </>
        )}
      </section>

      <section id="today" className={`${card} scroll-mt-4`} aria-labelledby="today-h">
        <h2 id="today-h" className="text-lg font-semibold">Today's schedule</h2>
        <p className={hint}>Send people home or call them in at the current hour. Tick Training for anyone shadowing; their hours move to the training line.</p>
        <div className="mt-3">
          <DataTable
            columns={["Who", "Shift", "Wage", "Training", byDollars ? "Cost" : "Hours", ""]}
            align={["start", "start", "end", "start", "end", "end"]}
            minWidth="40rem"
            rows={actual.map((sh, i) => {
              const sched = shifts[i];
              const changed = sh.start !== sched.start || sh.end !== sched.end;
              const canSend = now < CLOSE && worksAt(sh, now) && sh.end > now;
              const canCall = now < CLOSE && !!sh.onCall && starts[sh.id] === undefined;
              return [
                <span key="n">
                  <span className="font-medium">{sh.name}</span>
                  <span className="block text-xs text-zinc-500">{C.positionLabel(sh.position)} &middot; {C.DEPARTMENTS.find((d) => d.id === sh.dept)!.label}{sh.mgmt ? " \u00b7 always costed" : ""}</span>
                  {sh.person ? <span className="block text-xs text-zinc-500">{sh.person} &middot; {hoursLabel(sh.weekBefore ?? 0)} earlier this week{Number.isFinite(sh.otAt) && sh.start + (sh.otAt ?? 0) < Math.max(sh.end, sh.start + 1) ? ` \u00b7 overtime from ${C.hourName(sh.start + (sh.otAt ?? 0))}` : ""}</span> : null}
                </span>,
                changed ? <span key="s"><span className="text-zinc-400 line-through">{spanLabel(sched)}</span> {spanLabel(sh)}</span> : spanLabel(sh),
                money(sh.wage),
                sh.mgmt || sh.onCall ? "\u2014" : (
                  <input key="t" type="checkbox" aria-label={`${sh.name} is training`} className="h-4 w-4 accent-emerald-600" checked={!!sh.training} onChange={(e) => setTrainingIds((p) => ({ ...p, [sh.id]: e.target.checked }))} />
                ),
                byDollars ? money(shiftCost(sh, ot)) : hoursLabel(shiftHours(sh)),
                <span key="a" className="flex justify-end gap-2">
                  {canSend ? <button className={btnSm} onClick={() => sendHome(sh.id)}>Send home</button> : null}
                  {canCall ? <button className={btnSm} onClick={() => callIn(sh.id)}>Call in</button> : null}
                </span>,
              ];
            })}
          />
        </div>
      </section>

      <section id="alerts" className={`${card} scroll-mt-4`} aria-labelledby="alerts-h">
        <h2 id="alerts-h" className="text-lg font-semibold">Alerts</h2>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800" aria-live="polite">
          {alerts.map((a) => (
            <li key={a.title + a.meta} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div>
                <div className="font-medium">{a.title}</div>
                <div className="text-sm text-zinc-600 dark:text-zinc-400">{a.detail}</div>
              </div>
              <span className={`shrink-0 self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${toneBadge[a.tone]}`}>{a.meta}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex justify-center px-3 print:hidden">
        <div className="pointer-events-auto rounded-2xl border border-zinc-200 bg-white/95 p-1.5 shadow-lg backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
          <Segmented<LaborUnit> label="Labor unit" options={[{ value: "dollars", label: "Labor $" }, { value: "hours", label: "Labor hours" }]} value={unit} onChange={setUnit} />
        </div>
      </div>
    </div>
  );
}
