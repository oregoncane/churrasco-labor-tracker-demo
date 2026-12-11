import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { spanCost, shiftCost, hourCost } from "./shift-summary";
import { conceptSettings, withConceptScheduleVariant, withConceptScenario } from "./concept";

const fri = 4;
describe("half-hour hours of service (churrasco)", () => {
  it("keeps quarter-hour service edges through sanitize", () => {
    const s = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, service: C.DAYS.map(() => ({ lunch: [1.5, 4], dinner: [6, 11.5] })) });
    expect(s.service[0]).toEqual({ lunch: [1.5, 4], dinner: [6, 11.5] });
    expect(C.describeService(s.service[0])).toBe("Lunch 11:30am\u20132pm, dinner 4pm\u20139:30pm");
    expect(C.hourName(-1)).toBe("9am");
    expect(C.hourName(1.25)).toBe("11:15am");
  });
  it("prorates the hourly arrival curve for partial hours", () => {
    const s = withConceptScenario(conceptSettings(), "kids"); // no lunch/dinner split: the whole day follows one curve
    expect(C.openFraction(s, fri, 1)).toBe(0.5); // 11-12: open from 11:30
    expect(C.openFraction(s, fri, 2)).toBe(1);
    expect(C.openFraction(s, fri, 11)).toBe(0.5); // 9-10pm: closes 9:30
    const f = C.dayForecast(s, fri);
    expect(f.arrivals.reduce((a, b) => a + b, 0)).toBe(100);
    // 11am hour gets about half the share of a full hour with the same curve weight.
    const share = s.hourShare;
    const ratio = (f.arrivals[1] / (share[1] * 0.5)) / (f.arrivals[2] / share[2]);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.2);
  });
  it("crew spans start an hour before a half-hour open and end at a half-hour close", () => {
    const s = conceptSettings();
    const { am, pm } = C.serviceParts(s, fri);
    expect(am).toEqual({ start: 0.5, end: 4 });
    expect(pm).toEqual({ start: 5, end: 11.5 });
    const shifts = C.buildDaySchedule(s, fri);
    const floor = shifts.filter((x) => !x.onCall && !x.required && x.position === "gaucho");
    expect(Math.min(...floor.filter((x) => x.start < 5).map((x) => x.start))).toBe(0.5);
    expect(Math.max(...floor.map((x) => x.end))).toBe(11.5);
  });
  it("costs prorate mid-hour edges", () => {
    const sh = { start: 1.5, end: 4, wage: 20 };
    expect(shiftCost(sh)).toBeCloseTo(50);
    expect(hourCost(sh, 1)).toBeCloseTo(10);
    expect(spanCost(sh, 0, 2)).toBeCloseTo(10);
  });
});

describe("required shifts and opening manager", () => {
  const s = withConceptScheduleVariant(conceptSettings(), "edited");
  it("concept: Mon-Thu cook 11-4 and gaucho 3-6; Fri-Sun cook and gaucho 9-3; manager 11am / 9am", () => {
    const mon = C.buildDaySchedule(s, 0).filter((x) => x.required);
    expect(mon.map((x) => [x.position, C.hourName(x.start), C.hourName(x.end)])).toEqual([["salad", "11am", "4pm"], ["gaucho", "3pm", "6pm"]]);
    const sat = C.buildDaySchedule(s, 5).filter((x) => x.required);
    expect(sat.map((x) => [x.position, C.hourName(x.start), C.hourName(x.end)])).toEqual([["salad", "9am", "3pm"], ["gaucho", "9am", "3pm"]]);
    const monMgr = C.buildDaySchedule(s, 0).filter((x) => x.position === "manager");
    expect(C.hourName(Math.min(...monMgr.map((x) => x.start)))).toBe("11am");
    const satMgr = C.buildDaySchedule(s, 5).filter((x) => x.position === "manager");
    expect(C.hourName(Math.min(...satMgr.map((x) => x.start)))).toBe("9am");
  });
  it("required shifts before 10am count in the day's labor hours", () => {
    const withReq = C.dayPlan(s, 5);
    const without = C.dayPlan({ ...s, requiredShifts: [] }, 5);
    expect(withReq.lines.hourlyHours - without.lines.hourlyHours).toBeCloseTo(12, 5); // cook 6 + gaucho 6
  });
  it("server at every service open: adds a server only when none is on at the open", () => {
    const rule: C.RequiredShift = { id: "o", position: "server", days: C.DAYS.map(() => true), start: 0, end: 4, openingServer: true };
    const base = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, guestsByDay: [0, 0, 0, 0, 0, 0, 0], minServers: 0, serversPerBlock: 0, weekendExtraServers: 0 });
    const withRule = C.sanitizeSettings({ ...base, requiredShifts: [rule] });
    const before = C.buildDaySchedule(base, 1).filter((x) => x.position === "server" && !x.onCall);
    expect(before).toHaveLength(0);
    const after = C.buildDaySchedule(withRule, 1).filter((x) => x.position === "server" && !x.onCall);
    expect(after).toHaveLength(2); // lunch open 11am, dinner open 4pm
    expect(after.map((x) => [x.start, x.end])).toEqual([[1, 5], [6, 10]]);
    // With the normal minimums, servers are already on at the open: nothing added.
    const normal = C.buildDaySchedule(C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, requiredShifts: [rule] }), 1).filter((x) => x.required);
    expect(normal).toHaveLength(0);
  });
});
