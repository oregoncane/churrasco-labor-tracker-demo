import { describe, expect, it } from "vitest";
import { conceptLayers } from "./concept-layers";
import { weekendFlow } from "./weekend-flow";
import { CONCEPT_SCHEDULE_CSV, CONCEPT_SCHEDULE_CSV_KITCHEN, conceptScheduleCsv, conceptSettings, withConceptScheduleVariant } from "./concept";
import { parseScheduleCsv } from "./schedule-import";
import { compareProgram } from "./program-schedule";
import * as C from "./churrasco";

describe("concept schedule edits in layers", () => {
  const L = conceptLayers();
  const layer = (id: string) => L.layers.find((l) => l.id === id)!;

  it("(a) training out + 3-hour weekend host is still intact: -5.25 hrs, -$95.37, host 5-8pm Fri-Sun", () => {
    const a = layer("a");
    expect(a.hours).toBe(257.75);
    expect(a.savedHours).toBe(5.25);
    expect(a.savedLabor).toBeCloseTo(95.37, 2);
    const shifts = parseScheduleCsv(CONCEPT_SCHEDULE_CSV).shifts;
    expect(shifts.some((s) => s.training)).toBe(false);
    const hosts = shifts.filter((s) => s.position === "host" && s.date >= "2026-12-11");
    expect(hosts.map((s) => [s.date, s.start, s.end])).toEqual([
      ["2026-12-11", 17 * 60, 20 * 60],
      ["2026-12-12", 17 * 60, 20 * 60],
      ["2026-12-13", 17 * 60, 20 * 60],
    ]);
  });

  it("(b) weekend kitchen cut to two cook shifts a day, dishwashers unchanged: -18 hrs, -$370", () => {
    const b = layer("b");
    expect(b.savedHours).toBe(18);
    expect(b.savedLabor).toBeCloseTo(370, 2);
    expect(L.kitchen.map((d) => [d.savedHours, d.savedLabor])).toEqual([[8, 162], [6, 120], [4, 88]]);
    const cooks = (v: "original" | "kitchen", date: string) =>
      parseScheduleCsv(conceptScheduleCsv(v)).shifts.filter((s) => s.date === date && s.position === "salad").map((s) => [s.start / 60, s.end / 60]);
    expect(cooks("kitchen", "2026-12-11")).toEqual([[9, 15], [17, 21]]);
    expect(cooks("kitchen", "2026-12-12")).toEqual([[9, 15], [14, 20]]);
    expect(cooks("kitchen", "2026-12-13")).toEqual([[9, 15], [14, 19]]);
    const dish = (v: "original" | "kitchen") => parseScheduleCsv(conceptScheduleCsv(v)).shifts.filter((s) => s.position === "dish").map((s) => [s.date, s.start, s.end]);
    expect(dish("kitchen")).toEqual(dish("original"));
  });

  it("(c) both combined: -23.25 hrs, -$465.37", () => {
    const c = layer("c");
    expect(c.hours).toBe(239.75);
    expect(c.savedHours).toBe(23.25);
    expect(c.savedLabor).toBeCloseTo(465.37, 2);
    expect(parseScheduleCsv(CONCEPT_SCHEDULE_CSV_KITCHEN).shifts.some((s) => s.training)).toBe(false);
  });

  it("program uses the same two weekend cook shifts, and its weekend savings against (c) add up", () => {
    const S = withConceptScheduleVariant(conceptSettings(), "both");
    const cmp = compareProgram(S, parseScheduleCsv(conceptScheduleCsv("both")).shifts);
    const cooks = (date: string) => cmp.shifts.filter((s) => s.date === date && s.position === "salad").map((s) => [(s.start - 600) / 60 + 10, (s.end - 600) / 60 + 10]).sort((x, y) => x[0] - y[0]);
    expect(cooks("2026-12-11")).toEqual([[9, 15], [17, 21]]);
    expect(cooks("2026-12-12")).toEqual([[9, 15], [14, 20]]);
    expect(cooks("2026-12-13")).toEqual([[9, 15], [14, 19]]);
    expect(L.weekend.positions.reduce((a, p) => a + p.deltaLabor, 0)).toBeCloseTo(-L.weekend.savingsLabor, 1);
    expect(C.DAYS.length).toBe(7);
  });
});

describe("weekend gaucho & server recommendations by guest flow", () => {
  const S = withConceptScheduleVariant(conceptSettings(), "both");
  const w = weekendFlow(S, parseScheduleCsv(conceptScheduleCsv("both")).shifts, "2026-12-07");
  it("keeps the required 9-3 prep gaucho and puts a server at every lunch open", () => {
    for (const d of w.days) {
      const rec = d.changes.map((c) => c.recommended).filter((x) => !!x);
      expect(rec.some((s) => s!.position === "gaucho" && s!.start === 540 && s!.end === 900)).toBe(true);
      expect(rec.some((s) => s!.position === "server" && s!.start === 690)).toBe(true);
    }
  });
  it("weekend total", () => {
    expect(w.days.map((d) => d.savedHours)).toEqual([3.5, 11.5, -1.25]);
    expect(w.savedHours).toBe(13.75);
    expect(w.savedLabor).toBeCloseTo(235.55, 2);
  });
});
