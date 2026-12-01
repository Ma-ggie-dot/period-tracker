# Cycle Care

A private, local-first period tracker built with React and Vite.

## Features

- Month-by-month calendar with logged and estimated cycle dates
- Period start and end history
- Date-specific flow, symptom, mood, and notes check-ins
- Cycle history and simple averages
- Optional browser reminders while the site is open
- Original cycle-health information, data export, and local data deletion

## Run locally

```sh
npm install
npm run dev
```

Run the date and cycle calculation tests with `npm test`. Run the linter with `npm run lint`.

## Personal data and estimates

Period dates, daily logs, settings, and reminder preferences are stored in IndexedDB in the current browser profile. They are not sent to a server and do not sync between devices. Anyone with access to the browser profile may be able to access them; use the in-app export to keep a backup.

Cycle and ovulation dates are estimates, not medical advice or contraception. Cycle health information in the app is general and does not replace care from a qualified health professional.

## Deploy

Pushing to `master` builds the app and deploys it to GitHub Pages:

https://ma-ggie-dot.github.io/period-tracker/

The workflow can also be run manually from the repository's Actions tab.
