import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import * as P from "./passador";
import { coverFigures } from "./prime";
import { compareLocations, rankLocations, SAMPLE_LOCATIONS } from "./locations";
import { buildPeriods, buildShiftSummary, decodeSnapshot, encodeSnapshot, type ShiftSnapshot } from "./shift-summary";

const S = C.DEFAULT_SETTINGS;
const sat = 5;
const tue = 1;

function dayInputs(day: number) {
  const arrivals = C.guestsByHour(S.guestsByDay[day], S.hourShare);
  const house = C.guestsInHouse(arrivals, S.dwellMinutes);
  const sh = C.buildDaySchedule(S, day);
  const gauchos = C.HOUR_LABELS.map((_, h) => sh.filter((s) => s.position === "gaucho" && !s.training && h >= s.start && h < s.end).length);
  return { arrivals, house, shifts: sh, gauchos };
}

describe("passador pace", () => {
  it("cut shares cover the whole mix and every cut has a tier and a cost", () => {
    // 14 of the Meat Cost demo's 16 meats (92% of its mix), renormalized to 100%.
    expect(P.CUTS.reduce((a, c) => a + c.share, 0)).toBe(92);
    expect(P.CUTS.reduce((a, c) => a + P.cutShare(c), 0)).toBeCloseTo(1, 9);
    expect(P.premiumShare()).toBeCloseTo(29 / 92, 6);
    for (const c of P.CUTS) expect(P.costPerSkewer(c)).toBeGreaterThan(0);
    expect(P.tierCostPerSkewer("premium")).toBeGreaterThan(P.tierCostPerSkewer("core"));
    expect(P.tierCostPerSkewer("core")).toBeGreaterThan(P.tierCostPerSkewer("value"));
  });

  it("skewers by cut add up to the hour's total, and empty hours have no pace", () => {
    const { house, gauchos } = dayInputs(sat);
    const rows = P.paceByHour(S, sat, house, gauchos, C.CLOSE);
    expect(rows[0].skewers).toBe(0); // setup hour: nobody seated
    for (const r of rows) {
      expect(r.byCut.reduce((a, b) => a + b, 0)).toBe(r.skewers);
      expect(r.planByCut.reduce((a, b) => a + b, 0)).toBeCloseTo(r.skewers, 6);
      if (r.skewers > 0) expect(r.perGauchoHour).toBeCloseTo(r.skewers / r.gauchos, 6);
    }
    // 90-minute stay and a 16 oz appetite: about one skewer trip per guest-hour.
    expect(P.skewersPerGuestHour(90)).toBeCloseTo(1.0667, 3);
  });

  it("only returns closed hours, and the same inputs give the same numbers", () => {
    const { house, gauchos } = dayInputs(sat);
    expect(P.paceByHour(S, sat, house, gauchos, 8)).toHaveLength(8);
    expect(P.paceByHour(S, sat, house, gauchos, 0)).toHaveLength(0);
    expect(P.paceByHour(S, sat, house, gauchos, 8)).toEqual(P.paceByHour(S, sat, house, gauchos, 8));
  });

  it("caps premium cuts in the plan while the room is filling", () => {
    const { house, gauchos } = dayInputs(sat);
    const rows = P.paceByHour(S, sat, house, gauchos, C.CLOSE);
    const filling = rows.find((r) => r.filling && r.skewers > 20)!;
    const settled = rows.find((r) => !r.filling && r.skewers > 20)!;
    expect(filling.premiumPlanShare).toBeLessThan(settled.premiumPlanShare);
    expect(settled.premiumPlanShare).toBeCloseTo(P.premiumShare(), 2);
  });

  it("flags premium cuts running hot on a weekend and recommends pacing them", () => {
    const { house, gauchos } = dayInputs(sat);
    const rows = P.paceByHour(S, sat, house, gauchos, 9); // 6pm Saturday
    const sum = P.summarizePace(S, rows);
    const hot = sum.cuts.filter((c) => c.cut.tier === "premium" && c.status === "hot").map((c) => c.cut.id);
    expect(hot).toContain("picanha");
    expect(sum.premiumShare).toBeGreaterThan(sum.premiumPlanShare * 1.2);
    const guide = P.paceGuidance(S, rows, house, 9);
    const g = guide.find((x) => x.kind === "hot")!;
    expect(g.title).toMatch(/Picanha/);
    expect(g.detail).toMatch(/Each extra premium skewer costs/);
    // The room is still filling at 7pm: push value cuts early.
    expect(guide.find((x) => x.kind === "fill")?.detail).toMatch(/Linguica/);
  });

  it("calls out premium cuts that are over plan across the shift even when the last hour was fine", () => {
    const { house, gauchos } = dayInputs(sat);
    const rows = P.paceByHour(S, sat, house, gauchos, 6); // 3pm Saturday: a lull, nothing hot in the last hour itself
    const g = P.paceGuidance(S, rows, house, 6).find((x) => x.kind === "hot");
    expect(g?.title).toMatch(/Picanha/);
    expect(g?.detail).toMatch(/So far today/);
  });

  it("does not call a light hour light when the room is about to fill", () => {
    const { house } = dayInputs(sat);
    const rows = P.paceByHour(S, sat, house, house.map(() => 6), 8);
    expect(P.paceGuidance(S, rows, house, 8).some((x) => x.kind === "tempo")).toBe(false);
  });

  it("weekday premium cuts stay near plan", () => {
    const { house, gauchos } = dayInputs(tue);
    const sum = P.summarizePace(S, P.paceByHour(S, tue, house, gauchos, C.CLOSE));
    expect(sum.cuts.filter((c) => c.cut.tier === "premium" && c.status === "hot")).toHaveLength(0);
  });

  it("flags gauchos stretched when the tempo is above the band, and says nothing before service", () => {
    const { house } = dayInputs(sat);
    const few = house.map(() => 1); // one gaucho the whole day
    const rows = P.paceByHour(S, sat, house, few, 10);
    const g = P.paceGuidance(S, rows, house, 10).find((x) => x.kind === "tempo")!;
    expect(g.title).toBe("Gauchos are stretched");
    expect(g.tone).toBe("danger");
    expect(P.paceGuidance(S, [], house, 0)).toEqual([]);
    expect(P.paceGuidance(S, rows, house, C.CLOSE)).toEqual([]);
  });

  it("the per-gaucho tempo stays in a sensible range when the ratio holds", () => {
    const { house, gauchos } = dayInputs(sat);
    const sum = P.summarizePace(S, P.paceByHour(S, sat, house, gauchos, C.CLOSE));
    expect(sum.perGauchoHour).toBeGreaterThan(S.paceMin);
    expect(sum.perGauchoHour).toBeLessThan(S.paceMax);
  });
});

describe("labor tied to covers", () => {
  it("figures labor per guest, guests per gaucho-hour and prime cost", () => {
    const f = coverFigures({ guests: 200, sales: 16790, labor: 2400, gauchoHours: 80, meatPerGuest: 14.18 });
    expect(f.laborPerGuest).toBeCloseTo(12);
    expect(f.guestsPerGauchoHour).toBeCloseTo(2.5);
    expect(f.primePerGuest).toBeCloseTo(26.18);
    expect(f.salesPerGuest).toBeCloseTo(83.95);
    expect(f.primePct).toBeCloseTo(26.18 / 83.95, 6);
  });
  it("is safe with no guests or no gaucho hours", () => {
    const f = coverFigures({ guests: 0, sales: 0, labor: 100, gauchoHours: 0, meatPerGuest: 14 });
    expect(f.laborPerGuest).toBe(0);
    expect(f.guestsPerGauchoHour).toBe(0);
    expect(f.primePct).toBe(0);
  });
  it("gaucho hours leave out trainees and non-gauchos", () => {
    const sh = C.buildDaySchedule(S, sat);
    const manual = sh.filter((s) => s.position === "gaucho" && !s.training).reduce((a, s) => a + (s.end - s.start), 0);
    expect(C.gauchoHoursOf(sh)).toBe(manual);
    expect(C.gauchoHoursOf(sh)).toBeLessThan(sh.filter((s) => s.position === "gaucho").reduce((a, s) => a + (s.end - s.start), 0));
    expect(C.dayPlan(S, sat).gauchoHours).toBe(manual);
  });
  it("weekly and monthly roll gaucho hours up", () => {
    const w = C.weekBreakdown(S);
    expect(w.total.gauchoHours).toBeCloseTo(w.days.reduce((a, d) => a + d.gauchoHours, 0));
    const m = C.monthBreakdown(S, "2026-12");
    expect(m.total.gauchoHours).toBeCloseTo(m.weeks.reduce((a, d) => a + d.gauchoHours, 0));
    expect(m.total.gauchoHours).toBeGreaterThan(w.total.gauchoHours * 4);
  });
  it("new settings are saved, clamped and defaulted when missing", () => {
    expect(C.sanitizeSettings({}).meatCostPerGuest).toBe(S.meatCostPerGuest);
    expect(C.sanitizeSettings({ meatCostPerGuest: -5 }).meatCostPerGuest).toBe(0);
    expect(C.sanitizeSettings({ paceMin: 99999 }).paceMin).toBe(60);
    expect(C.sanitizeSettings({ meatCostPerGuest: 15.5, primeTargetPct: 0.4 })).toMatchObject({ meatCostPerGuest: 15.5, primeTargetPct: 0.4 });
  });
});

describe("shift summary: labor per guest, pace, WTD/MTD", () => {
  const { shifts } = dayInputs(sat);
  const arrivals = C.guestsByHour(S.guestsByDay[sat], S.hourShare);
  const house = C.guestsInHouse(arrivals, S.dwellMinutes);
  const gauchos = C.HOUR_LABELS.map((_, h) => shifts.filter((s) => s.position === "gaucho" && !s.training && h >= s.start && h < s.end).length);
  const pace = P.summarizePace(S, P.paceByHour(S, sat, house, gauchos, C.CLOSE));
  const dayFigures = (iso: string, wd: number) => {
    const p = C.dayPlan(S, wd);
    void iso;
    return { forecastSales: p.sales, actualSales: p.sales, forecastGuests: p.guests, actualGuests: p.guests, gauchoHours: p.gauchoHours, labor: { hourly: p.lines.hourly, manager: p.lines.manager, training: p.lines.training }, schedLabor: { hourly: p.lines.hourly, manager: p.lines.manager, training: p.lines.training } };
  };
  const snap: ShiftSnapshot = {
    v: 1,
    kind: "churrasco",
    restaurant: "Sample Churrascaria",
    date: "2026-12-05",
    dayLabel: "Saturday",
    now: C.CLOSE,
    hours: C.HOUR_LABELS.map((label, h) => ({ label, forecastSales: C.salesFor(S, arrivals[h], h), actualSales: C.salesFor(S, arrivals[h], h), forecastGuests: arrivals[h], actualGuests: arrivals[h] })),
    closeLabel: C.CLOSE_LABEL,
    departments: C.DEPARTMENTS,
    shifts: shifts.map((s) => ({ id: s.id, name: s.name, role: C.positionLabel(s.position), dept: s.dept, wage: s.wage, start: s.start, end: s.end, onCall: s.onCall, mgmt: s.mgmt, training: s.training })),
    actions: [],
    flags: [],
    targetPct: S.targetPct,
    otAfterHours: 8,
    dayExcludesMgmtTraining: true,
    periods: buildPeriods("2026-12-05", dayFigures),
    meatCostPerGuest: 14.18,
    pace: P.paceSnapshot(S, pace),
  };

  it("labor per guest and prime cost match the plan", () => {
    const sum = buildShiftSummary(snap);
    const plan = C.dayPlan(S, sat);
    expect(sum.cover).not.toBeNull();
    const c = sum.cover!;
    expect(c.guests).toBe(plan.guests);
    expect(c.gauchoHours).toBe(plan.gauchoHours);
    expect(c.guestsPerGauchoHour).toBeCloseTo(plan.guests / plan.gauchoHours, 6);
    expect(c.laborPerGuest).toBeCloseTo(plan.lines.total / plan.guests, 4);
    expect(c.dayLaborPerGuest).toBeCloseTo(plan.lines.hourly / plan.guests, 4);
    expect(c.primePerGuest).toBeCloseTo(plan.lines.total / plan.guests + 14.18, 4);
    expect(c.primePct).toBeCloseTo(c.primePerGuest! / (plan.sales / plan.guests), 6);
    expect(sum.narrative).toMatch(/guests per gaucho-hour/);
    expect(sum.narrative).toMatch(/prime cost/);
    expect(sum.narrative).toMatch(/skewers per gaucho-hour/);
  });

  it("week to date and month to date carry the same three numbers", () => {
    const sum = buildShiftSummary(snap);
    for (const p of sum.periods) {
      expect(p.cover).not.toBeNull();
      const cv = p.cover!;
      expect(cv.guestsPerGauchoHour).toBeCloseTo(p.guests!.toDate / cv.gauchoHours, 4);
      expect(cv.laborPerGuest).toBeCloseTo(p.labor.total / p.guests!.toDate, 4);
      expect(cv.primePerGuest).toBeCloseTo(cv.laborPerGuest + 14.18, 6);
      expect(cv.projectedLaborPerGuest).toBeCloseTo(p.labor.projected / p.guests!.projected, 4);
    }
    // Sat of a Mon-Sun week: 6 days to date and the plan for Sunday still to come.
    const wtd = sum.periods.find((p) => p.id === "wtd")!;
    const weekPlan = C.weekBreakdown(S).total;
    expect(wtd.cover!.projectedLaborPerGuest).toBeCloseTo(weekPlan.lines.total / weekPlan.guests, 3);
  });

  it("without a meat cost there is labor per guest but no prime cost", () => {
    const { meatCostPerGuest: _m, ...rest } = snap;
    void _m;
    const sum = buildShiftSummary(rest);
    expect(sum.cover!.primePerGuest).toBeNull();
    expect(sum.periods[0].cover!.primePerGuest).toBeNull();
  });

  it("a restaurant snapshot has no cover section, and old links still work", () => {
    const old = { ...snap, kind: "restaurant" as const };
    delete (old as Partial<ShiftSnapshot>).pace;
    delete (old as Partial<ShiftSnapshot>).meatCostPerGuest;
    expect(buildShiftSummary(old).cover).toBeNull();
    const noGaucho = { ...snap, periods: snap.periods!.map((p) => ({ ...p, prior: { ...p.prior, gauchoHours: undefined }, rest: { ...p.rest, gauchoHours: undefined } })) };
    expect(buildShiftSummary(noGaucho).periods.every((p) => p.cover === null)).toBe(true);
  });

  it("round-trips pace, meat cost and gaucho hours through the link, and stays short", () => {
    const enc = encodeSnapshot(snap);
    const back = decodeSnapshot(enc)!;
    expect(back.meatCostPerGuest).toBe(14.18);
    expect(back.pace?.cuts).toHaveLength(P.CUTS.length);
    expect(back.pace?.skewers).toBe(pace.skewers);
    expect(back.periods?.[0].prior.gauchoHours).toBe(snap.periods![0].prior.gauchoHours);
    expect(enc.length).toBeLessThan(6000);
  });

  it("drops malformed pace data instead of trusting the link", () => {
    const bad = JSON.parse(JSON.stringify(snap));
    bad.pace.cuts = [{ name: "x", tier: "gold", skewers: 1, per100: 1, plan100: 1, status: "on" }];
    bad.pace.skewers = "lots";
    bad.meatCostPerGuest = "free";
    const back = decodeSnapshot(encodeSnapshot(bad as ShiftSnapshot))!;
    expect(back.pace).toBeUndefined();
    expect(back.meatCostPerGuest).toBeUndefined();
  });
});

describe("location comparison", () => {
  it("the home location equals this demo's own week", () => {
    const rows = compareLocations(S);
    const home = rows.find((r) => r.isHome)!;
    const w = C.weekBreakdown(S).total;
    expect(home.laborPerGuest).toBeCloseTo(w.lines.total / w.guests, 6);
    expect(home.guestsPerGauchoHour).toBeCloseTo(w.guests / w.gauchoHours, 6);
    expect(home.primePerGuest).toBeCloseTo(w.lines.total / w.guests + S.meatCostPerGuest, 6);
    expect(rows).toHaveLength(SAMPLE_LOCATIONS.length);
  });
  it("sister locations differ and respond to the rules", () => {
    const rows = compareLocations(S);
    expect(new Set(rows.map((r) => r.laborPerGuest.toFixed(2))).size).toBe(rows.length);
    const airport = rows.find((r) => r.id === "airport")!;
    const home = rows.find((r) => r.isHome)!;
    expect(airport.weeklyGuests).toBeLessThan(home.weeklyGuests);
    expect(airport.laborPerGuest).toBeGreaterThan(home.laborPerGuest);
    const richer = compareLocations({ ...S, wages: { ...S.wages, gaucho: 40 } }).find((r) => r.isHome)!;
    expect(richer.laborPerGuest).toBeGreaterThan(home.laborPerGuest);
  });
  it("ranks best first by each measure", () => {
    const rows = compareLocations(S);
    const byLabor = rankLocations(rows, "labor");
    expect(byLabor[0].laborPerGuest).toBeLessThanOrEqual(byLabor[1].laborPerGuest);
    const byGgh = rankLocations(rows, "gauchoHour");
    expect(byGgh[0].guestsPerGauchoHour).toBeGreaterThanOrEqual(byGgh[byGgh.length - 1].guestsPerGauchoHour);
    const byPrime = rankLocations(rows, "prime");
    expect(byPrime[0].primePerGuest).toBeLessThanOrEqual(byPrime[byPrime.length - 1].primePerGuest);
  });
});
