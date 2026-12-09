/**
 * Hours of service and overtime-by-state controls (Staffing rules), the guest forecast adjustments table
 * (Schedule Builder) and the Suggested labor hours card.
 */
import { useMemo } from "react";
import * as C from "./lib/churrasco";
import { US_STATES, NV_DEFAULT_MIN_WAGE, stateRule } from "./lib/overtime";
import { clearOverride, OVERRIDE_LABELS, setOverride, type OverrideTarget, type SalesOverride } from "./lib/sales-overrides";
import { btnSm, card, field, hoursLabel, Metric, money, pct } from "./ui";
import { splhEquivalent } from "./lib/labor-budget";

const hint = "mt-1 text-sm text-zinc-600 dark:text-zinc-400";
const count = (n: number) => Math.round(n).toLocaleString("en-US");
const money0 = (n: number) => money(n).replace(/\.\d\d$/, "");
const amber = "border-amber-400 bg-amber-50 font-semibold text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200";
const plain = "border-zinc-300 bg-white dark:border-zinc-700";

/** The Monday of this week, as YYYY-MM-DD (local time, like the live shift's dates). */
export function thisMonday(): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const dayDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/* ------------------------------------------------------- hours of service */

const PRESETS: { label: string; make: () => C.ServiceDay[] }[] = [
  { label: "Lunch & dinner daily", make: () => C.DAYS.map(() => ({ lunch: [1, 6], dinner: [6, 12] })) },
  { label: "Closed Mondays", make: () => C.DAYS.map((_, i) => (i === 0 ? { lunch: null, dinner: null } : { lunch: [1, 6], dinner: [6, 12] })) },
  { label: "Dinner only Mon\u2013Thu", make: () => C.DAYS.map((_, i) => (i < 4 ? { lunch: null, dinner: [7, 12] } : { lunch: [1, 6], dinner: [6, 12] })) },
  { label: "Split: lunch 11\u20132, dinner 5\u201310", make: () => C.DAYS.map(() => ({ lunch: [1, 4], dinner: [7, 12] })) },
];

function HourSelect({ label, value, from, to, onChange, disabled }: { label: string; value: number; from: number; to: number; onChange: (n: number) => void; disabled?: boolean }) {
  const opts = [];
  for (let h = from; h <= to + 1e-9; h += C.SERVICE_STEP) opts.push(Math.round(h * 4) / 4);
  return (
    <select aria-label={label} disabled={disabled} className="rounded-md border border-zinc-300 bg-white px-1.5 py-1 text-sm text-zinc-900 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100" value={String(value)} onChange={(e) => onChange(Number(e.target.value))}>
      {opts.map((h) => <option key={h} value={h}>{C.hourName(h)}</option>)}
    </select>
  );
}

function WindowEditor({ day, part, win, range, onChange }: { day: string; part: "Lunch" | "Dinner"; win: C.ServiceWindow | null; range: C.ServiceWindow; onChange: (w: C.ServiceWindow | null) => void }) {
  const on = !!win;
  const w: C.ServiceWindow = win ?? (part === "Lunch" ? [1, 6] : [6, 12]);
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" className="h-4 w-4 accent-emerald-600" aria-label={`${day} ${part.toLowerCase()} service`} checked={on} onChange={(e) => onChange(e.target.checked ? w : null)} />
        <span className="w-12">{part}</span>
      </label>
      <HourSelect label={`${day} ${part.toLowerCase()} opens`} value={w[0]} from={range[0]} to={range[1] - 1} disabled={!on} onChange={(o) => onChange([o, Math.max(o + C.SERVICE_STEP, w[1])])} />
      <span className="text-xs text-zinc-400">to</span>
      <HourSelect label={`${day} ${part.toLowerCase()} closes`} value={w[1]} from={range[0] + 1} to={range[1]} disabled={!on} onChange={(c) => onChange([Math.min(w[0], c - C.SERVICE_STEP), c])} />
    </div>
  );
}

export function HoursOfServiceGroup({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const setDay = (i: number, sv: C.ServiceDay) => onChange(C.sanitizeSettings({ ...S, service: S.service.map((x, j) => (j === i ? sv : x)) }));
  return (
    <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700" id="hours-of-service">
      <legend className="px-1 text-sm font-semibold">Hours of service</legend>
      <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
        Lunch runs inside 11am&ndash;4pm and dinner inside 4pm&ndash;10pm. Each crew comes in an hour before its service for setup (none when dinner follows lunch straight on). Opens and closes can be set in 15-minute steps (e.g. 11:30am or 9:30pm); the hourly guest, staffing and hours figures prorate a partial hour. Closed hours get no guests and no shifts. Unless you tick &ldquo;guests for the hours I&rsquo;m open&rdquo; in the guest forecast, those numbers are for a full lunch-and-dinner day, so closing a service drops its guests.
      </p>
      <div className="mb-2 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className={btnSm} onClick={() => onChange(C.sanitizeSettings({ ...S, service: p.make() }))}>{p.label}</button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm" aria-label="Hours of service">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className="py-1 pr-2 font-medium">Closed</th>
              <th className="py-1 pr-2 font-medium">Lunch</th>
              <th className="py-1 pr-2 font-medium">Dinner</th>
              <th className="py-1 font-medium">Hours</th>
            </tr>
          </thead>
          <tbody>
            {C.DAYS.map((d, i) => {
              const sv = S.service[i];
              const closed = !sv.lunch && !sv.dinner;
              return (
                <tr key={d} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="py-1.5 pr-2 font-medium">{d}</td>
                  <td className="py-1.5 pr-2">
                    <input type="checkbox" className="h-4 w-4 accent-emerald-600" aria-label={`${d} closed`} checked={closed} onChange={(e) => setDay(i, e.target.checked ? { lunch: null, dinner: null } : { ...C.DEFAULT_SERVICE })} />
                  </td>
                  <td className="py-1.5 pr-2"><WindowEditor day={d} part="Lunch" win={sv.lunch} range={C.LUNCH_RANGE} onChange={(w) => setDay(i, { ...sv, lunch: w })} /></td>
                  <td className="py-1.5 pr-2"><WindowEditor day={d} part="Dinner" win={sv.dinner} range={C.DINNER_RANGE} onChange={(w) => setDay(i, { ...sv, dinner: w })} /></td>
                  <td className={`py-1.5 text-xs ${closed ? "font-medium text-amber-700 dark:text-amber-400" : "text-zinc-500"}`}>{C.describeService(sv)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}

export function OvertimeGroup({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const set = <K extends keyof C.Settings>(k: K, v: C.Settings[K]) => onChange(C.sanitizeSettings({ ...S, [k]: v }));
  const r = stateRule(S.otState);
  return (
    <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700" id="overtime">
      <legend className="px-1 text-sm font-semibold">Overtime rules</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Location state</span>
          <select aria-label="Location state" className={field} value={S.otState} onChange={(e) => set("otState", e.target.value)}>
            <option value="">Federal only (weekly 40)</option>
            {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        {r.underMinWageMultiple ? (
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">State minimum wage</span>
            <input type="number" step={0.25} min={0} aria-label="State minimum wage" className={field} value={S.stateMinWage ?? NV_DEFAULT_MIN_WAGE} onChange={(e) => set("stateMinWage", Number(e.target.value) || null)} />
          </label>
        ) : null}
      </div>
      <p role="note" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
        <strong>Rule in use:</strong> {C.otRuleOf(S)}
      </p>
      <p className="mt-1 text-xs text-zinc-500">
        Weekly overtime over 40 always applies; daily rules apply in California, Alaska, Nevada and Colorado, and an hour is never counted twice. The week plan hands each shift to a person (up to {C.MAX_DAYS_PER_WEEK} shifts a week) so nobody goes over 40, into daily overtime or onto a 7th straight day, and shifts are capped at the daily line. Live costs, call-ins and the shift summary price overtime by this rule. Not legal advice.
      </p>
    </fieldset>
  );
}

/* ------------------------------------------------- guest adjustments */

function GuestCell({ label, value, base, adjusted, disabled, onCommit, onReset }: { label: string; value: number; base: number; adjusted: boolean; disabled?: boolean; onCommit: (v: number | null) => void; onReset: () => void }) {
  return (
    <div className="flex flex-col items-end">
      <div className="flex items-center gap-1">
        {adjusted && (
          <button type="button" className="text-xs text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200" onClick={onReset} aria-label={`Reset ${label}`} title="Back to the forecast">&times;</button>
        )}
        <input
          key={`${label}-${value}-${adjusted}`}
          inputMode="numeric"
          aria-label={label}
          disabled={disabled}
          defaultValue={disabled ? "" : String(value)}
          placeholder={disabled ? "closed" : ""}
          className={`w-20 rounded-md border px-2 py-1 text-right text-sm tabular-nums disabled:opacity-50 dark:bg-zinc-950 ${adjusted ? amber : plain}`}
          onBlur={(e) => {
            const t = e.target.value.replace(/[,\s]/g, "");
            if (t === "") return onCommit(null);
            const n = Number(t);
            if (Number.isFinite(n) && n >= 0 && Math.round(n) !== Math.round(value)) onCommit(Math.round(n));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      </div>
      {adjusted && <span className="mt-0.5 text-[11px] text-zinc-500">forecast {count(base)}</span>}
    </div>
  );
}

export function GuestAdjustments({ settings: S, onChange, plans }: { settings: C.Settings; onChange: (s: C.Settings) => void; plans: C.DayPlan[] }) {
  const list = S.guestOverrides;
  const save = (next: SalesOverride[]) => onChange(C.sanitizeSettings({ ...S, guestOverrides: next }));
  const commit = (date: string, part: OverrideTarget, mode: "amount" | "pct", v: number | null) => {
    const label = list.find((o) => o.date === date)?.label;
    save(v === null ? clearOverride(list, date, part) : setOverride(list, { date, part, mode, value: v, ...(label ? { label } : {}) }));
  };
  const setLabel = (date: string, label: string) => {
    const mine = list.filter((o) => o.date === date);
    if (!mine.length) return label ? save(setOverride(list, { date, part: "day", mode: "pct", value: 0, label })) : undefined;
    save(list.map((o) => (o.date === date ? (label ? { ...o, label } : (({ label: _l, ...rest }) => (void _l, rest))(o)) : o)));
  };
  const dates = new Set(plans.map((p) => p.date));
  const weekAdj = list.filter((o) => dates.has(o.date));
  const base = plans.reduce((a, p) => a + p.forecast.base.lunch + p.forecast.base.dinner, 0);
  const now = plans.reduce((a, p) => a + p.guests, 0);
  const sales = plans.reduce((a, p) => a + p.sales, 0);
  return (
    <div className="mt-4 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700" id="guest-adjustments">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Guest forecast &amp; manual adjustments</h3>
          <p className="text-xs text-zinc-500">
            This week, {dayDate(plans[0].date)}&ndash;{dayDate(plans[6].date)}: {count(base)} guests forecast{weekAdj.length ? <>, <strong className="text-amber-700 dark:text-amber-400">{count(now)} after {weekAdj.length} adjustment{weekAdj.length === 1 ? "" : "s"}</strong></> : ""} &middot; {money0(sales)} sales at the cover price and add-ons. Type guests for lunch, dinner or the whole day, or a % bump, for holidays, private parties and banquets. Everything below follows.
          </p>
        </div>
        <button className={btnSm} disabled={!weekAdj.length} onClick={() => save(list.filter((o) => !dates.has(o.date)))}>Reset all</button>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm" aria-label="Guest adjustments">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className="py-1 pr-2 text-right font-medium">Lunch guests</th>
              <th className="py-1 pr-2 text-right font-medium">Dinner guests</th>
              <th className="py-1 pr-2 text-right font-medium">Day guests</th>
              <th className="py-1 pr-2 text-right font-medium">Bump %</th>
              <th className="py-1 pr-2 text-right font-medium">Sales</th>
              <th className="py-1 font-medium">Note</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => {
              const f = p.forecast;
              const sv = C.serviceOf(S, p.day);
              const dayO = list.find((o) => o.date === p.date && o.part === "day");
              const pctVal = dayO?.mode === "pct" ? dayO.value : null;
              const any = f.adjusted.day || f.adjusted.AM || f.adjusted.PM;
              return (
                <tr key={p.date} className={`border-t border-zinc-100 dark:border-zinc-800 ${any ? "bg-amber-50/40 dark:bg-amber-950/10" : ""}`}>
                  <td className="py-1.5 pr-2">
                    <div className="font-medium">{C.DAY_SHORT[p.day]}, {dayDate(p.date)}</div>
                    <div className="text-[11px] text-zinc-500">{p.closed ? "Closed" : C.describeService(sv)}{f.ignored ? " \u00b7 adjustment on a closed service ignored" : ""}</div>
                  </td>
                  <td className="py-1.5 pr-2"><GuestCell label={`Lunch guests ${p.date}`} value={f.lunch} base={f.base.lunch} adjusted={f.adjusted.AM} disabled={!sv.lunch} onCommit={(v) => commit(p.date, "AM", "amount", v)} onReset={() => commit(p.date, "AM", "amount", null)} /></td>
                  <td className="py-1.5 pr-2"><GuestCell label={`Dinner guests ${p.date}`} value={f.dinner} base={f.base.dinner} adjusted={f.adjusted.PM} disabled={!sv.dinner} onCommit={(v) => commit(p.date, "PM", "amount", v)} onReset={() => commit(p.date, "PM", "amount", null)} /></td>
                  <td className="py-1.5 pr-2"><GuestCell label={`Day guests ${p.date}`} value={f.lunch + f.dinner} base={f.base.lunch + f.base.dinner} adjusted={f.adjusted.day && dayO?.mode === "amount"} disabled={p.closed} onCommit={(v) => commit(p.date, "day", "amount", v)} onReset={() => commit(p.date, "day", "amount", null)} /></td>
                  <td className="py-1.5 pr-2 text-right">
                    <input
                      key={`pct-${p.date}-${pctVal}`}
                      inputMode="decimal"
                      aria-label={`Bump percent ${p.date}`}
                      placeholder="0"
                      disabled={p.closed}
                      defaultValue={pctVal ? String(pctVal) : ""}
                      className={`w-16 rounded-md border px-2 py-1 text-right text-sm disabled:opacity-50 dark:bg-zinc-950 ${pctVal ? amber : plain}`}
                      onBlur={(e) => {
                        const t = e.target.value.replace(/[%\s+]/g, "");
                        if (t === "" || Number(t) === 0) return commit(p.date, "day", "pct", dayO?.label ? 0 : null);
                        const n = Number(t);
                        if (Number.isFinite(n) && n >= -100 && n <= 1000) commit(p.date, "day", "pct", n);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                    />
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{p.closed ? "\u2014" : money0(p.sales)}</td>
                  <td className="py-1.5">
                    <select className={`${field} w-40 px-2 py-1`} aria-label={`Note ${p.date}`} value={f.labels[0] ?? ""} onChange={(e) => setLabel(p.date, e.target.value)}>
                      <option value="">{any ? "Adjusted (no note)" : "\u2014"}</option>
                      {OVERRIDE_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-zinc-500">Sales = guests &times; the rodizio price (lunch price if switched on){S.addOnEnabled ? ` + ${money(S.addOnPerGuest)} bar & add-ons` : ""}. Adjustments are by date and saved in this browser; the live shift and the week/month breakdowns use them for those dates.</p>
    </div>
  );
}

/* ------------------------------------------------- suggested labor hours */

const statusText = (d: { status: string; variance: number | null }) =>
  d.status === "over" ? `+${hoursLabel(d.variance ?? 0)} over` : d.status === "under" ? `${hoursLabel(Math.abs(d.variance ?? 0))} under` : d.status === "ok" ? "on budget" : "\u2014";
const statusTone = (s: string) =>
  s === "over" ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" : s === "under" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : s === "ok" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "";

export function HoursBudgetCard({ settings: S, onChange, plans }: { settings: C.Settings; onChange: (s: C.Settings) => void; plans: C.DayPlan[] }) {
  const b = useMemo(() => C.hoursBudget(S, plans), [S, plans]);
  const set = <K extends keyof C.Settings>(k: K, v: C.Settings[K]) => onChange(C.sanitizeSettings({ ...S, [k]: v }));
  const w = b.week;
  const prodLabel = S.productivityTarget === "splh" ? "" : S.productivityTarget === "hpg" ? ` (${S.hoursPerGuestTarget} labor hrs per guest)` : ` (SPLH and ${S.hoursPerGuestTarget} labor hrs per guest)`;
  const equiv = splhEquivalent(w.sales, w.guests, S.hoursPerGuestTarget);
  return (
    <section id="hours-budget" className={`${card} scroll-mt-4`} aria-labelledby="hb-h">
      <h2 id="hb-h" className="text-lg font-semibold">Suggested labor hours</h2>
      <p className={hint}>
        The hours each day can carry and still meet your <strong>{pct(b.laborPct)} {b.excludeMgmt ? "hourly-only (excl. manager & training)" : "all-in (incl. manager & training)"} labor % target</strong> and your productivity target{prodLabel}: hours at labor % = {b.salaried ? <>(sales &times; {pct(b.laborPct)} &minus; the managers&rsquo; fixed salary and training pay)</> : <>sales &times; {pct(b.laborPct)}</>} &divide; {money(b.rate)}/hr average rate{b.excludeMgmt || b.salaried ? " of hourly staff" : " of everyone, managers and training included"}. The lowest one is suggested (it &ldquo;binds&rdquo;), then compared with the hours the Schedule Builder scheduled.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Productivity target</span>
          <select aria-label="Productivity target" className={field} value={S.productivityTarget} onChange={(e) => set("productivityTarget", e.target.value as "splh" | "hpg" | "both")}>
            <option value="splh">Sales per labor hour (SPLH)</option>
            <option value="hpg">Labor hours per guest</option>
            <option value="both">Both</option>
          </select>
        </label>
        {S.productivityTarget !== "hpg" ? (
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">SPLH target (sales per labor hour)</span>
            <span className="flex items-center gap-1">
              <span className="text-zinc-500">$</span>
              <input type="number" step={5} min={5} aria-label="SPLH target" className={field} value={S.splhTarget} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n > 0) set("splhTarget", n); }} />
            </span>
            <span className="mt-1 block text-xs text-zinc-500">Hours at SPLH = sales &divide; SPLH target.</span>
          </label>
        ) : null}
        {S.productivityTarget !== "splh" ? (
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Labor hours per guest target</span>
            <input type="number" step={0.05} min={0.05} aria-label="Labor hours per guest target" className={field} value={S.hoursPerGuestTarget} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n > 0) set("hoursPerGuestTarget", n); }} />
            <span className="mt-1 block text-xs text-zinc-500">
              Hours = guests &times; {S.hoursPerGuestTarget}. At this week&rsquo;s average check of {money(w.guests > 0 ? w.sales / w.guests : 0)}, that is about {equiv !== null ? money0(equiv) : "n/a"} SPLH.
            </span>
          </label>
        ) : null}
        <div className="rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-700 sm:col-span-3" id="manager-salary">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" aria-label="Managers are salaried" checked={S.managerWeeklySalary !== null} onChange={(e) => set("managerWeeklySalary", e.target.checked ? Math.round(C.planWeek(S, thisMonday()).days.reduce((a, d) => a + d.lines.manager, 0)) : null)} />
            <span>
              <span className="font-medium">Managers are salaried (fixed weekly pay)</span>
              <span className="block text-xs text-zinc-500">Their pay is one fixed weekly amount (spread over the days by manager hours). It counts in the all-in labor %, but their hours are not part of the hour budget and can&rsquo;t be cut for savings.</span>
            </span>
          </label>
          {S.managerWeeklySalary !== null ? (
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Managers&rsquo; total weekly salary</span>
                <span className="flex items-center gap-1"><span className="text-zinc-500">$</span><input type="number" step={50} min={0} aria-label="Managers weekly salary" className={field} value={S.managerWeeklySalary} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) set("managerWeeklySalary", n); }} /></span>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Labor hours per guest applies to</span>
                <select aria-label="Labor hours per guest applies to" className={field} value={S.hpgScope} onChange={(e) => set("hpgScope", e.target.value as "hourly" | "all")}>
                  <option value="hourly">Hourly staff only (managers excluded)</option>
                  <option value="all">Everyone (manager and training hours come off the allowance)</option>
                </select>
              </label>
            </div>
          ) : null}
        </div>
        <label className="flex items-start gap-2 text-sm sm:col-span-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" aria-label="Labor % target is hourly-only (leave manager and training out)" disabled={S.managerWeeklySalary !== null} checked={S.budgetExcludeMgmt && S.managerWeeklySalary === null} onChange={(e) => set("budgetExcludeMgmt", e.target.checked)} />
          <span>
            <span className="font-medium">Labor % target is hourly-only (leave manager &amp; training out)</span>
            <span className="block text-xs text-zinc-500">
              On (default, like the live day view): the budget uses the {pct(S.dayTargetPct)} <strong>hourly-only</strong> target, hourly staff&rsquo;s average rate and hourly hours. Off: everyone counts, at the {pct(S.targetPct)} <strong>all-in</strong> target (managers&rsquo; and training cost included in the rate, their hours in the budget). The weekly and monthly breakdowns always show manager and training on their own lines.
            </span>
          </span>
        </label>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Suggested hours (week)" value={hoursLabel(w.suggested)} detail={[w.pctBoundDays ? `labor % binds ${w.pctBoundDays} days` : "", w.splhBoundDays ? `SPLH ${w.splhBoundDays}` : "", w.hpgBoundDays ? `hrs/guest ${w.hpgBoundDays}` : ""].filter(Boolean).join(", ")} />
        <Metric label="Scheduled hours" value={hoursLabel(w.scheduled ?? 0)} detail={b.excludeMgmt || b.salaried ? "hourly staff only" : "everyone"} />
        <Metric label="Over / under" value={`${(w.variance ?? 0) > 0 ? "+" : ""}${hoursLabel(w.variance ?? 0)}`} detail={w.status === "over" ? "trim hours" : w.status === "under" ? "room to add hours" : "on budget"} tone={w.status === "over" ? "danger" : w.status === "under" ? "warning" : "success"} />
        <Metric label="Labor $ allowed" value={money0(w.laborDollars)} detail={`at ${pct(b.laborPct)} of ${money0(w.sales)}`} />
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm" aria-label="Suggested hours by day">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="py-1 pr-2 font-medium">Day</th>
              <th className="py-1 pr-2 text-right font-medium">Sales</th>
              <th className="py-1 pr-2 text-right font-medium">Hrs at labor %</th>
              {S.productivityTarget !== "hpg" ? <th className="py-1 pr-2 text-right font-medium">Hrs at SPLH</th> : null}
              {S.productivityTarget !== "splh" ? <th className="py-1 pr-2 text-right font-medium">Hrs at hrs/guest</th> : null}
              <th className="py-1 pr-2 text-right font-medium">Suggested</th>
              <th className="py-1 pr-2 font-medium">Binds</th>
              <th className="py-1 pr-2 text-right font-medium">Scheduled</th>
              <th className="py-1 text-right font-medium">Over / under</th>
            </tr>
          </thead>
          <tbody>
            {b.days.map((d, i) => (
              <tr key={i} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5 pr-2">
                  <div className="font-medium">{d.label}, {dayDate(plans[i].date)}</div>
                  {d.binding !== "closed" ? (
                    <div className="text-[11px] text-zinc-500">
                      {d.lunch.binding !== "closed" ? `Lunch ${hoursLabel(d.lunch.suggested)} (sched ${hoursLabel(d.lunch.scheduled ?? 0)})` : "No lunch"} &middot; {d.dinner.binding !== "closed" ? `Dinner ${hoursLabel(d.dinner.suggested)} (sched ${hoursLabel(d.dinner.scheduled ?? 0)})` : "No dinner"}
                    </div>
                  ) : null}
                </td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.binding === "closed" ? "\u2014" : money0(d.sales)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.binding === "closed" ? "\u2014" : hoursLabel(d.byPct)}</td>
                {S.productivityTarget !== "hpg" ? <td className="py-1.5 pr-2 text-right tabular-nums">{d.binding === "closed" ? "\u2014" : hoursLabel(d.bySplh)}</td> : null}
                {S.productivityTarget !== "splh" ? <td className="py-1.5 pr-2 text-right tabular-nums">{d.binding === "closed" || d.byHpg === null ? "\u2014" : hoursLabel(d.byHpg)}</td> : null}
                <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">{d.binding === "closed" ? "\u2014" : hoursLabel(d.suggested)}</td>
                <td className="py-1.5 pr-2">{d.binding === "closed" ? "Closed" : d.binding}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{d.scheduled ? hoursLabel(d.scheduled) : "\u2014"}</td>
                <td className="py-1.5 text-right">{d.status === "closed" || d.status === "none" ? "\u2014" : <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone(d.status)}`}>{statusText(d)}</span>}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-zinc-200 font-semibold dark:border-zinc-700">
              <td className="py-1.5 pr-2">Week</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{money0(w.sales)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{hoursLabel(w.byPct)}</td>
              {S.productivityTarget !== "hpg" ? <td className="py-1.5 pr-2 text-right tabular-nums">{hoursLabel(w.bySplh)}</td> : null}
              {S.productivityTarget !== "splh" ? <td className="py-1.5 pr-2 text-right tabular-nums">{w.byHpg === null ? "\u2014" : hoursLabel(w.byHpg)}</td> : null}
              <td className="py-1.5 pr-2 text-right tabular-nums">{hoursLabel(w.suggested)}</td>
              <td className="py-1.5 pr-2">{w.binding}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{hoursLabel(w.scheduled ?? 0)}</td>
              <td className="py-1.5 text-right">{w.status === "none" ? "\u2014" : <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone(w.status)}`}>{statusText(w)}</span>}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Over = the schedule uses more hours than both targets allow (cut earlier or trim a shift); under = room in the budget (on a busy day, worth adding coverage). Within 3% or half an hour counts as on budget. The gaucho ratio and minimums still decide who is on the floor; this is the ceiling the forecast can pay for. The week is the sum of the days. Lunch = the AM crew&rsquo;s hours.
      </p>
    </section>
  );
}
