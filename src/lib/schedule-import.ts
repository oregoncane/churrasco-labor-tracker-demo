/**
 * Import a real weekly schedule into the churrasco tracker: one row per shift.
 *
 *   employee,position,date,start,end,wage
 *   Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
 *
 * Times may be "6:00pm", "6pm", "18:00" or "18:30"; an end earlier than the start runs past midnight.
 * Wage is optional (blank = the tracker's default rate for that position). Positions are matched by
 * name (Server/Waitstaff, Line Cook, General Manager, "Server training" ...) and mapped to the tracker's:
 * gaucho, server, host, busser, salad (the kitchen cook slot, so Line Cook lands here), dish, manager.
 * Pure: no React, no DOM.
 */
import type { PositionId } from "./churrasco";

export type ImportedShift = {
  person: string;
  /** The role text as it appeared in the file. */
  role: string;
  position: PositionId;
  training: boolean;
  mgmt: boolean;
  /** YYYY-MM-DD. */
  date: string;
  /** Minutes after midnight on `date`; end can be past 1440 (after midnight). */
  start: number;
  end: number;
  /** Hourly wage from the file; null = use the tracker's default for the position. */
  wage: number | null;
};

export type ImportResult = { shifts: ImportedShift[]; errors: string[]; warnings: string[] };

export const SCHEDULE_TEMPLATE_CSV = [
  "employee,position,date,start,end,wage",
  "Gaucho A,Gaucho,2026-12-11,5:00pm,9:30pm,17.13",
  "Gaucho B,Gaucho,2026-12-11,4:00pm,8:00pm,",
  "Server A,Server/Waitstaff,2026-12-11,4:30pm,8:30pm,17.13",
  "Server B,Server training,2026-12-11,5:00pm,8:00pm,18",
  "Cook A,Line Cook,2026-12-11,3:00pm,9:00pm,20",
  "Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18",
  "Manager A,Manager,2026-12-11,1:00pm,10:00pm,",
  "",
].join("\n");

/** Split one CSV line, honoring double quotes. */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") (out.push(cur), (cur = ""));
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Map a role name to a tracker position. Training is a flag on top (a trainee server is a server in training). */
export function mapPosition(role: string): { position: PositionId; training: boolean; mgmt: boolean } | null {
  const n = norm(role);
  if (!n) return null;
  const training = /train|trainee|traning|shadow/.test(n);
  const has = (...w: string[]) => w.some((x) => n.includes(x));
  if (has("manager", "mgr", "supervisor") || n === "gm" || n === "agm") return { position: "manager", training: false, mgmt: true };
  if (has("gaucho", "passador", "grill", "carver")) return { position: "gaucho", training, mgmt: false };
  if (has("host")) return { position: "host", training, mgmt: false };
  if (has("busser", "busboy", "bus", "runner", "foodrunner")) return { position: "busser", training, mgmt: false };
  if (has("dish", "pot")) return { position: "dish", training, mgmt: false };
  if (has("cook", "salad", "market", "prep", "kitchen", "chef", "sushi", "line")) return { position: "salad", training, mgmt: false };
  if (has("server", "waiter", "waitress", "waitstaff", "bartender", "bar")) return { position: "server", training, mgmt: false };
  return null;
}

/** "6:00pm", "6pm", "18:30" -> minutes after midnight, or null. */
export function parseTime(t: string): number | null {
  const m = t.trim().toLowerCase().replace(/\s+/g, "").match(/^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].startsWith("p") ? 12 : 0);
  } else if (h > 24) return null;
  return h * 60 + min;
}

function parseDate(t: string): string | null {
  const s = t.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return null;
}

/** Parse a schedule CSV (header row required: employee, position, date, start, end, optional wage). */
export function parseScheduleCsv(text: string): ImportResult {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const res: ImportResult = { shifts: [], errors: [], warnings: [] };
  if (!lines.length) return { ...res, errors: ["The file is empty."] };
  const head = splitCsv(lines[0]).map(norm);
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iName = col("employee", "name", "person", "staff");
  const iPos = col("position", "role", "job");
  const iDate = col("date", "day");
  const iStart = col("start", "in", "clockin", "starttime");
  const iEnd = col("end", "out", "clockout", "endtime");
  const iWage = col("wage", "rate", "hourlyrate", "payrate");
  const missing = [["employee", iName], ["position", iPos], ["date", iDate], ["start", iStart], ["end", iEnd]].filter(([, i]) => i === -1).map(([n]) => n);
  if (missing.length) return { ...res, errors: [`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Expected: employee, position, date, start, end, wage (optional).`] };
  for (let i = 1; i < lines.length; i++) {
    const c = splitCsv(lines[i]);
    const where = `Row ${i + 1}`;
    const person = c[iName] ?? "";
    const role = c[iPos] ?? "";
    const date = parseDate(c[iDate] ?? "");
    const s = parseTime(c[iStart] ?? "");
    let e = parseTime(c[iEnd] ?? "");
    if (!person) { res.errors.push(`${where}: no employee.`); continue; }
    const pos = mapPosition(role);
    if (!pos) { res.errors.push(`${where}: unknown position "${role}".`); continue; }
    if (!date) { res.errors.push(`${where}: date "${c[iDate] ?? ""}" is not YYYY-MM-DD or MM/DD/YYYY.`); continue; }
    if (s === null || e === null) { res.errors.push(`${where}: couldn't read the times "${c[iStart] ?? ""}" - "${c[iEnd] ?? ""}".`); continue; }
    if (e <= s) e += 24 * 60;
    if (e - s > 16 * 60) { res.errors.push(`${where}: a ${((e - s) / 60).toFixed(1)}-hour shift looks wrong.`); continue; }
    let wage: number | null = null;
    if (iWage >= 0 && (c[iWage] ?? "") !== "") {
      const w = Number(String(c[iWage]).replace(/[$,]/g, ""));
      if (Number.isFinite(w) && w > 0 && w < 500) wage = w;
      else if (!(Number.isFinite(w) && w === 0)) res.warnings.push(`${where}: wage "${c[iWage]}" ignored (default rate used).`);
    }
    res.shifts.push({ person, role, position: pos.position, training: pos.training, mgmt: pos.mgmt, date, start: s, end: e, wage });
  }
  const dates = [...new Set(res.shifts.map((x) => x.date))].sort();
  if (dates.length && Date.parse(dates[dates.length - 1]) - Date.parse(dates[0]) > 6 * 86_400_000) res.warnings.push(`The shifts span ${dates[0]} to ${dates[dates.length - 1]}; analysis shows one Mon-Sun week starting with the week of ${dates[0]}.`);
  if (!res.shifts.length && !res.errors.length) res.errors.push("No shifts found.");
  return res;
}

const hhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${(h % 12) || 12}:${String(m % 60).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
};

/** The imported schedule back out as CSV in the same format (round-trips through parseScheduleCsv). */
export function scheduleToCsv(shifts: ImportedShift[]): string {
  const q = (x: string) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const rows = [...shifts].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.person.localeCompare(b.person));
  return ["employee,position,date,start,end,wage", ...rows.map((s) => [q(s.person), q(s.role), s.date, hhmm(s.start), hhmm(s.end), s.wage ?? ""].join(","))].join("\n") + "\n";
}
