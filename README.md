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

## What's in it

- **Schedule Builder:** builds the week from the guest forecast and the rules, with separate lunch and dinner shifts so no one hits overtime. It shows the shift chart for each day.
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
