# Churrasco Labor Tracker: Live Demo

Labor tracking for a Brazilian steakhouse (rodizio). It builds staffing from the gaucho ratio, tracks guests and sales against forecast in real time, handles send-home and call-in decisions, and lets you leave manager and training labor out of the day view while the weekly and monthly numbers still carry them. It uses sample data and has no backend.

**Live demo:** https://oregoncane.github.io/churrasco-labor-tracker-demo/

It uses the same sample restaurant as the [Churrasco Meat Cost demo](https://oregoncane.github.io/churrasco-meat-cost-demo/): $69.95 rodizio and about 5,300 guests a month. Companion demos: [Labor Tracker](https://oregoncane.github.io/labor-tracker-demo/) and [Food Cost Tracker](https://oregoncane.github.io/food-cost-demo/).

## Staffing rules (all editable)

- **Gauchos and servers:** 2 gauchos and 2 servers cover up to 50 guests in the room. Staff are added in steps of 25 guests (one more each) or 50 guests (two more each). Guests in the room are worked out from hourly arrivals and a 90-minute stay.
- **Salad/market table cook:** one AM and one PM.
- **Dishwasher:** one.
- **Weekends (Fri–Sun):** one extra gaucho. Host and busser are on by default for weekends and off for weekdays. A trainee gaucho works weekend dinners and is flagged as training.
- **Manager:** always scheduled (AM and PM) and always costed.
- **Sales:** guests × rodizio price, plus an optional bar/add-on average per guest. Lunch pricing is optional.

## What's in it

- **Schedule Builder:** builds the week from the guest forecast and the rules, with separate lunch and dinner shifts so no one hits overtime. It shows the shift chart for each day.
- **Live shift:** guests and sales vs forecast with a re-forecast, gaucho coverage by hour, and send home / call in. Shows labor $ or hours, by department (Gauchos / FOH / Kitchen / Mgmt / Training), with alerts.
- **Manager and training toggle:** takes them out of the day's labor $, labor % and the send-home math. Both numbers are always shown, e.g. "Day labor (excl. mgmt & training) 11.1% | All-in 13.7%".
- **Weekly and monthly breakdown:** hourly, manager, training and total lines, always including manager and training.
- **Shift summary (one button):** a shareable one-page synopsis that opens in a new tab. It covers:
  - labor vs schedule by department, including overtime
  - guests and sales vs forecast
  - labor % and SPLH
  - a timeline of how the team reacted, with the outcome
  - week to date and month to date against an editable labor budget ($ or %), with pace projections
  - manager notes

  The data is compressed into the URL hash (`#/summary/...`), so the link works on a static host and can be copied, shared or printed to PDF.

## Develop

```bash
npm ci
npm run dev     # local dev server
npm test        # staffing rules, toggle math, summary encoding
npm run build
./scripts/deploy.sh   # publishes dist/ to the gh-pages branch
```

Stack: Vite, React, TypeScript, Tailwind CSS v4, Vitest, lz-string.
