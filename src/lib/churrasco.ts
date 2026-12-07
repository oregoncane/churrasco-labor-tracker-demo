/**
 * Churrascaria labor model: guest forecast -> staffing by position (gauchos, servers, salad/market
 * table, dish, host, busser, manager) -> shifts -> labor cost, with the manager-and-training toggle.
 * Pure: no React, no DOM. Pairs with churrasco-meat-cost-demo (same restaurant, $69.95 rodizio,
 * about 4,000-6,000 guests a month).
 */
import { hourCost, shiftCost, shiftHours, worksAt, type Span } from "./shift-summary";

/* ------------------------------------------------------------------ day */

/** 10am is setup (meat on skewers, salad table, side work); service runs 11am to 10pm. */
export const HOUR_LABELS = ["10am", "11am", "12pm", "1pm", "2pm", "3pm", "4pm", "5pm", "6pm", "7pm", "8pm", "9pm"];
export const CLOSE = HOUR_LABELS.length; // 12 = 10pm
export const CLOSE_LABEL = "10pm";
export const SETUP_HOURS = 1;
/** Index of 4pm: lunch is 11am-3:59pm, dinner from 4pm. Also the AM/PM handoff. */
export const PM_START = 6;
export const hourName = (h: number) => (h >= CLOSE ? CLOSE_LABEL : HOUR_LABELS[h]);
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
  otAfterHours: number;
  /** Meat cost per guest. Sample default matches the Churrasco Meat Cost demo's default mix; type your own from that tracker. */
  meatCostPerGuest: number;
  /** Target prime cost (all-in labor + meat) as a fraction of sales. */
  primeTargetPct: number;
  /** Healthy passador pace: skewers served per gaucho per hour. Below the band the floor is light; above it gauchos are stretched. */
  paceMin: number;
  paceMax: number;
};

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

export const priceAt = (s: Settings, h: number) => (s.lunchPricing && isLunchHour(h) ? s.lunchPrice : s.rodizioPrice);
/** Sales for `guests` in hour h: rodizio (lunch price if on) plus the bar/add-on average. */
export const salesFor = (s: Settings, guests: number, h: number) => guests * (priceAt(s, h) + (s.addOnEnabled ? s.addOnPerGuest : 0));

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

/** Headcount needed each hour, by position, for one day. `guests` = guests in the dining room each hour. */
export function staffingNeed(s: Settings, day: number, guests: number[]): Record<PositionId, number[]> {
  const wk = isWeekend(day);
  const need = Object.fromEntries(POSITIONS.map((p) => [p.id, new Array(CLOSE).fill(0)])) as Record<PositionId, number[]>;
  for (let h = 0; h < CLOSE; h++) {
    const g = guests[h] ?? 0;
    const setup = h < SETUP_HOURS;
    need.gaucho[h] = (setup ? s.minGauchos : gauchosFor(s, g)) + (wk ? s.weekendExtraGauchos : 0);
    need.server[h] = (setup ? s.minServers : serversFor(s, g)) + (wk ? s.weekendExtraServers : 0);
    need.host[h] = !setup && toggleOn(s.host, day) ? 1 : 0;
    need.busser[h] = !setup && toggleOn(s.busser, day) ? 1 : 0;
    need.salad[h] = h < PM_START ? s.saladAm : s.saladPm;
    need.dish[h] = s.dishwashers;
    need.manager[h] = 1; // always a manager on duty
  }
  return need;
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
export function buildDaySchedule(s: Settings, day: number): Shift[] {
  const guests = guestsInHouse(guestsByHour(s.guestsByDay[day] ?? 0, s.hourShare), s.dwellMinutes);
  const need = staffingNeed(s, day, guests);
  const out: Shift[] = [];
  const add = (position: PositionId, span: Span, extra: Partial<Shift> = {}) => {
    const n = out.filter((x) => x.position === position && !x.onCall).length + 1;
    out.push({ id: `${position}${n}${extra.training ? "t" : ""}`, name: `${positionLabel(position).split("/")[0]} ${n}`, position, dept: deptOf(position), wage: s.wages[position], ...span, ...extra });
  };
  // Lunch (AM) and dinner (PM) are built as separate shifts, the way a churrascaria runs its floor.
  for (const p of SPLIT_POSITIONS) {
    const am = shiftsFromNeed(need[p].slice(0, PM_START), Math.min(s.minShiftHours, PM_START), s.maxShiftHours);
    const pm = shiftsFromNeed(need[p].slice(PM_START), Math.min(s.minShiftHours, CLOSE - PM_START), s.maxShiftHours).map((x) => ({ start: x.start + PM_START, end: x.end + PM_START }));
    for (const span of [...am, ...pm]) add(p, span);
  }
  for (let i = 0; i < s.saladAm; i++) add("salad", { start: 0, end: PM_START });
  for (let i = 0; i < s.saladPm; i++) add("salad", { start: PM_START, end: CLOSE });
  add("manager", { start: 0, end: PM_START }, { mgmt: true, name: "Manager (AM)" });
  add("manager", { start: PM_START, end: CLOSE }, { mgmt: true, name: "Manager (PM)" });
  if (toggleOn(s.trainee, day)) {
    out.push({ id: "trainee1", name: "Trainee gaucho", position: "gaucho", dept: "gauchos", wage: s.traineeWage, start: PM_START, end: CLOSE, training: true });
  }
  out.push({ id: "oncall-gaucho", name: "Gaucho (on call)", position: "gaucho", dept: "gauchos", wage: s.wages.gaucho, start: CLOSE, end: CLOSE, onCall: true });
  out.push({ id: "oncall-server", name: "Server (on call)", position: "server", dept: "foh", wage: s.wages.server, start: CLOSE, end: CLOSE, onCall: true });
  return out;
}

/* ------------------------------------------------------- labor rollups */

export const isExcluded = (sh: Pick<Shift, "mgmt" | "training">) => !!(sh.mgmt || sh.training);

/** Paid gaucho hours (trainees are on the training line and don't carry skewers), optionally within [from, to). */
export const gauchoHoursOf = (shifts: (Shift & Span)[], from = 0, to = Infinity) =>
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
export function laborLines(shifts: (Shift & Span)[], otAfter = 8, from = 0, to = Infinity): LaborLines {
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
export function dayLaborView(shifts: (Shift & Span)[], sales: number, excludeMgmtTraining: boolean, otAfter = 8, from = 0, to = Infinity) {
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

export function dayPlan(s: Settings, day: number): DayPlan {
  const g = guestsByHour(s.guestsByDay[day] ?? 0, s.hourShare);
  const sales = g.reduce((a, x, h) => a + salesFor(s, x, h), 0);
  const shifts = buildDaySchedule(s, day);
  const lines = laborLines(shifts, s.otAfterHours);
  return { day, guests: g.reduce((a, b) => a + b, 0), sales, lines, gauchoHours: gauchoHoursOf(shifts), dayPct: sales > 0 ? lines.hourly / sales : 0, allInPct: sales > 0 ? lines.total / sales : 0, shifts };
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
export function weekBreakdown(s: Settings, override?: { day: number; sales: number; guests: number; lines: LaborLines; gauchoHours?: number }): { days: Rollup[]; total: Rollup } {
  const days: Rollup[] = DAYS.map((label, d) => {
    if (override && override.day === d) return { label, days: 1, guests: override.guests, sales: override.sales, lines: override.lines, gauchoHours: override.gauchoHours ?? dayPlan(s, d).gauchoHours };
    const p = dayPlan(s, d);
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
  const plans = DAYS.map((_, d) => dayPlan(s, d));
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
    const p = plans[wd];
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
  };
}
