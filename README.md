# Churrasco Labor Tracker: Live Demo

Labor tracking for a Brazilian steakhouse (rodizio). It builds staffing from the gaucho ratio, tracks guests and sales against forecast in real time, handles send-home and call-in decisions, and lets you leave manager and training labor out of the day view while the weekly and monthly numbers still carry them. It also tracks passador pace (skewers per gaucho-hour and cut rotation), ties labor to covers (labor per guest, guests per gaucho-hour, prime cost per guest with meat), and compares locations. It uses sample data and has no backend.

**Live demo:** https://oregoncane.github.io/churrasco-labor-tracker-demo/

It uses the same sample restaurant as the [Churrasco Meat Cost demo](https://oregoncane.github.io/churrasco-meat-cost-demo/): $69.95 rodizio and about 5,300 guests a month. Companion demos: [Labor Tracker](https://oregoncane.github.io/labor-tracker-demo/) and [Food Cost Tracker](https://oregoncane.github.io/food-cost-demo/).

## Staffing rules (all editable)

- **Gauchos and servers:** 2 gauchos and 2 servers cover up to 50 guests in the room. Staff are added in steps of 25 guests (one more each) or 50 guests (two more each). Guests in the room are worked out from hourly arrivals and a 90-minute stay.
- **Salad/market table cook:** one AM and one PM.
- **Dishwasher:** one.
- **Weekends (Fri–Sun):** one extra gaucho. Host and busser are on by default for weekends and off for weekdays. A trainee gaucho works weekend dinners and is flagged as training.
- **Manager:** always scheduled (AM and PM) and always costed.
- **Sales:** guests × rodizio price, plus an optional bar/add-on average per guest. Lunch pricing is optional.
- **Prime cost & pace:** meat cost per guest (sample default $14.18, the Meat Cost demo's default mix), a prime cost target (labor + meat, % of sales) and the healthy passador pace band (10–22 skewers per gaucho-hour).

## Hours of service, overtime by state, guest adjustments and suggested hours

- **Hours of service** (Staffing rules): for each weekday, lunch on/off with open and close inside 11am–4pm, and dinner on/off inside 4pm–10pm, or closed. There are presets for closed Mondays, dinner only Mon–Thu, and a split lunch 11–2 / dinner 5–10. Each crew comes in an hour before its service for setup (none when dinner follows lunch straight on). Closed hours get no guests and no shifts. The Mon–Sun guest forecast is for a full lunch-and-dinner day, so closing a service drops its share of guests. The default (11am–10pm daily) gives the same numbers as before.
- **Overtime by state** (`src/lib/overtime.ts`, shared with the regular Labor Tracker). Federal 1.5x over 40 hrs/week is the default. California: 1.5x over 8 hrs/day, 2x over 12, and on the 7th straight day 1.5x for the first 8 and 2x after. Alaska: 1.5x over 8. Nevada: 1.5x over 8 only under 1.5x the state minimum wage (editable). Colorado: 1.5x over 12. Weekly overtime counts only regular hours, so no hour is counted twice. The week plan hands each shift to a person (up to 5 shifts a week), so nobody goes over 40, into daily overtime or onto a 7th straight day, and it caps shifts at the daily line with a warning. Each shift carries where overtime starts for its person, and the live shift (call-ins, overtime alerts, costs) and the shift summary price overtime by the rule, which is shown on screen and in the summary. The old flat "Overtime after" setting is gone; saved settings and old summary links still load.
- **Guest forecast & manual adjustments** (Schedule Builder, this week Mon–Sun with dates): type guests for lunch, dinner or the whole day, or a % bump, and tag the day Holiday, Private party, Banquet/event and so on. Sales follow from the cover price and add-ons. Adjusted cells turn amber and show the original forecast, with a × reset per cell and Reset all. Adjustments are kept by date (in this browser), so the live shift, the week breakdown and the month breakdown use them on those dates only.
- **Suggested labor hours** (`hoursBudget` in `src/lib/churrasco.ts` on top of `src/lib/labor-budget.ts`): for each day and the week, hours at labor % = sales × target ÷ average hourly rate, and hours at SPLH = sales ÷ the SPLH target (editable, default $150). The lower of the two is suggested, with which one binds and a lunch/dinner split, and compared to the Schedule Builder's hours as over or under. By default, managers and trainees are left out like the live day view: the 13% day target, the hourly staff's rate and hourly hours (managers are treated as salaried overhead). Untick the box to count everyone at the 16% all-in target.

## Test it on a schedule ("Your schedule vs the tracker")

- **Import:** upload or paste a CSV with `employee, position, date, start, end, wage` (wage optional; times like `6:00pm` or `18:00`; an end before the start runs past midnight). There's a template to download. Positions are matched by name: Gaucho, Server/Waitstaff, Host, Busser, Dishwasher, Manager / General Manager (management, treated as salaried and exempt), anything with "training" is flagged as training, and Line Cook lands in the kitchen cook slot. Blank wages use the tracker's default rate for the position. The imported schedule is saved in this browser and can be downloaded again.
- **Analysis** (`src/lib/schedule-compare.ts`): for each day and the week, forecast guests and sales, scheduled hours (hourly staff, with manager and training on their own lines), the hours labor % and SPLH suggest and which binds, over/under, labor % and SPLH of your schedule, the hours the tracker's own staffing rules would schedule, overtime by the chosen state's rule (per person across the week), and each position's hours against what the rules ask for (setup to close, from guests in the room), with hours short, extra, and outside setup-to-close. It writes plain-language findings.
- **Cover mix and guests for open hours:** Pricing has a cover mix (child rodizio, comp child, light picanha, light lamb, at the Meat Cost demo's prices; the rest are full rodizio), and the guest forecast can be set to "guests for the hours I'm open" so a number like "30 on a dinner-only Monday" is used as given.
- **Load sample concept** (or open `#/concept`): the Sample Churrascaria concept: dinner-only Mon–Thu 4–9pm; Fri 11:30am–2pm & 4–9:30pm; Sat 11:30am–3pm & 4–9:30pm; Sun 11:30am–3pm & 4–8pm (exact half hours, prorated); 30/30/30/30/100/100/60 guests, which include 40 kids' rodizio ($39.98 = half-price rodizio $34.98 + $5 drinks/dessert) and 20 comp children ($0), with the other 320 adults at $85 all-in; a lunch/dinner split (Fri 10/90, Sat 15/85, Sun 15/45, Mon–Thu dinner only) with lunch rodizio prices (Fri $49.95, Sat/Sun $58.95; adults +$15.05 drinks/dessert = $65.00 / $74.00, kids half + $5 = $29.98 / $34.48); salaried managers ($3,744 a week, fixed; labor hours per guest on hourly staff only) (the Guest types panel has toggles back to the previous $85-only scenario and the original cover-mix pricing, about $79.82 a guest); Washington overtime; targets of 30% all-in labor and 0.6 labor hours per guest; required prep shifts (Mon–Thu cook 11am–4pm and gaucho 3–6pm, Fri–Sun cook and gaucho 9am–3pm), a server at every service open, opening manager 11am Mon–Thu / 9am Fri–Sun; a dinner curve peaking 5–7pm; and one sample week's schedule with names replaced by position labels.

## What's in it

- **Schedule Builder:** builds this week from the guest forecast (with any manual adjustments), the rules and your hours of service, with separate lunch and dinner shifts so no one hits overtime. It shows the shift chart for each day.
- **Live shift:** guests and sales vs forecast with a re-forecast, gaucho coverage by hour, and send home / call in. Shows labor $ or hours, by department (Gauchos / FOH / Kitchen / Mgmt / Training), with alerts.
- **Manager and training toggle:** takes them out of the day's labor $, labor % and the send-home math. Both numbers are always shown, e.g. "Day labor (excl. mgmt & training) 11.1% | All-in 13.7%".
- **Labor per guest & prime cost (live shift):** guests per gaucho-hour, labor per guest (day view or all-in, following the toggle), meat cost per guest and prime cost per guest, to date, scheduled and projected. Meat cost per guest is an input (sample default from the Meat Cost demo).
- **Passador pace (live shift):** skewers served per gaucho-hour, premium share of skewers against plan, and a rotation table by cut (skewers per hour per 100 guests in the room against plan). Guidance pushes lower-cost cuts early while the room fills, paces premium cuts (picanha, filet, beef ancho, lamb chops), and flags premium cuts running more than 20% over plan and gauchos running outside the pace band. Hot premium cuts and stretched gauchos also raise a live alert and land in the shift summary timeline. **Skewer counts are sample data** derived from the guest model, not a real tally.
- **Weekly and monthly breakdown:** hourly, manager, training and total lines, always including manager and training, plus labor per guest, guests per gaucho-hour and prime cost per guest.
- **Location comparison:** one week at four sample locations (Downtown is your own settings; the others are sample variants run through the same staffing model), ranked by prime cost per guest, labor per guest or guests per gaucho-hour.
- **Shift summary (one button):** a shareable one-page synopsis that opens in a new tab. It covers:
  - labor vs schedule by department, including overtime
  - guests and sales vs forecast
  - labor % and SPLH
  - a timeline of how the team reacted, with the outcome
  - labor per guest, guests per gaucho-hour, meat cost per guest and prime cost per guest, and a passador pace table
  - week to date and month to date against an editable labor budget ($ or %), with pace projections, plus labor per guest, guests per gaucho-hour and prime cost per guest to date and at pace
  - manager notes

  The data is compressed into the URL hash (`#/summary/...`), so the link works on a static host and can be copied, shared or printed to PDF.

## Develop

```bash
npm ci
npm run dev     # local dev server
npm test        # staffing rules, toggle math, summary encoding, passador pace, labor per guest, locations
npm run build
./scripts/deploy.sh   # publishes dist/ to the gh-pages branch
```

## How the new numbers are defined

- **Skewer:** one skewer trip out to the floor, about 10 oz of cooked meat carved. A guest eats about 16 oz over a 90-minute stay, so about 1.07 skewer trips per guest-hour in the room.
- **Rotation:** skewers of a cut per hour per 100 guests in the room, so busy and slow hours compare. Plan = the cut's share of the mix, with premium cuts planned at 70% while the room is still filling (more guests seated than last hour).
- **Guests per gaucho-hour:** guests ÷ paid gaucho hours (trainees excluded; setup and lull hours included).
- **Labor per guest:** labor ÷ guests. Prime cost per guest: all-in labor per guest + meat cost per guest.
- The shareable link now also carries meat cost per guest, passador pace and gaucho hours. Older links still open; the new sections only show when the data is in the link.

Stack: Vite, React, TypeScript, Tailwind CSS v4, Vitest, lz-string.

### Half-hour hours of service, required shifts, labor hours per guest

- **Quarter-hour opens and closes:** the Hours of service selects offer :00, :15, :30 and :45. Staffing is worked out in 15-minute slots, the hourly arrival curve is prorated by the open part of each hour, and shift costs prorate mid-hour edges.
- **Required shifts** (`#required-shifts`): an editable list of fixed shifts (position, days, start/end from 6am) that the builder always schedules and counts. "Server at every service open" adds a server at each lunch and dinner open for the server minimum shift (4 hrs by default) or until that service closes, only if no server is already on. "Opening manager starts" sets when the first manager of the day comes in.
- **Hourly guest curve** (`#hourly-curve`): editable arrival shares per hour.
- **Suggested labor hours:** a productivity target selector: SPLH, labor hours per guest (hours = guests × target), or both. The labor % target is labeled hourly-only or all-in depending on the "leave manager & training out" checkbox; all-in uses everyone's average rate and hours.

### Lunch/dinner split, per-service checks, salaried managers, program schedule

- **Per-service guests and checks:** `lunchGuestsByDay` splits a day's guests between lunch and dinner (dinner gets the rest); `lunchRodizioByDay` sets a lunch rodizio price per day. Adults at lunch pay the lunch price plus the same drinks/dessert add-on dinner implies; kids at lunch pay half the lunch price (to the cent) plus the same kids' add-on. Kids and comp children are split between services in proportion to guests (whole children, ties to dinner). The Guest types panel edits all of it and shows sales by service.
- **Salaried managers:** `managerWeeklySalary` is a fixed weekly amount (spread over days by manager hours). It counts in the all-in labor %, not in the hour budget, and manager hours aren't cut. Labor hours per guest then applies to hourly staff only (`hpgScope: "hourly"`) or to everyone (`"all"`).
- **Program schedule vs your schedule:** with an imported schedule, the Savings panel builds the leanest week from the tracker's rules (required shifts, a server at every open, the hourly curve, the lunch/dinner split) that reaches the all-in target, by relaxing one thing at a time (required shifts count toward the floor, no trainee/host/busser, floor staff start at open, no extra weekend gaucho, minimum 1 gaucho + 1 server, half ratio) and then spending any headroom on coverage. It reports hourly hours and labor $ for each schedule, all-in and hourly-only labor %, savings a week and a year (×52), where hours moved by position and day, coverage at the busiest hour, and what drives the floor.
