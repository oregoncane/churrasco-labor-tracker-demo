/**
 * A sample concept to try the tracker on: a sample churrascaria with dinner-only Mon-Thu, lunch and
 * dinner Fri-Sun, about 30-100 guests a day and a 10% non-rodizio mix, plus one real week's schedule
 * (names replaced with position labels; wages are the rates in the file, blank where the file had none).
 */
import { sanitizeSettings, type ServiceDay, type Settings, DEFAULT_SETTINGS } from "./churrasco";

export const CONCEPT_LABEL = "Sample Churrascaria concept (week of Dec 7, 2026)";

/**
 * Hours as given: Mon-Thu 4-9pm; Fri 11:30am-2pm and 4-9:30pm; Sat 11:30am-3pm and 4-9:30pm; Sun 11:30am-3pm
 * and 4-8pm. The tracker plans on whole hours, so half-hour edges are rounded OUT to the grid (11:30 -> 11am,
 * 9:30pm -> 10pm); guests are given for the hours open, so the rounding only shifts them slightly in time.
 */
export const CONCEPT_SERVICE: ServiceDay[] = [
  { lunch: null, dinner: [6, 11] }, // Mon 4-9pm
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] },
  { lunch: null, dinner: [6, 11] }, // Thu
  { lunch: [1, 4], dinner: [6, 12] }, // Fri 11:30-2, 4-9:30
  { lunch: [1, 5], dinner: [6, 12] }, // Sat 11:30-3, 4-9:30
  { lunch: [1, 5], dinner: [6, 10] }, // Sun 11:30-3, 4-8
];

export function conceptSettings(base: Settings = DEFAULT_SETTINGS): Settings {
  return sanitizeSettings({
    ...base,
    service: CONCEPT_SERVICE,
    guestsByDay: [30, 30, 30, 30, 100, 100, 60],
    guestsForOpenHours: true,
    // 90% full rodizio; the other 10%: 5% child rodizio, 2% comp child, 2% light picanha, 1% light lamb.
    coverMix: { child: 0.05, comp: 0.02, lightPicanha: 0.02, lightLamb: 0.01 },
    otState: "WA",
    guestOverrides: [],
  });
}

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
