/**
 * Multi-location comparison of labor per guest and guests per gaucho-hour.
 *
 * Sample data: the first location is this demo's own settings, and the others are sample sister
 * restaurants built by running the SAME staffing model with different guest volume, wages, ratio
 * steps and meat cost. So the comparison responds when you edit the rules, and a real group would
 * swap each variant for its own settings (or its own exported weekly figures).
 */
import * as C from "./churrasco";
import { coverFigures, type CoverFigures } from "./prime";

export type LocationSample = {
  id: string;
  name: string;
  note: string;
  /** Multipliers applied to this demo's settings. */
  guests: number;
  wages: number;
  meat: number;
  /** Direct overrides after the multipliers. */
  override?: Partial<C.Settings>;
};

export const SAMPLE_LOCATIONS: LocationSample[] = [
  { id: "home", name: "Downtown", note: "This demo's settings", guests: 1, wages: 1, meat: 1 },
  { id: "airport", name: "Airport", note: "Smaller room, higher wages, same two-gaucho minimum", guests: 0.78, wages: 1.08, meat: 1.04 },
  { id: "westside", name: "Westside", note: "Busy suburb, staffs in 50-guest blocks", guests: 1.15, wages: 0.97, meat: 0.97, override: { stepGuests: 50 } },
  { id: "lakeside", name: "Lakeside", note: "Quiet weekdays, two extra gauchos on weekends", guests: 0.7, wages: 1, meat: 1.02, override: { weekendExtraGauchos: 2 } },
];

export type LocationRow = CoverFigures & {
  id: string;
  name: string;
  note: string;
  weeklyGuests: number;
  weeklySales: number;
  /** Hourly labor only (no manager or training) per guest. */
  hourlyPerGuest: number;
  /** All-in labor % of sales. */
  laborPct: number;
  isHome: boolean;
};

/** Settings for one sample location. */
export function locationSettings(base: C.Settings, loc: LocationSample): C.Settings {
  return C.sanitizeSettings({
    ...base,
    guestsByDay: base.guestsByDay.map((g) => Math.round(g * loc.guests)),
    wages: Object.fromEntries(Object.entries(base.wages).map(([k, v]) => [k, Math.round(v * loc.wages * 100) / 100])),
    traineeWage: Math.round(base.traineeWage * loc.wages * 100) / 100,
    meatCostPerGuest: Math.round(base.meatCostPerGuest * loc.meat * 100) / 100,
    ...loc.override,
  });
}

/** One week at each location. All-in labor per guest, guests per gaucho-hour, and prime cost per guest. */
export function compareLocations(base: C.Settings, locations: LocationSample[] = SAMPLE_LOCATIONS): LocationRow[] {
  return locations.map((loc) => {
    const S = locationSettings(base, loc);
    const w = C.weekBreakdown(S).total;
    const f = coverFigures({ guests: w.guests, sales: w.sales, labor: w.lines.total, gauchoHours: w.gauchoHours, meatPerGuest: S.meatCostPerGuest });
    return {
      ...f,
      id: loc.id,
      name: loc.name,
      note: loc.note,
      weeklyGuests: w.guests,
      weeklySales: w.sales,
      hourlyPerGuest: w.guests > 0 ? w.lines.hourly / w.guests : 0,
      laborPct: w.sales > 0 ? w.lines.total / w.sales : 0,
      isHome: loc.id === "home",
    };
  });
}

export type RankBy = "prime" | "labor" | "gauchoHour";
export const RANK_LABEL: Record<RankBy, string> = { prime: "Prime cost / guest", labor: "Labor / guest", gauchoHour: "Guests / gaucho-hr" };

/** Best first: lowest prime or labor cost per guest, or most guests per gaucho-hour. */
export function rankLocations(rows: LocationRow[], by: RankBy): LocationRow[] {
  const key = (r: LocationRow) => (by === "prime" ? r.primePerGuest : by === "labor" ? r.laborPerGuest : -r.guestsPerGauchoHour);
  return [...rows].sort((a, b) => key(a) - key(b));
}
