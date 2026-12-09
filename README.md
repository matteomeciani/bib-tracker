# bib-tracker

Tracks how full the Universitätsbibliothek Mannheim library areas are, and keeps the history.
The [source page](https://www.bib.uni-mannheim.de/standorte/freie-sitzplaetze/) only shows the current value (updated about every 10 minutes), so this repo records it over time and puts it on a dashboard.

**Dashboard:** https://matteomeciani.github.io/bib-tracker/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png">
  <img alt="Dashboard: a gauge per library area with free seats and today's trend, above a chart of today against a typical day" src="docs/dashboard-light.png">
</picture>

Values are the library's WLAN-based estimates, not exact headcounts.

## What the dashboard shows

- **Right now:** a gauge per area with its status, the approximate number of free seats, the change over the last 30 minutes and today's curve, plus the combined occupancy of the selected areas.
- **Typical day:** today against the average of earlier days with the same weekday, with the middle 50% of those days shaded. Pick another weekday to plan a visit.
- **History:** occupancy over the last 24 hours, 7 days, 30 days or all data, either one line per area or one combined line (weighted by seats). A weekday × hour heatmap shows the weekly pattern. Both charts have a table view.

Pick the areas to show in the bar at the top; double-click one to show only that area. The selection, time range and view are saved in the URL, so a link opens the same view. The page checks for new data every 5 minutes and has light, dark and system themes.

## How it works

```
scrape.yml ──> scraper/scrape.py ──> data/occupancy.csv ──> deploy.yml ──> GitHub Pages
 (GitHub Actions)  (fetch + parse page)   (committed to main)    (check, test, build)
```

- `scraper/scrape.py` fetches the page and appends one row per area to `data/occupancy.csv`. If the page's "Stand" timestamp hasn't changed since the last row, it writes nothing.
- `.github/workflows/scrape.yml` runs the scraper and commits the CSV. It has a manual trigger only; add a `schedule:` block (for example `cron: "*/10 * * * *"`) to run it on its own.
- `.github/workflows/deploy.yml` runs on every push to `main` and after every successful scrape. It type-checks, runs the tests, builds the site and publishes it to Pages. The built site includes the CSV, which the browser loads and parses.

The dashboard in `src/` uses Vite, Svelte 5 and TypeScript. The charts are plain SVG drawn by the components, with d3-shape for the curves.

```
src/
  App.svelte            layout, area selection, data loading and polling
  lib/data.ts           CSV parsing and aggregation (tested in data.test.ts)
  lib/time.ts           Europe/Berlin time handling and axis ticks
  lib/AreaCard.svelte   per-area card with gauge and sparkline
  lib/TypicalDay.svelte today vs. typical day chart
  lib/Timeline.svelte   history chart
  lib/Heatmap.svelte    weekday × hour heatmap
```

## Run locally

Requires Python 3 and Node 22.12 or newer.

```sh
pip install -r requirements.txt
python scraper/scrape.py   # append the current reading to data/occupancy.csv

npm install
npm run dev                # http://localhost:5173
npm run check              # svelte-check and tsc
npm test                   # unit tests for the data layer
npm run build              # static site in dist/
npm run preview            # serve dist/ at http://localhost:4173
```

## Deploy your own

1. Fork or push the repo to GitHub as a public repo. In a private repo, a 10-minute schedule uses more than the 2,000 free Actions minutes per month.
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Actions → **scrape** → Run workflow, then check that **deploy** runs after it.

## Data format

`data/occupancy.csv` has one row per area per reading:

| column | example | meaning |
|---|---|---|
| `scraped_at_utc` | `2026-12-08T09:44:17+00:00` | when the scraper ran |
| `stand_local` | `2026-12-08T10:43:00+01:00` | the page's own timestamp, Europe/Berlin |
| `area_id` | `bb-a3` | stable id from the area's URL |
| `area_name` | `Bibliotheksbereich A3` | display name |
| `occupied_pct` | `83` | share of seats occupied |
| `seats` | `380` | total seats |
| `status` | `gelb` | the page's traffic light: `gruen`, `gelb` or `rot` |
