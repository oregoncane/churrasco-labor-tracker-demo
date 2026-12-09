/** Staffing rules + guest forecast, the weekly Schedule Builder, and the weekly/monthly labor breakdown. */
import { useMemo, useState, type ReactNode } from "react";
import * as C from "./lib/churrasco";
import { btn, btnSm, card, DataTable, field, hoursLabel, money, pct, Segmented } from "./ui";
import { GuestAdjustments, HoursOfServiceGroup, OvertimeGroup, thisMonday } from "./ServicePanels";
import { HourlyCurveGroup, RequiredShiftsGroup } from "./RequiredShifts";
import { GuestTypesEditor } from "./GuestTypes";

const fieldLabel = "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const count = (n: number) => Math.round(n).toLocaleString("en-US");
const money2 = (n: number) => "$" + n.toFixed(2);

function Num({ label, value, onChange, step = 1, min = 0, max, prefix, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; prefix?: string; suffix?: string }) {
  return (
    <label className="text-sm">
      <span className={fieldLabel}>{label}</span>
      <span className="flex items-center gap-1">
        {prefix ? <span className="text-zinc-500">{prefix}</span> : null}
        <input
          type="number"
          inputMode="decimal"
          className={field}
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(n);
          }}
        />
        {suffix ? <span className="text-zinc-500">{suffix}</span> : null}
      </span>
    </label>
  );
}

function DayToggleRow({ label, value, onChange, note }: { label: string; value: C.DayToggle; onChange: (v: C.DayToggle) => void; note?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div>
        <div className="font-medium">{label}</div>
        {note ? <div className="text-xs text-zinc-500">{note}</div> : null}
      </div>
      <div className="flex gap-4">
        <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={value.weekday} onChange={(e) => onChange({ ...value, weekday: e.target.checked })} /> Mon–Thu</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={value.weekend} onChange={(e) => onChange({ ...value, weekend: e.target.checked })} /> Fri–Sun</label>
      </div>
    </div>
  );
}

function Group({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={`min-w-0 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700 ${className}`}>
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function RulesPanel({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const set = <K extends keyof C.Settings>(k: K, v: C.Settings[K]) => onChange(C.sanitizeSettings({ ...S, [k]: v }));
  const week = S.guestsByDay.reduce((a, b) => a + b, 0);
  return (
    <section id="rules" className={`${card} scroll-mt-4`} aria-labelledby="rules-h">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="rules-h" className="text-lg font-semibold">Staffing rules &amp; guest forecast</h2>
          <p className={hint}>Everything here drives the Schedule Builder, the live shift and the weekly and monthly breakdowns. Saved in this browser only.</p>
        </div>
        <button className={btn} onClick={() => onChange(C.DEFAULT_SETTINGS)}>Restore defaults</button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Group title="Gaucho & server ratio">
          <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
            Traditionally <strong>2 gauchos and 2 servers cover up to 50 guests</strong>. Staff are added each time guests in the room cross the next step.
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Num label="Gauchos" value={S.gauchosPerBlock} onChange={(n) => set("gauchosPerBlock", n)} min={1} />
            <Num label="Servers" value={S.serversPerBlock} onChange={(n) => set("serversPerBlock", n)} min={1} />
            <Num label="per guests" value={S.guestsPerBlock} onChange={(n) => set("guestsPerBlock", n)} min={1} step={5} />
          </div>
          <div className="mt-3">
            <Segmented<"25" | "50">
              label="Add staff every"
              options={[{ value: "25", label: "25 guests" }, { value: "50", label: "50 guests" }]}
              value={String(S.stepGuests) as "25" | "50"}
              onChange={(v) => set("stepGuests", Number(v))}
            />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Num label="Min gauchos" value={S.minGauchos} onChange={(n) => set("minGauchos", n)} />
            <Num label="Min servers" value={S.minServers} onChange={(n) => set("minServers", n)} />
            <Num label="Guest stay" value={S.dwellMinutes} onChange={(n) => set("dwellMinutes", n)} step={15} min={30} suffix="min" />
          </div>
        </Group>

        <Group title="Kitchen, weekends & optional positions">
          <div className="grid grid-cols-3 gap-2">
            <Num label="Salad cook AM" value={S.saladAm} onChange={(n) => set("saladAm", n)} />
            <Num label="Salad cook PM" value={S.saladPm} onChange={(n) => set("saladPm", n)} />
            <Num label="Dishwashers" value={S.dishwashers} onChange={(n) => set("dishwashers", n)} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Num label="Weekend extra gauchos" value={S.weekendExtraGauchos} onChange={(n) => set("weekendExtraGauchos", n)} />
            <Num label="Weekend extra servers" value={S.weekendExtraServers} onChange={(n) => set("weekendExtraServers", n)} />
          </div>
          <div className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
            <DayToggleRow label="Host" value={S.host} onChange={(v) => set("host", v)} note="While open (not setup)" />
            <DayToggleRow label="Busser" value={S.busser} onChange={(v) => set("busser", v)} note="While open (not setup)" />
            <DayToggleRow label="Trainee gaucho (training)" value={S.trainee} onChange={(v) => set("trainee", v)} note="Dinner shift, flagged as training" />
          </div>
          <p className="mt-1 text-xs text-zinc-500">A manager is always on (AM and PM) and always costed.</p>
        </Group>

        <Group title="Pricing">
          <div className="grid grid-cols-2 gap-2">
            <Num label="Rodizio price" value={S.rodizioPrice} onChange={(n) => set("rodizioPrice", n)} step={0.05} prefix="$" />
            <Num label="Bar & add-ons per guest" value={S.addOnPerGuest} onChange={(n) => set("addOnPerGuest", n)} step={0.5} prefix="$" />
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={S.addOnEnabled} onChange={(e) => set("addOnEnabled", e.target.checked)} /> Count bar &amp; add-on sales</label>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={S.lunchPricing} onChange={(e) => set("lunchPricing", e.target.checked)} /> Lunch pricing (11am–4pm)</label>
          {S.lunchPricing ? <div className="mt-2 max-w-[12rem]"><Num label="Lunch price" value={S.lunchPrice} onChange={(n) => set("lunchPrice", n)} step={0.05} prefix="$" /></div> : null}
          <div className="mt-3 border-t border-zinc-100 pt-3 dark:border-zinc-800" id="cover-mix">
            <div className="text-sm font-medium">Cover mix <span className="font-normal text-zinc-500">({Math.round(C.fullShare(S.coverMix) * 1000) / 10}% full rodizio)</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label="Child rodizio %" value={Math.round(S.coverMix.child * 1000) / 10} onChange={(n) => set("coverMix", { ...S.coverMix, child: n / 100 })} step={0.5} max={100} suffix="%" />
              <Num label="Comp child %" value={Math.round(S.coverMix.comp * 1000) / 10} onChange={(n) => set("coverMix", { ...S.coverMix, comp: n / 100 })} step={0.5} max={100} suffix="%" />
              <Num label="Light picanha %" value={Math.round(S.coverMix.lightPicanha * 1000) / 10} onChange={(n) => set("coverMix", { ...S.coverMix, lightPicanha: n / 100 })} step={0.5} max={100} suffix="%" />
              <Num label="Light lamb %" value={Math.round(S.coverMix.lightLamb * 1000) / 10} onChange={(n) => set("coverMix", { ...S.coverMix, lightLamb: n / 100 })} step={0.5} max={100} suffix="%" />
              <Num label="Child price" value={S.coverPrices.child} onChange={(n) => set("coverPrices", { ...S.coverPrices, child: n })} step={0.05} prefix="$" />
              <Num label="Light picanha price" value={S.coverPrices.lightPicanha} onChange={(n) => set("coverPrices", { ...S.coverPrices, lightPicanha: n })} step={0.05} prefix="$" />
              <Num label="Light lamb price" value={S.coverPrices.lightLamb} onChange={(n) => set("coverPrices", { ...S.coverPrices, lightLamb: n })} step={0.05} prefix="$" />
            </div>
            <p className="mt-1 text-xs text-zinc-500">Average food price per guest {money2(C.avgCoverPrice(S, 8))}; comp children pay nothing and buy no bar or add-ons. Prices follow the Churrasco Meat Cost demo.</p>
          </div>
        </Group>

        <Group title="Targets & shifts">
          <div className="grid grid-cols-2 gap-2">
            <Num label="Day labor target (excl. mgmt & training)" value={Math.round(S.dayTargetPct * 1000) / 10} onChange={(n) => set("dayTargetPct", n / 100)} step={0.5} suffix="%" />
            <Num label="All-in labor target" value={Math.round(S.targetPct * 1000) / 10} onChange={(n) => set("targetPct", n / 100)} step={0.5} suffix="%" />
            <Num label="Longest shift" value={S.maxShiftHours} onChange={(n) => set("maxShiftHours", n)} suffix="hrs" />
          </div>
        </Group>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <HoursOfServiceGroup settings={S} onChange={onChange} />
        <OvertimeGroup settings={S} onChange={onChange} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-1">
        <RequiredShiftsGroup settings={S} onChange={onChange} />
        <HourlyCurveGroup settings={S} onChange={onChange} />
      </div>

      <div className="mt-4">
        <Group title="Prime cost & passador pace">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label="Meat cost per guest" value={S.meatCostPerGuest} onChange={(n) => set("meatCostPerGuest", n)} step={0.1} prefix="$" />
            <Num label="Prime cost target (labor + meat)" value={Math.round(S.primeTargetPct * 1000) / 10} onChange={(n) => set("primeTargetPct", n / 100)} step={0.5} suffix="%" />
            <Num label="Healthy pace: min" value={S.paceMin} onChange={(n) => set("paceMin", Math.min(n, S.paceMax - 1))} suffix="skewers/gaucho-hr" />
            <Num label="Healthy pace: max" value={S.paceMax} onChange={(n) => set("paceMax", Math.max(n, S.paceMin + 1))} suffix="skewers/gaucho-hr" />
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Meat cost per guest comes from the <a className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" href="https://oregoncane.github.io/churrasco-meat-cost-demo/">Churrasco Meat Cost demo</a> (sample default is its default mix). Prime cost per guest is all-in labor plus meat. The pace band is what the Passador pace section calls healthy.
          </p>
        </Group>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Group className="lg:col-span-2" title={`Guest forecast, ${S.guestsForOpenHours ? "for the hours you are open" : "full lunch-and-dinner day"} (${count(week)} a week, about ${count((week * 365) / 7 / 12)} a month)`}>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {C.DAY_SHORT.map((d, i) => (
              <Num key={d} label={d} value={S.guestsByDay[i]} step={5} onChange={(n) => set("guestsByDay", S.guestsByDay.map((x, j) => (j === i ? n : x)))} />
            ))}
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" aria-label="Guest numbers are for the hours I am open" checked={S.guestsForOpenHours} onChange={(e) => set("guestsForOpenHours", e.target.checked)} />
            <span><span className="font-medium">These are guests for the hours I&rsquo;m open</span><span className="block text-xs text-zinc-500">Off: the numbers are for a full 11am&ndash;10pm day and closing a service drops its guests. On: use them as-is (e.g. an average of 30 on a dinner-only Monday), spread across the open hours.</span></span>
          </label>
          <GuestTypesEditor settings={S} onChange={onChange} />
        </Group>
        <Group title="Hourly wages (loaded)">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {C.POSITIONS.map((p) => (
              <Num key={p.id} label={p.label.replace(" table cook", "")} value={S.wages[p.id]} step={0.5} prefix="$" onChange={(n) => set("wages", { ...S.wages, [p.id]: n })} />
            ))}
            <Num label="Trainee" value={S.traineeWage} step={0.5} prefix="$" onChange={(n) => set("traineeWage", n)} />
          </div>
        </Group>
      </div>
    </section>
  );
}

export function ScheduleBuilder({ settings: S, onOpenDay, onChange }: { settings: C.Settings; onOpenDay: (d: number) => void; onChange: (s: C.Settings) => void }) {
  const monday = useMemo(() => thisMonday(), []);
  const week = useMemo(() => C.planWeek(S, monday), [S, monday]);
  const plans = week.days;
  const most = [...week.people].sort((a, b) => b.hours - a.hours)[0];
  const [show, setShow] = useState(5);
  const p = plans[show];
  const posCount = (plan: C.DayPlan, id: C.PositionId) => {
    const list = plan.shifts.filter((s) => s.position === id && !s.onCall && !s.training);
    return list.length ? `${list.length} \u00b7 ${hoursLabel(list.reduce((a, s) => a + s.end - s.start, 0))}` : "\u2014";
  };
  return (
    <section id="builder" className={`${card} scroll-mt-4`} aria-labelledby="builder-h">
      <h2 id="builder-h" className="text-lg font-semibold">Schedule Builder</h2>
      <p className={hint}>
        Builds the week from the guest forecast and the rules above: gauchos and servers by guests in the room, a salad-table cook AM and PM, dish, host and busser where switched on, a manager AM and PM, and a gaucho and server on call. Lunch and dinner are separate shifts within your hours of service, and closed days and hours get none.
      </p>
      <GuestAdjustments settings={S} onChange={onChange} plans={plans} />
      <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300" role="note">
        <strong>Overtime rule:</strong> {week.rule} The week plan staffs it with {week.people.length} people (up to {C.MAX_DAYS_PER_WEEK} shifts each{most ? `; most hours: ${most.name}, ${hoursLabel(most.hours)}` : ""}){week.overtimeHours > 0 ? `, with ${hoursLabel(week.overtimeHours)} of overtime` : ", with no one in overtime"}.
      </p>
      {week.warnings.length ? (
        <ul className="mt-2 space-y-1 text-sm text-amber-800 dark:text-amber-300">
          {week.warnings.map((w) => <li key={w}>&#9888; {w}</li>)}
        </ul>
      ) : null}
      <div className="mt-3">
        <DataTable
          columns={["", ...C.DAY_SHORT]}
          align={["start", ...C.DAY_SHORT.map(() => "end" as const)]}
          minWidth="46rem"
          rows={[
            ["Hours", ...plans.map((x) => (x.closed ? { text: "Closed", tone: "warning" as const } : C.describeService(C.serviceOf(S, x.day)).replace(/^(Lunch only|Dinner only) /, "").replace("Lunch ", "").replace(", dinner ", " & ")))],
            ["Guests", ...plans.map((x) => (x.forecast.adjusted.day || x.forecast.adjusted.AM || x.forecast.adjusted.PM ? { text: `${count(x.guests)}*`, tone: "warning" as const } : count(x.guests)))],
            ["Sales", ...plans.map((x) => money(x.sales).replace(/\.\d\d$/, ""))],
            ...C.POSITIONS.map((pos) => [pos.label.replace(" table cook", ""), ...plans.map((x) => posCount(x, pos.id))]),
            ["Training", ...plans.map((x) => { const t = x.shifts.filter((s) => s.training); return t.length ? `${t.length} \u00b7 ${hoursLabel(t.reduce((a, s) => a + s.end - s.start, 0))}` : "\u2014"; })],
            ["Hourly labor", ...plans.map((x) => money(x.lines.hourly).replace(/\.\d\d$/, ""))],
            ["All-in labor", ...plans.map((x) => money(x.lines.total).replace(/\.\d\d$/, ""))],
            [<strong key="d">Day % (excl.)</strong>, ...plans.map((x) => x.closed ? "\u2014" : ({ text: pct(x.dayPct), tone: x.dayPct > S.dayTargetPct ? ("warning" as const) : ("success" as const) }))],
            [<strong key="a">All-in %</strong>, ...plans.map((x) => x.closed ? "\u2014" : ({ text: pct(x.allInPct), tone: x.allInPct > S.targetPct ? ("warning" as const) : ("success" as const) }))],
          ]}
        />
      </div>
      <p className="mt-2 text-xs text-zinc-500">Cells show people &middot; hours. * = guests adjusted by hand for that date.</p>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <label className="text-sm">
          <span className={fieldLabel}>Shifts for</span>
          <select className={field} value={String(show)} onChange={(e) => setShow(Number(e.target.value))}>
            {C.DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <button className={btn} onClick={() => onOpenDay(show)}>Run {C.DAYS[show]} in the live shift</button>
      </div>
      <div className="mt-3 overflow-x-auto">
        <div className="min-w-[40rem]">
          <div className="grid grid-cols-[10rem_repeat(12,minmax(0,1fr))] text-[11px] text-zinc-500">
            <div />
            {C.HOUR_LABELS.map((l) => <div key={l} className="border-l border-zinc-100 pl-1 dark:border-zinc-800">{l}</div>)}
          </div>
          {p.shifts.filter((s) => !s.onCall).map((s) => (
            <div key={s.id} className="grid grid-cols-[10rem_repeat(12,minmax(0,1fr))] items-center py-0.5 text-sm">
              <div className="truncate pr-2">{s.name}{s.training ? <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">training</span> : null}{s.required ? <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-800 dark:bg-violet-950 dark:text-violet-300">required</span> : null}{s.start < 0 ? <span className="ml-1 text-[10px] text-zinc-500">from {C.hourName(s.start)}</span> : null}</div>
              <div className="relative col-span-12 h-5">
                <div
                  className={`absolute top-0 h-5 rounded ${s.training ? "bg-amber-400/80" : s.mgmt ? "bg-zinc-400 dark:bg-zinc-500" : s.dept === "gauchos" ? "bg-red-700/80" : s.dept === "foh" ? "bg-emerald-600/80" : "bg-sky-600/80"}`}
                  style={{ left: `${(Math.max(0, s.start) / C.CLOSE) * 100}%`, width: `${((Math.min(C.CLOSE, s.end) - Math.max(0, s.start)) / C.CLOSE) * 100}%` }}
                  title={`${s.name}: ${C.hourName(s.start)}\u2013${C.hourName(s.end)}`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-xs text-zinc-500">Plus a gaucho and a server on call. Bars: red gauchos, green FOH, blue kitchen, grey manager, amber training.</p>
    </section>
  );
}

const MONTHS = ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03"];
const monthName = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export function Breakdown({ settings: S }: { settings: C.Settings }) {
  const [view, setView] = useState<"week" | "month">("week");
  const [month, setMonth] = useState("2026-12");
  const monday = useMemo(() => thisMonday(), []);
  const week = useMemo(() => C.weekBreakdown(S, undefined, monday), [S, monday]);
  const mon = useMemo(() => C.monthBreakdown(S, month), [S, month]);
  const rows = view === "week" ? week.days : mon.weeks;
  const total = view === "week" ? week.total : mon.total;
  const row = (r: C.Rollup, strong = false) => {
    const cells = [
      r.label + (view === "month" ? ` (${r.days}d)` : ""),
      count(r.guests),
      money(r.sales),
      money(r.lines.hourly),
      money(r.lines.manager),
      money(r.lines.training),
      money(r.lines.total),
      pct(r.sales ? r.lines.hourly / r.sales : 0),
      { text: pct(r.sales ? r.lines.total / r.sales : 0), tone: r.sales && r.lines.total / r.sales > S.targetPct ? ("warning" as const) : ("success" as const) },
      r.guests ? money2(r.lines.total / r.guests) : "\u2014",
      r.gauchoHours ? (r.guests / r.gauchoHours).toFixed(1) : "\u2014",
      r.guests ? money2(r.lines.total / r.guests + S.meatCostPerGuest) : "\u2014",
    ];
    return strong ? cells.map((c, i) => (typeof c === "string" ? <strong key={i}>{c}</strong> : c)) : cells;
  };
  const l = total.lines;
  return (
    <section id="breakdown" className={`${card} scroll-mt-4`} aria-labelledby="bd-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bd-h" className="text-lg font-semibold">Weekly &amp; monthly labor breakdown</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<"week" | "month"> label="Period" options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]} value={view} onChange={setView} />
          {view === "month" ? (
            <select aria-label="Month" className={`${field} w-auto`} value={month} onChange={(e) => setMonth(e.target.value)}>
              {MONTHS.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          ) : null}
        </div>
      </div>
      <p className={hint}>
        Manager and training labor are <strong>always included here</strong>, on their own lines, even when the live shift leaves them out of the day view. From the built schedule and forecast. Labor per guest and prime cost per guest use all-in labor; guests per gaucho-hour uses paid gaucho hours (trainees excluded).
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Hourly labor", l.hourly, l.hourlyHours],
          ["Manager", l.manager, l.managerHours],
          ["Training", l.training, l.trainingHours],
          ["Total labor", l.total, l.totalHours],
        ].map(([t, c, h]) => (
          <div key={t as string} className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
            <div className="text-xs text-zinc-500">{t}</div>
            <div className="text-lg font-semibold">{money(c as number)}</div>
            <div className="text-xs text-zinc-500">{hoursLabel(h as number)} &middot; {pct(total.sales ? (c as number) / total.sales : 0)} of sales</div>
          </div>
        ))}
      </div>
      <div className="mt-4">
        <DataTable
          columns={[view === "week" ? "Day" : "Week", "Guests", "Sales", "Hourly", "Manager", "Training", "Total", "Hourly %", "All-in %", "Labor / guest", "Guests / gaucho-hr", "Prime / guest"]}
          align={["start", "end", "end", "end", "end", "end", "end", "end", "end", "end", "end", "end"]}
          minWidth="68rem"
          rows={[...rows.map((r) => row(r)), row({ ...total, label: view === "week" ? "Week total" : `${monthName(month)}` }, true)]}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-500">
        <span>{count(total.guests)} guests &middot; {money(total.sales)} sales &middot; {money(total.sales / Math.max(1, total.guests))} per guest &middot; labor {money2(total.lines.total / Math.max(1, total.guests))} + meat {money2(S.meatCostPerGuest)} = prime {money2(total.lines.total / Math.max(1, total.guests) + S.meatCostPerGuest)} per guest</span>
        <button className={btnSm} onClick={() => navigator.clipboard?.writeText(
          [["Period", "Guests", "Sales", "Hourly", "Manager", "Training", "Total", "Labor per guest", "Guests per gaucho-hour", "Prime per guest"].join(","), ...[...rows, total].map((r) => [r.label, r.guests, r.sales.toFixed(2), r.lines.hourly.toFixed(2), r.lines.manager.toFixed(2), r.lines.training.toFixed(2), r.lines.total.toFixed(2), r.guests ? (r.lines.total / r.guests).toFixed(2) : "", r.gauchoHours ? (r.guests / r.gauchoHours).toFixed(2) : "", r.guests ? (r.lines.total / r.guests + S.meatCostPerGuest).toFixed(2) : ""].join(","))].join("\n"),
        )}>Copy as CSV</button>
      </div>
    </section>
  );
}
