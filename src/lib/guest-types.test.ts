import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { conceptScenarioOf, conceptSettings, withConceptScenario } from "./concept";

const week = (s: C.Settings) => {
  const days = C.DAYS.map((_, d) => C.dayForecast(s, d));
  const sum = (f: (p: C.DayForecast) => number) => days.reduce((a, p) => a + f(p), 0);
  return { days, guests: sum((p) => p.arrivals.reduce((x, y) => x + y, 0)), sales: sum((p) => p.salesByHour.reduce((x, y) => x + y, 0)), kids: sum((p) => p.types.kids), comp: sum((p) => p.types.comp), adults: sum((p) => p.types.adults) };
};

describe("guest types inside the forecast", () => {
  it("concept preset: 380 guests = 320 adults at $85 + 40 kids at $39.98 + 20 comp", () => {
    const s = conceptSettings();
    expect(conceptScenarioOf(s)).toBe("kids");
    const w = week(s);
    expect(w.days.map((p) => p.arrivals.reduce((x, y) => x + y, 0))).toEqual([30, 30, 30, 30, 100, 100, 60]);
    expect(w.days.map((p) => p.types.kids)).toEqual([3, 3, 3, 3, 11, 11, 6]);
    expect(w.days.map((p) => p.types.comp)).toEqual([2, 2, 2, 1, 5, 5, 3]);
    expect([w.adults, w.kids, w.comp, w.guests]).toEqual([320, 40, 20, 380]);
    expect(w.sales).toBeCloseTo(320 * 85 + 40 * 39.98, 2);
  });
  it("previous scenario toggle restores the cover-mix pricing", () => {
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
  });
});
