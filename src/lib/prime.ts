/**
 * Labor tied to covers: guests per gaucho-hour, labor cost per guest, and meat cost per guest side by
 * side as a prime-cost-per-guest figure. Pure: no React, no DOM.
 *
 * Prime cost here is all-in labor + meat. Meat cost per guest comes from the Churrasco Meat Cost demo
 * (an input in this demo; the sample default is that demo's default mix).
 */

export type CoverInput = {
  guests: number;
  sales: number;
  /** Labor $ for the same period (day view or all-in, the caller decides). */
  labor: number;
  /** Paid gaucho hours for the same period (trainees excluded). */
  gauchoHours: number;
  meatPerGuest: number;
};

export type CoverFigures = {
  guests: number;
  salesPerGuest: number;
  laborPerGuest: number;
  guestsPerGauchoHour: number;
  meatPerGuest: number;
  primePerGuest: number;
  /** Prime cost per guest / sales per guest. */
  primePct: number;
};

const div = (a: number, b: number) => (b > 0 ? a / b : 0);

export function coverFigures(i: CoverInput): CoverFigures {
  const laborPerGuest = div(i.labor, i.guests);
  const salesPerGuest = div(i.sales, i.guests);
  const primePerGuest = laborPerGuest + i.meatPerGuest;
  return {
    guests: i.guests,
    salesPerGuest,
    laborPerGuest,
    guestsPerGauchoHour: div(i.guests, i.gauchoHours),
    meatPerGuest: i.meatPerGuest,
    primePerGuest,
    primePct: div(primePerGuest, salesPerGuest),
  };
}
