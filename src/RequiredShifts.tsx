/**
 * Required (fixed) shifts: shifts the builder always includes (prep cooks, setup gauchos ...), the
 * "a server at every service open" rule, and the opening manager's start time. Plus the editable hourly
 * guest arrival curve.
 */
import * as C from "./lib/churrasco";
import { btnSm, field } from "./ui";

const TIMES: number[] = [];
for (let h = C.GRID_MIN; h <= C.CLOSE + 1e-9; h += C.SERVICE_STEP) TIMES.push(Math.round(h * 4) / 4);

function TimeSelect({ label, value, onChange, allowNone }: { label: string; value: number | null; onChange: (v: number | null) => void; allowNone?: boolean }) {
  return (
    <select aria-label={label} className="rounded-md border border-zinc-300 bg-white px-1.5 py-1 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100" value={value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}>
      {allowNone ? <option value="">Setup hour</option> : null}
      {TIMES.map((h) => <option key={h} value={h}>{C.hourName(h)}</option>)}
    </select>
  );
}

export function RequiredShiftsGroup({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const set = (patch: Partial<C.Settings>) => onChange(C.sanitizeSettings({ ...S, ...patch }));
  const rows = S.requiredShifts;
  const update = (id: string, patch: Partial<C.RequiredShift>) => set({ requiredShifts: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addRow = () => set({ requiredShifts: [...rows, { id: `req-${Date.now().toString(36)}`, position: "salad", days: C.DAYS.map(() => true), start: 1, end: 6 }] });
  const hasOpeningServer = rows.some((r) => r.openingServer);
  return (
    <fieldset className="min-w-0 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700" id="required-shifts">
      <legend className="px-1 text-sm font-semibold">Required shifts</legend>
      <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
        Fixed shifts the builder always schedules and counts in labor and the hours budget (prep cooks, setup gauchos), even outside the 10am&ndash;10pm grid. &ldquo;Server at every service open&rdquo; puts a server on at each lunch and dinner open time, for the server minimum shift ({S.minShiftHours} hrs) or until that service closes if sooner, and only when no other server is already on then.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm" aria-label="Required shifts">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="py-1 pr-2 font-medium">Position</th>
              <th className="py-1 pr-2 font-medium">Start</th>
              <th className="py-1 pr-2 font-medium">End</th>
              {C.DAY_SHORT.map((d) => <th key={d} className="px-1 py-1 text-center font-medium">{d}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5 pr-2">
                  {r.openingServer ? (
                    <span className="font-medium">Server at every service open</span>
                  ) : (
                    <select aria-label="Required shift position" className={field} value={r.position} onChange={(e) => update(r.id, { position: e.target.value as C.PositionId })}>
                      {C.POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  )}
                </td>
                <td className="py-1.5 pr-2">{r.openingServer ? <span className="text-xs text-zinc-500">service open</span> : <TimeSelect label="Required shift start" value={r.start} onChange={(v) => v !== null && update(r.id, { start: v })} />}</td>
                <td className="py-1.5 pr-2">{r.openingServer ? <span className="text-xs text-zinc-500">+{S.minShiftHours} hrs</span> : <TimeSelect label="Required shift end" value={r.end} onChange={(v) => v !== null && update(r.id, { end: v })} />}</td>
                {C.DAYS.map((d, i) => (
                  <td key={d} className="px-1 py-1.5 text-center">
                    <input type="checkbox" className="h-4 w-4 accent-emerald-600" aria-label={`${r.openingServer ? "Server at every service open" : "Required shift"} ${d}`} checked={r.days[i]} onChange={(e) => update(r.id, { days: r.days.map((x, j) => (j === i ? e.target.checked : x)) })} />
                  </td>
                ))}
                <td className="py-1.5 text-right"><button type="button" className="text-xs text-zinc-500 hover:underline" onClick={() => set({ requiredShifts: rows.filter((x) => x.id !== r.id) })}>remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btnSm} onClick={addRow}>+ Add required shift</button>
        {!hasOpeningServer ? (
          <button type="button" className={btnSm} onClick={() => set({ requiredShifts: [...rows, { id: `open-server-${Date.now().toString(36)}`, position: "server", days: C.DAYS.map(() => true), start: 0, end: 4, openingServer: true }] })}>+ Server at every service open</button>
        ) : null}
      </div>
      <div className="mt-3">
        <div className="text-sm font-medium">Opening manager starts</div>
        <p className="text-xs text-zinc-500">The first manager of the day starts at this time (default: the crew&rsquo;s setup hour, one hour before service).</p>
        <div className="mt-1 flex flex-wrap gap-3">
          {C.DAYS.map((d, i) => (
            <label key={d} className="text-xs">
              <span className="mb-0.5 block text-zinc-600 dark:text-zinc-400">{C.DAY_SHORT[i]}</span>
              <TimeSelect label={`${d} opening manager starts`} value={S.managerStart[i] ?? null} allowNone onChange={(v) => set({ managerStart: S.managerStart.map((x, j) => (j === i ? v : x)) })} />
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

export function HourlyCurveGroup({ settings: S, onChange }: { settings: C.Settings; onChange: (s: C.Settings) => void }) {
  const total = S.hourShare.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const pctOf = (x: number) => Math.round((Math.max(0, x) / total) * 1000) / 10;
  const max = Math.max(...S.hourShare, 0.0001);
  return (
    <fieldset className="min-w-0 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700" id="hourly-curve">
      <legend className="px-1 text-sm font-semibold">Hourly guest curve</legend>
      <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
        Share of the day&rsquo;s guests arriving in each hour (normalized to 100%). Closed hours get none. Guests in the room (arrivals plus those still dining, {S.dwellMinutes} min stay) drive the gaucho and server staffing.
      </p>
      <div className="flex items-end gap-1 overflow-x-auto">
        {C.HOUR_LABELS.map((l, h) => (
          <label key={l} className="flex min-w-[3.2rem] flex-1 flex-col items-center gap-1 text-xs">
            <span className="w-full rounded-t bg-emerald-500/70" style={{ height: `${Math.max(2, (S.hourShare[h] / max) * 56)}px` }} aria-hidden />
            <input
              type="number"
              min={0}
              step={1}
              aria-label={`Arrival share ${l}`}
              className="w-14 rounded-md border border-zinc-300 bg-white px-1 py-0.5 text-right text-xs tabular-nums dark:border-zinc-700 dark:bg-zinc-950"
              value={pctOf(S.hourShare[h])}
              disabled={h < C.SETUP_HOURS}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v) || v < 0 || v >= 100) return;
                // Set this hour's share to v% of the day; the other hours keep their proportions.
                const f = v / 100;
                const others = total - Math.max(0, S.hourShare[h]);
                const x = others > 0 ? (f * others) / (1 - f) : f;
                onChange(C.sanitizeSettings({ ...S, hourShare: S.hourShare.map((y, i) => (i === h ? x : y)) }));
              }}
            />
            <span className="text-zinc-500">{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
