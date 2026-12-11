import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { CONCEPT_SCHEDULE_CSV, CONCEPT_SCHEDULE_CSV_ORIGINAL, conceptSettings, withConceptScheduleVariant } from "./concept";
import { PROGRAM_RUNGS, compareProgram } from "./program-schedule";
import { parseScheduleCsv, scheduleToCsv } from "./schedule-import";

// The "(a)" variant: no training, 3-hour weekend host, kitchen as imported.
const S = withConceptScheduleVariant(conceptSettings(), "edited");
const shifts = parseScheduleCsv(CONCEPT_SCHEDULE_CSV).shifts;
const WEEK = "2026-12-07";

describe("builder levers", () => {
  const hours = (s: C.Settings, d: number, pos: C.PositionId) => C.buildDaySchedule(s, d).filter((x) => x.position === pos && !x.onCall && !x.required).reduce((a, x) => a + x.end - x.start, 0);
  it("required shifts counting toward coverage removes the doubled gaucho and salad cook", () => {
    const base = C.sanitizeSettings({ ...S, requiredCoverage: false });
    const cov = C.sanitizeSettings({ ...S, requiredCoverage: true });
    expect(hours(cov, 0, "gaucho")).toBeLessThan(hours(base, 0, "gaucho")); // Monday: the 3-6pm prep gaucho is on at open
    expect(hours(cov, 4, "salad")).toBeLessThan(hours(base, 4, "salad")); // Friday lunch: the 9-3 prep cook covers the table
    // Required shifts themselves are unchanged and still counted.
    expect(C.buildDaySchedule(cov, 0).filter((x) => x.required).length).toBe(C.buildDaySchedule(base, 0).filter((x) => x.required).length);
  });
  it("floor staff can start at open instead of the setup hour", () => {
    const t = C.sanitizeSettings({ ...S, floorSetup: false, requiredCoverage: false });
    const starts = C.buildDaySchedule(t, 0).filter((x) => (x.position === "server" || x.position === "dish") && !x.onCall && !x.required).map((x) => x.start);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(6); // dinner opens at grid hour 6 (4pm)
  });
  it("the salaried manager cost is fixed in the week plan", () => {
    const p = C.planWeek(S, WEEK);
    expect(p.days.reduce((a, d) => a + d.lines.manager, 0)).toBeCloseTo(3744, 1);
    const hourly = C.planWeek(C.sanitizeSettings({ ...S, managerWeeklySalary: null }), WEEK);
    expect(hourly.days.reduce((a, d) => a + d.lines.managerHours, 0)).toBeCloseTo(p.days.reduce((a, d) => a + d.lines.managerHours, 0), 5);
  });
});

describe("program schedule vs the imported concept schedule", () => {
  const c = compareProgram(S, shifts);
  it("compares the same sales and the same fixed manager pay", () => {
    expect(c.sales).toBeCloseTo(28317.7, 1);
    expect(c.guests).toBe(380);
    expect(c.managerLabor).toBeCloseTo(3744, 1);
    expect(c.yours.managerLabor).toBe(c.program.managerLabor);
    expect(c.yours.allInLabor - c.yours.staffLabor).toBeCloseTo(3744, 1);
    expect(c.program.allInLabor - c.program.staffLabor).toBeCloseTo(3744, 1);
  });
  it("your schedule's figures match the analysis (hourly hrs, labor $)", () => {
    expect(c.yours.hourlyHours).toBeCloseTo(257.75, 2); // 252.75 - 10.25 training + 5 host (Fri +1, Sat +1, Sun +3)
    expect(c.yours.trainingHours).toBeCloseTo(0, 2);
    expect(c.yours.allInPct).toBeLessThan(0.3); // your edited schedule is under 30% all-in on its own
    expect(c.yours.allInPct).toBeCloseTo(c.yours.allInLabor / c.sales, 6);
  });
  it("the program schedule meets the all-in target and is the first ladder rung that does (plus add-backs)", () => {
    expect(c.meetsTarget).toBe(true);
    expect(c.program.allInPct).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(c.program.allInPct).toBeGreaterThan(0.29);
    for (let i = 0; i < c.chosenIndex; i++) expect(c.ladder[i].meets).toBe(false);
    expect(c.ladder[c.chosenIndex].meets).toBe(true);
    // Ladder cost never goes up as rungs relax.
    for (let i = 1; i < c.ladder.length; i++) expect(c.ladder[i].hourlyLabor).toBeLessThanOrEqual(c.ladder[i - 1].hourlyLabor + 0.01);
    expect(c.ladder[0].allInPct).toBeGreaterThan(0.4); // the rules as written can't reach 30%
    expect(PROGRAM_RUNGS[0].patch).toEqual({});
  });
  it("savings = your hourly pay minus the program's, per week and ×52", () => {
    expect(c.savings.labor).toBeCloseTo(c.yours.staffLabor - c.program.staffLabor, 2);
    expect(c.savings.annual).toBeCloseTo(c.savings.labor * 52, 1);
    expect(c.savings.hours).toBeCloseTo(c.yours.staffHours - c.program.staffHours, 2);
    expect(c.days.reduce((a, d) => a + d.savingsLabor, 0)).toBeCloseTo(c.savings.labor, 1);
    expect(c.days.reduce((a, d) => a + d.guests, 0)).toBe(380);
  });
  it("covers service: required shifts and a server at every open are in the program schedule", () => {
    const plan = C.planWeek(c.settings, WEEK);
    for (const d of [0, 1, 2, 3]) {
      const day = plan.days[d].shifts;
      expect(day.some((x) => x.required && x.position === "salad" && x.start === 1 && x.end === 6)).toBe(true);
      expect(day.some((x) => x.required && x.position === "gaucho" && x.start === 5 && x.end === 8)).toBe(true);
      expect(day.some((x) => x.position === "server" && !x.onCall && x.start <= 6 && x.end > 6)).toBe(true); // a server at the 4pm open
    }
    for (const d of [4, 5, 6]) {
      const day = plan.days[d].shifts;
      expect(day.some((x) => x.required && x.position === "salad" && x.start === -1 && x.end === 5)).toBe(true);
      expect(day.some((x) => x.required && x.position === "gaucho" && x.start === -1 && x.end === 5)).toBe(true);
      const sv = C.serviceOf(c.settings, d);
      for (const w of [sv.lunch, sv.dinner]) if (w) expect(day.some((x) => x.position === "server" && !x.onCall && x.start <= w[0] + 1e-9 && x.end > w[0] + 1e-9)).toBe(true);
    }
    // Managers aren't part of the program's hourly shifts: their pay is fixed.
    expect(c.shifts.every((x) => !x.mgmt)).toBe(true);
  });
  it("the program schedule downloads as a CSV the importer reads back", () => {
    const r = parseScheduleCsv(scheduleToCsv(c.shifts));
    expect(r.errors).toEqual([]);
    expect(r.shifts.length).toBe(c.shifts.length);
    const hrs = r.shifts.reduce((a, x) => a + (x.end - x.start) / 60, 0);
    expect(hrs).toBeCloseTo(c.program.staffHours, 1);
  });
  it("explains where hours moved and what drives the floor", () => {
    expect(c.positions.length).toBeGreaterThan(3);
    expect(c.changes.length).toBeGreaterThan(2);
    expect(c.drivers.join(" ")).toMatch(/Mon-Thu can't reach/);
    // Position changes add up to the total change in hourly hours.
    expect(c.positions.reduce((a, p) => a + p.deltaHours, 0)).toBeCloseTo(c.program.staffHours - c.yours.staffHours, 1);
  });
  it("reports the closest feasible when the target can't be met", () => {
    const hard = compareProgram(C.sanitizeSettings({ ...S, targetPct: 0.2 }), shifts);
    expect(hard.meetsTarget).toBe(false);
    expect(hard.chosenIndex).toBe(PROGRAM_RUNGS.length - 1);
    expect(hard.program.allInPct).toBeGreaterThan(0.2);
  });
});

describe("concept schedule variants: edited (no training, 3-hour weekend host) vs previous", () => {
  it("the program schedules the same 5-8pm weekend dinner host and no trainees", () => {
    const c = compareProgram(S, shifts);
    const plan = C.planWeek(c.settings, WEEK);
    for (const d of [0, 1, 2, 3]) expect(plan.days[d].shifts.some((x) => x.position === "host" && !x.onCall)).toBe(false);
    for (const d of [4, 5, 6]) {
      const hosts = plan.days[d].shifts.filter((x) => x.position === "host" && !x.onCall);
      expect(hosts.map((x) => [x.start, x.end])).toEqual([[7, 10]]);
    }
    expect(plan.days.flatMap((d) => d.shifts).some((x) => x.training)).toBe(false);
    expect(c.savings.labor).toBeCloseTo(191.75, 1);
  });
  it("the rules' weekend host is not doubled by the required host", () => {
    const rules = C.planWeek(S, WEEK);
    const fri = rules.days[4].shifts.filter((x) => x.position === "host" && !x.onCall);
    expect(fri.map((x) => [x.start, x.end])).toEqual([[1.5, 4], [6, 11.5]]);
  });
  it("the previous scenario is still reachable and reproduces the earlier savings", () => {
    const O = withConceptScheduleVariant(S, "original");
    const c = compareProgram(O, parseScheduleCsv(CONCEPT_SCHEDULE_CSV_ORIGINAL).shifts);
    expect(c.yours.staffHours).toBeCloseTo(263, 2);
    expect(c.savings.labor).toBeCloseTo(38.6, 1);
  });
});
