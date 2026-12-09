import { describe, expect, it } from "vitest";
import * as C from "./churrasco";
import { CONCEPT_SCHEDULE_CSV, CONCEPT_SCHEDULE_CSV_ORIGINAL, conceptScheduleVariantOf, conceptSettings, withConceptScheduleVariant, withConceptScenario, CONCEPT_SCHEDULE_LABELS } from "./concept";
import { analyzeSchedule } from "./schedule-compare";
import { mapPosition, parseScheduleCsv, parseTime, scheduleToCsv } from "./schedule-import";

const csv = (rows: string[]) => ["employee,position,date,start,end,wage", ...rows].join("\n");

describe("schedule import", () => {
  it("reads times in 12 and 24 hour form, and shifts past midnight", () => {
    expect(parseTime("4:15pm")).toBe(16 * 60 + 15);
    expect(parseTime("12:00am")).toBe(0);
    expect(parseTime("12pm")).toBe(12 * 60);
    expect(parseTime("18:30")).toBe(18 * 60 + 30);
    expect(parseTime("25pm")).toBeNull();
    const r = parseScheduleCsv(csv(["A,Gaucho,2026-12-11,6:00pm,1:00am,"]));
    expect(r.shifts[0].end - r.shifts[0].start).toBe(7 * 60);
  });
  it("maps position names, training and management", () => {
    expect(mapPosition("Server/Waitstaff")).toEqual({ position: "server", training: false, mgmt: false });
    expect(mapPosition("SERVER TRANING ")).toEqual({ position: "server", training: true, mgmt: false });
    expect(mapPosition("Line Cook")?.position).toBe("salad");
    expect(mapPosition("Host/Hostess")?.position).toBe("host");
    expect(mapPosition("General Manager")).toEqual({ position: "manager", training: false, mgmt: true });
    expect(mapPosition("Dishwasher")?.position).toBe("dish");
    expect(mapPosition("Astronaut")).toBeNull();
  });
  it("reports bad rows without dropping good ones, and treats a blank wage as the default", () => {
    const r = parseScheduleCsv(csv(["A,Gaucho,2026-12-11,5pm,9pm,17.13", "B,Astronaut,2026-12-11,5pm,9pm,", "C,Server,12/11/2026,nope,9pm,", "D,Server,2026-12-11,5pm,9pm,"]));
    expect(r.shifts.map((s) => s.person)).toEqual(["A", "D"]);
    expect(r.shifts[0].wage).toBe(17.13);
    expect(r.shifts[1].wage).toBeNull();
    expect(r.errors).toHaveLength(2);
    expect(parseScheduleCsv("a,b\n1,2").errors[0]).toContain("Missing columns");
  });
  it("round-trips through CSV", () => {
    const r = parseScheduleCsv(CONCEPT_SCHEDULE_CSV);
    expect(parseScheduleCsv(scheduleToCsv(r.shifts)).shifts).toEqual([...r.shifts].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.person.localeCompare(b.person)));
  });
});

describe("the sample concept", () => {
  const S = conceptSettings();
  const r = parseScheduleCsv(CONCEPT_SCHEDULE_CSV);
  const orig = parseScheduleCsv(CONCEPT_SCHEDULE_CSV_ORIGINAL);
  it("imports every shift with no errors", () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(orig.shifts).toHaveLength(74);
    expect(r.shifts).toHaveLength(72); // 3 training shifts out, 1 Sunday host in
    expect(r.shifts.some((x) => x.training)).toBe(false);
  });
  it("the edited concept schedule: no training, a 3-hour host 5-8pm on Fri, Sat and Sun dinner", () => {
    const hosts = r.shifts.filter((x) => x.position === "host").map((x) => [x.date, x.start / 60, x.end / 60]);
    expect(hosts).toEqual([["2026-12-11", 17, 20], ["2026-12-12", 17, 20], ["2026-12-13", 17, 20]]);
    expect(orig.shifts.filter((x) => x.training)).toHaveLength(3);
    const O = withConceptScheduleVariant(S, "original");
    expect(O.requiredShifts.some((x) => x.position === "host")).toBe(false);
    expect(withConceptScheduleVariant(O, "edited").requiredShifts.some((x) => x.id === "req-host-we")).toBe(true);
    expect(conceptScheduleVariantOf(CONCEPT_SCHEDULE_LABELS.original)).toBe("original");
    expect(conceptScheduleVariantOf(CONCEPT_SCHEDULE_LABELS.edited)).toBe("edited");
    expect(conceptScheduleVariantOf("my upload.csv")).toBeNull();
  });
  it("hours of service, guests and cover mix are as given", () => {
    const w = C.planWeek(S, "2026-12-07");
    expect(w.days.map((d) => d.guests)).toEqual([30, 30, 30, 30, 100, 100, 60]);
    expect(w.days[0].forecast.lunch).toBe(0); // dinner only Mon-Thu
    expect(w.days[4].forecast.lunch).toBeGreaterThan(0);
    expect(w.days[4].forecast.lunch + w.days[4].forecast.dinner).toBe(100);
    // Preset: kids scenario (explicit kids/comp counts, adults at $85); the previous cover mix is a toggle.
    expect(S.coverMix).toEqual({ child: 0, comp: 0, lightPicanha: 0, lightLamb: 0 });
    expect(S.avgCheckOverride).toBe(85);
    const M = withConceptScenario(S, "mix");
    expect(M.coverMix).toEqual({ child: 0.05, comp: 0.02, lightPicanha: 0.02, lightLamb: 0.01 });
    expect(C.fullShare(M.coverMix)).toBeCloseTo(0.9);
    expect(S.otState).toBe("WA");
    // Average food price: 90% x 69.95 + 5% x 34.98 + 2% x 0 + 2% x 46.95 + 1% x 45.95.
    expect(C.avgCoverPrice(M, 8)).toBeCloseTo(0.9 * 69.95 + 0.05 * 34.98 + 0.02 * 46.95 + 0.01 * 45.95, 6);
  });
  it("scheduled hours match the day totals printed on the schedule (original import)", () => {
    const a = analyzeSchedule(withConceptScheduleVariant(S, "original"), orig.shifts);
    expect(a.weekStart).toBe("2026-12-07");
    const printed = [31.75, 33, 32.5, 41.25, 76.5, 92.25, 59.75];
    a.days.forEach((d, i) => expect(d.hourlyHours + d.mgmtHours + d.trainingHours).toBeCloseTo(printed[i], 2));
    expect(a.week.totalHours).toBeCloseTo(printed.reduce((x, y) => x + y, 0), 2);
  });
  it("prices hourly labor from the file's wages: the printed pay for people with wages matches", () => {
    const a = analyzeSchedule(S, r.shifts);
    const erik = a.people.find((p) => p.name === "Cook A")!;
    expect(erik.rate).toBe(19);
    expect(erik.hours).toBe(26.5);
    expect(a.defaultRatePeople.sort()).toEqual(["Gaucho A", "Gaucho E"]); // no wage in the file
  });
  it("no hourly overtime under WA's weekly rule; managers are salaried and exempt; the near-40 gaucho is flagged", () => {
    const a = analyzeSchedule(S, r.shifts);
    expect(a.week.overtimeHours).toBe(0);
    expect(a.people.filter((p) => !p.exempt && p.status === "overtime")).toEqual([]);
    expect(a.people.find((p) => p.name === "Gaucho C")?.status).toBe("near");
    const mgr = a.people.filter((p) => p.exempt);
    expect(mgr).toHaveLength(2);
    expect(mgr.every((p) => p.hours === 52 && p.overtime === 12)).toBe(true);
  });
  it("salaried managers: fixed weekly pay in the all-in %, hours budget on hourly staff only", () => {
    expect(S.managerWeeklySalary).toBe(3744);
    const a = analyzeSchedule(S, r.shifts);
    expect(a.targets.salaried).toBe(true);
    expect(a.targets.excludeMgmt).toBe(false);
    expect(a.week.mgmtLabor).toBeCloseTo(3744, 1);
    expect(a.week.mgmtHours).toBeCloseTo(104, 1);
    // Day pay follows manager hours; the week's all-in % includes the fixed pay.
    expect(a.days[0].mgmtLabor).toBeCloseTo((3744 * 11) / 104, 1);
    expect(a.week.allInPct).toBeCloseTo(a.week.totalLabor / a.week.sales, 4);
    for (const d of a.days) {
      // Hours are hourly staff only; hours per guest binds on hourly hours; labor % pays for the fixed salary first.
      expect(d.budget.scheduled).toBeCloseTo(d.hourlyHours, 0);
      expect(d.budget.byHpg).toBeCloseTo(d.guests * 0.6, 1);
      expect(d.budget.laborDollars).toBeCloseTo(Math.max(0, d.sales * 0.3 - d.mgmtLabor - d.trainingLabor), 1);
    }
    // Hours per guest on everyone: manager and training hours come off the allowance.
    const all = analyzeSchedule(C.sanitizeSettings({ ...S, hpgScope: "all" }), r.shifts);
    expect(all.days[4].budget.byHpg).toBeCloseTo(Math.max(0, 100 * 0.6 - all.days[4].mgmtHours - all.days[4].trainingHours), 1);
  });
  it("suggests the lower of all-in labor % and labor hrs per guest, compares, and checks positions against the rules", () => {
    const K = withConceptScenario(S, "kids");
    const a = analyzeSchedule(K, r.shifts);
    expect(a.targets.excludeMgmt).toBe(false);
    expect(a.targets.productivity).toBe("hpg");
    for (const d of a.days) {
      expect(d.budget.suggested).toBeCloseTo(Math.min(d.budget.byPct, d.budget.byHpg ?? Infinity), 1);
      expect(d.budget.byHpg).toBeCloseTo(d.guests * 0.6, 1);
      expect(d.budget.scheduled).toBeCloseTo(d.totalHours, 0);
      expect(d.laborPct).toBeCloseTo(d.totalLabor / d.sales, 3);
    }
    expect(a.week.budget.status).toBe("over");
    // Wednesday has no dishwasher on the schedule.
    expect(a.days[2].positions.find((p) => p.position === "dish")!.scheduled).toBe(0);
    expect(a.days[2].positions.find((p) => p.position === "dish")!.status).toBe("under");
    // Managers are scheduled well beyond service hours.
    expect(a.week.positions.find((p) => p.position === "manager")!.outside).toBeGreaterThan(20);
    expect(a.findings.length).toBeGreaterThan(3);
  });
});

describe("overtime in an imported schedule", () => {
  const S = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, otState: "WA" });
  const week = ["07", "08", "09", "10", "11"].map((d) => `A,Server,2026-12-${d},10am,7pm,20`); // 5 x 9 = 45 hrs
  it("weekly over 40 is overtime at 1.5x", () => {
    const a = analyzeSchedule(S, parseScheduleCsv(csv(week)).shifts);
    const p = a.people[0];
    expect(p.hours).toBe(45);
    expect(p.overtime).toBe(5);
    expect(p.premium).toBe(50); // 5 hrs x $20 x 0.5
    expect(a.week.overtimeHours).toBe(5);
    expect(a.week.overtimePremium).toBe(50);
    expect(a.week.hourlyLabor).toBe(45 * 20 + 50);
  });
  it("California adds the daily rule: a 10-hour day has 2 hours of overtime", () => {
    const ca = C.sanitizeSettings({ ...S, otState: "CA" });
    const a = analyzeSchedule(ca, parseScheduleCsv(csv(["A,Server,2026-12-07,10am,8pm,20"])).shifts);
    expect(a.people[0].overtime).toBe(2);
    expect(analyzeSchedule(S, parseScheduleCsv(csv(["A,Server,2026-12-07,10am,8pm,20"])).shifts).people[0].overtime).toBe(0);
  });
  it("blank wages use the tracker's default rate for the position", () => {
    const a = analyzeSchedule(S, parseScheduleCsv(csv(["A,Gaucho,2026-12-07,5pm,9pm,"])).shifts);
    expect(a.week.hourlyLabor).toBe(4 * S.wages.gaucho);
  });
});

describe("cover mix and guests for open hours", () => {
  it("defaults leave sales exactly as before", () => {
    expect(C.avgCoverPrice(C.DEFAULT_SETTINGS, 8)).toBe(69.95);
    expect(C.salesFor(C.DEFAULT_SETTINGS, 10, 8)).toBeCloseTo(10 * (69.95 + 14));
  });
  it("comp children buy no add-ons; the mix is clamped to 100%", () => {
    const s = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, coverMix: { child: 0.5, comp: 0.5, lightPicanha: 0.5, lightLamb: 0 } });
    expect(C.fullShare(s.coverMix)).toBeCloseTo(0);
    expect(s.coverMix.child + s.coverMix.comp + s.coverMix.lightPicanha).toBeCloseTo(1);
    const c = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, coverMix: { child: 0, comp: 0.1, lightPicanha: 0, lightLamb: 0 } });
    expect(C.salesFor(c, 100, 8)).toBeCloseTo(100 * (0.9 * 69.95 + 14 * 0.9));
  });
  it("guests for open hours are used as given instead of scaled by the hours open", () => {
    const base = C.sanitizeSettings({ ...C.DEFAULT_SETTINGS, service: C.DEFAULT_SETTINGS.service.map((x, i) => (i === 0 ? { lunch: null, dinner: [6, 11] } : x)), guestsByDay: [100, 100, 100, 100, 100, 100, 100] });
    expect(C.dayPlan(base, 0).guests).toBeLessThan(100);
    expect(C.dayPlan({ ...base, guestsForOpenHours: true }, 0).guests).toBe(100);
  });
});
