# Cycle Care

A private, local-first period tracker built with React and Vite.

## Features

- Month-by-month calendar with logged and estimated cycle dates
- Period start and end history
- Date-specific flow, custom symptoms, mood, pain, sleep, activity, medication, fertility observations, and notes
- Cycle history, comparisons, averages, and CSV reports
- Optional period estimate and daily check-in browser reminders while the site is open
- Optional pregnancy view based on a clinician-provided due date
- Versioned JSON backup export and validated, replace-on-restore import
- Original cycle-health information, JSON data export, and local data deletion

## Run locally

```sh
npm install
npm run dev
```

Run the date and cycle calculation tests with `npm test`. Run the linter with `npm run lint`.

## Personal data and estimates

Period dates, daily logs, settings, and reminder preferences are stored in IndexedDB in the current browser profile. They are not sent to a server and do not sync between devices. Anyone with access to the browser profile may be able to access them. JSON and CSV exports may contain sensitive health information; store them privately and delete copies you no longer need.

Browser reminders require notification permission and the tracker to remain open. They cannot run when the site is closed.

Importing a JSON backup replaces all current local tracker records after confirmation. The importer validates the backup before writing it and supports older Cycle Care exports. Exported JSON and CSV files are plaintext and may contain sensitive health information; keep them private.

Cycle, ovulation, and pregnancy week dates are estimates, not medical advice or contraception. Pregnancy tracking uses a due date entered by the user and pauses cycle forecasts. Cycle health information in the app is general and does not replace care from a qualified health professional.

## Deploy

Pushing to `master` builds the app and deploys it to GitHub Pages:

https://ma-ggie-dot.github.io/period-tracker/

The workflow can also be run manually from the repository's Actions tab.
