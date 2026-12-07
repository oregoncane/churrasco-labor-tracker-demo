/** Multi-location comparison: labor per guest and guests per gaucho-hour (sample sister locations). */
import { useMemo, useState } from "react";
import type * as C from "./lib/churrasco";
import { compareLocations, RANK_LABEL, rankLocations, type RankBy } from "./lib/locations";
import { card, DataTable, Metric, pct, Segmented, type Tone } from "./ui";

const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const money2 = (n: number) => "$" + n.toFixed(2);
const count = (n: number) => Math.round(n).toLocaleString("en-US");

export function LocationCompare({ settings: S }: { settings: C.Settings }) {
  const [by, setBy] = useState<RankBy>("prime");
  const rows = useMemo(() => compareLocations(S), [S]);
  const ranked = rankLocations(rows, by);
  const avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0) / Math.max(1, rows.length);
  const avgLabor = avg((r) => r.laborPerGuest);
  const avgGgh = avg((r) => r.guestsPerGauchoHour);
  const avgPrime = avg((r) => r.primePerGuest);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const home = rows.find((r) => r.isHome)!;
  const laborTone = (v: number): Tone | undefined => (v <= avgLabor * 0.97 ? "success" : v >= avgLabor * 1.05 ? "warning" : undefined);
  const gghTone = (v: number): Tone | undefined => (v >= avgGgh * 1.03 ? "success" : v <= avgGgh * 0.95 ? "warning" : undefined);
  const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + money2(Math.abs(n));

  return (
    <section id="locations" className={`${card} scroll-mt-4`} aria-labelledby="loc-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="loc-h" className="text-lg font-semibold">Location comparison</h2>
        <Segmented<RankBy> label="Rank by" options={(Object.keys(RANK_LABEL) as RankBy[]).map((v) => ({ value: v, label: RANK_LABEL[v] }))} value={by} onChange={setBy} />
      </div>
      <p className={hint}>
        One week at each restaurant: all-in labor per guest, guests per gaucho-hour, and prime cost per guest (labor plus meat). Downtown is this demo&rsquo;s own settings. The other three are sample sister locations run through the same staffing model with different guest volume, wages, ratio steps and meat cost, so the table moves when you edit the rules above. A real group would plug in each location&rsquo;s own figures.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Group labor per guest" value={money2(avgLabor)} detail={`Downtown ${money2(home.laborPerGuest)} (${sign(home.laborPerGuest - avgLabor)} vs group)`} />
        <Metric label="Group guests per gaucho-hr" value={avgGgh.toFixed(1)} detail={`Downtown ${home.guestsPerGauchoHour.toFixed(1)}`} />
        <Metric label="Group prime cost per guest" value={money2(avgPrime)} detail={`Downtown ${money2(home.primePerGuest)}`} />
        <Metric label={`Best by ${RANK_LABEL[by].toLowerCase()}`} value={best.name} detail={`${worst.name} is last. ${best.note}`} tone="success" />
      </div>
      <div className="mt-4">
        <DataTable
          columns={["#", "Location", "Guests / wk", "Labor / guest", "vs group", "Guests / gaucho-hr", "Meat / guest", "Prime / guest", "Prime % sales"]}
          align={["start", "start", "end", "end", "end", "end", "end", "end", "end"]}
          minWidth="56rem"
          rows={ranked.map((r, i) => [
            String(i + 1),
            <span key={r.id}>{r.isHome ? <strong>{r.name} (this demo)</strong> : r.name}<span className="block text-xs font-normal text-zinc-500 dark:text-zinc-400">{r.note}</span></span>,
            count(r.weeklyGuests),
            { text: money2(r.laborPerGuest), tone: laborTone(r.laborPerGuest) },
            sign(r.laborPerGuest - avgLabor),
            { text: r.guestsPerGauchoHour.toFixed(1), tone: gghTone(r.guestsPerGauchoHour) },
            money2(r.meatPerGuest),
            <strong key="p">{money2(r.primePerGuest)}</strong>,
            { text: pct(r.primePct), tone: r.primePct > S.primeTargetPct ? ("warning" as Tone) : ("success" as Tone) },
          ])}
        />
      </div>
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
        Green and amber compare each location with the group average (labor per guest 3% under / 5% over, guests per gaucho-hour 3% over / 5% under). Prime % is against the {pct(S.primeTargetPct)} target. Low guests per gaucho-hour usually means a minimum crew on a light day or extra weekend gauchos.
      </p>
    </section>
  );
}
