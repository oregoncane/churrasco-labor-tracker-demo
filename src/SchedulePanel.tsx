/**
 * "Your schedule": import a real weekly schedule (CSV file or paste), then see it against the forecast,
 * the suggested hours and the staffing rules, day by day and for the week.
 */
import { useMemo, useRef, useState } from "react";
import * as C from "./lib/churrasco";
import { analyzeSchedule, type DayAnalysis, type PositionDay } from "./lib/schedule-compare";
import { parseScheduleCsv, SCHEDULE_TEMPLATE_CSV, scheduleToCsv, type ImportedShift } from "./lib/schedule-import";
import { ProgramSavings } from "./ProgramSavings";
import { WeekendFlowPanel } from "./WeekendFlow";
import { ConceptLayersPanel } from "./ConceptLayers";
import { CONCEPT_SCHEDULE_LABELS, conceptScheduleCsv, conceptScheduleVariantOf, withConceptScheduleVariant, type ConceptScheduleVariant } from "./lib/concept";
import { btn, btnPrimary, btnSm, card, field, hoursLabel, money, pct } from "./ui";

export type ImportedSchedule = { shifts: ImportedShift[]; label: string };

const money0 = (n: number) => money(n).replace(/\.\d\d$/, "");
const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const dayDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const tone = {
  over: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  under: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  ok: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  none: "",
};
const Badge = ({ kind, children }: { kind: keyof typeof tone; children: React.ReactNode }) => <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone[kind]}`}>{children}</span>;
const SCHEDULE_VARIANTS: [ConceptScheduleVariant, string][] = [
  ["both", "Both: no training, 3-hr weekend host, weekend kitchen 2 cook shifts"],
  ["edited", "No training, 3-hour weekend host 5-8pm"],
  ["kitchen", "Weekend kitchen 2 cook shifts only"],
  ["original", "Previous: with training, 2-hour Fri/Sat host"],
];
const varBadge = (d: DayAnalysis["budget"]) =>
  d.status === "closed" || d.status === "none" ? "\u2014" : <Badge kind={d.status === "over" ? "over" : d.status === "under" ? "under" : "ok"}>{d.status === "ok" ? "on budget" : `${hoursLabel(Math.abs(d.variance ?? 0))} ${d.status}`}</Badge>;

function Cell({ p }: { p: PositionDay }) {
  if (p.status === "none") return <span className="text-zinc-400">{"\u2014"}</span>;
  const kind = p.status === "ok" ? "ok" : p.status === "under" ? "under" : p.status === "over" ? "over" : "under";
  return (
    <div className="flex flex-col items-end gap-0.5" title={`Scheduled ${p.scheduled} hrs vs ${p.needed} hrs the rules ask for. Short ${p.short} hrs, extra ${p.extra} hrs, outside setup-to-close ${p.outside} hrs. Peak ${p.peakScheduled} on vs ${p.peakNeeded} needed.`}>
      <Badge kind={kind}>{p.scheduled} / {p.needed}</Badge>
      <span className="text-[10px] leading-tight text-zinc-500">{[p.short >= 1 ? `${hoursLabel(p.short)} short` : "", p.extra + p.outside >= 1.5 ? `${hoursLabel(p.extra + p.outside)} extra` : ""].filter(Boolean).join(" \u00b7 ") || "on rule"}</span>
    </div>
  );
}

export function SchedulePanel({ settings: S, schedule, onSchedule, onLoadConcept, onSettings }: { settings: C.Settings; schedule: ImportedSchedule | null; onSchedule: (s: ImportedSchedule | null) => void; onLoadConcept: (variant?: ConceptScheduleVariant) => void; onSettings: (s: C.Settings) => void }) {
  const [paste, setPaste] = useState("");
  const conceptVariant = conceptScheduleVariantOf(schedule?.label);
  const [msg, setMsg] = useState<{ errors: string[]; warnings: string[]; ok?: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const a = useMemo(() => (schedule ? analyzeSchedule(S, schedule.shifts) : null), [S, schedule]);

  const load = (text: string, label: string) => {
    const r = parseScheduleCsv(text);
    if (r.errors.length && !r.shifts.length) return setMsg({ errors: r.errors, warnings: r.warnings });
    onSchedule({ shifts: r.shifts, label });
    setMsg({ errors: r.errors, warnings: r.warnings, ok: `Imported ${r.shifts.length} shifts for ${new Set(r.shifts.map((x) => x.person)).size} people.` });
    setPaste("");
  };

  const exportAnalysis = () => {
    if (!a) return;
    const rows = [["Day", "Date", "Hours of service", "Guests", "Sales", "Scheduled hourly hrs", "Manager hrs", "Training hrs", "Scheduled total hrs (all-in)", "Hrs at labor %", "Hrs at SPLH", "Hrs at labor hrs/guest", "Suggested hrs", "Binds", "Over/under hrs (budget scope)", "Hourly labor $", "All-in labor $", "Labor % (hourly-only)", "All-in labor %", "Labor hrs per guest (all-in)", "SPLH (all-in)", "Rule-plan hrs", "Overtime hrs"]];
    for (const d of [...a.days, a.week]) rows.push([d.day < 0 ? "Week" : C.DAYS[d.day], d.day < 0 ? "" : d.date, d.service, d.guests, d.sales, d.hourlyHours, d.mgmtHours, d.trainingHours, d.totalHours, d.budget.byPct, d.budget.bySplh, d.budget.byHpg ?? "", d.budget.suggested, d.budget.binding, d.budget.variance ?? "", d.hourlyLabor, d.totalLabor, (d.sales > 0 ? (d.hourlyLabor / d.sales) * 100 : 0).toFixed(1), (d.allInPct * 100).toFixed(1), d.guests > 0 ? (d.totalHours / d.guests).toFixed(2) : "", d.totalHours > 0 ? (d.sales / d.totalHours).toFixed(0) : "", d.rulePlanHours, d.overtimeHours].map(String));
    download("schedule-analysis.csv", rows.map((r) => r.map((c) => (/[",]/.test(c) ? `"${c}"` : c)).join(",")).join("\n") + "\n");
  };

  const w = a?.week;
  return (
    <section id="your-schedule" className={`${card} scroll-mt-4`} aria-labelledby="ys-h">
      <h2 id="ys-h" className="text-lg font-semibold">Your schedule vs the tracker</h2>
      <p className={hint}>
        Import a week of real shifts (employee, position, date, start, end, optional wage) and test it against your hours of service, guest forecast and cover mix above. Nothing leaves this browser. Positions are matched by name; Line Cook lands in the kitchen cook slot, trainees are flagged as training, managers as management.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={btnPrimary} onClick={() => onLoadConcept("both")}>Load sample concept</button>
        <button className={btn} onClick={() => file.current?.click()}>Upload CSV</button>
        <input ref={file} type="file" accept=".csv,text/csv,text/plain" aria-label="Upload schedule CSV" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) load(await f.text(), f.name); e.target.value = ""; }} />
        <button className={btn} onClick={() => download("schedule-template.csv", SCHEDULE_TEMPLATE_CSV)}>Download CSV template</button>
        {schedule ? <button className={btn} onClick={() => download("imported-schedule.csv", scheduleToCsv(schedule.shifts))}>Download imported schedule</button> : null}
        {a ? <button className={btn} onClick={exportAnalysis}>Download analysis CSV</button> : null}
        {schedule ? <button className={btnSm} onClick={() => { onSchedule(null); setMsg(null); }}>Clear</button> : null}
      </div>
      {conceptVariant ? (
        <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Concept schedule variant">
          <span className="mr-1 text-xs text-zinc-500">Concept schedule:</span>
          {SCHEDULE_VARIANTS.map(([id, label]) => (
            <button key={id} type="button" className={`${btnSm} ${conceptVariant === id ? "ring-2 ring-emerald-500" : ""}`} onClick={() => { onSchedule({ label: CONCEPT_SCHEDULE_LABELS[id], shifts: parseScheduleCsv(conceptScheduleCsv(id)).shifts }); onSettings(withConceptScheduleVariant(S, id)); }}>{label}</button>
          ))}
        </div>
      ) : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">Paste a schedule instead</summary>
        <textarea aria-label="Paste schedule CSV" className={`${field} mt-2 h-28 font-mono text-xs`} placeholder={SCHEDULE_TEMPLATE_CSV} value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button className={`${btn} mt-2`} disabled={!paste.trim()} onClick={() => load(paste, "pasted schedule")}>Import pasted schedule</button>
      </details>
      {msg ? (
        <div role="status" className="mt-3 space-y-1 text-sm">
          {msg.ok ? <p className="text-emerald-700 dark:text-emerald-400">{msg.ok}</p> : null}
          {msg.errors.map((e) => <p key={e} className="text-red-700 dark:text-red-400">{e}</p>)}
          {msg.warnings.map((e) => <p key={e} className="text-amber-700 dark:text-amber-400">{e}</p>)}
        </div>
      ) : null}

      {a && schedule && w ? (
        <div className="mt-5" id="schedule-analysis">
          <div className="rounded-xl bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/60">
            <strong>{schedule.label}</strong> &middot; week of {dayDate(a.weekStart)} &middot; {schedule.shifts.length} shifts, {a.people.length} people &middot; Overtime rule: {a.rule} &middot; Targets: {pct(a.targets.laborPct)} {a.targets.excludeMgmt ? "hourly-only (excl. manager & training)" : "all-in (incl. manager & training)"} labor{a.targets.salaried ? `, managers salaried at ${money0(S.managerWeeklySalary ?? 0)}/week (fixed)` : ""}{a.targets.productivity !== "splh" ? `, ${a.targets.hoursPerGuest} labor hrs per guest${a.targets.salaried ? (S.hpgScope === "hourly" ? " (hourly staff only)" : " (everyone)") : ""}` : ""}{a.targets.productivity !== "hpg" ? `, $${S.splhTarget} SPLH` : ""} (edit in Suggested labor hours below)
          </div>

          <h3 className="mt-4 text-sm font-semibold">Findings</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" aria-label="Findings">
            {a.findings.map((f) => <li key={f}>{f}</li>)}
          </ul>

          <h3 className="mt-5 text-sm font-semibold">Day by day</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[64rem] text-sm" aria-label="Schedule analysis by day">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Day</th>
                  <th className="py-1 pr-2 text-right font-medium">Guests</th>
                  <th className="py-1 pr-2 text-right font-medium">Sales</th>
                  <th className="py-1 pr-2 text-right font-medium">Scheduled</th>
                  <th className="py-1 pr-2 text-right font-medium">Suggested</th>
                  <th className="py-1 pr-2 font-medium">Binds</th>
                  <th className="py-1 pr-2 text-right font-medium">Over / under</th>
                  <th className="py-1 pr-2 text-right font-medium">Labor $</th>
                  <th className="py-1 pr-2 text-right font-medium">All-in labor %</th>
                  <th className="py-1 pr-2 text-right font-medium">Labor hrs / guest</th>
                  <th className="py-1 pr-2 text-right font-medium">SPLH</th>
                  <th className="py-1 pr-2 text-right font-medium">Rule plan</th>
                  <th className="py-1 text-right font-medium">Overtime</th>
                </tr>
              </thead>
              <tbody>
                {[...a.days, a.week].map((d) => {
                  const wk = d.day < 0;
                  const lp = d.laborPct;
                  return (
                    <tr key={wk ? "week" : d.date} className={`border-t border-zinc-100 dark:border-zinc-800 ${wk ? "border-t-2 font-semibold" : ""}`}>
                      <td className="py-1.5 pr-2">
                        <div className="font-medium">{wk ? "Week" : `${C.DAY_SHORT[d.day]}, ${dayDate(d.date)}`}</div>
                        {!wk ? <div className="text-[11px] font-normal text-zinc-500">{d.service}</div> : null}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{d.closed && !d.hourlyHours ? "\u2014" : d.guests}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{money0(d.sales)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">
                        {hoursLabel(a.targets.excludeMgmt ? d.hourlyHours : d.totalHours)}
                        <div className="text-[11px] font-normal text-zinc-500">{a.targets.excludeMgmt ? <>+{hoursLabel(d.mgmtHours)} mgr{d.trainingHours ? ` +${hoursLabel(d.trainingHours)} trn` : ""}</> : <>incl. {hoursLabel(d.mgmtHours)} mgr{d.trainingHours ? `, ${hoursLabel(d.trainingHours)} trn` : ""}</>}</div>
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{d.budget.binding === "closed" ? "\u2014" : hoursLabel(d.budget.suggested)}
                        {d.budget.binding !== "closed" ? <div className="text-[11px] font-normal text-zinc-500">{hoursLabel(d.budget.byPct)} @ labor %{a.targets.productivity !== "hpg" ? <> &middot; {hoursLabel(d.budget.bySplh)} @ SPLH</> : null}{d.budget.byHpg !== null ? <> &middot; {hoursLabel(d.budget.byHpg)} @ hrs/guest</> : null}</div> : null}
                      </td>
                      <td className="py-1.5 pr-2">{d.budget.binding === "closed" ? "Closed" : d.budget.binding}</td>
                      <td className="py-1.5 pr-2 text-right">{varBadge(d.budget)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{money0(a.targets.excludeMgmt ? d.hourlyLabor : d.totalLabor)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums"><Badge kind={d.allInPct > (a.targets.excludeMgmt ? Infinity : a.targets.laborPct) + 0.005 ? "over" : "ok"}>{pct(d.allInPct)}</Badge><div className="text-[11px] font-normal text-zinc-500">hourly-only {pct(d.sales > 0 ? d.hourlyLabor / d.sales : 0)}</div></td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{(() => { const h = a.targets.excludeMgmt ? d.hourlyHours : d.totalHours; const v = d.guests > 0 ? h / d.guests : 0; return a.targets.productivity !== "splh" && a.targets.hoursPerGuest > 0 ? <Badge kind={v > a.targets.hoursPerGuest + 0.005 ? "over" : "ok"}>{v.toFixed(2)}</Badge> : v.toFixed(2); })()}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums"><span className={d.splh < a.targets.splh ? "text-red-700 dark:text-red-400" : ""}>{money0(d.splh)}</span></td>
                      <td className="py-1.5 pr-2 text-right tabular-nums text-zinc-600 dark:text-zinc-400">{hoursLabel(d.rulePlanHours)}</td>
                      <td className="py-1.5 text-right">{d.overtimeHours > 0 ? <Badge kind="over">{hoursLabel(d.overtimeHours)}</Badge> : <span className="text-zinc-400">none</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Scheduled = {a.targets.excludeMgmt ? "hourly staff only (manager and training shown under it), like the live day view" : "everyone, all-in (manager and training included)"}. Suggested = the lowest of hours at the {a.targets.excludeMgmt ? "hourly-only" : "all-in"} labor % target{a.targets.productivity !== "hpg" ? ", hours at SPLH" : ""}{a.targets.productivity !== "splh" ? ` and guests \u00d7 ${a.targets.hoursPerGuest} labor hrs per guest` : ""}. Required (fixed) shifts in Staffing rules are part of the rule plan. Labor % and SPLH are of your schedule at the wages in the file (tracker defaults where blank). Rule plan = the hours the tracker's own staffing rules (gaucho/server ratio, minimums, salad and dish) would schedule for the same guests.
          </p>

          <h3 className="mt-5 text-sm font-semibold">Positions vs the staffing rules</h3>
          <p className={hint}>Each cell is hours scheduled / hours the rules ask for (setup to close, from guests in the room). Green = on the rule, amber = short, red = extra hours (idle, early or after close).</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm" aria-label="Positions vs staffing rules">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-zinc-500">
                  <th className="py-1 pr-2 text-left font-medium">Position</th>
                  {C.DAY_SHORT.map((d) => <th key={d} className="py-1 pr-2 text-right font-medium">{d}</th>)}
                  <th className="py-1 text-right font-medium">Week</th>
                </tr>
              </thead>
              <tbody>
                {C.POSITIONS.map((p) => (
                  <tr key={p.id} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="py-1.5 pr-2 font-medium">{p.id === "salad" ? "Kitchen cook (Line Cook)" : p.label}</td>
                    {a.days.map((d) => <td key={d.day} className="py-1.5 pr-2 text-right"><Cell p={d.positions.find((x) => x.position === p.id)!} /></td>)}
                    <td className="py-1.5 text-right"><Cell p={a.week.positions.find((x) => x.position === p.id)!} /></td>
                  </tr>
                ))}
                <tr className="border-t border-zinc-100 text-xs text-zinc-500 dark:border-zinc-800">
                  <td className="py-1.5 pr-2">Trainees (not counted)</td>
                  {a.days.map((d) => <td key={d.day} className="py-1.5 pr-2 text-right">{d.trainingHours ? hoursLabel(d.trainingHours) : "\u2014"}</td>)}
                  <td className="py-1.5 text-right">{hoursLabel(a.week.trainingHours)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="mt-5 text-sm font-semibold">People and overtime</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm" aria-label="People and overtime">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Person</th>
                  <th className="py-1 pr-2 font-medium">Position</th>
                  <th className="py-1 pr-2 text-right font-medium">Week hrs</th>
                  <th className="py-1 pr-2 text-right font-medium">Days</th>
                  <th className="py-1 pr-2 text-right font-medium">Rate</th>
                  <th className="py-1 text-right font-medium">Overtime</th>
                </tr>
              </thead>
              <tbody>
                {a.people.slice(0, 12).map((p) => (
                  <tr key={p.name} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="py-1.5 pr-2 font-medium">{p.name}</td>
                    <td className="py-1.5 pr-2">{p.role}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{p.hours}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{p.days}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{money(p.rate)} <span className="text-[11px] text-zinc-500">{p.rateSource}</span></td>
                    <td className="py-1.5 text-right">
                      {p.exempt ? <Badge kind={p.overtime > 0 ? "under" : "ok"}>{p.overtime > 0 ? `salaried; ${hoursLabel(p.overtime)} if hourly` : "salaried"}</Badge> : p.status === "overtime" ? <Badge kind="over">{hoursLabel(p.overtime + p.double)} &middot; {money0(p.premium)}</Badge> : p.status === "near" ? <Badge kind="under">near 40</Badge> : <span className="text-zinc-400">none</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-zinc-500">Showing the {Math.min(12, a.people.length)} people with the most hours. Overtime is by the state chosen in Overtime rules (WA: weekly 40 only, no daily rule). Managers are treated as salaried and exempt; wages are the file&rsquo;s base rates, not loaded rates.</p>
          <div className="mt-3">
            <button className={btnSm} onClick={() => onSettings(C.sanitizeSettings({ ...S, budgetExcludeMgmt: !S.budgetExcludeMgmt }))}>{S.budgetExcludeMgmt ? "Count manager & training too (all-in)" : "Leave manager & training out (day view)"}</button>
          </div>
          <div className="mt-6"><ProgramSavings settings={S} shifts={schedule.shifts} /></div>
          {conceptVariant ? <div className="mt-6"><ConceptLayersPanel /></div> : null}
          <div className="mt-6"><WeekendFlowPanel settings={S} shifts={schedule.shifts} /></div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">No schedule imported yet. Load the sample concept to see a worked example, or upload your own.</p>
      )}
    </section>
  );
}
