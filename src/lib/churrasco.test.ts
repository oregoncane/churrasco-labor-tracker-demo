import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { buildShiftSummary, decodeSnapshot, encodeSnapshot, summaryFromHash, summaryUrl, type ShiftSnapshot } from "./shift-summary";

const S = C.DEFAULT_SETTINGS;
const sat = 5;
const mon = 0;

describe("gaucho/server ratio", () => {
  it("2 gauchos and 2 servers cover up to 50 guests", () => {
    for (const g of [1, 25, 49, 50]) {
      expect(C.gauchosFor(S, g)).toBe(2);
      expect(C.serversFor(S, g)).toBe(2);
    }
  });
  it("adds one per 25-guest step, or two per 50-guest block", () => {
    expect(C.gauchosFor(S, 51)).toBe(3);
    expect(C.gauchosFor(S, 75)).toBe(3);
    expect(C.gauchosFor(S, 76)).toBe(4);
    expect(C.gauchosFor(S, 100)).toBe(4);
    const block = { ...S, stepGuests: 50 };
    expect(C.gauchosFor(block, 51)).toBe(4);
    expect(C.gauchosFor(block, 100)).toBe(4);
    expect(C.gauchosFor(block, 101)).toBe(6);
  });
  it("respects an edited ratio and minimums", () => {
    const r = { ...S, gauchosPerBlock: 3, guestsPerBlock: 60, stepGuests: 50 };
    expect(C.gauchosFor(r, 50)).toBe(3); // 50 guests: one step, 50/60 x 3 -> 3
    expect(C.gauchosFor(r, 60)).toBe(5); // rounds up to 100 guests: 100/60 x 3 -> 5
    expect(C.gauchosFor({ ...S, minGauchos: 3 }, 10)).toBe(3);
  });
  it("never staffs below the minimum when the room is empty", () => {
    expect(C.gauchosFor(S, 0)).toBe(S.minGauchos);
  });
});

describe("daily staffing rules", () => {
  const need = (day: number, guests = 40) => C.staffingNeed(S, day, new Array(C.CLOSE).fill(guests));
  it("one salad cook AM and one PM, one dishwasher, a manager every hour", () => {
    const n = need(mon);
    expect(n.salad.slice(0, C.PM_START).every((x) => x === 1)).toBe(true);
    expect(n.salad.slice(C.PM_START).every((x) => x === 1)).toBe(true);
    expect(n.dish.every((x) => x === 1)).toBe(true);
    expect(n.manager.every((x) => x === 1)).toBe(true);
  });
  it("weekends add staff and switch on host and busser; weekdays don't", () => {
    const wd = need(mon);
    const we = need(sat);
    expect(we.gaucho[5]).toBe(wd.gaucho[5] + S.weekendExtraGauchos);
    expect(wd.host.some((x) => x > 0)).toBe(false);
    expect(wd.busser.some((x) => x > 0)).toBe(false);
    expect(we.host[1]).toBe(1);
    expect(we.busser[1]).toBe(1);
    expect(we.host[0]).toBe(0); // not during setup
  });
  it("host and busser defaults are editable", () => {
    const n = C.staffingNeed({ ...S, host: { weekday: true, weekend: false } }, mon, new Array(C.CLOSE).fill(40));
    expect(n.host[3]).toBe(1);
    expect(C.staffingNeed({ ...S, host: { weekday: true, weekend: false } }, sat, new Array(C.CLOSE).fill(40)).host[3]).toBe(0);
  });
});

describe("schedule builder", () => {
  it("covers the ratio every hour with no overtime", () => {
    for (let d = 0; d < 7; d++) {
      const shifts = C.buildDaySchedule(S, d).filter((s) => !s.onCall);
      const house = C.guestsInHouse(C.guestsByHour(S.guestsByDay[d], S.hourShare), S.dwellMinutes);
      const need = C.staffingNeed(S, d, house);
      for (let h = 0; h < C.CLOSE; h++) {
        for (const p of ["gaucho", "server", "salad", "dish", "manager"] as const) {
          const on = shifts.filter((s) => s.position === p && !s.training && h >= s.start && h < s.end).length;
          expect(on, `${C.DAYS[d]} ${C.HOUR_LABELS[h]} ${p}`).toBeGreaterThanOrEqual(need[p][h]);
        }
      }
      expect(shifts.every((s) => s.end - s.start <= S.otAfterHours)).toBe(true);
    }
  });
  it("always schedules an AM and a PM manager, flagged as management", () => {
    const m = C.buildDaySchedule(S, mon).filter((s) => s.position === "manager");
    expect(m.map((s) => [s.start, s.end])).toEqual([[0, C.PM_START], [C.PM_START, C.CLOSE]]);
    expect(m.every((s) => s.mgmt)).toBe(true);
  });
  it("adds a trainee on weekends by default, flagged as training", () => {
    expect(C.buildDaySchedule(S, sat).some((s) => s.training)).toBe(true);
    expect(C.buildDaySchedule(S, mon).some((s) => s.training)).toBe(false);
  });
  it("splits guests exactly and keeps the month in the 4,000-6,000 range", () => {
    expect(C.guestsByHour(270, S.hourShare).reduce((a, b) => a + b, 0)).toBe(270);
    const m = C.monthBreakdown(S, "2026-12");
    expect(m.total.days).toBe(31);
    expect(m.total.guests).toBeGreaterThan(4000);
    expect(m.total.guests).toBeLessThan(6000);
  });
  it("sales = guests x $69.95 + add-ons, lunch price only when switched on", () => {
    expect(C.salesFor({ ...S, addOnEnabled: false }, 10, 2)).toBeCloseTo(699.5);
    expect(C.salesFor(S, 10, 2)).toBeCloseTo(10 * (69.95 + 14));
    expect(C.salesFor({ ...S, addOnEnabled: false, lunchPricing: true }, 10, 2)).toBeCloseTo(499.5);
    expect(C.salesFor({ ...S, addOnEnabled: false, lunchPricing: true }, 10, 8)).toBeCloseTo(699.5);
  });
});

describe("manager & training toggle", () => {
  const shifts: C.Shift[] = [
    { id: "g1", name: "Gaucho 1", position: "gaucho", dept: "gauchos", wage: 20, start: 0, end: 6 },
    { id: "m1", name: "Manager", position: "manager", dept: "mgmt", wage: 40, start: 0, end: 6, mgmt: true },
    { id: "t1", name: "Trainee", position: "gaucho", dept: "gauchos", wage: 15, start: 0, end: 4, training: true },
  ];
  it("day view leaves manager and training out; all-in keeps them", () => {
    const v = C.dayLaborView(shifts, 2000, true);
    expect(v.dayCost).toBe(120);
    expect(v.dayHours).toBe(6);
    expect(v.dayPct).toBeCloseTo(0.06);
    expect(v.allInCost).toBe(120 + 240 + 60);
    expect(v.allInPct).toBeCloseTo(0.21);
    const off = C.dayLaborView(shifts, 2000, false);
    expect(off.dayCost).toBe(420);
  });
  it("per-hour labor and heads honor the toggle", () => {
    expect(C.laborAtHour(shifts, 1, true)).toBe(20);
    expect(C.laborAtHour(shifts, 1, false)).toBe(75);
    expect(C.headsAtHour(shifts, 5, true)).toBe(1);
    expect(C.headsAtHour(shifts, 1, false)).toBe(3);
  });
  it("weekly and monthly always include manager and training as their own lines", () => {
    const w = C.weekBreakdown(S);
    const l = w.total.lines;
    expect(l.manager).toBeGreaterThan(0);
    expect(l.training).toBeGreaterThan(0);
    expect(l.total).toBeCloseTo(l.hourly + l.manager + l.training);
    // 7 days x 12 hours of manager at $36
    expect(l.manager).toBeCloseTo(7 * C.CLOSE * S.wages.manager);
    const m = C.monthBreakdown(S, "2026-12");
    expect(m.total.lines.manager).toBeCloseTo(31 * C.CLOSE * S.wages.manager);
    expect(m.total.lines.total).toBeCloseTo(m.total.lines.hourly + m.total.lines.manager + m.total.lines.training);
    expect(m.weeks.reduce((a, x) => a + x.days, 0)).toBe(31);
  });
});

describe("churrasco shift summary", () => {
  const shifts = C.buildDaySchedule(S, sat);
  const guests = C.guestsByHour(S.guestsByDay[sat], S.hourShare);
  const snap: ShiftSnapshot = {
    v: 1,
    kind: "churrasco",
    restaurant: "Sample Churrascaria",
    date: "2026-12-05",
    dayLabel: "Saturday",
    now: C.CLOSE,
    hours: C.HOUR_LABELS.map((label, h) => ({ label, forecastSales: C.salesFor(S, guests[h], h), actualSales: C.salesFor(S, Math.round(guests[h] * 0.8), h), forecastGuests: guests[h], actualGuests: Math.round(guests[h] * 0.8) })),
    closeLabel: C.CLOSE_LABEL,
    departments: C.DEPARTMENTS,
    shifts: shifts.map((s) => ({ id: s.id, name: s.name, role: C.positionLabel(s.position), dept: s.dept, wage: s.wage, start: s.start, end: s.end, onCall: s.onCall, mgmt: s.mgmt, training: s.training })),
    actions: [{ hour: 9, kind: "send-home", shiftId: "busser2" }],
    flags: [{ hour: 9, title: "Sales 20.0% under forecast", detail: "x", tone: "warning" }],
    targetPct: S.targetPct,
    otAfterHours: 8,
    dayExcludesMgmtTraining: true,
    notes: "Slow Saturday, cut the busser at 7pm.",
  };
  it("round-trips through the share link", () => {
    const url = summaryUrl("https://oregoncane.github.io/churrasco-labor-tracker-demo/#live", snap);
    expect(url.startsWith("https://oregoncane.github.io/churrasco-labor-tracker-demo/#/summary/")).toBe(true);
    const back = decodeSnapshot(summaryFromHash(new URL(url).hash)!);
    expect(back?.notes).toBe(snap.notes);
    expect(back?.shifts.length).toBe(snap.shifts.length);
    expect(back?.dayExcludesMgmtTraining).toBe(true);
    expect(encodeSnapshot(snap).length).toBeLessThan(4000);
  });
  it("summary shows the day view excluding mgmt & training and the guests", () => {
    const sum = buildShiftSummary(decodeSnapshot(encodeSnapshot(snap))!);
    expect(sum.guests?.actualToDate).toBeGreaterThan(0);
    expect(sum.dayView).not.toBeNull();
    const lines = C.laborLines(shifts.map((s) => (s.id === "busser2" ? { ...s, end: 9 } : s)), 8);
    expect(sum.dayView!.cost).toBeCloseTo(lines.hourly);
    expect(sum.labor.actualCost).toBeCloseTo(lines.total);
    expect(sum.outcome.savedCost).toBeCloseTo(3 * S.wages.busser);
  });
});
