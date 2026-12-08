# bib-tracker

Tracks seat occupancy of the Universitätsbibliothek Mannheim library areas over time.
The source page (https://www.bib.uni-mannheim.de/standorte/freie-sitzplaetze/) only shows the current value,
and it updates about every 10 minutes.

**Dashboard:** https://matteomeciani.github.io/bib-tracker/

- `scraper/scrape.py` fetches the page and appends one row per area to `data/occupancy.csv`. If the page's "Stand" timestamp hasn't changed, it writes nothing.
- `.github/workflows/scrape.yml` runs the scraper every 10 minutes and commits the CSV.
- `index.html` is a static dashboard (current status, timeline, weekday × hour heatmap, and today vs. a typical day) that reads the CSV in the browser.

Values are the library's WLAN-based estimates, not exact headcounts.

## Run locally

```sh
pip install -r requirements.txt
python scraper/scrape.py
python -m http.server   # then open http://localhost:8000
```

## Deploy

1. Push to a public GitHub repo. In a private repo, the 10-minute cron uses more than the 2,000 free Actions minutes per month.
2. Settings → Pages → deploy from branch `main`, folder `/`.
3. Actions tab → "scrape" → Run workflow, to check that it works.

CSV columns: `scraped_at_utc, stand_local, area_id, area_name, occupied_pct, seats, status`
(`stand_local` is the page's own timestamp in Europe/Berlin time; `status` is `gruen`/`gelb`/`rot`).
