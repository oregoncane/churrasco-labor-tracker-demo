import { useEffect, useMemo, useState } from "react";
import ChurrascoDemo from "./ChurrascoDemo";
import { LocationCompare } from "./Locations";
import { Breakdown, RulesPanel, ScheduleBuilder } from "./Planner";
import { DEFAULT_SETTINGS, planWeek, sanitizeSettings, type Settings } from "./lib/churrasco";
import { HoursBudgetCard, thisMonday } from "./ServicePanels";
import { SchedulePanel, type ImportedSchedule } from "./SchedulePanel";
import { CONCEPT_SCHEDULE_LABELS, conceptScheduleCsv, conceptSettings, withConceptScheduleVariant, type ConceptScheduleVariant } from "./lib/concept";
import { parseScheduleCsv } from "./lib/schedule-import";

const KEY = "churrasco-labor-settings-v1";
const LINKS = [
  ["Labor Tracker", "https://oregoncane.github.io/labor-tracker-demo/"],
  ["Churrasco Meat Cost", "https://oregoncane.github.io/churrasco-meat-cost-demo/"],
  ["Food Cost Tracker", "https://oregoncane.github.io/food-cost-demo/"],
];

const SCHED_KEY = "churrasco-labor-schedule-v1";
function loadSchedule(): ImportedSchedule | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SCHED_KEY) ?? "null");
    return raw && Array.isArray(raw.shifts) && raw.shifts.length ? { label: String(raw.label ?? "imported schedule"), shifts: raw.shifts } : null;
  } catch {
    return null;
  }
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [day, setDay] = useState(5); // Saturday
  const [schedule, setSchedule] = useState<ImportedSchedule | null>(loadSchedule);
  useEffect(() => {
    try {
      if (schedule) localStorage.setItem(SCHED_KEY, JSON.stringify(schedule));
      else localStorage.removeItem(SCHED_KEY);
    } catch {
      /* private mode */
    }
  }, [schedule]);
  // The sample concept: by default "both" edits (no training, 3-hour weekend host 5-8pm, weekend kitchen cut to two cook
  // shifts a day); the other variants undo one or both edits, down to the original imported schedule.
  const loadConcept = (variant: ConceptScheduleVariant = "both") => {
    setSettings(withConceptScheduleVariant(conceptSettings(), variant));
    setSchedule({ label: CONCEPT_SCHEDULE_LABELS[variant], shifts: parseScheduleCsv(conceptScheduleCsv(variant)).shifts });
  };
  // A link ending in #/concept opens the demo with the sample concept loaded.
  useEffect(() => {
    if (window.location.hash === "#/concept") {
      loadConcept();
      history.replaceState(null, "", window.location.pathname + window.location.search + "#your-schedule");
      setTimeout(() => document.getElementById("your-schedule")?.scrollIntoView(), 300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* private mode */
    }
  }, [settings]);
  const monday = useMemo(() => thisMonday(), []);
  const budgetPlans = useMemo(() => planWeek(settings, monday).days, [settings, monday]);
  const openDay = (d: number) => {
    setDay(d);
    requestAnimationFrame(() => document.getElementById("live")?.scrollIntoView({ behavior: "smooth" }));
  };
  const link = "font-medium text-emerald-700 hover:underline dark:text-emerald-400";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-7 w-7" />
            <span className="text-lg font-semibold tracking-tight">Churrasco Labor Tracker</span>
          </div>
          <div className="flex items-center gap-3">
            {LINKS.map(([l, href]) => (
              <a key={href} href={href} className={`hidden text-sm lg:inline ${link}`}>{l} demo &rarr;</a>
            ))}
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950 dark:text-amber-300">Live demo</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:space-y-8 sm:px-6 sm:py-12">
        <section>
          <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">Labor for a churrascaria, staffed by the gaucho ratio.</h1>
          <p className="mt-4 max-w-2xl text-base text-zinc-600 sm:text-lg dark:text-zinc-400">
            Real-time guests and sales versus forecast for a Brazilian steakhouse, with staffing built the way a rodizio floor runs: 2 gauchos and 2 servers for every 50 guests, a salad-table cook AM and PM, one dishwasher, more hands and a host and busser on weekends, and a manager always on the books. Leave manager and training labor out of the day view while the weekly and monthly numbers still carry them. Same sample restaurant as the{" "}
            <a href={LINKS[1][1]} className={link}>Churrasco Meat Cost demo</a>: {"$69.95"} rodizio, about 5,300 guests a month.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
            <a href="#rules" className={link}>Staffing rules &darr;</a>
            <a href="#hours-of-service" className={link}>Hours &amp; overtime &darr;</a>
            <a href="#builder" className={link}>Schedule Builder &darr;</a>
            <a href="#hours-budget" className={link}>Suggested hours &darr;</a>
            <a href="#your-schedule" className={link}>Your schedule &darr;</a>
            <a href="#live" className={link}>Live shift &darr;</a>
            <a href="#breakdown" className={link}>Weekly &amp; monthly &darr;</a>
            <a href="#prime" className={link}>Labor per guest &darr;</a>
            <a href="#pace" className={link}>Passador pace &darr;</a>
            <a href="#locations" className={link}>Locations &darr;</a>
          </p>
        </section>

        <RulesPanel settings={settings} onChange={setSettings} />
        <ScheduleBuilder settings={settings} onOpenDay={openDay} onChange={setSettings} />
        <HoursBudgetCard settings={settings} onChange={setSettings} plans={budgetPlans} />
        <SchedulePanel settings={settings} schedule={schedule} onSchedule={setSchedule} onLoadConcept={loadConcept} onSettings={setSettings} />
        <div id="live" className="scroll-mt-4">
          <ChurrascoDemo key={`${day}-${JSON.stringify(settings)}`} settings={settings} day={day} onDay={setDay} />
        </div>
        <Breakdown settings={settings} />
        <LocationCompare settings={settings} />
      </main>

      <footer className="border-t border-zinc-200 py-5 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        <p>Demo with sample data. Settings stay in this browser; nothing is sent anywhere.</p>
        <p className="mt-1">
          Also try the{" "}
          {LINKS.map(([l, href], i) => (
            <span key={href}>
              <a href={href} className={link}>{l} demo</a>
              {i < LINKS.length - 1 ? ", " : "."}
            </span>
          ))}
        </p>
      </footer>
    </div>
  );
}
