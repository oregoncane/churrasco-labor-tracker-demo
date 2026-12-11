/**
 * Weekend gaucho/server shift recommendations by guest flow (Fri, Sat, Sun).
 *
 * Recommended shifts follow the hourly guest curve (lunch windows, dinner peaking 5-7pm and tapering to close):
 *  - the required prep gaucho 9am-3pm;
 *  - one server at the lunch open, through lunch close;
 *  - at dinner one gaucho and one server from the dinner open to close, plus a second gaucho and a second server
 *    from 5pm (start of the peak) to close, so the 2 gauchos + 2 servers per ~50 guests ratio is met from 5pm on.
 * Compared with the gaucho and server shifts on your imported schedule: side by side, hours and $ per change, and a
 * half-hour table of guests seated vs gauchos and servers on the floor. Pure.
 */
import * as C from "./churrasco";
import type { ImportedShift } from "./schedule-import";

export type FloorPos = "gaucho" | "server";
export type FlowShift = { position: FloorPos; person: string; start: number; end: number; rate: number; note?: string };
export type ShiftChange = { position: FloorPos; label: string; yours: FlowShift | null; recommended: FlowShift | null; deltaHours: number; deltaLabor: number; note: string };
export type CoverageStatus = "ok" | "over" | "under" | "closed" | "after-close";
export type HalfHour = {
  start: number;
  label: string;
  open: boolean;
  arrivals: number;
  seated: number;
  need: number;
  yours: Record<FloorPos, number>;
  recommended: Record<FloorPos, number>;
  yoursStatus: Record<FloorPos, CoverageStatus>;
  recommendedStatus: Record<FloorPos, CoverageStatus>;
};
export type FlowDay = {
  day: number;
  date: string;
  changes: ShiftChange[];
  halves: HalfHour[];
  yoursHours: number;
  recommendedHours: number;
  yoursLabor: number;
  recommendedLabor: number;
  savedHours: number;
  savedLabor: number;
};
export type WeekendFlow = { days: FlowDay[]; savedHours: number; savedLabor: number; rate: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const GRID_ORIGIN_MIN = 10 * 60;

/** Minutes after midnight for a grid hour (0 = 10am). */
const gridToMin = (g: number) => Math.round(GRID_ORIGIN_MIN + g * 60);
export function clockLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""}${h >= 12 ? "pm" : "am"}`;
}

/** Guests seated in each half hour: half-hour arrivals (each open hour's arrivals split over its open half hours) with the dwell time. */
export function halfHourFlow(S: C.Settings, day: number): { start: number; open: boolean; arrivals: number; seated: number }[] {
  const f = C.dayForecast(S, day);
  const sv = C.serviceOf(S, day);
  const openAt = (m: number) => {
    const g = (m - GRID_ORIGIN_MIN) / 60;
    return [sv.lunch, sv.dinner].some((w) => w && g >= w[0] - 1e-9 && g + 0.5 <= w[1] + 1e-9);
  };
  const halves: { start: number; open: boolean; arrivals: number; seated: number }[] = [];
  for (let m = 9 * 60; m < 22 * 60; m += 30) halves.push({ start: m, open: openAt(m), arrivals: 0, seated: 0 });
  f.arrivals.forEach((a, h) => {
    const inHour = halves.filter((x) => Math.floor((x.start - GRID_ORIGIN_MIN) / 60) === h && x.open);
    for (const x of inHour) x.arrivals = a / inHour.length;
  });
  const dwellHalves = Math.max(1, Math.round(S.dwellMinutes / 30));
  halves.forEach((x, i) => {
    let s = 0;
    for (let k = 0; k < dwellHalves; k++) if (i - k >= 0) s += halves[i - k].arrivals;
    x.seated = s;
  });
  return halves;
}

/** The written ratio: 2 gauchos + 2 servers per 50 guests, 25-guest steps, at least 2. */
const ratioNeed = (S: C.Settings, seated: number) => C.floorStaff(seated, 2, S.guestsPerBlock, S.stepGuests, 2);

function recommendedShifts(S: C.Settings, day: number, rate: number): FlowShift[] {
  const sv = C.serviceOf(S, day);
  const out: FlowShift[] = [];
  const prep = (S.requiredShifts ?? []).find((r) => r.position === "gaucho" && !r.openingServer && r.days[day]);
  if (prep) out.push({ position: "gaucho", person: "Gaucho", start: gridToMin(prep.start), end: gridToMin(prep.end), rate, note: "Required prep gaucho" });
  if (sv.lunch) out.push({ position: "server", person: "Server", start: gridToMin(sv.lunch[0]), end: gridToMin(sv.lunch[1]), rate, note: "Server at the lunch open" });
  if (sv.dinner) {
    const open = gridToMin(sv.dinner[0]);
    const close = gridToMin(sv.dinner[1]);
    const peak = 17 * 60;
    for (const position of ["gaucho", "server"] as FloorPos[]) {
      out.push({ position, person: position === "gaucho" ? "Gaucho" : "Server", start: open, end: close, rate, note: "On at the dinner open, to close" });
      out.push({ position, person: position === "gaucho" ? "Gaucho" : "Server", start: Math.max(peak, open), end: close, rate, note: "Second on for the 5-7pm peak, stays to close" });
    }
  }
  return out;
}

const hoursOf = (s: { start: number; end: number }) => (s.end - s.start) / 60;

export function weekendFlow(S: C.Settings, imported: ImportedShift[], weekStart: string): WeekendFlow {
  const rate = S.wages.gaucho;
  const days: FlowDay[] = [];
  for (const day of [4, 5, 6]) {
    const date = new Date(Date.parse(`${weekStart}T00:00:00Z`) + day * 86_400_000).toISOString().slice(0, 10);
    const yours: FlowShift[] = imported
      .filter((s) => s.date === date && !s.mgmt && !s.training && (s.position === "gaucho" || s.position === "server"))
      .map((s) => ({ position: s.position as FloorPos, person: s.person, start: s.start, end: s.end, rate: s.wage ?? (s.position === "gaucho" ? S.wages.gaucho : S.wages.server) }));
    const rec = recommendedShifts(S, day, rate);
    const changes: ShiftChange[] = [];
    // Pair by service: the 9-3 prep gaucho and the lunch server with your shifts that start before 3pm; dinner shifts
    // with your dinner shifts, earliest first.
    const lunchSide = (x: FlowShift) => x.start < 15 * 60;
    for (const position of ["gaucho", "server"] as FloorPos[]) {
      for (const lunch of [true, false]) {
        const y = yours.filter((s) => s.position === position && lunchSide(s) === lunch).sort((a, b) => a.start - b.start || b.end - a.end);
        const r = rec.filter((s) => s.position === position && lunchSide(s) === lunch).sort((a, b) => a.start - b.start || a.end - b.end);
        const n = Math.max(y.length, r.length);
        const offset = lunch ? 0 : yours.filter((s) => s.position === position && lunchSide(s)).length || rec.filter((s) => s.position === position && lunchSide(s)).length;
        for (let i = 0; i < n; i++) {
          const ys = y[i] ?? null;
          const rs = r[i] ?? null;
          const yh = ys ? hoursOf(ys) : 0;
          const rh = rs ? hoursOf(rs) : 0;
          const yl = ys ? yh * ys.rate : 0;
          const rl = rs ? rh * rs.rate : 0;
          let note = rs?.note ?? "";
          if (ys && rs) note = ys.start === rs.start && ys.end === rs.end ? "No change" : note || "Retimed to the guest flow";
          else if (ys && !rs) note = "Cut: extra body at the peak or after close";
          else if (!ys && rs) note = `Added: ${rs.note ? rs.note[0].toLowerCase() + rs.note.slice(1) : ""}`;
          changes.push({ position, label: `${position === "gaucho" ? "Gaucho" : "Server"} ${offset + i + 1}`, yours: ys, recommended: rs, deltaHours: r2(rh - yh), deltaLabor: r2(rl - yl), note });
        }
      }
    }
    const flow = halfHourFlow(S, day);
    const onFloor = (list: FlowShift[], pos: FloorPos, m: number) => list.filter((s) => s.position === pos && s.start <= m && s.end > m).length;
    const halves: HalfHour[] = flow
      .filter((x) => x.start >= 11 * 60)
      .map((x) => {
        const need = x.open ? ratioNeed(S, x.seated) : 0;
        const status = (n: number): CoverageStatus => (!x.open ? (n === 0 ? "closed" : "after-close") : n < need ? "under" : n > need ? "over" : "ok");
        const yc = { gaucho: onFloor(yours, "gaucho", x.start), server: onFloor(yours, "server", x.start) };
        const rc = { gaucho: onFloor(rec, "gaucho", x.start), server: onFloor(rec, "server", x.start) };
        return {
          start: x.start,
          label: clockLabel(x.start),
          open: x.open,
          arrivals: r2(x.arrivals),
          seated: r2(x.seated),
          need,
          yours: yc,
          recommended: rc,
          yoursStatus: { gaucho: status(yc.gaucho), server: status(yc.server) },
          recommendedStatus: { gaucho: status(rc.gaucho), server: status(rc.server) },
        };
      });
    const yh = yours.reduce((a, s) => a + hoursOf(s), 0);
    const rh = rec.reduce((a, s) => a + hoursOf(s), 0);
    const yl = yours.reduce((a, s) => a + hoursOf(s) * s.rate, 0);
    const rl = rec.reduce((a, s) => a + hoursOf(s) * s.rate, 0);
    days.push({ day, date, changes, halves, yoursHours: r2(yh), recommendedHours: r2(rh), yoursLabor: r2(yl), recommendedLabor: r2(rl), savedHours: r2(yh - rh), savedLabor: r2(yl - rl) });
  }
  return { days, savedHours: r2(days.reduce((a, d) => a + d.savedHours, 0)), savedLabor: r2(days.reduce((a, d) => a + d.savedLabor, 0)), rate };
}
