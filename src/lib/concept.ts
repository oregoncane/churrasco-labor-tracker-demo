/**
 * A sample concept to try the tracker on: a sample churrascaria with dinner-only Mon-Thu, lunch and
 * dinner Fri-Sun, about 30-100 guests a day and a 10% non-rodizio mix, plus one real week's schedule
 * (names replaced with position labels; wages are the rates in the file, blank where the file had none).
 */
import { sanitizeSettings, type ServiceDay, type Settings, DEFAULT_SETTINGS } from "./churrasco";

export const CONCEPT_LABEL = "Sample Churrascaria concept (week of Dec 7, 2026)";

/**
 * Hours as given, exact to the half hour (grid index = hours after 10am): Mon-Thu 4-9pm; Fri 11:30am-2pm and
 * 4-9:30pm; Sat 11:30am-3pm and 4-9:30pm; Sun 11:30am-3pm and 4-8pm. Partial hours are prorated.
 */
export const CONCEPT_SERVICE: ServiceDay[] = [
  { lunch: null, dinner: [6, 11] }, // Mon 4-9pm
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] }, // Thu
  { lunch: [1.5, 4], dinner: [6, 11.5] }, // Fri 11:30-2, 4-9:30
  { lunch: [1.5, 5], dinner: [6, 11.5] }, // Sat 11:30-3, 4-9:30
  { lunch: [1.5, 5], dinner: [6, 10] }, // Sun 11:30-3, 4-8
];

export function conceptSettings(base: Settings = DEFAULT_SETTINGS): Settings {
  return sanitizeSettings({
    ...base,
    service: CONCEPT_SERVICE,
    guestsByDay: [30, 30, 30, 30, 100, 100, 60],
    guestsForOpenHours: true,
    // Guest mix and checks come from the scenario (CONCEPT_KIDS_SCENARIO / CONCEPT_MIX_SCENARIO).
    otState: "WA",
    // Targets: 30% all-in labor (managers and training included) and 0.6 labor hours per guest.
    targetPct: 0.3,
    budgetExcludeMgmt: false,
    hoursPerGuestTarget: 0.6,
    productivityTarget: "hpg",
    guestOverrides: [],
    hourShare: CONCEPT_HOUR_SHARE,
    ...CONCEPT_KIDS_SCENARIO,
    // Required shifts: Mon-Thu a cook 11am-4pm and a gaucho 3-6pm (prep/setup); Fri-Sun a cook and a gaucho 9am-3pm;
    // a server on at every service open.
    requiredShifts: [
      { id: "req-cook-wd", position: "salad", days: [true, true, true, true, false, false, false], start: 1, end: 6, label: "Prep cook" },
      { id: "req-gaucho-wd", position: "gaucho", days: [true, true, true, true, false, false, false], start: 5, end: 8, label: "Prep gaucho" },
      { id: "req-cook-we", position: "salad", days: [false, false, false, false, true, true, true], start: -1, end: 5, label: "Prep cook" },
      { id: "req-gaucho-we", position: "gaucho", days: [false, false, false, false, true, true, true], start: -1, end: 5, label: "Prep gaucho" },
      { id: "req-open-server", position: "server", days: [true, true, true, true, true, true, true], start: 0, end: 4, openingServer: true, label: "Server at every service open" },
    ],
    // Opening manager: 11am Mon-Thu, 9am Fri-Sun.
    managerStart: [1, 1, 1, 1, -1, -1, -1],
  });
}

/**
 * Hourly arrival curve for the concept (share of the day's guests per grid hour, 10am ... 9pm): dinner
 * ramps from the 4pm open, peaks 5-7pm and tapers to close; lunch on Fri-Sun keeps a midday bump.
 */
export const CONCEPT_HOUR_SHARE = [0, 0.04, 0.07, 0.05, 0.02, 0.01, 0.08, 0.18, 0.22, 0.17, 0.1, 0.06];

export const CONCEPT_SCHEDULE_CSV = `employee,position,date,start,end,wage
Manager A,Manager,2026-12-07,11:00am,10:00pm,
Cook C,Line Cook,2026-12-07,11:00am,4:00pm,20.0
Gaucho C,Gaucho,2026-12-07,3:00pm,7:00pm,17.13
Server C,Server/Waitstaff,2026-12-07,4:15pm,7:00pm,17.13
Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
Dish A,Dishwasher,2026-12-07,6:00pm,9:30pm,18.0
Server E,Server/Waitstaff,2026-12-07,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-08,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-08,11:00am,10:00pm,
Gaucho C,Gaucho,2026-12-08,3:00pm,7:00pm,17.13
Server E,Server/Waitstaff,2026-12-08,4:15pm,7:45pm,17.13
Dish A,Dishwasher,2026-12-08,5:00pm,9:00pm,18.0
Gaucho A,Gaucho,2026-12-08,6:00pm,9:30pm,
Server D,Server/Waitstaff,2026-12-08,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-09,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-09,11:00am,10:00pm,
Gaucho B,Gaucho,2026-12-09,3:00pm,7:30pm,17.13
Server B,Server/Waitstaff,2026-12-09,4:00pm,7:00pm,17.13
Cook A,Line Cook,2026-12-09,5:00pm,9:00pm,19.0
Gaucho D,Gaucho,2026-12-09,6:00pm,9:00pm,17.13
Server E,Server/Waitstaff,2026-12-09,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-10,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-10,11:00am,7:00pm,
Manager A,Manager,2026-12-10,1:00pm,10:00pm,
Gaucho C,Gaucho,2026-12-10,3:00pm,6:00pm,17.13
Server C,Server/Waitstaff,2026-12-10,4:15pm,7:00pm,17.13
Gaucho B,Gaucho,2026-12-10,5:00pm,9:00pm,17.13
Cook A,Line Cook,2026-12-10,6:00pm,8:30pm,19.0
Dish A,Dishwasher,2026-12-10,6:00pm,9:30pm,18.0
Server B,Server/Waitstaff,2026-12-10,6:00pm,9:30pm,17.13
Gaucho C,Gaucho,2026-12-11,9:00am,2:00pm,17.13
Cook C,Line Cook,2026-12-11,9:00am,4:00pm,20.0
General Manager,General Manager,2026-12-11,9:00am,8:00pm,
Manager A,Manager,2026-12-11,1:00pm,10:30pm,
Cook B,Line Cook,2026-12-11,2:00pm,9:00pm,22.0
Cook A,Line Cook,2026-12-11,3:00pm,7:00pm,19.0
Server C,Server/Waitstaff,2026-12-11,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-11,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18.0
Gaucho B,Gaucho,2026-12-11,5:00pm,9:30pm,17.13
Server D,Server/Waitstaff,2026-12-11,5:00pm,8:30pm,17.13
Gaucho D,Gaucho,2026-12-11,5:30pm,10:00pm,17.13
Host B,Host/Hostess,2026-12-11,5:30pm,7:30pm,17.13
Gaucho A,Gaucho,2026-12-11,6:00pm,10:30pm,
Server E,Server/Waitstaff,2026-12-11,6:00pm,8:00pm,17.13
Cook A,Line Cook,2026-12-12,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-12,9:00am,3:00pm,17.13
General Manager,General Manager,2026-12-12,9:00am,8:00pm,
Trainee A,Server training,2026-12-12,11:15am,3:00pm,18.0
Manager A,Manager,2026-12-12,12:00pm,10:30pm,
Cook B,Line Cook,2026-12-12,1:00pm,9:00pm,22.0
Dish A,Dishwasher,2026-12-12,3:00pm,9:00pm,18.0
Cook A,Line Cook,2026-12-12,4:00pm,8:00pm,19.0
Server C,Server/Waitstaff,2026-12-12,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-12,4:00pm,8:00pm,17.13
Server B,Server/Waitstaff,2026-12-12,4:30pm,8:30pm,17.13
Gaucho B,Gaucho,2026-12-12,5:00pm,9:30pm,17.13
Gaucho E,Gaucho,2026-12-12,5:00pm,8:30pm,
Gaucho A,Gaucho,2026-12-12,5:30pm,10:00pm,
Host A,Host/Hostess,2026-12-12,5:30pm,7:30pm,17.13
Server D,Server/Waitstaff,2026-12-12,5:30pm,9:30pm,17.13
Server E,Server/Waitstaff,2026-12-12,6:00pm,9:30pm,17.13
Server A,Server/Waitstaff,2026-12-12,7:00pm,10:00pm,17.13
Cook A,Line Cook,2026-12-13,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-13,9:00am,4:00pm,17.13
Manager A,Manager,2026-12-13,9:00am,9:00pm,
Cook B,Line Cook,2026-12-13,11:00am,8:00pm,22.0
Server A,Server/Waitstaff,2026-12-13,11:15am,3:00pm,17.13
Server A,Server training,2026-12-13,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-13,4:00pm,8:00pm,18.0
Gaucho B,Gaucho,2026-12-13,4:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-13,5:00pm,9:00pm,
Trainee A,Server training,2026-12-13,5:00pm,7:30pm,18.0
Server D,Server/Waitstaff,2026-12-13,5:00pm,8:30pm,17.13
`;

export type ConceptScenario = "kids" | "mix";

/**
 * Concept preset: the 380 weekly guests INCLUDE 40 kids' rodizio ($39.98 = half-price rodizio $34.98 + $5
 * drinks/dessert) and 20 comp children ($0); the other 320 are adults at $85 all-in. Kids are split over
 * the days in proportion to 30/30/30/30/100/100/60 (largest remainder; comp ties Mon-Thu go Mon first).
 */
export const CONCEPT_KIDS_SCENARIO: Pick<Settings, "coverMix" | "avgCheckOverride" | "kidsRodizioByDay" | "compKidsByDay" | "kidsCheck"> = {
  coverMix: { child: 0, comp: 0, lightPicanha: 0, lightLamb: 0 },
  avgCheckOverride: 85,
  kidsRodizioByDay: [3, 3, 3, 3, 11, 11, 6],
  compKidsByDay: [2, 2, 2, 1, 5, 5, 3],
  kidsCheck: 39.98,
};

/** Previous scenario: all 380 guests priced by the cover mix (90% full rodizio, 5% child rodizio, 2% comp child, 2% light picanha, 1% light lamb) + $14 add-ons, about $79.82 a guest. */
export const CONCEPT_MIX_SCENARIO = {
  coverMix: { child: 0.05, comp: 0.02, lightPicanha: 0.02, lightLamb: 0.01 },
  avgCheckOverride: null,
  kidsRodizioByDay: [0, 0, 0, 0, 0, 0, 0],
  compKidsByDay: [0, 0, 0, 0, 0, 0, 0],
  kidsCheck: 39.98,
};

/** Switch only the guest-mix / check part of the settings, leaving hours, staffing and targets alone. */
export function withConceptScenario(s: Settings, scenario: ConceptScenario): Settings {
  return sanitizeSettings({ ...s, ...(scenario === "kids" ? CONCEPT_KIDS_SCENARIO : CONCEPT_MIX_SCENARIO) });
}

/** Which concept scenario the settings match (null = custom). */
export function conceptScenarioOf(s: Settings): ConceptScenario | null {
  const same = (x: typeof CONCEPT_KIDS_SCENARIO) =>
    (s.avgCheckOverride ?? null) === x.avgCheckOverride &&
    (["child", "comp", "lightPicanha", "lightLamb"] as const).every((k) => Math.abs((s.coverMix?.[k] ?? 0) - x.coverMix[k]) < 1e-9) &&
    x.kidsRodizioByDay.every((v, i) => (s.kidsRodizioByDay?.[i] ?? 0) === v) &&
    x.compKidsByDay.every((v, i) => (s.compKidsByDay?.[i] ?? 0) === v);
  return same(CONCEPT_KIDS_SCENARIO) ? "kids" : same(CONCEPT_MIX_SCENARIO) ? "mix" : null;
}
