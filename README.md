# Cycle Care

A private period tracker built with React and Vite. It stores data in the current browser by default and can optionally sync records to a Supabase account.

## Features

- Month-by-month calendar with logged and estimated cycle dates
- Period start and end history
- Date-specific flow, custom symptoms, mood, pain, sleep, activity, medication, fertility observations, and notes
- Cycle history, comparisons, averages, and CSV reports
- Optional period estimate and daily check-in browser reminders while the site is open
- Optional pregnancy view based on a clinician-provided due date
- Versioned JSON backup export and validated, replace-on-restore import
- Original cycle-health information, JSON data export, and local data deletion
- Optional email/password accounts with per-account Supabase sync and row-level access policies

## Optional Supabase sync

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/migrations/20261202000000_cycle_care.sql`](./supabase/migrations/20261202000000_cycle_care.sql) to create the private tables, row-level security policies, and tracker database functions.
3. In Supabase Authentication settings, enable email/password sign-in. Under URL Configuration, set the deployed app as the Site URL and add both `http://localhost:5173/period-tracker/` and `https://ma-ggie-dot.github.io/period-tracker/` to the allowed redirect URLs.
4. Copy the project URL and the **publishable/anon key** into an ignored `.env.local` file in the project root:

   ```text
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```

5. Restart the Vite server, create an account in the app, and sign in. For GitHub Pages builds, add repository Actions secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

The browser uses only the Supabase publishable/anon key; never put a `service_role` key in this app or in a `VITE_` variable. Row-level security restricts records to the signed-in account. Supabase mode and local mode are separate: existing browser records are not uploaded automatically. Download the local backup from the sign-in screen before signing in, then restore it from Settings. The import replaces the account's existing cloud records.

## Run locally

```sh
npm install
npm run dev
```

Run the date and cycle calculation tests with `npm test`. Run the linter with `npm run lint`.

## Personal data and estimates

Without Supabase configuration, period dates, daily logs, settings, and reminder preferences are stored in IndexedDB in the current browser profile and are not sent to a server. With Supabase configured, signed-in records are stored in the project's database and sync across devices when using the same account. Anyone with access to an unlocked account or browser profile may be able to access its data. JSON and CSV exports may contain sensitive health information; store them privately and delete copies you no longer need.

Browser reminders require notification permission and the tracker to remain open. They cannot run when the site is closed.

Importing a JSON backup replaces all current records in the active storage mode after confirmation. The importer validates the backup before writing it and supports older Cycle Care exports. Exported JSON and CSV files are plaintext and may contain sensitive health information; keep them private.

Cycle, ovulation, and pregnancy week dates are estimates, not medical advice or contraception. Pregnancy tracking uses a due date entered by the user and pauses cycle forecasts. Cycle health information in the app is general and does not replace care from a qualified health professional.

## Deploy

Pushing to `master` builds the app and deploys it to GitHub Pages:

https://ma-ggie-dot.github.io/period-tracker/

The workflow can also be run manually from the repository's Actions tab.
