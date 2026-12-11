/**
 * A sample concept to try the tracker on: a sample churrascaria with dinner-only Mon-Thu, lunch and
 * dinner Fri-Sun, about 30-100 guests a day and a 10% non-rodizio mix, plus one real week's schedule
 * (names replaced with position labels; wages are the rates in the file, blank where the file had none).
 */
import { sanitizeSettings, type RequiredShift, type ServiceDay, type Settings, DEFAULT_SETTINGS } from "./churrasco";

export const CONCEPT_LABEL = "Sample Churrascaria concept (week of Dec 7, 2026)";

/**
 * Hours as given, exact to the half hour (grid index = hours after 10am): Mon-Thu 4-9pm; Fri 11:30am-2pm and
 * 4-9:30pm; Sat 11:30am-3pm and 4-9:30pm; Sun 11:30am-3pm and 4-8pm. Partial hours are prorated.
 */
export const CONCEPT_SERVICE: ServiceDay[] = [
  { lunch: null, dinner: [6, 11] }, // Mon 4-9pm
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] }, // Thu
  { lunch: [1.5, 4], dinner: [6, 11.5] }, // Fri 11:30-2, 4-9:30
  { lunch: [1.5, 5], dinner: [6, 11.5] }, // Sat 11:30-3, 4-9:30
  { lunch: [1.5, 5], dinner: [6, 10] }, // Sun 11:30-3, 4-8
];

export function conceptSettings(base: Settings = DEFAULT_SETTINGS): Settings {
  return sanitizeSettings({
    ...base,
    service: CONCEPT_SERVICE,
    guestsByDay: [30, 30, 30, 30, 100, 100, 60],
    guestsForOpenHours: true,
    // Guest mix and checks come from the scenario (CONCEPT_KIDS_SCENARIO / CONCEPT_MIX_SCENARIO).
    otState: "WA",
    // Targets: 30% all-in labor (managers and training included) and 0.6 labor hours per guest.
    targetPct: 0.3,
    budgetExcludeMgmt: false,
    hoursPerGuestTarget: 0.6,
    productivityTarget: "hpg",
    guestOverrides: [],
    hourShare: CONCEPT_HOUR_SHARE,
    ...CONCEPT_SERVICE_SCENARIO,
    // Hourly rates from the imported week's file (gauchos and servers $17.13, cooks about $20.30, dish $18); managers are
    // salaried (see CONCEPT_MANAGER_WEEKLY), so their wage below is only the salary-equivalent hourly rate.
    wages: { ...base.wages, gaucho: 17.13, server: 17.13, host: 17.13, salad: 20.3, dish: 18, manager: 36 },
    // Required shifts: Mon-Thu a cook 11am-4pm and a gaucho 3-6pm (prep/setup); Fri-Sun a cook and a gaucho 9am-3pm;
    // a server on at every service open.
    requiredShifts: [
      { id: "req-cook-wd", position: "salad", days: [true, true, true, true, false, false, false], start: 1, end: 6, label: "Prep cook" },
      { id: "req-gaucho-wd", position: "gaucho", days: [true, true, true, true, false, false, false], start: 5, end: 8, label: "Prep gaucho" },
      { id: "req-cook-we", position: "salad", days: [false, false, false, false, true, true, true], start: -1, end: 5, label: "Prep cook" },
      { id: "req-gaucho-we", position: "gaucho", days: [false, false, false, false, true, true, true], start: -1, end: 5, label: "Prep gaucho" },
      { id: "req-open-server", position: "server", days: [true, true, true, true, true, true, true], start: 0, end: 4, openingServer: true, label: "Server at every service open" },
      // Weekend dinner host, 5-8pm Fri-Sun (3 hours, covers the 5-7pm peak): the same host as your edited schedule.
      { id: "req-host-we", position: "host", days: [false, false, false, false, true, true, true], start: 7, end: 10, label: "Weekend dinner host 5-8pm" },
      // Weekend kitchen cut to two cook shifts a day: the 9-3 prep cook above, plus a second cook Fri 5-9pm, Sat 2-8pm, Sun 2-7pm.
      { id: "req-kitchen-fri", position: "salad", days: [false, false, false, false, true, false, false], start: 7, end: 11, fixedKitchen: true, label: "Weekend second cook (Fri 5-9pm)" },
      { id: "req-kitchen-sat", position: "salad", days: [false, false, false, false, false, true, false], start: 4, end: 10, fixedKitchen: true, label: "Weekend second cook (Sat 2-8pm)" },
      { id: "req-kitchen-sun", position: "salad", days: [false, false, false, false, false, false, true], start: 4, end: 9, fixedKitchen: true, label: "Weekend second cook (Sun 2-7pm)" },
    ],
    // Opening manager: 11am Mon-Thu, 9am Fri-Sun.
    managerStart: [1, 1, 1, 1, -1, -1, -1],
  });
}

/**
 * Hourly arrival curve for the concept (share of the day's guests per grid hour, 10am ... 9pm): dinner
 * ramps from the 4pm open, peaks 5-7pm and tapers to close; lunch on Fri-Sun keeps a midday bump.
 */
export const CONCEPT_HOUR_SHARE = [0, 0.04, 0.07, 0.05, 0.02, 0.01, 0.08, 0.18, 0.22, 0.17, 0.1, 0.06];

export const CONCEPT_SCHEDULE_CSV_ORIGINAL = `employee,position,date,start,end,wage
Manager A,Manager,2026-12-07,11:00am,10:00pm,
Cook C,Line Cook,2026-12-07,11:00am,4:00pm,20.0
Gaucho C,Gaucho,2026-12-07,3:00pm,7:00pm,17.13
Server C,Server/Waitstaff,2026-12-07,4:15pm,7:00pm,17.13
Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
Dish A,Dishwasher,2026-12-07,6:00pm,9:30pm,18.0
Server E,Server/Waitstaff,2026-12-07,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-08,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-08,11:00am,10:00pm,
Gaucho C,Gaucho,2026-12-08,3:00pm,7:00pm,17.13
Server E,Server/Waitstaff,2026-12-08,4:15pm,7:45pm,17.13
Dish A,Dishwasher,2026-12-08,5:00pm,9:00pm,18.0
Gaucho A,Gaucho,2026-12-08,6:00pm,9:30pm,
Server D,Server/Waitstaff,2026-12-08,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-09,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-09,11:00am,10:00pm,
Gaucho B,Gaucho,2026-12-09,3:00pm,7:30pm,17.13
Server B,Server/Waitstaff,2026-12-09,4:00pm,7:00pm,17.13
Cook A,Line Cook,2026-12-09,5:00pm,9:00pm,19.0
Gaucho D,Gaucho,2026-12-09,6:00pm,9:00pm,17.13
Server E,Server/Waitstaff,2026-12-09,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-10,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-10,11:00am,7:00pm,
Manager A,Manager,2026-12-10,1:00pm,10:00pm,
Gaucho C,Gaucho,2026-12-10,3:00pm,6:00pm,17.13
Server C,Server/Waitstaff,2026-12-10,4:15pm,7:00pm,17.13
Gaucho B,Gaucho,2026-12-10,5:00pm,9:00pm,17.13
Cook A,Line Cook,2026-12-10,6:00pm,8:30pm,19.0
Dish A,Dishwasher,2026-12-10,6:00pm,9:30pm,18.0
Server B,Server/Waitstaff,2026-12-10,6:00pm,9:30pm,17.13
Gaucho C,Gaucho,2026-12-11,9:00am,2:00pm,17.13
Cook C,Line Cook,2026-12-11,9:00am,4:00pm,20.0
General Manager,General Manager,2026-12-11,9:00am,8:00pm,
Manager A,Manager,2026-12-11,1:00pm,10:30pm,
Cook B,Line Cook,2026-12-11,2:00pm,9:00pm,22.0
Cook A,Line Cook,2026-12-11,3:00pm,7:00pm,19.0
Server C,Server/Waitstaff,2026-12-11,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-11,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18.0
Gaucho B,Gaucho,2026-12-11,5:00pm,9:30pm,17.13
Server D,Server/Waitstaff,2026-12-11,5:00pm,8:30pm,17.13
Gaucho D,Gaucho,2026-12-11,5:30pm,10:00pm,17.13
Host B,Host/Hostess,2026-12-11,5:30pm,7:30pm,17.13
Gaucho A,Gaucho,2026-12-11,6:00pm,10:30pm,
Server E,Server/Waitstaff,2026-12-11,6:00pm,8:00pm,17.13
Cook A,Line Cook,2026-12-12,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-12,9:00am,3:00pm,17.13
General Manager,General Manager,2026-12-12,9:00am,8:00pm,
Trainee A,Server training,2026-12-12,11:15am,3:00pm,18.0
Manager A,Manager,2026-12-12,12:00pm,10:30pm,
Cook B,Line Cook,2026-12-12,1:00pm,9:00pm,22.0
Dish A,Dishwasher,2026-12-12,3:00pm,9:00pm,18.0
Cook A,Line Cook,2026-12-12,4:00pm,8:00pm,19.0
Server C,Server/Waitstaff,2026-12-12,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-12,4:00pm,8:00pm,17.13
Server B,Server/Waitstaff,2026-12-12,4:30pm,8:30pm,17.13
Gaucho B,Gaucho,2026-12-12,5:00pm,9:30pm,17.13
Gaucho E,Gaucho,2026-12-12,5:00pm,8:30pm,
Gaucho A,Gaucho,2026-12-12,5:30pm,10:00pm,
Host A,Host/Hostess,2026-12-12,5:30pm,7:30pm,17.13
Server D,Server/Waitstaff,2026-12-12,5:30pm,9:30pm,17.13
Server E,Server/Waitstaff,2026-12-12,6:00pm,9:30pm,17.13
Server A,Server/Waitstaff,2026-12-12,7:00pm,10:00pm,17.13
Cook A,Line Cook,2026-12-13,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-13,9:00am,4:00pm,17.13
Manager A,Manager,2026-12-13,9:00am,9:00pm,
Cook B,Line Cook,2026-12-13,11:00am,8:00pm,22.0
Server A,Server/Waitstaff,2026-12-13,11:15am,3:00pm,17.13
Server A,Server training,2026-12-13,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-13,4:00pm,8:00pm,18.0
Gaucho B,Gaucho,2026-12-13,4:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-13,5:00pm,9:00pm,
Trainee A,Server training,2026-12-13,5:00pm,7:30pm,18.0
Server D,Server/Waitstaff,2026-12-13,5:00pm,8:30pm,17.13
`;

export const CONCEPT_SCHEDULE_CSV = `employee,position,date,start,end,wage
Manager A,Manager,2026-12-07,11:00am,10:00pm,
Cook C,Line Cook,2026-12-07,11:00am,4:00pm,20.0
Gaucho C,Gaucho,2026-12-07,3:00pm,7:00pm,17.13
Server C,Server/Waitstaff,2026-12-07,4:15pm,7:00pm,17.13
Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
Dish A,Dishwasher,2026-12-07,6:00pm,9:30pm,18.0
Server E,Server/Waitstaff,2026-12-07,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-08,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-08,11:00am,10:00pm,
Gaucho C,Gaucho,2026-12-08,3:00pm,7:00pm,17.13
Server E,Server/Waitstaff,2026-12-08,4:15pm,7:45pm,17.13
Dish A,Dishwasher,2026-12-08,5:00pm,9:00pm,18.0
Gaucho A,Gaucho,2026-12-08,6:00pm,9:30pm,
Server D,Server/Waitstaff,2026-12-08,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-09,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-09,11:00am,10:00pm,
Gaucho B,Gaucho,2026-12-09,3:00pm,7:30pm,17.13
Server B,Server/Waitstaff,2026-12-09,4:00pm,7:00pm,17.13
Cook A,Line Cook,2026-12-09,5:00pm,9:00pm,19.0
Gaucho D,Gaucho,2026-12-09,6:00pm,9:00pm,17.13
Server E,Server/Waitstaff,2026-12-09,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-10,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-10,11:00am,7:00pm,
Manager A,Manager,2026-12-10,1:00pm,10:00pm,
Gaucho C,Gaucho,2026-12-10,3:00pm,6:00pm,17.13
Server C,Server/Waitstaff,2026-12-10,4:15pm,7:00pm,17.13
Gaucho B,Gaucho,2026-12-10,5:00pm,9:00pm,17.13
Cook A,Line Cook,2026-12-10,6:00pm,8:30pm,19.0
Dish A,Dishwasher,2026-12-10,6:00pm,9:30pm,18.0
Server B,Server/Waitstaff,2026-12-10,6:00pm,9:30pm,17.13
Gaucho C,Gaucho,2026-12-11,9:00am,2:00pm,17.13
Cook C,Line Cook,2026-12-11,9:00am,4:00pm,20.0
General Manager,General Manager,2026-12-11,9:00am,8:00pm,
Manager A,Manager,2026-12-11,1:00pm,10:30pm,
Cook B,Line Cook,2026-12-11,2:00pm,9:00pm,22.0
Cook A,Line Cook,2026-12-11,3:00pm,7:00pm,19.0
Server C,Server/Waitstaff,2026-12-11,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-11,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18.0
Gaucho B,Gaucho,2026-12-11,5:00pm,9:30pm,17.13
Server D,Server/Waitstaff,2026-12-11,5:00pm,8:30pm,17.13
Gaucho D,Gaucho,2026-12-11,5:30pm,10:00pm,17.13
Host B,Host/Hostess,2026-12-11,5:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-11,6:00pm,10:30pm,
Server E,Server/Waitstaff,2026-12-11,6:00pm,8:00pm,17.13
Cook A,Line Cook,2026-12-12,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-12,9:00am,3:00pm,17.13
General Manager,General Manager,2026-12-12,9:00am,8:00pm,
Manager A,Manager,2026-12-12,12:00pm,10:30pm,
Cook B,Line Cook,2026-12-12,1:00pm,9:00pm,22.0
Dish A,Dishwasher,2026-12-12,3:00pm,9:00pm,18.0
Cook A,Line Cook,2026-12-12,4:00pm,8:00pm,19.0
Server C,Server/Waitstaff,2026-12-12,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-12,4:00pm,8:00pm,17.13
Server B,Server/Waitstaff,2026-12-12,4:30pm,8:30pm,17.13
Gaucho B,Gaucho,2026-12-12,5:00pm,9:30pm,17.13
Gaucho E,Gaucho,2026-12-12,5:00pm,8:30pm,
Gaucho A,Gaucho,2026-12-12,5:30pm,10:00pm,
Host A,Host/Hostess,2026-12-12,5:00pm,8:00pm,17.13
Server D,Server/Waitstaff,2026-12-12,5:30pm,9:30pm,17.13
Server E,Server/Waitstaff,2026-12-12,6:00pm,9:30pm,17.13
Server A,Server/Waitstaff,2026-12-12,7:00pm,10:00pm,17.13
Cook A,Line Cook,2026-12-13,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-13,9:00am,4:00pm,17.13
Manager A,Manager,2026-12-13,9:00am,9:00pm,
Cook B,Line Cook,2026-12-13,11:00am,8:00pm,22.0
Server A,Server/Waitstaff,2026-12-13,11:15am,3:00pm,17.13
Dish A,Dishwasher,2026-12-13,4:00pm,8:00pm,18.0
Gaucho B,Gaucho,2026-12-13,4:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-13,5:00pm,9:00pm,
Server D,Server/Waitstaff,2026-12-13,5:00pm,8:30pm,17.13
Host A,Host/Hostess,2026-12-13,5:00pm,8:00pm,17.13
`;

/** Weekend kitchen cut to two cook shifts a day (dishwashers unchanged), applied to the edited schedule (no training, 3-hour weekend host). */
export const CONCEPT_SCHEDULE_CSV_KITCHEN = `employee,position,date,start,end,wage
Manager A,Manager,2026-12-07,11:00am,10:00pm,
Cook C,Line Cook,2026-12-07,11:00am,4:00pm,20.0
Gaucho C,Gaucho,2026-12-07,3:00pm,7:00pm,17.13
Server C,Server/Waitstaff,2026-12-07,4:15pm,7:00pm,17.13
Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
Dish A,Dishwasher,2026-12-07,6:00pm,9:30pm,18.0
Server E,Server/Waitstaff,2026-12-07,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-08,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-08,11:00am,10:00pm,
Gaucho C,Gaucho,2026-12-08,3:00pm,7:00pm,17.13
Server E,Server/Waitstaff,2026-12-08,4:15pm,7:45pm,17.13
Dish A,Dishwasher,2026-12-08,5:00pm,9:00pm,18.0
Gaucho A,Gaucho,2026-12-08,6:00pm,9:30pm,
Server D,Server/Waitstaff,2026-12-08,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-09,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-09,11:00am,10:00pm,
Gaucho B,Gaucho,2026-12-09,3:00pm,7:30pm,17.13
Server B,Server/Waitstaff,2026-12-09,4:00pm,7:00pm,17.13
Cook A,Line Cook,2026-12-09,5:00pm,9:00pm,19.0
Gaucho D,Gaucho,2026-12-09,6:00pm,9:00pm,17.13
Server E,Server/Waitstaff,2026-12-09,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-10,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-10,11:00am,7:00pm,
Manager A,Manager,2026-12-10,1:00pm,10:00pm,
Gaucho C,Gaucho,2026-12-10,3:00pm,6:00pm,17.13
Server C,Server/Waitstaff,2026-12-10,4:15pm,7:00pm,17.13
Gaucho B,Gaucho,2026-12-10,5:00pm,9:00pm,17.13
Cook A,Line Cook,2026-12-10,6:00pm,8:30pm,19.0
Dish A,Dishwasher,2026-12-10,6:00pm,9:30pm,18.0
Server B,Server/Waitstaff,2026-12-10,6:00pm,9:30pm,17.13
Gaucho C,Gaucho,2026-12-11,9:00am,2:00pm,17.13
Cook C,Line Cook,2026-12-11,9:00am,3:00pm,20.0
Cook B,Line Cook,2026-12-11,5:00pm,9:00pm,22.0
General Manager,General Manager,2026-12-11,9:00am,8:00pm,
Manager A,Manager,2026-12-11,1:00pm,10:30pm,
Server C,Server/Waitstaff,2026-12-11,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-11,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18.0
Gaucho B,Gaucho,2026-12-11,5:00pm,9:30pm,17.13
Server D,Server/Waitstaff,2026-12-11,5:00pm,8:30pm,17.13
Gaucho D,Gaucho,2026-12-11,5:30pm,10:00pm,17.13
Host B,Host/Hostess,2026-12-11,5:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-11,6:00pm,10:30pm,
Server E,Server/Waitstaff,2026-12-11,6:00pm,8:00pm,17.13
Cook A,Line Cook,2026-12-12,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-12,9:00am,3:00pm,17.13
General Manager,General Manager,2026-12-12,9:00am,8:00pm,
Manager A,Manager,2026-12-12,12:00pm,10:30pm,
Cook B,Line Cook,2026-12-12,2:00pm,8:00pm,22.0
Dish A,Dishwasher,2026-12-12,3:00pm,9:00pm,18.0
Server C,Server/Waitstaff,2026-12-12,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-12,4:00pm,8:00pm,17.13
Server B,Server/Waitstaff,2026-12-12,4:30pm,8:30pm,17.13
Gaucho B,Gaucho,2026-12-12,5:00pm,9:30pm,17.13
Gaucho E,Gaucho,2026-12-12,5:00pm,8:30pm,
Gaucho A,Gaucho,2026-12-12,5:30pm,10:00pm,
Host A,Host/Hostess,2026-12-12,5:00pm,8:00pm,17.13
Server D,Server/Waitstaff,2026-12-12,5:30pm,9:30pm,17.13
Server E,Server/Waitstaff,2026-12-12,6:00pm,9:30pm,17.13
Server A,Server/Waitstaff,2026-12-12,7:00pm,10:00pm,17.13
Cook A,Line Cook,2026-12-13,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-13,9:00am,4:00pm,17.13
Manager A,Manager,2026-12-13,9:00am,9:00pm,
Cook B,Line Cook,2026-12-13,2:00pm,7:00pm,22.0
Server A,Server/Waitstaff,2026-12-13,11:15am,3:00pm,17.13
Dish A,Dishwasher,2026-12-13,4:00pm,8:00pm,18.0
Gaucho B,Gaucho,2026-12-13,4:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-13,5:00pm,9:00pm,
Server D,Server/Waitstaff,2026-12-13,5:00pm,8:30pm,17.13
Host A,Host/Hostess,2026-12-13,5:00pm,8:00pm,17.13
`;

/** The weekend kitchen cut applied to the original imported schedule (with training, 2-hour Fri/Sat host). */
export const CONCEPT_SCHEDULE_CSV_ORIGINAL_KITCHEN = `employee,position,date,start,end,wage
Manager A,Manager,2026-12-07,11:00am,10:00pm,
Cook C,Line Cook,2026-12-07,11:00am,4:00pm,20.0
Gaucho C,Gaucho,2026-12-07,3:00pm,7:00pm,17.13
Server C,Server/Waitstaff,2026-12-07,4:15pm,7:00pm,17.13
Gaucho A,Gaucho,2026-12-07,6:00pm,9:30pm,
Dish A,Dishwasher,2026-12-07,6:00pm,9:30pm,18.0
Server E,Server/Waitstaff,2026-12-07,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-08,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-08,11:00am,10:00pm,
Gaucho C,Gaucho,2026-12-08,3:00pm,7:00pm,17.13
Server E,Server/Waitstaff,2026-12-08,4:15pm,7:45pm,17.13
Dish A,Dishwasher,2026-12-08,5:00pm,9:00pm,18.0
Gaucho A,Gaucho,2026-12-08,6:00pm,9:30pm,
Server D,Server/Waitstaff,2026-12-08,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-09,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-09,11:00am,10:00pm,
Gaucho B,Gaucho,2026-12-09,3:00pm,7:30pm,17.13
Server B,Server/Waitstaff,2026-12-09,4:00pm,7:00pm,17.13
Cook A,Line Cook,2026-12-09,5:00pm,9:00pm,19.0
Gaucho D,Gaucho,2026-12-09,6:00pm,9:00pm,17.13
Server E,Server/Waitstaff,2026-12-09,6:00pm,8:00pm,17.13
Cook C,Line Cook,2026-12-10,11:00am,4:00pm,20.0
General Manager,General Manager,2026-12-10,11:00am,7:00pm,
Manager A,Manager,2026-12-10,1:00pm,10:00pm,
Gaucho C,Gaucho,2026-12-10,3:00pm,6:00pm,17.13
Server C,Server/Waitstaff,2026-12-10,4:15pm,7:00pm,17.13
Gaucho B,Gaucho,2026-12-10,5:00pm,9:00pm,17.13
Cook A,Line Cook,2026-12-10,6:00pm,8:30pm,19.0
Dish A,Dishwasher,2026-12-10,6:00pm,9:30pm,18.0
Server B,Server/Waitstaff,2026-12-10,6:00pm,9:30pm,17.13
Gaucho C,Gaucho,2026-12-11,9:00am,2:00pm,17.13
Cook C,Line Cook,2026-12-11,9:00am,3:00pm,20.0
Cook B,Line Cook,2026-12-11,5:00pm,9:00pm,22.0
General Manager,General Manager,2026-12-11,9:00am,8:00pm,
Manager A,Manager,2026-12-11,1:00pm,10:30pm,
Server C,Server/Waitstaff,2026-12-11,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-11,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-11,5:00pm,9:00pm,18.0
Gaucho B,Gaucho,2026-12-11,5:00pm,9:30pm,17.13
Server D,Server/Waitstaff,2026-12-11,5:00pm,8:30pm,17.13
Gaucho D,Gaucho,2026-12-11,5:30pm,10:00pm,17.13
Host B,Host/Hostess,2026-12-11,5:30pm,7:30pm,17.13
Gaucho A,Gaucho,2026-12-11,6:00pm,10:30pm,
Server E,Server/Waitstaff,2026-12-11,6:00pm,8:00pm,17.13
Cook A,Line Cook,2026-12-12,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-12,9:00am,3:00pm,17.13
General Manager,General Manager,2026-12-12,9:00am,8:00pm,
Trainee A,Server training,2026-12-12,11:15am,3:00pm,18.0
Manager A,Manager,2026-12-12,12:00pm,10:30pm,
Cook B,Line Cook,2026-12-12,2:00pm,8:00pm,22.0
Dish A,Dishwasher,2026-12-12,3:00pm,9:00pm,18.0
Server C,Server/Waitstaff,2026-12-12,4:00pm,8:00pm,17.13
Gaucho C,Gaucho,2026-12-12,4:00pm,8:00pm,17.13
Server B,Server/Waitstaff,2026-12-12,4:30pm,8:30pm,17.13
Gaucho B,Gaucho,2026-12-12,5:00pm,9:30pm,17.13
Gaucho E,Gaucho,2026-12-12,5:00pm,8:30pm,
Gaucho A,Gaucho,2026-12-12,5:30pm,10:00pm,
Host A,Host/Hostess,2026-12-12,5:30pm,7:30pm,17.13
Server D,Server/Waitstaff,2026-12-12,5:30pm,9:30pm,17.13
Server E,Server/Waitstaff,2026-12-12,6:00pm,9:30pm,17.13
Server A,Server/Waitstaff,2026-12-12,7:00pm,10:00pm,17.13
Cook A,Line Cook,2026-12-13,9:00am,3:00pm,19.0
Gaucho C,Gaucho,2026-12-13,9:00am,4:00pm,17.13
Manager A,Manager,2026-12-13,9:00am,9:00pm,
Cook B,Line Cook,2026-12-13,2:00pm,7:00pm,22.0
Server A,Server/Waitstaff,2026-12-13,11:15am,3:00pm,17.13
Server A,Server training,2026-12-13,4:00pm,8:00pm,17.13
Dish A,Dishwasher,2026-12-13,4:00pm,8:00pm,18.0
Gaucho B,Gaucho,2026-12-13,4:00pm,8:00pm,17.13
Gaucho A,Gaucho,2026-12-13,5:00pm,9:00pm,
Trainee A,Server training,2026-12-13,5:00pm,7:30pm,18.0
Server D,Server/Waitstaff,2026-12-13,5:00pm,8:30pm,17.13
`;


export type ConceptScenario = "service" | "kids" | "mix";

/**
 * Salaried managers: the salary equivalent the analysis already used, 104 scheduled manager hours x the $36/hr
 * default manager rate = $3,744 a week. (The schedule PDF prints $0.00 for both managers, so it has no pay to derive it from.)
 */
export const CONCEPT_MANAGER_WEEKLY = 3744;

type ScenarioFields = Pick<Settings, "coverMix" | "avgCheckOverride" | "kidsRodizioByDay" | "compKidsByDay" | "kidsCheck" | "lunchGuestsByDay" | "lunchRodizioByDay" | "managerWeeklySalary" | "hpgScope">;

/**
 * Previous scenario: the 380 weekly guests INCLUDE 40 kids' rodizio ($39.98 = half-price rodizio $34.98 + $5
 * drinks/dessert) and 20 comp children ($0); the other 320 are adults at $85 all-in, one dinner/lunch price, managers on
 * their hourly rate, labor hours per guest on everyone. Kids are split over the days in proportion to
 * 30/30/30/30/100/100/60 (largest remainder).
 */
export const CONCEPT_KIDS_SCENARIO: ScenarioFields = {
  coverMix: { child: 0, comp: 0, lightPicanha: 0, lightLamb: 0 },
  avgCheckOverride: 85,
  kidsRodizioByDay: [3, 3, 3, 3, 11, 11, 6],
  compKidsByDay: [2, 2, 2, 1, 5, 5, 3],
  kidsCheck: 39.98,
  lunchGuestsByDay: [null, null, null, null, null, null, null],
  lunchRodizioByDay: [null, null, null, null, null, null, null],
  managerWeeklySalary: null,
  hpgScope: "hourly",
};

/**
 * Current scenario: the kids scenario plus a real lunch/dinner split (Fri 10/90, Sat 15/85, Sun 15/45, Mon-Thu dinner only),
 * lunch rodizio prices (Fri $49.95, Sat and Sun $58.95; adults add the same $15.05 drinks/dessert as dinner = $65.00 and $74.00;
 * kids half the lunch price + $5 = $29.98 and $34.48), and salaried managers (fixed weekly pay, labor hours per guest on hourly staff only).
 */
export const CONCEPT_SERVICE_SCENARIO: ScenarioFields = {
  ...CONCEPT_KIDS_SCENARIO,
  lunchGuestsByDay: [null, null, null, null, 10, 15, 15],
  lunchRodizioByDay: [null, null, null, null, 49.95, 58.95, 58.95],
  managerWeeklySalary: CONCEPT_MANAGER_WEEKLY,
  hpgScope: "hourly",
};

/** Original scenario: all 380 guests priced by the cover mix (90% full rodizio, 5% child rodizio, 2% comp child, 2% light picanha, 1% light lamb) + $14 add-ons, about $79.82 a guest. */
export const CONCEPT_MIX_SCENARIO: ScenarioFields = {
  coverMix: { child: 0.05, comp: 0.02, lightPicanha: 0.02, lightLamb: 0.01 },
  avgCheckOverride: null,
  kidsRodizioByDay: [0, 0, 0, 0, 0, 0, 0],
  compKidsByDay: [0, 0, 0, 0, 0, 0, 0],
  kidsCheck: 39.98,
  lunchGuestsByDay: [null, null, null, null, null, null, null],
  lunchRodizioByDay: [null, null, null, null, null, null, null],
  managerWeeklySalary: null,
  hpgScope: "hourly",
};

const SCENARIOS: Record<ConceptScenario, ScenarioFields> = { service: CONCEPT_SERVICE_SCENARIO, kids: CONCEPT_KIDS_SCENARIO, mix: CONCEPT_MIX_SCENARIO };

/** Switch only the guest-mix / check / manager-pay part of the settings, leaving hours, staffing and targets alone. */
export function withConceptScenario(s: Settings, scenario: ConceptScenario): Settings {
  return sanitizeSettings({ ...s, ...SCENARIOS[scenario] });
}

/** Which concept scenario the settings match (null = custom). */
export function conceptScenarioOf(s: Settings): ConceptScenario | null {
  const arrEq = (a: (number | null)[] | undefined, b: (number | null)[]) => b.every((v, i) => (a?.[i] ?? null) === v);
  const same = (x: ScenarioFields) =>
    (s.avgCheckOverride ?? null) === x.avgCheckOverride &&
    (["child", "comp", "lightPicanha", "lightLamb"] as const).every((k) => Math.abs((s.coverMix?.[k] ?? 0) - x.coverMix[k]) < 1e-9) &&
    arrEq(s.kidsRodizioByDay, x.kidsRodizioByDay) &&
    arrEq(s.compKidsByDay, x.compKidsByDay) &&
    arrEq(s.lunchGuestsByDay, x.lunchGuestsByDay) &&
    arrEq(s.lunchRodizioByDay, x.lunchRodizioByDay) &&
    (s.managerWeeklySalary ?? null) === x.managerWeeklySalary;
  return (["service", "kids", "mix"] as const).find((k) => same(SCENARIOS[k])) ?? null;
}

/* ------------------------------------------------ concept schedule variants */

/**
 * Four versions of the concept's imported schedule, from two independent edits:
 *  - training/host edit: training shifts removed, and a 3-hour host 5-8pm on Fri, Sat and Sun dinner (was 5:30-7:30pm
 *    Fri and Sat, none on Sunday). The program gets the same weekend dinner host as a required shift.
 *  - weekend kitchen edit: the weekend Line Cook shifts become two cook shifts a day, Fri 9-3 and 5-9, Sat 9-3 and 2-8,
 *    Sun 9-3 and 2-7. Dishwashers are a separate position on the schedule and are left as they are. The program gets the
 *    same two cook shifts (the 9-3 prep cook plus a fixed second cook) instead of its salad-table cooks.
 *  "both" is the default; "original" is the schedule as imported.
 */
export type ConceptScheduleVariant = "both" | "edited" | "kitchen" | "original";
export const CONCEPT_WEEKEND_HOST_ID = "req-host-we";
export const CONCEPT_KITCHEN_ID_PREFIX = "req-kitchen-";
export const CONCEPT_SCHEDULE_LABELS: Record<ConceptScheduleVariant, string> = {
  both: `${CONCEPT_LABEL} \u2014 no training, 3-hour weekend host 5-8pm, weekend kitchen 2 cook shifts`,
  edited: `${CONCEPT_LABEL} \u2014 no training, 3-hour weekend host 5-8pm`,
  kitchen: `${CONCEPT_LABEL} \u2014 weekend kitchen 2 cook shifts (with training, 2-hour Fri/Sat host)`,
  original: `${CONCEPT_LABEL} \u2014 previous schedule (with training, 2-hour Fri/Sat host)`,
};
export const CONCEPT_SCHEDULE_VARIANTS: ConceptScheduleVariant[] = ["both", "edited", "kitchen", "original"];
export const variantHasTrainingHostEdit = (v: ConceptScheduleVariant) => v === "both" || v === "edited";
export const variantHasKitchenEdit = (v: ConceptScheduleVariant) => v === "both" || v === "kitchen";

export function conceptScheduleCsv(variant: ConceptScheduleVariant): string {
  if (variant === "both") return CONCEPT_SCHEDULE_CSV_KITCHEN;
  if (variant === "kitchen") return CONCEPT_SCHEDULE_CSV_ORIGINAL_KITCHEN;
  if (variant === "edited") return CONCEPT_SCHEDULE_CSV;
  return CONCEPT_SCHEDULE_CSV_ORIGINAL;
}

/** Add or drop the required weekend dinner host and the fixed weekend second-cook shifts to match the schedule variant. */
export function withConceptScheduleVariant(s: Settings, variant: ConceptScheduleVariant): Settings {
  const base = conceptSettings();
  const isHost = (r: RequiredShift) => r.id === CONCEPT_WEEKEND_HOST_ID;
  const isKitchen = (r: RequiredShift) => r.id.startsWith(CONCEPT_KITCHEN_ID_PREFIX);
  const kept = s.requiredShifts.filter((r) => !isHost(r) && !isKitchen(r));
  const host = variantHasTrainingHostEdit(variant) ? base.requiredShifts.filter(isHost) : [];
  const kitchen = variantHasKitchenEdit(variant) ? base.requiredShifts.filter(isKitchen) : [];
  return sanitizeSettings({ ...s, requiredShifts: [...kept, ...host, ...kitchen] });
}

/** Which concept schedule variant a schedule label belongs to (null = not a concept schedule). */
export function conceptScheduleVariantOf(label: string | undefined | null): ConceptScheduleVariant | null {
  if (!label || !label.startsWith(CONCEPT_LABEL)) return null;
  return CONCEPT_SCHEDULE_VARIANTS.find((v) => CONCEPT_SCHEDULE_LABELS[v] === label) ?? "both";
}
