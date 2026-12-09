/** "Program schedule vs your schedule: savings" for an imported schedule. */
import { useMemo } from "react";
import * as C from "./lib/churrasco";
import { compareProgram } from "./lib/program-schedule";
import { scheduleToCsv, type ImportedShift } from "./lib/schedule-import";
import { btn, card, hoursLabel, money, pct } from "./ui";

const money0 = (n: number) => (n < 0 ? "-" : "") + money(Math.abs(n)).replace(/\.\d\d$/, "");
const p1 = (n: number) => `${(n * 100).toFixed(1)}%`;
const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const th = "py-1 pr-2 text-right font-medium";

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const Card = ({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: "good" | "bad" }) => (
  <div className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-800/60">
    <div className="text-xs text-zinc-500">{label}</div>
    <div className={`text-xl font-semibold tabular-nums ${tone === "good" ? "text-emerald-700 dark:text-emerald-400" : tone === "bad" ? "text-red-700 dark:text-red-400" : ""}`}>{value}</div>
    {detail ? <div className="text-xs text-zinc-500">{detail}</div> : null}
  </div>
);

export function ProgramSavings({ settings: S, shifts }: { settings: C.Settings; shifts: ImportedShift[] }) {
  const c = useMemo(() => compareProgram(S, shifts), [S, shifts]);
  const sv = c.savings;
  const good = sv.labor >= 0;
  const csv = () => {
    const rows = [["Day", "Date", "Lunch guests", "Dinner guests", "Guests", "Lunch sales", "Dinner sales", "Sales", "Your hourly hrs", "Program hourly hrs", "Your labor $", "Program labor $", "Savings hrs", "Savings $", "Your all-in %", "Program all-in %", "Your hourly-only %", "Program hourly-only %"]];
    for (const d of c.days) rows.push([C.DAYS[d.day], d.date, d.guestsLunch, d.guestsDinner, d.guests, d.salesLunch, d.salesDinner, d.sales, d.yours.hours, d.program.hours, d.yours.labor, d.program.labor, d.savingsHours, d.savingsLabor, (d.yours.allInPct * 100).toFixed(1), (d.program.allInPct * 100).toFixed(1), (d.yours.hourlyOnlyPct * 100).toFixed(1), (d.program.hourlyOnlyPct * 100).toFixed(1)].map(String));
    rows.push(["Week", "", String(c.days.reduce((a, d) => a + d.guestsLunch, 0)), String(c.days.reduce((a, d) => a + d.guestsDinner, 0)), String(c.guests), String(c.days.reduce((a, d) => a + d.salesLunch, 0).toFixed(2)), String(c.days.reduce((a, d) => a + d.salesDinner, 0).toFixed(2)), String(c.sales), String(c.yours.staffHours), String(c.program.staffHours), String(c.yours.staffLabor), String(c.program.staffLabor), String(sv.hours), String(sv.labor), (c.yours.allInPct * 100).toFixed(1), (c.program.allInPct * 100).toFixed(1), (c.yours.hourlyOnlyPct * 100).toFixed(1), (c.program.hourlyOnlyPct * 100).toFixed(1)]);
    download("program-vs-your-schedule.csv", rows.map((r) => r.map((x) => (/[",]/.test(x) ? `"${x}"` : x)).join(",")).join("\n") + "\n");
  };
  const wkL = c.days.reduce((a, d) => a + d.guestsLunch, 0), wkD = c.days.reduce((a, d) => a + d.guestsDinner, 0);
  const sL = c.days.reduce((a, d) => a + d.salesLunch, 0), sD = c.days.reduce((a, d) => a + d.salesDinner, 0);
  return (
    <section id="program-savings" className={`${card} scroll-mt-4`} aria-labelledby="ps-h">
      <h2 id="ps-h" className="text-lg font-semibold">Program schedule vs your schedule &mdash; savings</h2>
      <p className={hint}>
        The program builds the leanest week that still covers service and gets to your <strong>{pct(c.target)} all-in labor target</strong>: your hours of service, required shifts, a server at every service open, the lunch/dinner split and the 5&ndash;7pm dinner peak, with managers{c.salaried ? " salaried" : ""} at {money0(c.managerLabor)} a week in both schedules (their hours aren&rsquo;t cut). Hours come out of the hourly staff.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card label="All-in labor %" value={`${p1(c.yours.allInPct)} \u2192 ${p1(c.program.allInPct)}`} detail={`yours \u2192 program (target ${pct(c.target)}), on ${money0(c.sales)} sales`} tone={c.program.allInPct <= c.target + 1e-9 ? "good" : "bad"} />
        <Card label="Hourly labor $ / week" value={`${money0(c.yours.staffLabor)} \u2192 ${money0(c.program.staffLabor)}`} detail={`${hoursLabel(c.yours.staffHours)} \u2192 ${hoursLabel(c.program.staffHours)} (hourly staff incl. trainees)`} />
        <Card label="Savings per week" value={money0(sv.labor)} detail={`${sv.hours >= 0 ? "" : "+"}${hoursLabel(Math.abs(sv.hours))} ${sv.hours >= 0 ? "fewer" : "more"} hourly hours`} tone={good ? "good" : "bad"} />
        <Card label={"Savings per year (\u00d752)"} value={money0(sv.annual)} detail={`${sv.pctPoints >= 0 ? "" : "-"}${Math.abs(sv.pctPoints).toFixed(2)} pts of labor %`} tone={good ? "good" : "bad"} />
      </div>
      <p className="mt-2 text-sm">
        <strong>Program schedule:</strong> {c.chosen.label}{c.chosenIndex > 0 ? ` (and the relaxations above it)` : ""}{c.addBacks.length ? `, then ${c.addBacks.join(", ")}` : ""}.{" "}
        {c.meetsTarget ? `That lands at ${p1(c.program.allInPct)} all-in, at or under the ${pct(c.target)} target.` : `Even the leanest rung is ${p1(c.program.allInPct)}: that is the closest feasible.`}
      </p>

      <h3 className="mt-4 text-sm font-semibold">Day by day</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[60rem] text-sm" aria-label="Program vs your schedule by day">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className={th}>Guests L / D</th>
              <th className={th}>Sales L / D</th>
              <th className={th}>Sales</th>
              <th className={th}>Your hourly hrs</th>
              <th className={th}>Program hourly hrs</th>
              <th className={th}>Your labor $</th>
              <th className={th}>Program labor $</th>
              <th className={th}>Savings $</th>
              <th className={th}>All-in % yours / program</th>
              <th className="py-1 text-right font-medium">Hourly-only % yours / program</th>
            </tr>
          </thead>
          <tbody>
            {c.days.map((d) => (
              <tr key={d.date} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5 pr-2 font-medium">{C.DAYS[d.day].slice(0, 3)}<div className="text-[11px] font-normal text-zinc-500">{d.service}</div></td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.guestsLunch || "\u2014"} / {d.guestsDinner || "\u2014"}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.guestsLunch ? money0(d.salesLunch) : "\u2014"} / {d.guestsDinner ? money0(d.salesDinner) : "\u2014"}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(d.sales)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.yours.hours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.program.hours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(d.yours.labor)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(d.program.labor)}</td>
                <td className={`py-1.5 pr-2 text-right font-medium tabular-nums ${d.savingsLabor >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{money0(d.savingsLabor)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{p1(d.yours.allInPct)} / {p1(d.program.allInPct)}</td>
                <td className="py-1.5 text-right tabular-nums">{p1(d.yours.hourlyOnlyPct)} / {p1(d.program.hourlyOnlyPct)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-zinc-200 font-semibold dark:border-zinc-700">
              <td className="py-1.5 pr-2">Week</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{wkL} / {wkD}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{money0(sL)} / {money0(sD)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{money0(c.sales)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{c.yours.staffHours}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{c.program.staffHours}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{money0(c.yours.staffLabor)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{money0(c.program.staffLabor)}</td>
              <td className={`py-1.5 pr-2 text-right tabular-nums ${good ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{money0(sv.labor)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{p1(c.yours.allInPct)} / {p1(c.program.allInPct)}</td>
              <td className="py-1.5 text-right tabular-nums">{p1(c.yours.hourlyOnlyPct)} / {p1(c.program.hourlyOnlyPct)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-zinc-500">Hourly hours and labor $ are hourly staff including trainees; the week&rsquo;s {money0(c.managerLabor)} manager pay is added to both for the all-in %. Savings $ negative = the program adds hours that day. L = lunch, D = dinner.</p>

      <h3 className="mt-5 text-sm font-semibold">Where the hours moved</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" aria-label="Where hours were shaved">
        {c.changes.map((x) => <li key={x}>{x}</li>)}
      </ul>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm" aria-label="Hours by position, yours vs program">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Position</th>
              <th className={th}>Your hrs</th>
              <th className={th}>Program hrs</th>
              <th className={th}>Change hrs</th>
              <th className={th}>Your $</th>
              <th className={th}>Program $</th>
              <th className={th}>Change $</th>
              <th className="py-1 text-right font-medium">Change by day (Mon&hellip;Sun, hrs)</th>
            </tr>
          </thead>
          <tbody>
            {c.positions.map((p) => (
              <tr key={p.key} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5 pr-2 font-medium">{p.label}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{p.yoursHours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{p.programHours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{p.deltaHours > 0 ? "+" : ""}{p.deltaHours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(p.yoursLabor)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(p.programLabor)}</td>
                <td className={`py-1.5 pr-2 text-right tabular-nums ${p.deltaLabor <= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{p.deltaLabor > 0 ? "+" : ""}{money0(p.deltaLabor)}</td>
                <td className="py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400">{p.byDay.map((v) => (v > 0 ? `+${v}` : `${v}`)).join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mt-5 text-sm font-semibold">Coverage at the busiest hour</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm" aria-label="Coverage at the busiest hour">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className={th}>Busiest hour</th>
              <th className={th}>Guests in room</th>
              <th className={th}>Gauchos yours / program / rule</th>
              <th className="py-1 text-right font-medium">Servers yours / program / rule</th>
            </tr>
          </thead>
          <tbody>
            {c.days.map((d) => (
              <tr key={d.date} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5 pr-2 font-medium">{C.DAYS[d.day].slice(0, 3)}</td>
                <td className="py-1.5 pr-2 text-right">{d.peak.hour}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.peak.guests}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.peak.yoursGauchos} / {d.peak.programGauchos} / {d.peak.rulesGauchos}</td>
                <td className="py-1.5 text-right tabular-nums">{d.peak.yoursServers} / {d.peak.programServers} / {d.peak.rulesServers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-zinc-500">&ldquo;Rule&rdquo; = what the tracker&rsquo;s staffing rules as written ask for at that hour (2 gauchos + 2 servers per 50 guests in the room, at least 2, plus weekend extras).</p>

      <h3 className="mt-5 text-sm font-semibold">What each step costs (the ladder)</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm" aria-label="Staffing ladder">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Step (each includes the ones above)</th>
              <th className={th}>Hourly hrs</th>
              <th className={th}>Hourly $</th>
              <th className={th}>All-in %</th>
              <th className={th}>Savings / week</th>
              <th className="py-1 text-right font-medium">Per year</th>
            </tr>
          </thead>
          <tbody>
            {c.ladder.map((l) => (
              <tr key={l.id} className={`border-t border-zinc-100 dark:border-zinc-800 ${l.chosen ? "bg-emerald-50 dark:bg-emerald-950/30" : ""}`}>
                <td className="py-1.5 pr-2"><span className="font-medium">{l.label}</span>{l.chosen ? <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">first step that meets the target</span> : null}<div className="text-[11px] text-zinc-500">{l.detail}</div></td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{l.hourlyHours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(l.hourlyLabor)}</td>
                <td className={`py-1.5 pr-2 text-right tabular-nums ${l.meets ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{p1(l.allInPct)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(l.savingsLabor)}</td>
                <td className="py-1.5 text-right tabular-nums">{money0(l.savingsAnnual)}</td>
              </tr>
            ))}
            {c.addBacks.length ? (
              <tr className="border-t-2 border-emerald-300 bg-emerald-50 font-medium dark:border-emerald-800 dark:bg-emerald-950/30">
                <td className="py-1.5 pr-2">Program schedule: the highlighted step, then {c.addBacks.join(", ")}<div className="text-[11px] font-normal text-zinc-500">Coverage added back while the week stays at or under {pct(c.target)} all-in.</div></td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{c.program.staffHours}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(c.program.staffLabor)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{p1(c.program.allInPct)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{money0(c.savings.labor)}</td>
                <td className="py-1.5 text-right tabular-nums">{money0(c.savings.annual)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <h3 className="mt-5 text-sm font-semibold">What drives the floor</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" aria-label="What drives the floor">
        {c.drivers.map((x) => <li key={x}>{x}</li>)}
      </ul>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-zinc-500">
        {c.notes.map((x) => <li key={x}>{x}</li>)}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btn} onClick={() => download("program-schedule.csv", scheduleToCsv(c.shifts))}>Download program schedule</button>
        <button className={btn} onClick={csv}>Download comparison CSV</button>
      </div>
    </section>
  );
}
