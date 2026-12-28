#!/usr/bin/env python3
"""Builds packages/miners/data/ports.json: every port's last 7 days of calls against its 90 day average.

Source: IMF PortWatch daily port activity (UN Global Platform; IMF PortWatch), read from the per-country CSV files that the
Humanitarian Data Exchange publishes. The files are streamed and nothing but the last 90 days is kept."""
import csv, datetime, io, json, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = "https://data.humdata.org/api/3/action/package_search"
UA = {"User-Agent": "wharfinger-provider/1.0 (https://github.com/0xkinno/wharfinger)"}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300)


def files():
    start, out = 0, []
    while True:
        q = urllib.parse.urlencode({"q": "title:\"Daily Port Activity Data\"", "rows": 100, "start": start})
        res = json.load(get(f"{API}?{q}"))["result"]
        for p in res["results"]:
            if "PortWatch" in str(p.get("dataset_source")) and p["name"].endswith("daily-port-activity-data-and-shipment-estimates"):
                out += [r["url"] for r in p["resources"] if r.get("format") == "CSV"][:1]
        start += 100
        if start >= res["count"]:
            return out


def read(url):
    ports = {}
    for attempt in range(3):
        try:
            ports = {}
            with get(url) as r:
                for row in csv.DictReader(io.TextIOWrapper(r, encoding="utf-8-sig", newline="")):
                    day = row["date"][:10].replace("/", "-")
                    if day < "2026-08-01":
                        continue
                    p = ports.setdefault(row["portid"], {"name": row["portname"], "country": row["country"], "iso3": row["ISO3"], "days": {}})
                    p["days"][day] = int(float(row["portcalls"] or 0))
            return ports
        except Exception as e:
            print("retry", url.rsplit("/", 1)[1], e, flush=True)
    raise SystemExit(f"could not read {url}")


urls = files()
print(len(urls), "country files", flush=True)
ports = {}
with ThreadPoolExecutor(6) as pool:
    for part in pool.map(read, urls):
        ports.update(part)
last = datetime.date.fromisoformat(max(d for p in ports.values() for d in p["days"]))


def total(days, n):
    since = str(last - datetime.timedelta(days=n - 1))
    return sum(v for d, v in days.items() if d >= since)


rows = [[i, p["name"], p["country"], p["iso3"], total(p["days"], 7), round(total(p["days"], 90) / 90 * 7, 2)] for i, p in sorted(ports.items())]
with open("packages/miners/data/ports.json", "w") as f:
    json.dump({"as_of": str(last), "fields": ["portid", "name", "country", "iso3", "calls_7d", "weekly_average_90d"], "ports": rows}, f, ensure_ascii=False, separators=(",", ":"))
print(len(rows), "ports, data to", last)
