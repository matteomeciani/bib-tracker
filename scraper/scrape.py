import csv
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup

URL = "https://www.bib.uni-mannheim.de/standorte/freie-sitzplaetze/"
CSV_PATH = Path(__file__).resolve().parent.parent / "data" / "occupancy.csv"
FIELDS = ["scraped_at_utc", "stand_local", "area_id", "area_name", "occupied_pct", "seats", "status"]
BERLIN = ZoneInfo("Europe/Berlin")

TITLE_RE = re.compile(r"(\d+)\s*%\s*von\s*(\d+)")
STAND_RE = re.compile(r"Stand:\s*(\d{2}\.\d{2}\.\d{2}),\s*(\d{1,2}:\d{2})")


def clean(text):
    return text.replace("\xad", "").strip()


def parse(html):
    soup = BeautifulSoup(html, "html.parser")
    rows = []
    for tr in soup.select("table.ce-table tr"):
        cell = tr.find("td", title=TITLE_RE)
        link = tr.select_one("h4 a[href]")
        if not cell or not link:
            continue
        pct, seats = TITLE_RE.search(cell["title"]).groups()
        icon = tr.find(attrs={"data-identifier": re.compile(r"^ampel_")})
        rows.append({
            "area_id": link["href"].strip("/").split("/")[-1],
            "area_name": clean(link.get_text()),
            "occupied_pct": int(pct),
            "seats": int(seats),
            "status": icon["data-identifier"].removeprefix("ampel_") if icon else "",
        })

    m = STAND_RE.search(soup.get_text(" "))
    if not m:
        raise ValueError("'Stand:' timestamp not found")
    stand = datetime.strptime(" ".join(m.groups()), "%d.%m.%y %H:%M").replace(tzinfo=BERLIN)
    return stand.isoformat(), rows


def last_stand():
    if not CSV_PATH.exists():
        return None
    last = None
    with CSV_PATH.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            last = row["stand_local"]
    return last


def main():
    resp = requests.get(URL, headers={"User-Agent": "bib-tracker (occupancy history; 10-min polling)"}, timeout=30)
    resp.raise_for_status()
    stand, rows = parse(resp.text)
    if not rows:
        sys.exit("no occupancy rows parsed; page layout may have changed")

    if stand == last_stand():
        print(f"unchanged (Stand {stand}), nothing written")
        return

    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    new_file = not CSV_PATH.exists()
    CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
    with CSV_PATH.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if new_file:
            w.writeheader()
        for r in rows:
            w.writerow({"scraped_at_utc": now, "stand_local": stand, **r})
    print(f"wrote {len(rows)} rows (Stand {stand})")


if __name__ == "__main__":
    main()
