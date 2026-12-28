#!/usr/bin/env python3
"""Builds packages/miners/data/ports.json from IMF PortWatch: every port's last 7 days of calls against its 90 day average."""
import json, time, datetime, urllib.parse, urllib.request
B = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query"

def q(**p):
    p["f"] = "json"
    for _ in range(40):
        with urllib.request.urlopen(B + "?" + urllib.parse.urlencode(p), timeout=120) as r:
            j = json.load(r)
        if "error" not in j:
            return j
        print("waiting:", j["error"].get("code")); time.sleep(75)
    raise SystemExit("PortWatch kept refusing")

last = q(where="1=1", outStatistics=json.dumps([{"statisticType": "max", "onStatisticField": "date", "outStatisticFieldName": "d"}]))["features"][0]["attributes"]["d"]
last = datetime.date.fromisoformat(last[:10]) if isinstance(last, str) else datetime.datetime.fromtimestamp(last / 1000, datetime.timezone.utc).date()

def sums(days):
    since = last - datetime.timedelta(days=days - 1)
    out, offset = {}, 0
    while True:
        j = q(where=f"date >= DATE '{since}'", groupByFieldsForStatistics="portid,portname,country,ISO3",
              outStatistics=json.dumps([{"statisticType": "sum", "onStatisticField": "portcalls", "outStatisticFieldName": "n"}]),
              orderByFields="portid", resultOffset=offset, resultRecordCount=1000)
        for f in j["features"]:
            a = f["attributes"]; out[a["portid"]] = a
        offset += len(j["features"])
        if not j["features"] or not j.get("exceededTransferLimit"):
            return out

week, quarter = sums(7), sums(90)
ports = [[i, a["portname"], a["country"], a["ISO3"], week.get(i, {}).get("n", 0), round(a["n"] / 90 * 7, 2)] for i, a in sorted(quarter.items())]
json.dump({"as_of": str(last), "fields": ["portid", "name", "country", "iso3", "calls_7d", "weekly_average_90d"], "ports": ports},
          open("packages/miners/data/ports.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(ports), "ports, data to", last)
