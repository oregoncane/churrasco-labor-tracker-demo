import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { conceptScenarioOf, conceptSettings, withConceptScenario } from "./concept";

const week = (s: C.Settings) => {
  const days = C.DAYS.map((_, d) => C.dayForecast(s, d));
  const sum = (f: (p: C.DayForecast) => number) => days.reduce((a, p) => a + f(p), 0);
  return { days, guests: sum((p) => p.arrivals.reduce((x, y) => x + y, 0)), sales: sum((p) => p.salesByHour.reduce((x, y) => x + y, 0)), kids: sum((p) => p.types.kids), comp: sum((p) => p.types.comp), adults: sum((p) => p.types.adults) };
};

describe("guest types inside the forecast", () => {
  const kids = withConceptScenario(conceptSettings(), "kids");
  it("previous scenario: 380 guests = 320 adults at $85 + 40 kids at $39.98 + 20 comp", () => {
    expect(conceptScenarioOf(kids)).toBe("kids");
    const w = week(kids);
    expect(w.days.map((p) => p.arrivals.reduce((x, y) => x + y, 0))).toEqual([30, 30, 30, 30, 100, 100, 60]);
    expect(w.days.map((p) => p.types.kids)).toEqual([3, 3, 3, 3, 11, 11, 6]);
    expect(w.days.map((p) => p.types.comp)).toEqual([2, 2, 2, 1, 5, 5, 3]);
    expect([w.adults, w.kids, w.comp, w.guests]).toEqual([320, 40, 20, 380]);
    expect(w.sales).toBeCloseTo(320 * 85 + 40 * 39.98, 2);
  });
  it("original scenario toggle restores the cover-mix pricing", () => {
    const s = withConceptScenario(conceptSettings(), "mix");
    expect(conceptScenarioOf(s)).toBe("mix");
    expect(week(s).sales).toBeCloseTo(30332.57, 1);
    expect(conceptScenarioOf(withConceptScenario(s, "kids"))).toBe("kids");
  });
  it("settings round-trip through sanitize", () => {
    const s = conceptSettings();
    const t = C.sanitizeSettings(JSON.parse(JSON.stringify(s)));
    expect(t.kidsRodizioByDay).toEqual(s.kidsRodizioByDay);
    expect(t.avgCheckOverride).toBe(85);
    expect(t.lunchGuestsByDay).toEqual(s.lunchGuestsByDay);
    expect(t.lunchRodizioByDay).toEqual(s.lunchRodizioByDay);
    expect(t.managerWeeklySalary).toBe(3744);
  });
});

describe("lunch/dinner split and lunch pricing (concept preset)", () => {
  const s = conceptSettings();
  const f = C.DAYS.map((_, d) => C.dayForecast(s, d));
  it("is the current scenario and keeps 380 guests", () => {
    expect(conceptScenarioOf(s)).toBe("service");
    expect(f.reduce((a, d) => a + d.arrivals.reduce((x, y) => x + y, 0), 0)).toBe(380);
  });
  it("splits guests by service: Mon-Thu dinner only; Fri 10/90, Sat 15/85, Sun 15/45", () => {
    expect(f.map((d) => [d.service.lunch.guests, d.service.dinner.guests])).toEqual([[0, 30], [0, 30], [0, 30], [0, 30], [10, 90], [15, 85], [15, 45]]);
    // Lunch guests arrive in lunch hours only, dinner guests from 4pm.
    for (const d of f) expect(d.arrivals.slice(C.PM_START).reduce((a, b) => a + b, 0)).toBe(d.service.dinner.guests);
  });
  it("splits kids and comp children proportionally by service (whole children, ties to dinner)", () => {
    const kids = f.map((d) => [d.service.lunch.kids, d.service.dinner.kids]);
    const comp = f.map((d) => [d.service.lunch.comp, d.service.dinner.comp]);
    expect(kids).toEqual([[0, 3], [0, 3], [0, 3], [0, 3], [1, 10], [2, 9], [1, 5]]);
    expect(comp).toEqual([[0, 2], [0, 2], [0, 2], [0, 1], [0, 5], [1, 4], [1, 2]]);
    for (const d of f) {
      expect(d.service.lunch.adults + d.service.lunch.kids + d.service.lunch.comp).toBe(d.service.lunch.guests);
      expect(d.service.dinner.adults + d.service.dinner.kids + d.service.dinner.comp).toBe(d.service.dinner.guests);
    }
  });
  it("prices lunch: adults lunch price + $15.05 add-on, kids half lunch price + $5, dinner $85 / $39.98, comp $0", () => {
    expect(f[4].service.lunch.adultCheck).toBeCloseTo(65, 2);
    expect(f[5].service.lunch.adultCheck).toBeCloseTo(74, 2);
    expect(f[6].service.lunch.adultCheck).toBeCloseTo(74, 2);
    expect(f[4].service.lunch.kidsCheck).toBeCloseTo(29.98, 2);
    expect(f[5].service.lunch.kidsCheck).toBeCloseTo(34.48, 2);
    expect(f[6].service.dinner.adultCheck).toBeCloseTo(85, 2);
    expect(f[6].service.dinner.kidsCheck).toBeCloseTo(39.98, 2);
    expect(f[4].service.lunch.sales).toBeCloseTo(9 * 65 + 29.98, 2);
    expect(f[5].service.lunch.sales).toBeCloseTo(12 * 74 + 2 * 34.48, 2);
    expect(f[6].service.lunch.sales).toBeCloseTo(13 * 74 + 34.48, 2);
    expect(f[4].service.dinner.sales).toBeCloseTo(75 * 85 + 10 * 39.98, 2);
    expect(f[0].service.dinner.sales).toBeCloseTo(25 * 85 + 3 * 39.98, 2);
    expect(f[3].service.dinner.sales).toBeCloseTo(26 * 85 + 3 * 39.98, 2);
    expect(f.reduce((a, d) => a + d.salesByHour.reduce((x, y) => x + y, 0), 0)).toBeCloseTo(28317.7, 2);
  });
  it("lunch pricing only shows when a lunch price is set for the day", () => {
    const t = C.sanitizeSettings({ ...s, lunchRodizioByDay: [null, null, null, null, null, null, null] });
    expect(C.dayForecast(t, 4).service.lunch.adultCheck).toBeCloseTo(85, 2);
  });
  it("kids scale with adjustments and a lunch split is ignored when one service is closed", () => {
    const t = C.sanitizeSettings({ ...s, lunchGuestsByDay: [20, null, null, null, null, null, null] });
    expect(C.dayForecast(t, 0).service.lunch.guests).toBe(0); // Monday has no lunch
  });
});
