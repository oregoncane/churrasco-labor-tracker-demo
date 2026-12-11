/**
 * Churrascaria labor model: guest forecast -> staffing by position (gauchos, servers, salad/market
 * table, dish, host, busser, manager) -> shifts -> labor cost, with the manager-and-training toggle.
 * Pure: no React, no DOM. Pairs with churrasco-meat-cost-demo (same restaurant, $69.95 rodizio,
 * about 4,000-6,000 guests a month).
 */
import { hourCost, shiftCost, shiftHours, worksAt, type Span } from "./shift-summary";
import { blendedRate, dayBudget, weekBudget, type DayBudget, type ProductivityTarget } from "./labor-budget";
import { dailyCap, otStartsAt, ruleNote, stateRule, weekPay, wouldCauseOvertime, type DayHours, type OtPolicy } from "./overtime";
import { applyOverrides, sanitizeOverrides, type SalesOverride } from "./sales-overrides";

/* ------------------------------------------------------------------ day */

/** 10am is setup (meat on skewers, salad table, side work); service runs 11am to 10pm. */
export const HOUR_LABELS = ["10am", "11am", "12pm", "1pm", "2pm", "3pm", "4pm", "5pm", "6pm", "7pm", "8pm", "9pm"];
export const CLOSE = HOUR_LABELS.length; // 12 = 10pm
export const CLOSE_LABEL = "10pm";
/** Earliest grid hour a shift can start: 6am (-4 on the 10am grid). */
export const GRID_MIN = -4;
export const SETUP_HOURS = 1;
/** Index of 4pm: lunch is 11am-3:59pm, dinner from 4pm. Also the AM/PM handoff. */
export const PM_START = 6;
/** Grid index -> clock label, including quarter hours: 0 = 10am, 1.5 = 11:30am, 11.5 = 9:30pm, 12 = 10pm. */
export const hourName = (h: number) => {
  if (Number.isInteger(h) && h >= 0) return h >= CLOSE ? CLOSE_LABEL : HOUR_LABELS[h];
  const clock = 10 + h;
  let hh = Math.floor(clock + 1e-9);
  let mm = Math.round((clock - hh) * 60);
  if (mm === 60) { hh += 1; mm = 0; }
  return `${hh % 12 === 0 ? 12 : hh % 12}${mm ? ":" + String(mm).padStart(2, "0") : ""}${hh < 12 || hh === 24 ? "am" : "pm"}`;
};
export const isLunchHour = (h: number) => h >= SETUP_HOURS && h < PM_START;

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Fri, Sat, Sun. */
export const isWeekend = (day: number) => day >= 4;

/* ------------------------------------------------------------ positions */

export type DeptId = "gauchos" | "foh" | "kitchen" | "mgmt";
export const DEPARTMENTS: { id: DeptId; label: string }[] = [
  { id: "gauchos", label: "Gauchos" },
  { id: "foh", label: "FOH" },
  { id: "kitchen", label: "Kitchen" },
  { id: "mgmt", label: "Mgmt" },
];

export type PositionId = "gaucho" | "server" | "host" | "busser" | "salad" | "dish" | "manager";
export const POSITIONS: { id: PositionId; label: string; dept: DeptId }[] = [
  { id: "gaucho", label: "Gaucho", dept: "gauchos" },
  { id: "server", label: "Server", dept: "foh" },
  { id: "host", label: "Host", dept: "foh" },
  { id: "busser", label: "Busser", dept: "foh" },
  { id: "salad", label: "Salad/market table cook", dept: "kitchen" },
  { id: "dish", label: "Dishwasher", dept: "kitchen" },
  { id: "manager", label: "Manager", dept: "mgmt" },
];
export const positionLabel = (id: PositionId) => POSITIONS.find((p) => p.id === id)!.label;
export const deptOf = (id: PositionId): DeptId => POSITIONS.find((p) => p.id === id)!.dept;

/* ------------------------------------------------------------- settings */

export type DayToggle = { weekday: boolean; weekend: boolean };

export type Settings = {
  rodizioPrice: number;
  lunchPricing: boolean;
  lunchPrice: number;
  addOnEnabled: boolean;
  /** Bar, desserts and add-ons, average per guest. */
  addOnPerGuest: number;
  /** Forecast guests per day, Monday first. */
  guestsByDay: number[];
  /** Share of the day's guests arriving in each hour (index 0 = setup = 0). */
  hourShare: number[];
  /** How long a rodizio guest stays. Staffing follows guests in the dining room, not just arrivals. */
  dwellMinutes: number;
  /** The ratio: `gauchosPerBlock` gauchos and `serversPerBlock` servers cover `guestsPerBlock` guests an hour. */
  guestsPerBlock: number;
  gauchosPerBlock: number;
  serversPerBlock: number;
  /** Add staff in steps of this many guests (25 = half a block, 50 = a whole block). */
  stepGuests: number;
  minGauchos: number;
  minServers: number;
  weekendExtraGauchos: number;
  weekendExtraServers: number;
  saladAm: number;
  saladPm: number;
  dishwashers: number;
  host: DayToggle;
  busser: DayToggle;
  /** A trainee gaucho on the dinner shift (flagged as training). */
  trainee: DayToggle;
  wages: Record<PositionId, number>;
  traineeWage: number;
  /** Target labor cost, all-in (hourly + manager + training), as a fraction. */
  targetPct: number;
  /** Target for the day view when manager and training are left out. */
  dayTargetPct: number;
  maxShiftHours: number;
  minShiftHours: number;
  /** Old flat overtime line. Kept so saved settings and old links load; overtime now follows `otState`. */
  otAfterHours: number;
  /** Meat cost per guest. Sample default matches the Churrasco Meat Cost demo's default mix; type your own from that tracker. */
  meatCostPerGuest: number;
  /** Target prime cost (all-in labor + meat) as a fraction of sales. */
  primeTargetPct: number;
  /** Healthy passador pace: skewers served per gaucho per hour. Below the band the floor is light; above it gauchos are stretched. */
  paceMin: number;
  paceMax: number;
  /** Hours of service per weekday, Monday first (lunch and dinner windows on the hour grid). */
  service: ServiceDay[];
  /** Two-letter state for overtime rules ("" = federal: 1.5x over 40 hrs/week only). */
  otState: string;
  /** State minimum wage (Nevada's daily rule depends on it). null = the built-in default. */
  stateMinWage: number | null;
  /** Sales per labor hour target for the suggested-hours budget. */
  splhTarget: number;
  /** Suggested hours leave manager and training out (and use the day target), like the live day view. */
  budgetExcludeMgmt: boolean;
  /** Labor hours per guest target for the suggested-hours budget. */
  hoursPerGuestTarget: number;
  /** Which productivity target sits next to labor %: SPLH, labor hours per guest, or both. */
  productivityTarget: ProductivityTarget;
  /** Share of guests who are not on a full rodizio (the rest are): child rodizio, comp child, light plates. */
  coverMix: CoverMix;
  /** Menu prices for the non-rodizio covers (same as the Churrasco Meat Cost demo). */
  coverPrices: CoverPrices;
  /** On: the Mon-Sun guest numbers are for the hours you ARE open (don't scale them down for closed hours). */
  guestsForOpenHours: boolean;
  /** Manual guest adjustments by date and lunch (AM) / dinner (PM) / whole day: guests or a % bump. */
  guestOverrides: SalesOverride[];
  /**
   * Required (fixed) shifts the builder always includes, e.g. a prep cook 11am-4pm. Grid hours (0 = 10am;
   * -1 = 9am). `days` is Monday first. `openingServer` marks the "a server at every service open" rule.
   */
  requiredShifts: RequiredShift[];
  /** Opening manager start per weekday (Monday first), grid hours; null = the crew's setup hour. */
  managerStart: (number | null)[];
  /**
   * Guest types counted INSIDE the day's guest forecast (they are not added on top). Monday first.
   * Kids' rodizio pay `kidsCheck` all-in; comp children pay nothing. The rest are adults/other covers at
   * `avgCheckOverride` (if set) or the rodizio price, cover mix and add-ons.
   */
  kidsRodizioByDay: number[];
  compKidsByDay: number[];
  /** All-in spend per kids' rodizio guest (e.g. half-price rodizio $34.98 + $5 drinks/dessert = $39.98). */
  kidsCheck: number;
  /** Average all-in spend per adult / other guest. null = rodizio price, cover mix and add-ons. */
  avgCheckOverride: number | null;
  /**
   * Lunch guests per weekday (Monday first) when the day's guests are split between lunch and dinner;
   * dinner gets the rest. null = split by the hourly curve. Ignored when only one service is open.
   */
  lunchGuestsByDay: (number | null)[];
  /**
   * Adult lunch rodizio price per weekday (null = same as dinner). Adults at lunch pay this price plus the same
   * drinks/dessert add-on that dinner implies (the adult average check minus the dinner rodizio price); kids at lunch
   * pay half this price (to the cent) plus the same kids' add-on as at dinner.
   */
  lunchRodizioByDay: (number | null)[];
  /**
   * Managers are salaried: their pay is this fixed weekly amount (spread over the days by manager hours), it
   * counts in all-in labor % but not in the hour budget, and their hours can't be cut. null = hourly rate x hours.
   */
  managerWeeklySalary: number | null;
  /** With salaried managers: the labor-hours-per-guest target covers hourly staff only, or everyone (managers and training hours come off it). */
  hpgScope: "hourly" | "all";
  /** The builder counts required shifts toward the floor staffing where they overlap (a setup gaucho is one of the two on at open). */
  requiredCoverage: boolean;
  /** Gauchos, servers, hosts, bussers and the dishwasher also work the setup hour before each service (off: they start at open). */
  floorSetup: boolean;
};

export type RequiredShift = {
  id: string;
  position: PositionId;
  days: boolean[];
  start: number;
  end: number;
  /** Added by the "server at every service open" rule (follows the hours of service). */
  openingServer?: boolean;
  /**
   * Fixed kitchen shifts for the day (e.g. the weekend "two cook shifts"): this required cook is scheduled as given, and
   * the salad-table cooks the rules would add for the day's lunch and dinner are not added. Other required shifts of the
   * same position (the 9-3 prep cook) are still scheduled.
   */
  fixedKitchen?: boolean;
  label?: string;
};

export type CoverMix = { child: number; comp: number; lightPicanha: number; lightLamb: number };
export type CoverPrices = { child: number; lightPicanha: number; lightLamb: number };
export const NO_MIX: CoverMix = { child: 0, comp: 0, lightPicanha: 0, lightLamb: 0 };
/** Churrasco Meat Cost demo menu: child = half of $69.95 rounded to cents, light picanha $46.95, light lamb $45.95. */
export const DEFAULT_COVER_PRICES: CoverPrices = { child: 34.98, lightPicanha: 46.95, lightLamb: 45.95 };
export const fullShare = (m: CoverMix) => Math.max(0, 1 - m.child - m.comp - m.lightPicanha - m.lightLamb);

/* ------------------------------------------------------- hours of service */

/**
 * [open, close) on the hour grid: 1 = 11am ... 12 = 10pm. Quarter-hour steps are allowed (1.5 = 11:30am,
 * 11.5 = 9:30pm); hourly figures prorate the part of each hour that is open.
 */
export type ServiceWindow = [number, number];
/** A day's service: lunch inside 11am-4pm, dinner inside 4pm-10pm; null = that service is closed. */
export type ServiceDay = { lunch: ServiceWindow | null; dinner: ServiceWindow | null };
export const LUNCH_RANGE: ServiceWindow = [SETUP_HOURS, PM_START];
export const DINNER_RANGE: ServiceWindow = [PM_START, HOUR_LABELS.length];
export const DEFAULT_SERVICE: ServiceDay = { lunch: [1, 6], dinner: [6, 12] };
/** Service times snap to 15 minutes (0.25 of a grid hour). */
export const SERVICE_STEP = 0.25;
export const snapService = (x: number) => Math.round(x / SERVICE_STEP) * SERVICE_STEP;
const inWin = (w: ServiceWindow | null, h: number) => !!w && h >= w[0] && h < w[1];
const inSpan = (w: Span | null, h: number) => !!w && h >= w.start && h < w.end;
/** Overlap of grid hour h (the bucket [h, h+1)) with a span, in hours (0..1). */
const overlapHour = (w: Span | null, h: number) => (w ? Math.max(0, Math.min(h + 1, w.end) - Math.max(h, w.start)) : 0);
/** Fraction of grid hour h that is open for service (lunch or dinner). */
export function openFraction(s: Pick<Settings, "service">, day: number, h: number): number {
  const sv = serviceOf(s, day);
  const f = (w: ServiceWindow | null) => (w ? Math.max(0, Math.min(h + 1, w[1]) - Math.max(h, w[0])) : 0);
  return Math.min(1, f(sv.lunch) + f(sv.dinner));
}
/** Fraction of grid hour h inside a crew span (setup + service). */
export const spanFraction = (w: Span | null, h: number) => Math.min(1, overlapHour(w, h));
export const serviceOf = (s: Pick<Settings, "service">, day: number): ServiceDay => s.service?.[day] ?? DEFAULT_SERVICE;
export const isClosedDay = (s: Pick<Settings, "service">, day: number) => {
  const sv = serviceOf(s, day);
  return !sv.lunch && !sv.dinner;
};
/** True when any part of grid hour h is open for service. */
export const isOpenHour = (s: Pick<Settings, "service">, day: number, h: number) => openFraction(s, day, h) > 0;
/** e.g. "11am–4pm, 4pm–10pm", "Dinner 5pm–10pm", "Closed". */
export function describeService(sv: ServiceDay): string {
  const w = (x: ServiceWindow) => `${hourName(x[0])}\u2013${hourName(x[1])}`;
  if (!sv.lunch && !sv.dinner) return "Closed";
  if (sv.lunch && sv.dinner) return sv.lunch[1] === sv.dinner[0] ? `${hourName(sv.lunch[0])}\u2013${hourName(sv.dinner[1])}` : `Lunch ${w(sv.lunch)}, dinner ${w(sv.dinner)}`;
  return sv.lunch ? `Lunch only ${w(sv.lunch)}` : `Dinner only ${w(sv.dinner!)}`;
}
/**
 * The span each crew works: its service plus a setup hour before it opens. When dinner follows lunch
 * straight on, the PM crew takes over at the handoff with no extra setup hour (the old 10am-4pm / 4pm-10pm).
 */
export function serviceParts(s: Pick<Settings, "service">, day: number): { am: Span | null; pm: Span | null } {
  const sv = serviceOf(s, day);
  const am = sv.lunch ? { start: sv.lunch[0] - SETUP_HOURS, end: sv.lunch[1] } : null;
  const pm = sv.dinner ? { start: am && am.end >= sv.dinner[0] ? sv.dinner[0] : Math.max(am?.end ?? 0, sv.dinner[0] - SETUP_HOURS), end: sv.dinner[1] } : null;
  return { am, pm };
}
/** Last hour anyone works (the day's close on the grid), or 0 when closed. */
export const dayCloseOf = (s: Pick<Settings, "service">, day: number) => {
  const { am, pm } = serviceParts(s, day);
  return pm?.end ?? am?.end ?? 0;
};
function sanitizeMix(raw: unknown): CoverMix {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<CoverMix>;
  const f = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
  const m = { child: f(r.child), comp: f(r.comp), lightPicanha: f(r.lightPicanha), lightLamb: f(r.lightLamb) };
  const t = m.child + m.comp + m.lightPicanha + m.lightLamb;
  return t > 1 ? { child: m.child / t, comp: m.comp / t, lightPicanha: m.lightPicanha / t, lightLamb: m.lightLamb / t } : m;
}
function sanitizeService(raw: unknown): ServiceDay[] {
  const win = (x: unknown, [lo, hi]: ServiceWindow): ServiceWindow | null => {
    if (!Array.isArray(x) || x.length !== 2) return null;
    const o = snapService(Number(x[0]));
    const c = snapService(Number(x[1]));
    if (!Number.isFinite(o) || !Number.isFinite(c)) return null;
    const open = Math.max(lo, Math.min(hi - SERVICE_STEP, o));
    return [open, Math.max(open + SERVICE_STEP, Math.min(hi, c))];
  };
  return DAYS.map((_, i) => {
    const r = Array.isArray(raw) ? (raw[i] as Partial<ServiceDay> | undefined) : undefined;
    if (!r || typeof r !== "object") return { lunch: [...DEFAULT_SERVICE.lunch!], dinner: [...DEFAULT_SERVICE.dinner!] } as ServiceDay;
    return { lunch: win(r.lunch, LUNCH_RANGE), dinner: win(r.dinner, DINNER_RANGE) };
  });
}

/* ---------------------------------------------------------- overtime */

export const otPolicyOf = (s: Pick<Settings, "otState" | "stateMinWage">): OtPolicy => ({ state: s.otState ?? "", minWage: s.stateMinWage });
export const otRuleOf = (s: Pick<Settings, "otState" | "stateMinWage">) => ruleNote(otPolicyOf(s));
/** Longest shift for someone at `wage`: the Longest shift setting, capped at the state's daily overtime line. */
export const maxShiftFor = (s: Settings, wage: number) => Math.max(1, Math.min(s.maxShiftHours, Math.floor(dailyCap(otPolicyOf(s), wage))));

export const DEFAULT_SETTINGS: Settings = {
  rodizioPrice: 69.95,
  lunchPricing: false,
  lunchPrice: 49.95,
  addOnEnabled: true,
  addOnPerGuest: 14,
  // ~1,230 a week, ~5,300 a month: inside the meat-cost demo's 4,000-6,000.
  guestsByDay: [120, 125, 135, 150, 225, 270, 205],
  //          10a  11a   12p   1p    2p    3p    4p    5p    6p    7p    8p    9p
  hourShare: [0, 0.07, 0.12, 0.09, 0.03, 0.01, 0.02, 0.09, 0.17, 0.2, 0.14, 0.06],
  dwellMinutes: 90,
  guestsPerBlock: 50,
  gauchosPerBlock: 2,
  serversPerBlock: 2,
  stepGuests: 25,
  minGauchos: 2,
  minServers: 2,
  weekendExtraGauchos: 1,
  weekendExtraServers: 0,
  saladAm: 1,
  saladPm: 1,
  dishwashers: 1,
  host: { weekday: false, weekend: true },
  busser: { weekday: false, weekend: true },
  trainee: { weekday: false, weekend: true },
  // Loaded hourly rates (wage + payroll tax). Gauchos and servers also share tips, not shown here.
  wages: { gaucho: 24, server: 17, host: 18, busser: 16, salad: 22, dish: 20, manager: 36 },
  traineeWage: 18,
  // Only the floor, salad table, dish and managers are modeled (no prep kitchen or bar), so targets sit low.
  targetPct: 0.16,
  dayTargetPct: 0.13,
  maxShiftHours: 8,
  minShiftHours: 4,
  otAfterHours: 8,
  // Meat Cost demo default mix: 16 oz cooked a guest across the 16 meats is about $14.18 raw, 20% of the rodizio price.
  meatCostPerGuest: 14.18,
  primeTargetPct: 0.35,
  paceMin: 10,
  paceMax: 22,
  service: DAYS.map(() => ({ lunch: [1, 6], dinner: [6, 12] })),
  otState: "",
  stateMinWage: null,
  // Sales per labor hour. The sample week runs about $165 per hourly hour; at a 13% day target and
  // ~$20.50/hr the labor % line works out to ~$157, so labor % binds by default and SPLH binds all-in.
  splhTarget: 150,
  budgetExcludeMgmt: true,
  hoursPerGuestTarget: 0.6,
  productivityTarget: "splh",
  coverMix: { ...NO_MIX },
  coverPrices: { ...DEFAULT_COVER_PRICES },
  guestsForOpenHours: false,
  guestOverrides: [],
  requiredShifts: [],
  managerStart: DAYS.map(() => null),
  kidsRodizioByDay: DAYS.map(() => 0),
  compKidsByDay: DAYS.map(() => 0),
  kidsCheck: 39.98,
  avgCheckOverride: null,
  lunchGuestsByDay: DAYS.map(() => null),
  lunchRodizioByDay: DAYS.map(() => null),
  managerWeeklySalary: null,
  hpgScope: "hourly",
  requiredCoverage: false,
  floorSetup: true,
};

const clampInt = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(n) ? n : lo)));

/* ---------------------------------------------------------- guest model */

/** Split a day's guests across hours by share, as whole guests that add up exactly (largest remainder). */
export function guestsByHour(dayGuests: number, share: number[]): number[] {
  const total = share.reduce((a, b) => a + Math.max(0, b), 0);
  const g = Math.max(0, Math.round(dayGuests));
  if (total <= 0) return share.map(() => 0);
  const raw = share.map((s) => (g * Math.max(0, s)) / total);
  const out = raw.map(Math.floor);
  let left = g - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].i] += 1;
  return out;
}

/**
 * Guests seated in each hour: this hour's arrivals plus the share of earlier arrivals still dining.
 * With a 90-minute stay, half of last hour's guests are still at the table.
 */
export function guestsInHouse(arrivals: number[], dwellMinutes: number): number[] {
  const stay = Math.max(1, dwellMinutes) / 60;
  return arrivals.map((_, h) => {
    let seated = 0;
    for (let k = 0; k <= h && k < stay; k++) seated += arrivals[h - k] * Math.min(1, stay - k);
    return Math.round(seated);
  });
}

const BASE_WEEK = "2001-01-01"; // a Monday: dates for plans that aren't tied to a calendar week
const isoAdd = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The Monday of the week holding `iso`. */
export const mondayOf = (iso: string) => isoAdd(iso, -weekdayOf(iso));

export type DayForecast = {
  date: string;
  closed: boolean;
  /** Guests arriving each hour, after hours of service and adjustments. */
  arrivals: number[];
  lunch: number;
  dinner: number;
  /** Before manual adjustments. */
  base: { lunch: number; dinner: number };
  adjusted: { day: boolean; AM: boolean; PM: boolean };
  labels: string[];
  /** An adjustment on a service that is closed (ignored). */
  ignored: boolean;
  /** Sales forecast for guests arriving in each hour (guest types and checks applied). */
  salesByHour: number[];
  /** Guest types in the day (inside the total): adults/other, kids' rodizio, comp children. */
  types: { adults: number; kids: number; comp: number };
  /** The same split, guests and sales for each service (lunch = grid hours before 4pm, dinner = 4pm on). */
  service: { lunch: ServiceTypes; dinner: ServiceTypes };
};

export type ServiceTypes = { guests: number; adults: number; kids: number; comp: number; sales: number; adultCheck: number; kidsCheck: number };

/** Spread guests by share x the fraction of each hour that is open (partial hours get a partial share). */
function spread(guests: number, share: number[], weight: (h: number) => number): number[] {
  const m = share.map((x, h) => x * weight(h));
  if (guests > 0 && m.every((x) => x <= 0)) return guestsByHour(guests, share.map((_, h) => weight(h)));
  return guestsByHour(guests, m);
}

const cents = (n: number) => Math.round(n * 100 + 1e-6) / 100;

/** Split `n` over parts in proportion to `weights` as whole numbers (largest remainder; ties go to the later part). */
function splitWhole(n: number, weights: number[]): number[] {
  const tot = weights.reduce((a, b) => a + b, 0);
  if (n <= 0 || tot <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (n * w) / tot);
  const out = raw.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || b.i - a.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].i] += 1;
  return out;
}

/** Adult and kids' checks at a grid hour (lunch hours use that day's lunch rodizio price when set). */
export function adultCheckAt(s: Settings, day: number, h: number): number {
  const override = s.avgCheckOverride;
  const lunch = h < PM_START ? s.lunchRodizioByDay?.[day] : null;
  const base = override ?? salesFor(s, 1, h);
  if (lunch === null || lunch === undefined) return base;
  return base + (lunch - (override !== null ? s.rodizioPrice : priceAt(s, h))) * (override !== null ? 1 : fullShare(s.coverMix ?? NO_MIX));
}
export function kidsCheckAt(s: Settings, day: number, h: number): number {
  const lunch = h < PM_START ? s.lunchRodizioByDay?.[day] : null;
  const k = Math.max(0, s.kidsCheck ?? 0);
  if (lunch === null || lunch === undefined) return k;
  return cents(lunch / 2) + (k - cents(s.rodizioPrice / 2));
}

/**
 * Split a day's (adjusted) arrivals into adults/other, kids' rodizio and comp children for each service, and
 * price each hour. The kid counts are for the day's forecast guests `baseGuests`; if adjustments changed the
 * day's total, kids scale with it. Kids and comp children are split between lunch and dinner in proportion to
 * the guests in each (whole children), then spread over each service's hours in proportion to arrivals.
 */
function guestTypes(s: Settings, day: number, arrivals: number[], baseGuests: number): Pick<DayForecast, "salesByHour" | "types" | "service"> {
  const total = arrivals.reduce((a, b) => a + b, 0);
  const scale = baseGuests > 0 ? total / baseGuests : 1;
  let kids = Math.round(Math.max(0, s.kidsRodizioByDay?.[day] ?? 0) * scale);
  let comp = Math.round(Math.max(0, s.compKidsByDay?.[day] ?? 0) * scale);
  if (kids + comp > total) {
    const f = total / (kids + comp);
    kids = Math.floor(kids * f);
    comp = Math.min(total - kids, Math.round(comp * f));
  }
  const inLunch = (h: number) => h < PM_START;
  const gL = arrivals.reduce((a, x, h) => a + (inLunch(h) ? x : 0), 0);
  const gD = total - gL;
  const [kL, kD] = splitWhole(kids, [gL, gD]);
  const [cL, cD] = splitWhole(comp, [gL, gD]);
  const shareOf = (lunch: boolean) => {
    const g = lunch ? gL : gD;
    const k = lunch ? kL : kD;
    const c = lunch ? cL : cD;
    return { g, k, c, kidShare: g > 0 ? k / g : 0, compShare: g > 0 ? c / g : 0 };
  };
  const sh = { lunch: shareOf(true), dinner: shareOf(false) };
  const salesByHour = arrivals.map((a, h) => {
    const x = inLunch(h) ? sh.lunch : sh.dinner;
    // With no override, comp children inside the cover mix are already priced by salesFor.
    return a * (1 - x.kidShare - x.compShare) * adultCheckAt(s, day, h) + a * x.kidShare * kidsCheckAt(s, day, h);
  });
  const svc = (lunch: boolean): ServiceTypes => {
    const x = shareOf(lunch);
    const sales = salesByHour.reduce((a, v, h) => a + (inLunch(h) === lunch ? v : 0), 0);
    const h0 = arrivals.findIndex((a, h) => inLunch(h) === lunch && a > 0);
    const hh = h0 < 0 ? (lunch ? 2 : 8) : h0;
    return { guests: x.g, adults: x.g - x.k - x.c, kids: x.k, comp: x.c, sales, adultCheck: adultCheckAt(s, day, hh), kidsCheck: kidsCheckAt(s, day, hh) };
  };
  return { salesByHour, types: { adults: total - kids - comp, kids, comp }, service: { lunch: svc(true), dinner: svc(false) } };
}

/**
 * A day's guest forecast. The Mon-Sun forecast is for a full lunch-and-dinner day: hours you are closed
 * lose their share of guests, and the rest keep the usual hourly shape. Adjustments for that date (guests
 * or a % bump, for lunch, dinner or the day) then replace the lunch / dinner totals.
 */
export function dayForecast(s: Settings, day: number, date?: string): DayForecast {
  const iso = date ?? isoAdd(BASE_WEEK, day);
  const sv = serviceOf(s, day);
  const share = s.hourShare.map((x) => Math.max(0, x));
  const total = share.reduce((a, b) => a + b, 0);
  const openShare = share.reduce((a, x, h) => a + x * openFraction(s, day, h), 0);
  const g = s.guestsForOpenHours ? Math.round(s.guestsByDay[day] ?? 0) : total > 0 ? Math.round(((s.guestsByDay[day] ?? 0) * openShare) / total) : 0;
  let arrivals = spread(g, share, (h) => openFraction(s, day, h));
  const lunchSet = s.lunchGuestsByDay?.[day];
  if (lunchSet !== null && lunchSet !== undefined && sv.lunch && sv.dinner) {
    const L = Math.min(Math.max(0, lunchSet), g);
    const lunchArr = spread(L, share, (h) => (h < PM_START ? openFraction(s, day, h) : 0));
    const dinnerArr = spread(g - L, share, (h) => (h >= PM_START ? openFraction(s, day, h) : 0));
    arrivals = lunchArr.map((x, h) => x + dinnerArr[h]);
  }
  const part = (a: number[], am: boolean) => a.reduce((x, y, h) => x + ((h < PM_START) === am ? y : 0), 0);
  const base = { lunch: part(arrivals, true), dinner: part(arrivals, false) };
  const mine = (s.guestOverrides ?? []).filter((o) => o.date === iso);
  const closed = !sv.lunch && !sv.dinner;
  if (!mine.length) return { date: iso, closed, arrivals, ...base, base, adjusted: { day: false, AM: false, PM: false }, labels: [], ignored: false, ...guestTypes(s, day, arrivals, g) };
  const [adj] = applyOverrides([{ date: iso, am: base.lunch, pm: base.dinner, closed }], mine);
  let lunch = sv.lunch ? Math.round(adj.am) : 0;
  let dinner = sv.dinner ? Math.round(adj.pm) : 0;
  if (!sv.dinner && sv.lunch) lunch = Math.round(adj.total);
  if (!sv.lunch && sv.dinner) dinner = Math.round(adj.total);
  const ignored = closed || (!sv.lunch && adj.adjusted.AM && !adj.adjusted.day) || (!sv.dinner && adj.adjusted.PM && !adj.adjusted.day);
  const winFrac = (w: ServiceWindow | null, h: number) => (w ? Math.max(0, Math.min(h + 1, w[1]) - Math.max(h, w[0])) : 0);
  const lunchArr = spread(lunch, share, (h) => (h < PM_START ? winFrac(sv.lunch, h) : 0));
  const dinnerArr = spread(dinner, share, (h) => (h >= PM_START ? winFrac(sv.dinner, h) : 0));
  arrivals = lunchArr.map((x, h) => x + dinnerArr[h]);
  return { date: iso, closed, arrivals, lunch, dinner, base, adjusted: adj.adjusted, labels: adj.labels, ignored, ...guestTypes(s, day, arrivals, g) };
}

export const priceAt = (s: Settings, h: number) => (s.lunchPricing && isLunchHour(h) ? s.lunchPrice : s.rodizioPrice);
/** Sales for `guests` in hour h: rodizio (lunch price if on) plus the bar/add-on average. */
/** Average food price per guest in hour h across the cover mix (full rodizio, child, comp, light plates). */
export const avgCoverPrice = (s: Settings, h: number) => {
  const m = s.coverMix ?? NO_MIX;
  const p = s.coverPrices ?? DEFAULT_COVER_PRICES;
  return fullShare(m) * priceAt(s, h) + m.child * p.child + m.lightPicanha * p.lightPicanha + m.lightLamb * p.lightLamb;
};
/** Sales for `guests` in hour h: the cover mix's food price plus the bar/add-on average (comp children buy none). */
export const salesFor = (s: Settings, guests: number, h: number) => guests * (avgCoverPrice(s, h) + (s.addOnEnabled ? s.addOnPerGuest * (1 - (s.coverMix?.comp ?? 0)) : 0));

/* ------------------------------------------------------- staffing rules */

/**
 * Floor staff for a number of guests an hour. Guests are rounded up to the next step (25 or 50), then
 * the ratio applies: with 2 gauchos per 50 guests and 25-guest steps, 1-50 guests = 2, 51-75 = 3,
 * 76-100 = 4. Never below the minimum.
 */
export function floorStaff(guests: number, perBlock: number, guestsPerBlock: number, stepGuests: number, min: number): number {
  if (guests <= 0) return min;
  const step = Math.max(1, stepGuests);
  const covered = Math.ceil(guests / step) * step;
  return Math.max(min, Math.ceil((covered / Math.max(1, guestsPerBlock)) * perBlock - 1e-9));
}
export const gauchosFor = (s: Settings, guests: number) => floorStaff(guests, s.gauchosPerBlock, s.guestsPerBlock, s.stepGuests, s.minGauchos);
export const serversFor = (s: Settings, guests: number) => floorStaff(guests, s.serversPerBlock, s.guestsPerBlock, s.stepGuests, s.minServers);

export const toggleOn = (t: DayToggle, day: number) => (isWeekend(day) ? t.weekend : t.weekday);

/**
 * 15-minute slots inside the grid (slot i covers [i/4, (i+1)/4) grid hours). Staffing, setups and shift
 * edges are worked out per slot, so quarter-hour opens and closes land exactly.
 */
export const SLOTS_PER_HOUR = 4;
export const SLOT_COUNT = CLOSE * SLOTS_PER_HOUR;

type SlotKind = "closed" | "setup" | "service";
/** What each 15-minute slot is: open for service, a crew's setup, or closed. */
export function slotKinds(s: Pick<Settings, "service">, day: number): SlotKind[] {
  const sv = serviceOf(s, day);
  const { am, pm } = serviceParts(s, day);
  const win = (w: ServiceWindow | null, a: number, b: number) => !!w && b > w[0] && a < w[1];
  const span = (w: Span | null, a: number, b: number) => !!w && b > w.start && a < w.end;
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const a = i / SLOTS_PER_HOUR;
    const b = (i + 1) / SLOTS_PER_HOUR;
    if (win(sv.lunch, a, b) || win(sv.dinner, a, b)) return "service";
    if (span(am, a, b) || span(pm, a, b)) return "setup";
    return "closed";
  });
}

/** Headcount each position needs in every 15-minute slot. `guests` = guests in the dining room each hour. */
export function slotStaffingNeed(s: Settings, day: number, guests: number[]): Record<PositionId, number[]> {
  const wk = isWeekend(day);
  const need = Object.fromEntries(POSITIONS.map((p) => [p.id, new Array(SLOT_COUNT).fill(0)])) as Record<PositionId, number[]>;
  const kinds = slotKinds(s, day);
  const { am } = serviceParts(s, day);
  for (let i = 0; i < SLOT_COUNT; i++) {
    if (kinds[i] === "closed") continue;
    const h = Math.floor(i / SLOTS_PER_HOUR);
    const g = guests[h] ?? 0;
    const setup = kinds[i] === "setup";
    if (setup && s.floorSetup === false) {
      need.salad[i] = am && i / SLOTS_PER_HOUR < am.end ? s.saladAm : s.saladPm;
      need.manager[i] = 1;
      continue;
    }
    need.gaucho[i] = (setup ? s.minGauchos : gauchosFor(s, g)) + (wk ? s.weekendExtraGauchos : 0);
    need.server[i] = (setup ? s.minServers : serversFor(s, g)) + (wk ? s.weekendExtraServers : 0);
    need.host[i] = !setup && toggleOn(s.host, day) ? 1 : 0;
    need.busser[i] = !setup && toggleOn(s.busser, day) ? 1 : 0;
    need.salad[i] = am && i / SLOTS_PER_HOUR < am.end ? s.saladAm : s.saladPm;
    need.dish[i] = s.dishwashers;
    need.manager[i] = 1; // always a manager on duty while open
  }
  return need;
}

/**
 * Headcount needed each hour, by position, for one day (the most people needed in any 15-minute slot of
 * that hour). `guests` = guests in the dining room each hour.
 */
export function staffingNeed(s: Settings, day: number, guests: number[]): Record<PositionId, number[]> {
  const slots = slotStaffingNeed(s, day, guests);
  const need = Object.fromEntries(POSITIONS.map((p) => [p.id, new Array(CLOSE).fill(0)])) as Record<PositionId, number[]>;
  for (const p of POSITIONS) for (let h = 0; h < CLOSE; h++) need[p.id][h] = Math.max(...slots[p.id].slice(h * SLOTS_PER_HOUR, (h + 1) * SLOTS_PER_HOUR));
  return need;
}

/**
 * Person-hours each position needs in each hour (setup-to-close, prorated for partial hours): the
 * headcount in each 15-minute slot x 0.25. Used to compare a real schedule with the staffing rules.
 */
export function staffingNeedHours(s: Settings, day: number, guests: number[]): Record<PositionId, number[]> {
  const slots = slotStaffingNeed(s, day, guests);
  const out = Object.fromEntries(POSITIONS.map((p) => [p.id, new Array(CLOSE).fill(0)])) as Record<PositionId, number[]>;
  for (const p of POSITIONS) for (let h = 0; h < CLOSE; h++) out[p.id][h] = slots[p.id].slice(h * SLOTS_PER_HOUR, (h + 1) * SLOTS_PER_HOUR).reduce((a, b) => a + b, 0) / SLOTS_PER_HOUR;
  return out;
}

/* --------------------------------------------------------- shift builder */

export type Shift = Span & {
  id: string;
  name: string;
  position: PositionId;
  dept: DeptId;
  wage: number;
  onCall?: boolean;
  training?: boolean;
  mgmt?: boolean;
  /** Who works it in the week plan (e.g. "Gaucho C"). */
  person?: string;
  /** State overtime: 1.5x from this many hours into the shift, 2x from `dtAt` (Infinity = never). */
  otAt?: number;
  dtAt?: number;
  /** Hours this person already has earlier in the week (week plan). */
  weekBefore?: number;
  /** A required (fixed) shift from the settings. */
  required?: boolean;
};

/**
 * Turn an hourly headcount into shifts: start people when need rises, let the longest-working go
 * when it falls (once they have the minimum shift), and hand off anyone who reaches the maximum
 * shift length so no one is scheduled into overtime.
 */
export function shiftsFromNeed(need: number[], minLen: number, maxLen: number): Span[] {
  const done: Span[] = [];
  let active: number[] = []; // start hours
  for (let h = 0; h < need.length; h++) {
    // Hand off anyone at the maximum length.
    const keep: number[] = [];
    for (const st of active) (h - st >= maxLen ? done.push({ start: st, end: h }) : keep.push(st));
    active = keep;
    const want = Math.max(0, need[h]);
    if (active.length < want) {
      for (let k = active.length; k < want; k++) active.push(h);
    } else if (active.length > want) {
      active.sort((a, b) => a - b); // earliest starters leave first
      const stay: number[] = [];
      let extra = active.length - want;
      for (const st of active) {
        if (extra > 0 && h - st >= minLen) {
          done.push({ start: st, end: h });
          extra--;
        } else stay.push(st);
      }
      active = stay;
    }
  }
  for (const st of active) done.push({ start: st, end: need.length });
  return done.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start || a.end - b.end);
}

const SPLIT_POSITIONS: PositionId[] = ["gaucho", "server", "host", "busser", "dish"];

/** The recommended schedule for one day, plus one gaucho and one server on call. */
export function buildDaySchedule(s: Settings, day: number, date?: string): Shift[] {
  const guests = guestsInHouse(dayForecast(s, day, date).arrivals, s.dwellMinutes);
  const { am: amSpan, pm: pmSpan } = serviceParts(s, day);
  if (!amSpan && !pmSpan) return [];
  const close = (pmSpan ?? amSpan)!.end;
  const out: Shift[] = [];
  const add = (position: PositionId, span: Span, extra: Partial<Shift> = {}) => {
    const n = out.filter((x) => x.position === position && !x.onCall).length + 1;
    out.push({ id: `${position}${n}${extra.training ? "t" : ""}`, name: `${positionLabel(position).split("/")[0]} ${n}`, position, dept: deptOf(position), wage: s.wages[position], ...span, ...extra });
  };
  // Lunch (AM) and dinner (PM) are built as separate shifts, the way a churrascaria runs its floor.
  // Shifts never run past the state's daily overtime line (maxShiftFor).
  const slotNeed = slotStaffingNeed(s, day, guests);
  // Built on 15-minute slots so quarter-hour service edges (11:30 open, 9:30 close) are exact.
  // With "required shifts count toward coverage", a required setup shift on the floor is one of the people the ratio asks for.
  const reqSpans = (p: PositionId) => (s.requiredCoverage ? (s.requiredShifts ?? []).filter((r) => !r.openingServer && r.days[day] && r.position === p) : []);
  const part = (p: PositionId, span: Span | null) => {
    if (!span) return [];
    const a = Math.round(span.start * SLOTS_PER_HOUR);
    const b = Math.round(span.end * SLOTS_PER_HOUR);
    const len = span.end - span.start;
    const rs = reqSpans(p);
    const need = slotNeed[p].slice(a, b).map((n, i) => {
      const t = (a + i + 0.5) / SLOTS_PER_HOUR;
      return Math.max(0, n - rs.filter((r) => r.start <= t && r.end > t).length);
    });
    return shiftsFromNeed(need, Math.min(s.minShiftHours, len) * SLOTS_PER_HOUR, maxShiftFor(s, s.wages[p]) * SLOTS_PER_HOUR).map((x) => ({
      start: (x.start + a) / SLOTS_PER_HOUR,
      end: (x.end + a) / SLOTS_PER_HOUR,
    }));
  };
  for (const p of SPLIT_POSITIONS) {
    for (const span of [...part(p, amSpan), ...part(p, pmSpan)]) add(p, span);
  }
  const fixedKitchen = (s.requiredShifts ?? []).some((r) => r.fixedKitchen && r.position === "salad" && r.days[day]);
  const saladCovered = (span: Span) => fixedKitchen || reqSpans("salad").some((r) => r.start <= span.start && r.end >= span.end);
  if (amSpan && !saladCovered(amSpan)) for (let i = 0; i < s.saladAm; i++) add("salad", { ...amSpan });
  if (pmSpan && !saladCovered(pmSpan)) for (let i = 0; i < s.saladPm; i++) add("salad", { ...pmSpan });
  if (amSpan) add("manager", { ...amSpan }, { mgmt: true, name: "Manager (AM)" });
  if (pmSpan) add("manager", { ...pmSpan }, { mgmt: true, name: "Manager (PM)" });
  if (toggleOn(s.trainee, day) && pmSpan) {
    out.push({ id: "trainee1", name: "Trainee gaucho", position: "gaucho", dept: "gauchos", wage: s.traineeWage, start: pmSpan.start, end: pmSpan.end, training: true });
  }
  applyRequiredShifts(s, day, out, add);
  mergeOverlappingHosts(out);
    out.push({ id: "oncall-gaucho", name: "Gaucho (on call)", position: "gaucho", dept: "gauchos", wage: s.wages.gaucho, start: close, end: close, onCall: true });
  out.push({ id: "oncall-server", name: "Server (on call)", position: "server", dept: "foh", wage: s.wages.server, start: close, end: close, onCall: true });
  return out;
}

/**
 * One host at a time: a required host shift (e.g. the weekend 5-8pm dinner host) and a host the rules ask for
 * that overlap or touch are the same person, so they become one shift spanning both. Without this the minimum
 * shift length keeps the rules' host on through the required host's window and the hours are counted twice.
 */
function mergeOverlappingHosts(out: Shift[]) {
  const hosts = out.filter((x) => x.position === "host" && !x.onCall && !x.training).sort((a, b) => a.start - b.start || a.end - b.end);
  if (hosts.length < 2) return;
  const drop = new Set<Shift>();
  let cur = hosts[0];
  let curReq = !!cur.required;
  for (const h of hosts.slice(1)) {
    // Only a required host is folded into another host; two hosts the rules ask for (e.g. lunch and dinner) stay separate.
    if (h.start <= cur.end + 1e-9 && (h.required || curReq)) {
      // The merged shift is "required" only while it is exactly the required host's window; once a rules host extends it,
      // it is that host (which covers the required window).
      const exactReq = (curReq && Math.abs(cur.start - h.start) < 1e-9 && cur.end >= h.end - 1e-9) || (!!h.required && Math.abs(h.start - cur.start) < 1e-9 && h.end >= cur.end - 1e-9);
      cur.start = Math.min(cur.start, h.start);
      cur.end = Math.max(cur.end, h.end);
      curReq = exactReq;
      if (curReq) cur.required = true;
      else delete cur.required;
      drop.add(h);
    } else {
      cur = h;
      curReq = !!h.required;
    }
  }
  if (drop.size) for (let i = out.length - 1; i >= 0; i--) if (drop.has(out[i])) out.splice(i, 1);
}

/**
 * Required shifts and the opening-manager start. Required fixed shifts are added as extra shifts (they
 * are always scheduled and counted). The "server at every service open" rule only adds a server when no
 * scheduled server is already on at that open time; it runs for the server minimum shift (or to the
 * service's close if shorter). The opening manager's shift is extended back to the manager start time.
 */
function applyRequiredShifts(s: Settings, day: number, out: Shift[], add: (position: PositionId, span: Span, extra?: Partial<Shift>) => void) {
  const covers = (position: PositionId, t: number) => out.some((x) => x.position === position && !x.onCall && !x.training && x.start <= t + 1e-9 && x.end > t + 1e-9);
  const sv = serviceOf(s, day);
  for (const r of s.requiredShifts ?? []) {
    if (!r.days[day]) continue;
    if (r.openingServer) {
      for (const w of [sv.lunch, sv.dinner]) {
        if (!w) continue;
        if (covers("server", w[0])) continue;
        const end = Math.min(w[0] + s.minShiftHours, w[1]);
        add("server", { start: w[0], end }, { required: true, name: "Server (opening)" });
      }
      continue;
    }
    add(r.position, { start: r.start, end: r.end }, { required: true });
  }
  const ms = s.managerStart?.[day];
  if (ms !== null && ms !== undefined) {
    const managers = out.filter((x) => x.position === "manager" && !x.onCall).sort((a, b) => a.start - b.start);
    if (managers.length && managers[0].start > ms) managers[0].start = ms;
  }
}

/* ------------------------------------------------------- labor rollups */

export const isExcluded = (sh: Pick<Shift, "mgmt" | "training">) => !!(sh.mgmt || sh.training);

/** Paid gaucho hours (trainees are on the training line and don't carry skewers), optionally within [from, to). */
export const gauchoHoursOf = (shifts: (Shift & Span)[], from = -Infinity, to = Infinity) =>
  shifts.reduce((a, sh) => (sh.position === "gaucho" && !sh.training ? a + shiftHours(sh, from, to) : a), 0);

export type LaborLines = {
  /** Everyone except management and training. */
  hourly: number;
  manager: number;
  training: number;
  total: number;
  hourlyHours: number;
  managerHours: number;
  trainingHours: number;
  totalHours: number;
};

/** Split a set of shifts into the hourly / manager / training / total lines. Training wins over mgmt. */
export function laborLines(shifts: (Shift & Span)[], otAfter = 8, from = -Infinity, to = Infinity): LaborLines {
  const l: LaborLines = { hourly: 0, manager: 0, training: 0, total: 0, hourlyHours: 0, managerHours: 0, trainingHours: 0, totalHours: 0 };
  for (const sh of shifts) {
    const c = shiftCost(sh, otAfter, from, to);
    const h = shiftHours(sh, from, to);
    if (sh.training) {
      l.training += c;
      l.trainingHours += h;
    } else if (sh.mgmt) {
      l.manager += c;
      l.managerHours += h;
    } else {
      l.hourly += c;
      l.hourlyHours += h;
    }
    l.total += c;
    l.totalHours += h;
  }
  return l;
}

/**
 * The day view of labor. With the toggle on, manager and training labor are left out of labor $,
 * labor % and hours (and so out of the send-home math); the all-in figures are always returned too.
 */
export function dayLaborView(shifts: (Shift & Span)[], sales: number, excludeMgmtTraining: boolean, otAfter = 8, from = -Infinity, to = Infinity) {
  const lines = laborLines(shifts, otAfter, from, to);
  const dayCost = excludeMgmtTraining ? lines.hourly : lines.total;
  const dayHours = excludeMgmtTraining ? lines.hourlyHours : lines.totalHours;
  return {
    lines,
    dayCost,
    dayHours,
    dayPct: sales > 0 ? dayCost / sales : 0,
    allInCost: lines.total,
    allInPct: sales > 0 ? lines.total / sales : 0,
  };
}

/** Cost of one hour across shifts, optionally leaving out manager and training. */
export const laborAtHour = (shifts: (Shift & Span)[], h: number, excludeMgmtTraining: boolean, otAfter = 8) =>
  shifts.reduce((a, sh) => (excludeMgmtTraining && isExcluded(sh) ? a : a + hourCost(sh, h, otAfter)), 0);
export const headsAtHour = (shifts: (Shift & Span)[], h: number, excludeMgmtTraining: boolean) =>
  shifts.reduce((a, sh) => (excludeMgmtTraining && isExcluded(sh) ? a : a + (worksAt(sh, h) ? 1 : 0)), 0);

/* --------------------------------------------------- weekly / monthly */

export type DayPlan = {
  day: number;
  date: string;
  closed: boolean;
  forecast: DayForecast;
  guests: number;
  sales: number;
  lines: LaborLines;
  /** Scheduled gaucho hours (trainees excluded). */
  gauchoHours: number;
  /** Hourly labor (excl. mgmt & training) / sales, and all-in / sales. */
  dayPct: number;
  allInPct: number;
  shifts: Shift[];
};

/** Shifts per person per week in the plan (two days off). */
export const MAX_DAYS_PER_WEEK = 5;
/** Fallback overtime line when a shift has no state marks (never, in a plan). */
export const NO_OT = 99;

export type WeekPerson = { name: string; position: PositionId; training: boolean; hours: number; days: number; overtime: number; double: number };
export type WeekPlan = { weekStart: string; days: DayPlan[]; people: WeekPerson[]; rule: string; warnings: string[]; overtimeHours: number };

const planCache = new WeakMap<Settings, Map<string, WeekPlan>>();

/**
 * A week of schedules (Mon-Sun), with each shift handed to a person in its position so nobody goes over
 * 40 hours, into the state's daily overtime, or (California) onto a 7th straight day. Each shift carries
 * where overtime would start for its person (otAt / dtAt), which the live shift and costs honor.
 */
export function planWeek(s: Settings, weekStart = BASE_WEEK): WeekPlan {
  let byWeek = planCache.get(s);
  if (!byWeek) planCache.set(s, (byWeek = new Map()));
  const hit = byWeek.get(weekStart);
  if (hit) return hit;
  const policy = otPolicyOf(s);
  type P = { name: string; position: PositionId; training: boolean; wage: number; days: DayHours[] };
  const pool: P[] = [];
  const counter: Record<string, number> = {};
  const letter = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : `${n + 1}`);
  const dated = DAYS.map((_, d) => ({ d, date: isoAdd(weekStart, d), shifts: buildDaySchedule(s, d, isoAdd(weekStart, d)) }));
  const streakBefore = (p: P, date: string) => {
    let n = 0;
    for (let k = 1; k <= 6; k++) if (p.days.some((x) => x.date === isoAdd(date, -k))) n++;
    else break;
    return n;
  };
  for (const { date, shifts } of dated) {
    for (const sh of [...shifts].sort((a, b) => b.end - b.start - (a.end - a.start))) {
      const hours = sh.end - sh.start;
      if (sh.onCall || hours <= 0) {
        const t = otStartsAt(policy, sh.wage, {});
        sh.otAt = t.otAt;
        sh.dtAt = t.dtAt;
        continue;
      }
      const training = !!sh.training;
      const free = pool.filter((p) => p.position === sh.position && p.training === training && p.days.length < MAX_DAYS_PER_WEEK && !p.days.some((x) => x.date === date));
      const fits = free.filter((p) => !wouldCauseOvertime(p.days, { date, hours }, sh.wage, policy));
      let who = fits.sort((a, b) => b.days.reduce((x, y) => x + y.hours, 0) - a.days.reduce((x, y) => x + y.hours, 0))[0];
      if (!who) {
        const key = training ? "trainee" : sh.position;
        const n = counter[key] ?? 0;
        counter[key] = n + 1;
        who = { name: `${training ? "Trainee" : positionLabel(sh.position).split("/")[0]} ${letter(n)}`, position: sh.position, training, wage: sh.wage, days: [] };
        pool.push(who);
      }
      const before = weekPay(who.days, sh.wage, policy);
      const t = otStartsAt(policy, sh.wage, { weekRegularBefore: before.regular, consecutiveDaysBefore: streakBefore(who, date) });
      sh.person = who.name;
      sh.weekBefore = before.hours;
      sh.otAt = t.otAt;
      sh.dtAt = t.dtAt;
      who.days.push({ date, hours });
    }
  }
  const weekMgrHours = dated.reduce((a, { shifts }) => a + laborLines(shifts, NO_OT).managerHours, 0);
  const days: DayPlan[] = dated.map(({ d, date, shifts }) => {
    const f = dayForecast(s, d, date);
    const sales = f.salesByHour.reduce((a, x) => a + x, 0);
    const lines = laborLines(shifts, NO_OT);
    // Salaried managers: a fixed weekly amount, spread over the days by manager hours.
    if (s.managerWeeklySalary !== null && s.managerWeeklySalary !== undefined) lines.manager = weekMgrHours > 0 ? (s.managerWeeklySalary * lines.managerHours) / weekMgrHours : 0;
    lines.total = lines.hourly + lines.manager + lines.training;
    const guests = f.arrivals.reduce((a, b) => a + b, 0);
    return { day: d, date, closed: f.closed, forecast: f, guests, sales, lines, gauchoHours: gauchoHoursOf(shifts), dayPct: sales > 0 ? lines.hourly / sales : 0, allInPct: sales > 0 ? lines.total / sales : 0, shifts };
  });
  const people: WeekPerson[] = pool.map((p) => {
    const w = weekPay(p.days, p.wage, policy);
    return { name: p.name, position: p.position, training: p.training, hours: w.hours, days: p.days.length, overtime: w.overtime, double: w.double };
  });
  const warnings: string[] = [];
  const capped = POSITIONS.filter((p) => maxShiftFor(s, s.wages[p.id]) < s.maxShiftHours).map((p) => p.label.replace(" table cook", ""));
  if (capped.length) warnings.push(`Shifts capped at ${Math.min(...POSITIONS.map((p) => maxShiftFor(s, s.wages[p.id])))} hours for ${capped.join(", ")} (${stateRule(s.otState).name} daily overtime); longest shift is set to ${s.maxShiftHours}.`);
  for (const dp of days) if (dp.forecast.ignored) warnings.push(`${DAYS[dp.day]} ${dp.date.slice(5)}: an adjustment is on a closed service and is ignored.`);
  const overtimeHours = people.reduce((a, p) => a + p.overtime + p.double, 0);
  if (overtimeHours > 0) warnings.push(`${overtimeHours} overtime hours in the plan.`);
  const plan: WeekPlan = { weekStart, days, people, rule: otRuleOf(s), warnings, overtimeHours };
  byWeek.set(weekStart, plan);
  return plan;
}

export function dayPlan(s: Settings, day: number, date?: string): DayPlan {
  return planWeek(s, date ? mondayOf(date) : BASE_WEEK).days[day];
}

/* ------------------------------------------------- suggested labor hours */

export type HoursBudget = { days: (DayBudget & { lunch: DayBudget; dinner: DayBudget })[]; week: ReturnType<typeof weekBudget>; rate: number; laborPct: number; splh: number; hoursPerGuest: number; productivity: ProductivityTarget; excludeMgmt: boolean; /** Managers are on a fixed weekly salary: hours count hourly staff only; manager pay is fixed labor $ in the all-in %. */ salaried: boolean };

/** The budget targets for the chosen scope: hourly-only (day target) or all-in (all-in target). */
export const budgetTargetsOf = (s: Pick<Settings, "dayTargetPct" | "targetPct" | "splhTarget" | "hoursPerGuestTarget" | "productivityTarget">, excludeMgmt: boolean) => ({
  laborPct: excludeMgmt ? s.dayTargetPct : s.targetPct,
  splh: s.splhTarget,
  hoursPerGuest: s.hoursPerGuestTarget,
  productivity: s.productivityTarget,
});

/**
 * Suggested hours for each day and the week: hours at labor % = sales x target / average rate, hours at
 * SPLH = sales / SPLH target, the lower one suggested, compared with the built schedule. With manager and
 * training left out (the default, like the live day view) it uses the day target, hourly staff's average
 * rate and hourly hours; otherwise the all-in target and everyone.
 */
export function hoursBudget(s: Settings, plans: DayPlan[], excludeMgmtIn = s.budgetExcludeMgmt): HoursBudget {
  // Salaried managers: the budget counts hourly staff only; manager and training pay are fixed labor $ that
  // still count toward the all-in labor % target.
  const salaried = s.managerWeeklySalary !== null && s.managerWeeklySalary !== undefined;
  const excludeMgmt = excludeMgmtIn || salaried;
  const counted = (sh: Shift) => !sh.onCall && !(excludeMgmt && isExcluded(sh));
  const all = plans.flatMap((p) => p.shifts.filter(counted));
  const rate = blendedRate(all.map((sh) => ({ hours: shiftHours(sh), rate: sh.wage })), s.wages.server);
  const t = budgetTargetsOf(s, excludeMgmtIn && !salaried);
  const days = plans.map((p) => {
    const fixedCost = salaried ? p.lines.manager + p.lines.training : 0;
    const fixedHours = salaried && s.hpgScope === "all" ? p.lines.managerHours + p.lines.trainingHours : 0;
    const { am, pm } = serviceParts(s, p.day);
    const sh = p.shifts.filter(counted);
    const salesIn = (lunch: boolean) => p.forecast.salesByHour.reduce((a, g, h) => a + ((h < PM_START) === lunch ? g : 0), 0);
    const guestsIn = (lunch: boolean) => p.forecast.arrivals.reduce((a, g, h) => a + ((h < PM_START) === lunch ? g : 0), 0);
    // Lunch hours = the AM crew's span; dinner = the rest of the day.
    const lunchEnd = am ? am.end : pm ? pm.start : 0;
    const hoursIn = (from: number, to: number) => sh.reduce((a, x) => a + shiftHours(x, from, to), 0);
    const label = `${DAY_SHORT[p.day]}`;
    const scheduled = sh.reduce((a, x) => a + shiftHours(x), 0);
    return {
      ...dayBudget({ label, sales: p.sales, guests: p.guests, rate, scheduled, closed: p.closed, fixedCost, fixedHours }, t),
      lunch: dayBudget({ label: "Lunch", sales: salesIn(true), guests: guestsIn(true), rate, scheduled: hoursIn(0, lunchEnd), closed: !am, fixedCost: fixedCost * (p.sales > 0 ? salesIn(true) / p.sales : 0), fixedHours: fixedHours * (p.guests > 0 ? guestsIn(true) / p.guests : 0) }, t),
      dinner: dayBudget({ label: "Dinner", sales: salesIn(false), guests: guestsIn(false), rate, scheduled: hoursIn(lunchEnd, CLOSE), closed: !pm, fixedCost: fixedCost * (p.sales > 0 ? salesIn(false) / p.sales : 0), fixedHours: fixedHours * (p.guests > 0 ? guestsIn(false) / p.guests : 0) }, t),
    };
  });
  return { days, week: weekBudget(days), rate, laborPct: t.laborPct, splh: t.splh, hoursPerGuest: t.hoursPerGuest, productivity: t.productivity, excludeMgmt: excludeMgmtIn && !salaried, salaried };
}

export type Rollup = { label: string; days: number; guests: number; sales: number; lines: LaborLines; gauchoHours: number };

const addLines = (a: LaborLines, b: LaborLines): LaborLines => ({
  hourly: a.hourly + b.hourly,
  manager: a.manager + b.manager,
  training: a.training + b.training,
  total: a.total + b.total,
  hourlyHours: a.hourlyHours + b.hourlyHours,
  managerHours: a.managerHours + b.managerHours,
  trainingHours: a.trainingHours + b.trainingHours,
  totalHours: a.totalHours + b.totalHours,
});
const zeroLines = (): LaborLines => ({ hourly: 0, manager: 0, training: 0, total: 0, hourlyHours: 0, managerHours: 0, trainingHours: 0, totalHours: 0 });

/**
 * A week (Mon-Sun) of scheduled labor. Manager and training are ALWAYS included here, as their own
 * lines, whatever the day-view toggle says. `override` swaps in one day's actual figures.
 */
export function weekBreakdown(s: Settings, override?: { day: number; sales: number; guests: number; lines: LaborLines; gauchoHours?: number }, weekStart?: string): { days: Rollup[]; total: Rollup } {
  const plan = planWeek(s, weekStart);
  const days: Rollup[] = DAYS.map((label, d) => {
    if (override && override.day === d) return { label, days: 1, guests: override.guests, sales: override.sales, lines: override.lines, gauchoHours: override.gauchoHours ?? plan.days[d].gauchoHours };
    const p = plan.days[d];
    return { label, days: 1, guests: p.guests, sales: p.sales, lines: p.lines, gauchoHours: p.gauchoHours };
  });
  const total = days.reduce<Rollup>((t, r) => ({ label: "Week", days: t.days + 1, guests: t.guests + r.guests, sales: t.sales + r.sales, lines: addLines(t.lines, r.lines), gauchoHours: t.gauchoHours + r.gauchoHours }), { label: "Week", days: 0, guests: 0, sales: 0, lines: zeroLines(), gauchoHours: 0 });
  return { days, total };
}

/** Monday = 0 for a YYYY-MM-DD date. */
export const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};
export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** A calendar month by week (weeks start Monday; the first and last may be partial), always all-in plus separate lines. */
export function monthBreakdown(s: Settings, month: string): { weeks: Rollup[]; total: Rollup } {
  const n = daysInMonth(month);
  const weeks: Rollup[] = [];
  let cur: Rollup | null = null;
  for (let day = 1; day <= n; day++) {
    const iso = `${month}-${String(day).padStart(2, "0")}`;
    const wd = weekdayOf(iso);
    if (!cur || wd === 0) {
      cur = { label: "", days: 0, guests: 0, sales: 0, lines: zeroLines(), gauchoHours: 0 };
      weeks.push(cur);
    }
    const p = dayPlan(s, wd, iso);
    cur.days += 1;
    cur.guests += p.guests;
    cur.sales += p.sales;
    cur.lines = addLines(cur.lines, p.lines);
    cur.gauchoHours += p.gauchoHours;
    cur.label = cur.label ? `${cur.label.split("–")[0]}–${day}` : `${day}`;
  }
  const mon = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  for (const w of weeks) w.label = `${mon} ${w.label}`;
  const total = weeks.reduce<Rollup>((t, r) => ({ label: "Month", days: t.days + r.days, guests: t.guests + r.guests, sales: t.sales + r.sales, lines: addLines(t.lines, r.lines), gauchoHours: t.gauchoHours + r.gauchoHours }), { label: "Month", days: 0, guests: 0, sales: 0, lines: zeroLines(), gauchoHours: 0 });
  return { weeks, total };
}

/* ------------------------------------------------------ settings guard */

export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<Settings>;
  const num = (x: unknown, fb: number, lo = 0, hi = 1e6) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fb);
  const tog = (x: unknown, fb: DayToggle): DayToggle => (x && typeof x === "object" ? { weekday: (x as DayToggle).weekday === true, weekend: (x as DayToggle).weekend === true } : fb);
  return {
    rodizioPrice: num(r.rodizioPrice, d.rodizioPrice),
    lunchPricing: typeof r.lunchPricing === "boolean" ? r.lunchPricing : d.lunchPricing,
    lunchPrice: num(r.lunchPrice, d.lunchPrice),
    addOnEnabled: typeof r.addOnEnabled === "boolean" ? r.addOnEnabled : d.addOnEnabled,
    addOnPerGuest: num(r.addOnPerGuest, d.addOnPerGuest),
    guestsByDay: DAYS.map((_, i) => clampInt(num(r.guestsByDay?.[i], d.guestsByDay[i]), 0, 5000)),
    hourShare: HOUR_LABELS.map((_, i) => (i < SETUP_HOURS ? 0 : num(r.hourShare?.[i], d.hourShare[i], 0, 1))),
    dwellMinutes: clampInt(num(r.dwellMinutes, d.dwellMinutes), 30, 240),
    guestsPerBlock: clampInt(num(r.guestsPerBlock, d.guestsPerBlock), 1, 1000),
    gauchosPerBlock: clampInt(num(r.gauchosPerBlock, d.gauchosPerBlock), 1, 50),
    serversPerBlock: clampInt(num(r.serversPerBlock, d.serversPerBlock), 1, 50),
    stepGuests: r.stepGuests === 50 ? 50 : 25,
    minGauchos: clampInt(num(r.minGauchos, d.minGauchos), 0, 20),
    minServers: clampInt(num(r.minServers, d.minServers), 0, 20),
    weekendExtraGauchos: clampInt(num(r.weekendExtraGauchos, d.weekendExtraGauchos), 0, 20),
    weekendExtraServers: clampInt(num(r.weekendExtraServers, d.weekendExtraServers), 0, 20),
    saladAm: clampInt(num(r.saladAm, d.saladAm), 0, 5),
    saladPm: clampInt(num(r.saladPm, d.saladPm), 0, 5),
    dishwashers: clampInt(num(r.dishwashers, d.dishwashers), 0, 5),
    host: tog(r.host, d.host),
    busser: tog(r.busser, d.busser),
    trainee: tog(r.trainee, d.trainee),
    wages: Object.fromEntries(POSITIONS.map((p) => [p.id, num(r.wages?.[p.id], d.wages[p.id], 0, 500)])) as Record<PositionId, number>,
    traineeWage: num(r.traineeWage, d.traineeWage, 0, 500),
    targetPct: num(r.targetPct, d.targetPct, 0.01, 1),
    dayTargetPct: num(r.dayTargetPct, d.dayTargetPct, 0.01, 1),
    maxShiftHours: clampInt(num(r.maxShiftHours, d.maxShiftHours), 4, 12),
    minShiftHours: clampInt(num(r.minShiftHours, d.minShiftHours), 1, 8),
    otAfterHours: clampInt(num(r.otAfterHours, d.otAfterHours), 4, 12),
    meatCostPerGuest: num(r.meatCostPerGuest, d.meatCostPerGuest, 0, 200),
    primeTargetPct: num(r.primeTargetPct, d.primeTargetPct, 0.05, 1),
    paceMin: clampInt(num(r.paceMin, d.paceMin), 1, 60),
    paceMax: clampInt(num(r.paceMax, d.paceMax), 2, 80),
    service: sanitizeService(r.service),
    otState: stateRule(typeof r.otState === "string" ? r.otState : "").code,
    stateMinWage: typeof r.stateMinWage === "number" && Number.isFinite(r.stateMinWage) && r.stateMinWage > 0 ? Math.min(100, r.stateMinWage) : null,
    splhTarget: num(r.splhTarget, d.splhTarget, 5, 2000),
    budgetExcludeMgmt: typeof r.budgetExcludeMgmt === "boolean" ? r.budgetExcludeMgmt : d.budgetExcludeMgmt,
    hoursPerGuestTarget: num(r.hoursPerGuestTarget, d.hoursPerGuestTarget, 0.05, 10),
    productivityTarget: r.productivityTarget === "hpg" || r.productivityTarget === "both" ? r.productivityTarget : "splh",
    coverMix: sanitizeMix(r.coverMix),
    coverPrices: {
      child: num(r.coverPrices?.child, d.coverPrices.child, 0, 500),
      lightPicanha: num(r.coverPrices?.lightPicanha, d.coverPrices.lightPicanha, 0, 500),
      lightLamb: num(r.coverPrices?.lightLamb, d.coverPrices.lightLamb, 0, 500),
    },
    guestsForOpenHours: typeof r.guestsForOpenHours === "boolean" ? r.guestsForOpenHours : d.guestsForOpenHours,
    guestOverrides: sanitizeOverrides(r.guestOverrides).slice(-400),
    requiredShifts: sanitizeRequired(r.requiredShifts),
    kidsRodizioByDay: DAYS.map((_, i) => clampInt(num(r.kidsRodizioByDay?.[i], 0), 0, 5000)),
    compKidsByDay: DAYS.map((_, i) => clampInt(num(r.compKidsByDay?.[i], 0), 0, 5000)),
    kidsCheck: num(r.kidsCheck, d.kidsCheck, 0, 500),
    avgCheckOverride: typeof r.avgCheckOverride === "number" && Number.isFinite(r.avgCheckOverride) ? Math.max(0, Math.min(1000, r.avgCheckOverride)) : null,
    lunchGuestsByDay: DAYS.map((_, i) => {
      const v = Array.isArray(r.lunchGuestsByDay) ? r.lunchGuestsByDay[i] : null;
      return typeof v === "number" && Number.isFinite(v) ? clampInt(v, 0, 5000) : null;
    }),
    lunchRodizioByDay: DAYS.map((_, i) => {
      const v = Array.isArray(r.lunchRodizioByDay) ? r.lunchRodizioByDay[i] : null;
      return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(500, v)) : null;
    }),
    managerWeeklySalary: typeof r.managerWeeklySalary === "number" && Number.isFinite(r.managerWeeklySalary) ? Math.max(0, Math.min(100000, r.managerWeeklySalary)) : null,
    hpgScope: r.hpgScope === "all" ? "all" : "hourly",
    requiredCoverage: r.requiredCoverage === true,
    floorSetup: r.floorSetup !== false,
    managerStart: DAYS.map((_, i) => {
      const v = Array.isArray(r.managerStart) ? r.managerStart[i] : null;
      return typeof v === "number" && Number.isFinite(v) ? Math.max(GRID_MIN, Math.min(CLOSE - SERVICE_STEP, snapService(v))) : null;
    }),
  };
}

/** Earliest grid hour a shift can start: 6am (-4 on the 10am grid). */
function sanitizeRequired(raw: unknown): RequiredShift[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(POSITIONS.map((p) => p.id));
  const out: RequiredShift[] = [];
  raw.slice(0, 60).forEach((x, i) => {
    if (!x || typeof x !== "object") return;
    const r = x as Partial<RequiredShift>;
    if (!ids.has(r.position as PositionId)) return;
    const start = snapService(Number(r.start));
    const end = snapService(Number(r.end));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    const days = DAYS.map((_, d) => (Array.isArray(r.days) ? r.days[d] === true : false));
    out.push({
      id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : `req${i + 1}`,
      position: r.position as PositionId,
      days,
      start: Math.max(GRID_MIN, start),
      end: Math.min(CLOSE + 8, end),
      ...(r.openingServer === true ? { openingServer: true } : {}),
      ...(r.fixedKitchen === true ? { fixedKitchen: true } : {}),
      ...(typeof r.label === "string" && r.label ? { label: r.label.slice(0, 60) } : {}),
    });
  });
  return out;
}
