"""Pull read-only Resend data and write the dashboard's CSV files.
Usage: python3 refresh.py OUT_DIR   (only GET requests; the network proxy adds the API key)"""
import csv, json, os, subprocess, sys, time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")
TRACKING_SINCE = datetime(2026, 12, 23, 19, 14, tzinfo=timezone.utc)  # open/click tracking live on events.ortizandco.com
NOT_TRACKED = "Not tracked"
out = sys.argv[1]
os.makedirs(out, exist_ok=True)

def get(path, **q):
    time.sleep(0.2)
    url = "https://api.resend.com/" + path + ("?" + urlencode(q) if q else "")
    r = subprocess.run(["curl", "-sS", "--fail-with-body", "-m", "30", "-A", "api-client/1.0", url], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"GET {path} failed: {r.stdout or r.stderr}")
    return json.loads(r.stdout)

def pages(path):
    rows, q = [], {"limit": 100}
    while True:
        d = get(path, **q)
        rows += d["data"]
        if not d.get("has_more"):
            return rows
        q["after"] = d["data"][-1]["id"]

def ts(s):
    return datetime.fromisoformat(s.replace(" ", "T").replace("+00", "+00:00") if s.endswith("+00") else s.replace("Z", "+00:00"))

def write(name, rows, cols):
    with open(f"{out}/{name}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, cols)
        w.writeheader()
        w.writerows(rows)
    print(name, len(rows))

now = datetime.now(NY)
start = (now - timedelta(days=29)).date()
span = dict(start_date=str(start), end_date=now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), timezone="America/New_York")

# Broadcasts: looked up by id, which reaches past the 30-day limit
broadcasts = [b for b in pages("broadcasts") if b["sent_at"]]
segments = {s["id"]: s["name"] for s in pages("segments")}
bc, tracked = [], {"delivered": 0, "opened": 0, "clicked": 0}
for b in broadcasts:
    t = get("emails/metrics", broadcast_id=b["id"], start_date=str((ts(b["sent_at"]) - timedelta(days=1)).date()), timezone="America/New_York")["totals"]
    on = ts(b["sent_at"]) >= TRACKING_SINCE
    if on:
        tracked["delivered"] += t["delivered"]; tracked["opened"] += t["unique_opened"]; tracked["clicked"] += t["unique_clicked"]
    bc.append(dict(id=b["id"], name=b["name"], audience=segments.get(b["segment_id"], "Deleted audience"),
        sent_on=ts(b["sent_at"]).astimezone(NY).strftime("%Y-%m-%d"), sent=t["sent"], delivered=t["delivered"], delivery_rate=t["delivery_rate"],
        bounced=t["bounced"], suppressed=t["suppressed"], unsubscribed=t["unsubscribed"],
        open_rate=t["open_rate"] if on else NOT_TRACKED, click_rate=t["click_rate"] if on else NOT_TRACKED))
bc.sort(key=lambda r: r["sent_on"], reverse=True)
write("broadcasts", bc, list(bc[0]))

# Daily volume, split into broadcasts and everything else
day = get("emails/metrics", dimensions="period", **span)
perbc = get("emails/metrics", dimensions="period,broadcast", **span)
ids = {b["id"] for b in broadcasts}
frombc = {}
for r in perbc["data"]:
    if r.get("broadcast_id") in ids:
        frombc[r["period"][:10]] = frombc.get(r["period"][:10], 0) + r["sent"]
days = [dict(day=r["period"][:10], sent=r["sent"], from_broadcasts=frombc.get(r["period"][:10], 0),
    other=r["sent"] - frombc.get(r["period"][:10], 0), delivered=r["delivered"], bounced=r["bounced"]) for r in day["data"]]
write("daily", days, list(days[0]))

# Addresses whose latest status is a problem
bad = {}
emails = pages("emails")
for e in emails:
    if e["last_event"] in ("bounced", "delivery_delayed", "failed", "complained", "suppressed"):
        for a in e["to"]:
            p = bad.setdefault(a, dict(address=a, bounced=0, delayed=0, other=0, latest_on="", latest_email=""))
            p[{"bounced": "bounced", "delivery_delayed": "delayed"}.get(e["last_event"], "other")] += 1
            d = ts(e["created_at"]).astimezone(NY).strftime("%Y-%m-%d")
            if d >= p["latest_on"]:
                p["latest_on"], p["latest_email"] = d, e["subject"]
write("problems", list(bad.values()), ["address", "bounced", "delayed", "other", "latest_on", "latest_email"])

aud = []
for i, n in segments.items():
    c = pages(f"segments/{i}/contacts")
    aud.append(dict(audience=n, contacts=len(c), unsubscribed=sum(x["unsubscribed"] for x in c)))
write("audiences", aud, ["audience", "contacts", "unsubscribed"])

dom = {r["domain_id"]: r["sent"] for r in get("emails/metrics", dimensions="domain", **span)["data"]}
doms = []
for d in pages("domains"):
    recs = [r for r in get("domains/" + d["id"])["records"] if "racking" not in r["record"]]
    doms.append(dict(domain=d["name"], sending="Ready" if recs and all(r["status"] == "verified" for r in recs) else "Needs attention",
        tracking="On" if d["open_tracking"] and d["click_tracking"] else "Partly on" if d["open_tracking"] or d["click_tracking"] else "Off", sent=dom.get(d["id"], 0)))
write("domains", doms, ["domain", "sending", "tracking", "sent"])

t = day["totals"]
rate = lambda k: round(100 * tracked[k] / tracked["delivered"], 1) if tracked["delivered"] else "No data yet"
write("summary", [dict(first_day=days[0]["day"], last_day=days[-1]["day"], sent=t["sent"], delivered=t["delivered"], delivery_rate=t["delivery_rate"],
    bounced=t["bounced"], complained=t["complained"], unsubscribed=t["unsubscribed"], open_rate=rate("opened"), click_rate=rate("clicked"),
    contacts=len(pages("contacts")))],
    ["first_day", "last_day", "sent", "delivered", "delivery_rate", "bounced", "complained", "unsubscribed", "open_rate", "click_rate", "contacts"])
