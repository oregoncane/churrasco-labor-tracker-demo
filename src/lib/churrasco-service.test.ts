import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { buildShiftSummary, decodeSnapshot, encodeSnapshot, hourCost, shiftCost, type ShiftSnapshot } from "./shift-summary";
import { clearOverride, setOverride } from "./sales-overrides";

const S = C.DEFAULT_SETTINGS;
const mon = 0;
const fri = 4;
const sat = 5;
const withService = (patch: Partial<Record<number, C.ServiceDay>>, extra: Partial<C.Settings> = {}) =>
  C.sanitizeSettings({ ...S, ...extra, service: S.service.map((x, i) => patch[i] ?? x) });
const WEEK = "2026-12-07"; // a Monday
const date = (d: number) => `2026-12-${String(7 + d).padStart(2, "0")}`;
const worked = (shifts: C.Shift[], h: number) => shifts.filter((s) => !s.onCall && s.start <= h && s.end > h).length;

describe("hours of service", () => {
  it("defaults keep the old day: 10am setup, lunch crew to 4pm, dinner crew 4pm-10pm", () => {
    expect(C.serviceParts(S, sat)).toEqual({ am: { start: 0, end: 6 }, pm: { start: 6, end: 12 } });
    expect(C.describeService(S.service[sat])).toBe("11am\u201310pm");
    expect(C.dayCloseOf(S, sat)).toBe(12);
  });
  it("a closed day has no guests, sales or shifts", () => {
    const s = withService({ [mon]: { lunch: null, dinner: null } });
    const p = C.dayPlan(s, mon);
    expect(p.closed).toBe(true);
    expect(p.guests).toBe(0);
    expect(p.sales).toBe(0);
    expect(p.shifts).toEqual([]);
    expect(C.weekBreakdown(s).days[mon].lines.total).toBe(0);
    // Other days are unchanged.
    expect(C.dayPlan(s, sat).lines.total).toBe(C.dayPlan(S, sat).lines.total);
  });
  it("dinner only: lunch guests drop, a setup hour before dinner, nobody before it", () => {
    const s = withService({ [mon]: { lunch: null, dinner: [7, 12] } }); // 5pm-10pm
    const p = C.dayPlan(s, mon);
    expect(p.forecast.lunch).toBe(0);
    expect(p.forecast.arrivals.slice(0, 7).every((g) => g === 0)).toBe(true);
    expect(p.guests).toBeLessThan(S.guestsByDay[mon]);
    expect(p.guests).toBeGreaterThan(S.guestsByDay[mon] * 0.5);
    for (let h = 0; h < 6; h++) expect(worked(p.shifts, h)).toBe(0);
    expect(worked(p.shifts, 6)).toBeGreaterThan(0); // 4pm setup
    expect(p.shifts.some((x) => x.name === "Manager (AM)")).toBe(false);
  });
  it("split lunch and dinner: nobody between services, each crew sets up first", () => {
    const s = withService({ [sat]: { lunch: [1, 4], dinner: [7, 12] } }); // 11am-2pm, 5pm-10pm
    expect(C.serviceParts(s, sat)).toEqual({ am: { start: 0, end: 4 }, pm: { start: 6, end: 12 } });
    const p = C.dayPlan(s, sat);
    expect(worked(p.shifts, 4)).toBe(0);
    expect(worked(p.shifts, 5)).toBe(0);
    expect(p.forecast.arrivals[4] + p.forecast.arrivals[5] + p.forecast.arrivals[6]).toBe(0);
    const need = C.staffingNeed(s, sat, new Array(C.CLOSE).fill(40));
    expect(need.manager[5]).toBe(0);
    expect(need.host[6]).toBe(0); // setup hour: no host
    expect(need.gaucho[6]).toBe(S.minGauchos + S.weekendExtraGauchos);
  });
  it("sanitizes saved hours: clamps windows, keeps closed services, defaults when missing", () => {
    const s = C.sanitizeSettings({ ...S, service: [{ lunch: [0, 9], dinner: null }, { lunch: null, dinner: [3, 30] }] });
    expect(s.service[0]).toEqual({ lunch: [1, 6], dinner: null });
    expect(s.service[1]).toEqual({ lunch: null, dinner: [6, 12] });
    expect(s.service[6]).toEqual(C.DEFAULT_SERVICE);
    const old = C.sanitizeSettings({ rodizioPrice: 70 }); // settings saved before this change
    expect(old.service.every((d) => d.lunch?.[0] === 1 && d.dinner?.[1] === 12)).toBe(true);
    expect(old.otState).toBe("");
    expect(old.guestOverrides).toEqual([]);
  });
});

describe("guest forecast adjustments", () => {
  it("a % bump on the day scales lunch and dinner and is marked with its label", () => {
    const s = C.sanitizeSettings({ ...S, guestOverrides: [{ date: date(sat), part: "day", mode: "pct", value: 20, label: "Holiday" }] });
    const base = C.planWeek(S, WEEK).days[sat];
    const p = C.planWeek(s, WEEK).days[sat];
    expect(p.guests).toBeGreaterThanOrEqual(Math.round(base.guests * 1.2) - 1);
    expect(p.guests).toBeLessThanOrEqual(Math.round(base.guests * 1.2) + 1);
    expect(p.forecast.labels).toEqual(["Holiday"]);
    expect(p.forecast.adjusted.day).toBe(true);
    expect(p.sales).toBeGreaterThan(base.sales * 1.18);
    expect(p.lines.total).toBeGreaterThan(base.lines.total); // more guests, more staff
    // Only that date: the same weekday in another week is untouched.
    expect(C.planWeek(s, "2026-12-14").days[sat].guests).toBe(base.guests);
  });
  it("lunch and dinner guest amounts replace that service; reset puts the forecast back", () => {
    let list = setOverride([], { date: date(fri), part: "PM", mode: "amount", value: 300, label: "Banquet/event" });
    list = setOverride(list, { date: date(fri), part: "AM", mode: "amount", value: 40 });
    const s = C.sanitizeSettings({ ...S, guestOverrides: list });
    const p = C.planWeek(s, WEEK).days[fri];
    expect(p.forecast.dinner).toBe(300);
    expect(p.forecast.lunch).toBe(40);
    expect(p.guests).toBe(340);
    expect(p.forecast.arrivals.slice(C.PM_START).reduce((a, b) => a + b, 0)).toBe(300);
    const back = C.sanitizeSettings({ ...s, guestOverrides: clearOverride(clearOverride(list, date(fri), "PM"), date(fri), "AM") });
    expect(C.planWeek(back, WEEK).days[fri].guests).toBe(C.planWeek(S, WEEK).days[fri].guests);
  });
  it("an adjustment on a closed service is ignored and flagged", () => {
    const s = withService({ [mon]: { lunch: null, dinner: [6, 12] } }, { guestOverrides: [{ date: date(mon), part: "AM", mode: "amount", value: 80 }] });
    const w = C.planWeek(s, WEEK);
    expect(w.days[mon].forecast.lunch).toBe(0);
    expect(w.days[mon].forecast.ignored).toBe(true);
    expect(w.warnings.some((x) => x.includes("closed service"))).toBe(true);
  });
  it("month breakdown picks up adjustments on their dates", () => {
    const s = C.sanitizeSettings({ ...S, guestOverrides: [{ date: "2026-12-24", part: "day", mode: "amount", value: 500, label: "Holiday" }] });
    expect(C.monthBreakdown(s, "2026-12").total.guests - C.monthBreakdown(S, "2026-12").total.guests).toBe(500 - C.dayPlan(S, C.weekdayOf("2026-12-24")).guests);
  });
});

describe("overtime by state in the week plan", () => {
  const people = (s: C.Settings) => C.planWeek(s, WEEK);
  it("federal default: nobody over 40 hours or 5 shifts, no overtime, every shift has a person", () => {
    const w = people(S);
    expect(w.rule).toContain("40 hrs/week");
    expect(w.overtimeHours).toBe(0);
    for (const p of w.people) {
      expect(p.hours).toBeLessThanOrEqual(40);
      expect(p.days).toBeLessThanOrEqual(C.MAX_DAYS_PER_WEEK);
    }
    for (const d of w.days) for (const sh of d.shifts) if (!sh.onCall) expect(sh.person).toBeTruthy();
  });
  it("marks where weekly overtime would start for each person", () => {
    const w = people(S);
    const sh = w.days[sat].shifts.find((x) => !x.onCall && (x.weekBefore ?? 0) > 0)!;
    expect(sh.otAt).toBe(40 - sh.weekBefore!);
    // Hour cost honors the mark: past it, time-and-a-half.
    const marked = { ...sh, otAt: 2 };
    expect(hourCost(marked, sh.start + 2)).toBeCloseTo(sh.wage * 1.5);
    expect(hourCost(marked, sh.start + 1)).toBeCloseTo(sh.wage);
  });
  it("California caps shifts at 8 hours, warns when the longest shift is set higher, and prices 2x past 12", () => {
    const ca = C.sanitizeSettings({ ...S, otState: "california", maxShiftHours: 10, minShiftHours: 8, saladAm: 0 });
    expect(ca.otState).toBe("CA");
    const w = people(ca);
    expect(w.warnings.some((x) => x.includes("capped at 8"))).toBe(true);
    for (const d of w.days) for (const sh of d.shifts) expect(sh.end - sh.start).toBeLessThanOrEqual(8);
    expect(w.overtimeHours).toBe(0);
    const onCall = w.days[sat].shifts.find((x) => x.onCall)!;
    expect(onCall.otAt).toBe(8);
    expect(onCall.dtAt).toBe(12);
    expect(shiftCost({ ...onCall, start: 0, end: 12 })).toBeCloseTo(onCall.wage * (8 + 4 * 1.5));
  });
  it("Alaska and Colorado daily lines; Nevada only under 1.5x minimum wage", () => {
    expect(C.maxShiftFor(C.sanitizeSettings({ ...S, otState: "AK", maxShiftHours: 12 }), 24)).toBe(8);
    expect(C.maxShiftFor(C.sanitizeSettings({ ...S, otState: "CO", maxShiftHours: 12 }), 24)).toBe(12);
    const nv = C.sanitizeSettings({ ...S, otState: "NV", maxShiftHours: 10 });
    expect(C.maxShiftFor(nv, 16)).toBe(8); // busser under $18
    expect(C.maxShiftFor(nv, 24)).toBe(10); // gaucho at $24: no daily rule
    expect(C.maxShiftFor(C.sanitizeSettings({ ...nv, stateMinWage: 20 }), 24)).toBe(8); // under $30 now
    expect(C.maxShiftFor(C.sanitizeSettings({ ...S, maxShiftHours: 12 }), 24)).toBe(12); // federal: no daily cap
  });
  it("California: no one is scheduled a 7th straight day", () => {
    const ca = C.sanitizeSettings({ ...S, otState: "CA" });
    for (const p of people(ca).people) expect(p.days).toBeLessThan(7);
  });
});

describe("suggested labor hours", () => {
  const plans = C.planWeek(S, WEEK).days;
  it("suggests the lower of labor % and SPLH and says which binds", () => {
    const b = C.hoursBudget(S, plans);
    for (const d of b.days) {
      expect(d.suggested).toBeCloseTo(Math.min(d.byPct, d.bySplh), 1);
      expect(d.binding).toBe(d.byPct <= d.bySplh ? "labor %" : "SPLH");
    }
    // Defaults: hourly-only at the 13% day target, so labor % binds.
    expect(b.laborPct).toBe(S.dayTargetPct);
    expect(b.week.pctBoundDays).toBe(7);
    expect(b.days[sat].byPct).toBeCloseTo((plans[sat].sales * S.dayTargetPct) / b.rate, 0);
    expect(b.days[sat].scheduled).toBeCloseTo(plans[sat].lines.hourlyHours, 1);
  });
  it("all-in (manager & training counted) uses the all-in target and everyone's hours; SPLH binds", () => {
    const b = C.hoursBudget(S, plans, false);
    expect(b.laborPct).toBe(S.targetPct);
    expect(b.days[sat].scheduled).toBeCloseTo(plans[sat].lines.totalHours, 1);
    expect(b.week.splhBoundDays).toBe(7);
  });
  it("flags over and under against the schedule, splits lunch and dinner, and skips closed days", () => {
    const s = withService({ [mon]: { lunch: null, dinner: null } }, { splhTarget: 400 });
    const b = C.hoursBudget(s, C.planWeek(s, WEEK).days);
    expect(b.days[mon].binding).toBe("closed");
    expect(b.days[sat].binding).toBe("SPLH");
    expect(b.days[sat].status).toBe("over");
    expect(b.days[sat].lunch.sales + b.days[sat].dinner.sales).toBeCloseTo(b.days[sat].sales, 0);
    expect((b.days[sat].lunch.scheduled ?? 0) + (b.days[sat].dinner.scheduled ?? 0)).toBeCloseTo(b.days[sat].scheduled ?? 0, 1);
  });
});

describe("shift summary links carry the overtime rule", () => {
  const shifts = C.planWeek(C.sanitizeSettings({ ...S, otState: "CA" }), WEEK).days[sat].shifts;
  const snap: ShiftSnapshot = {
    v: 1,
    kind: "churrasco",
    restaurant: "Test",
    date: date(sat),
    dayLabel: "Saturday",
    now: 12,
    hours: C.HOUR_LABELS.map((l) => ({ label: l, forecastSales: 1000, actualSales: 1000, forecastGuests: 10, actualGuests: 10 })),
    closeLabel: C.CLOSE_LABEL,
    departments: C.DEPARTMENTS,
    shifts: shifts.map((s) => ({ id: s.id, name: s.name, role: C.positionLabel(s.position), dept: s.dept, wage: s.wage, start: s.start, end: s.id === "gaucho1" ? 12 : s.end, otAt: Number.isFinite(s.otAt) ? s.otAt : 99, dtAt: Number.isFinite(s.dtAt) ? s.dtAt : 99, onCall: s.onCall, mgmt: s.mgmt, training: s.training })),
    actions: [],
    flags: [],
    targetPct: S.targetPct,
    otRule: C.otRuleOf(C.sanitizeSettings({ ...S, otState: "CA" })),
    dayExcludesMgmtTraining: false,
  };
  it("round-trips otRule and per-shift marks, and costs overtime by them", () => {
    const back = decodeSnapshot(encodeSnapshot(snap))!;
    expect(back.otRule).toContain("California");
    const g = back.shifts.find((s) => s.id === "gaucho1")!;
    expect(g.otAt).toBe(8);
    const sum = buildShiftSummary(back);
    const expected = back.shifts.reduce((a, s) => a + shiftCost(s), 0);
    expect(sum.labor.schedCost).toBeCloseTo(expected);
    expect(sum.labor.otHours).toBeGreaterThan(0); // gaucho1 stretched to 10pm runs past 8 hours
  });
});
