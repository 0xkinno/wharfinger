#!/usr/bin/env python3
"""Writes SEASON2_PART2.md: every Miner service, with what the Telegraph node says about it right now.
Usage: python3 scripts/season-table.py"""
import json, re, time, urllib.request, datetime

NODE = "https://devnode.telegraphprotocol.com"
SITE = "https://wharfinger-kinnoskis-projects.vercel.app"
HERE = "apps/web/public/miner/p2/"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "wharfinger-evidence"})
    return json.load(urllib.request.urlopen(req, timeout=60))

submit = open("scripts/hackathon-submit.ts").read()
block = submit[submit.index("const MISSION"):]
block = block[:block.index("};")]
mission = {k or k2: v for k, k2, v in re.findall(r'(?:"([a-z0-9-]+)"|\b([a-z]+)):\s*"([a-z0-9-]+)"', block)}

rows = []
for entry in json.load(open(HERE + "manifest.json")):
    slug, short = entry["slug"], entry["slug"][len("wharfinger-"):]
    try:
        miner = get(f"{NODE}/engine/validator/v1/miners/{slug}")["miner"]
        intents = get(f"{NODE}/api/miners/{miner['RegistrationID']}/validation")["intents"]
    except Exception:  # not processed by the node yet
        rows.append((mission.get(short, "other"), short, "", "", "", "waiting"))
        continue
    for i in intents:
        graded = i.get("graded") or 0
        score = f"{i.get('passed') or 0} of {graded}" if graded else "not graded"
        rows.append((mission.get(short, "other"), short, str(miner["RegistrationID"]), i["intent_id"], score, i["state"]))
    time.sleep(0.4)

now = datetime.datetime.now(datetime.timezone.utc).strftime("%d %B %Y %H:%M UTC")
approved = sorted({r[1] for r in rows if r[5] == "approved"})
out = ["# Season II Part 2: every Miner service and its validation", "",
       f"Read from the Telegraph testnet node on {now} by `scripts/season-table.py`. "
       f"**{len(approved)} services have at least one approved Miner-Intent pair**, out of {len({r[1] for r in rows})} registered.",
       "A pair that is rejected or inconclusive is not claimed in any entry.", "",
       f"Each service is served at `{SITE}/api/m/<service>` and described by `apps/web/public/miner/p2/wharfinger-<service>.yaml`.", ""]
for m in sorted({r[0] for r in rows}):
    group = [r for r in rows if r[0] == m]
    out += [f"## {m.replace('-', ' ').capitalize()}", "", "| Service | Registration | Intent | Graded answers passed | State |", "|---|---|---|---|---|"]
    out += [f"| `{r[1]}` | {r[2]} | `{r[3]}` | {r[4]} | {r[5]} |" for r in sorted(group, key=lambda r: (r[5] != "approved", r[1]))]
    out.append("")
open("SEASON2_PART2.md", "w").write("\n".join(out))
print(len(approved), "approved;", len({r[1] for r in rows}), "registered;", len({r[0] for r in rows}), "missions")
from collections import Counter
print(Counter(r[5] for r in rows)); print(sorted(Counter(r[0] for r in rows if r[5] == "approved").items()))
