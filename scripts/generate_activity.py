#!/usr/bin/env python3
"""Weekly activity card for the Owsper profile (assets/activity.svg).

Reads public data from the GitHub GraphQL API and draws it in the profile's ambient
terminal theme: 52 weeks of contributions as a glowing scope trace, plus a few counts.

    python scripts/generate_activity.py               # live, needs GITHUB_TOKEN
    python scripts/generate_activity.py --demo        # synthetic data, for previews only
    python scripts/generate_activity.py --placeholder # "waiting for first run" card

If the API call fails, the existing asset is left untouched and the script exits 0.
"""
import json, os, sys, random, datetime as dt, urllib.request
from pathlib import Path
from theme import *

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "activity.svg"
LOGIN = json.loads((ROOT / "config.json").read_text())["handle"]
W, H, U = 1200, 360, "act"
LANG_COLORS = [CYAN, LAYER["sw"], LAYER["sys"], LAYER["fw"], LAYER["hw"], MUTED]

QUERY = """query($login:String!){user(login:$login){
  contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}
  repositories(privacy:PUBLIC,ownerAffiliations:OWNER,first:100,isFork:false){totalCount nodes{primaryLanguage{name}}}}}"""

def fetch():
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        raise RuntimeError("GITHUB_TOKEN is not set")
    req = urllib.request.Request("https://api.github.com/graphql",
                                 data=json.dumps({"query": QUERY, "variables": {"login": LOGIN}}).encode(),
                                 headers={"Authorization": f"bearer {token}", "User-Agent": "owsper-profile"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    if data.get("errors"):
        raise RuntimeError(data["errors"])
    u = data["data"]["user"]
    days = [d for w in u["contributionsCollection"]["contributionCalendar"]["weeks"] for d in w["contributionDays"]]
    langs = {}
    for n in u["repositories"]["nodes"]:
        if n["primaryLanguage"]:
            langs[n["primaryLanguage"]["name"]] = langs.get(n["primaryLanguage"]["name"], 0) + 1
    return days, u["repositories"]["totalCount"], langs

def demo():
    rnd = random.Random(3); today = dt.date.today()
    days = [{"date": (today - dt.timedelta(days=364 - i)).isoformat(),
             "contributionCount": max(0, int(rnd.gauss(1.2 + 3 * (i > 250), 2.2)))} for i in range(365)]
    return days, 13, {"Python": 8, "C++": 2, "Java": 1, "TypeScript": 1, "JavaScript": 1}

def stats(days):
    weeks = [days[i:i+7] for i in range(0, len(days), 7)][-52:]
    totals = [sum(d["contributionCount"] for d in w) for w in weeks]
    total = sum(d["contributionCount"] for d in days[-364:])
    active = sum(1 for d in days[-364:] if d["contributionCount"] > 0)
    streak = 0
    for d in reversed(days):
        if d["contributionCount"] > 0: streak += 1
        elif streak or d["date"] != dt.date.today().isoformat(): break
    bi = max(range(len(totals)), key=totals.__getitem__) if totals else 0
    return weeks, totals, total, active, streak, bi

def frame():
    defs, body = ambient_defs(W, H, U, [(400, 360, 460, 120, FOG1, .55), (1080, 20, 260, 100, FOG2, .45), (900, 330, 220, 90, FOG3, .35)])
    x, y, w, h = 14, 14, W - 28, H - 28
    body += (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="#060D18" fill-opacity=".9" stroke="#1F3A57"/>'
             f'<line x1="{x}" y1="{y+30}" x2="{x+w}" y2="{y+30}" stroke="#16283E"/>' +
             "".join(f'<circle cx="{x+20+i*14}" cy="{y+15}" r="4" fill="#1F3550"/>' for i in range(3)) +
             f'<text x="{x+w-18}" y="{y+19}" text-anchor="end" font-family="{MONO}" font-size="11" fill="{FAINT}">~/activity (refreshed weekly)</text>'
             f'<text x="40" y="74" font-family="{MONO}" font-size="13" fill="{MUTED}"><tspan fill="{CYAN}">$</tspan> cat activity.log</text>')
    return defs, body

PX0, PX1, PY0, PY1 = 40, 780, 104, 286

def plot(totals, weeks):
    peak = max(max(totals), 1)
    n = len(totals)
    xs = [PX0 + i * (PX1 - PX0) / max(n - 1, 1) for i in range(n)]
    ys = [PY1 - (t / peak) * (PY1 - PY0) for t in totals]
    line = "M" + " L".join(f"{a:.1f},{b:.1f}" for a, b in zip(xs, ys))
    area = line + f" L{PX1},{PY1} L{PX0},{PY1} Z"
    s = "".join(f'<line x1="{PX0}" y1="{PY0 + k*(PY1-PY0)/4:.1f}" x2="{PX1}" y2="{PY0 + k*(PY1-PY0)/4:.1f}" stroke="#0F2236"/>' for k in range(5))
    last = None
    for i, w in enumerate(weeks):               # month ticks
        m = w[0]["date"][:7]
        if m != last and i:
            s += (f'<line x1="{xs[i]:.1f}" y1="{PY1}" x2="{xs[i]:.1f}" y2="{PY1+5}" stroke="#1C3350"/>'
                  f'<text x="{xs[i]:.1f}" y="{PY1+20}" text-anchor="middle" font-family="{MONO}" font-size="10" fill="{FAINT}">'
                  f'{dt.date.fromisoformat(w[0]["date"]).strftime("%b").lower()}</text>')
        last = m
    s += (f'<path d="{area}" fill="url(#area{U})"/>'
          f'<path d="{line}" fill="none" stroke="{CYAN}" stroke-width="6" opacity=".35" filter="url(#glow{U})"/>'
          f'<path d="{line}" fill="none" stroke="{ICE}" stroke-width="1.5" stroke-linejoin="round"/>'
          f'<path class="pulse" d="{line}" pathLength="1000" stroke-dasharray="40 960" fill="none" stroke="{ICE}" stroke-width="3.5" filter="url(#glow{U})"/>'
          f'<circle cx="{xs[-1]:.1f}" cy="{ys[-1]:.1f}" r="3.5" fill="{CYAN}" class="now"/>')
    defs = (f'<linearGradient id="area{U}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{CYAN}" stop-opacity=".18"/>'
            f'<stop offset="1" stop-color="{CYAN}" stop-opacity="0"/></linearGradient>')
    return defs, s

def readout(rows, langs):
    X, V = 840, 1160
    s = ""
    for i, (k, v) in enumerate(rows):
        yy = 112 + i * 28
        s += (f'<text x="{X}" y="{yy}" font-family="{MONO}" font-size="12.5" fill="{FAINT}">{k}</text>'
              f'<text x="{V}" y="{yy}" text-anchor="end" font-family="{MONO}" font-size="12.5" fill="{TEXT}">{v}</text>')
    if langs:
        top = sorted(langs.items(), key=lambda kv: -kv[1])[:5]
        tot = sum(v for _, v in top); bx, by, bw = X, 262, V - X
        cx = bx
        for j, (name, v) in enumerate(top):
            ww = bw * v / tot
            s += f'<rect x="{cx:.1f}" y="{by}" width="{max(ww-2,1):.1f}" height="5" rx="2" fill="{LANG_COLORS[j]}"/>'
            cx += ww
        lx = bx
        for j, (name, v) in enumerate(top[:4]):
            s += (f'<circle cx="{lx+4}" cy="{by+22}" r="3" fill="{LANG_COLORS[j]}"/>'
                  f'<text x="{lx+12}" y="{by+26}" font-family="{MONO}" font-size="10.5" fill="{MUTED}">{name.lower()}</text>')
            lx += 12 + len(name) * 6.6 + 16
    return s

CSS = (".pulse{animation:run 7s cubic-bezier(.45,0,.2,1) infinite}@keyframes run{from{stroke-dashoffset:1000}to{stroke-dashoffset:0}}"
       ".now{animation:blink 1.4s steps(1) infinite}@keyframes blink{50%{opacity:.2}}"
       ".fog{animation:drift 22s cubic-bezier(.645,.045,.355,1) infinite alternate}@keyframes drift{to{transform:translate(-26px,8px)}}")

def render(days, repos, langs):
    weeks, totals, total, active, streak, bi = stats(days)
    defs, body = frame()
    pd, ps = plot(totals, weeks)
    defs += pd; body += ps
    busy = dt.date.fromisoformat(weeks[bi][0]["date"]).strftime("%d %b").lower()
    rows = [("contributions", f"{total} / 52w"), ("busiest week", f"{totals[bi]}  ({busy})"),
            ("active days", f"{active} / 364"), ("current streak", f"{streak} d"), ("public repos", str(repos))]
    body += readout(rows, langs)
    body += (f'<text x="40" y="{H-34}" font-family="{MONO}" font-size="10.5" fill="{FAINT}">'
             f'updated {dt.datetime.now(dt.timezone.utc):%Y-%m-%d} utc, public data only</text>')
    body += grain_and_frame(W, H, U)
    return wrap(W, H, defs, body, CSS, f"Owsper on GitHub: {total} contributions in the last 52 weeks")

def placeholder():
    defs, body = frame()
    body += f'<line x1="{PX0}" y1="{PY1}" x2="{PX1}" y2="{PY1}" stroke="{CYAN}" stroke-opacity=".5"/>'
    body += (f'<text x="40" y="200" font-family="{MONO}" font-size="13" fill="{MUTED}">waiting for the first run<tspan class="now" fill="{CYAN}"> ▍</tspan></text>'
             f'<text x="40" y="224" font-family="{MONO}" font-size="12" fill="{FAINT}">Actions / Refresh activity asset / Run workflow</text>')
    body += grain_and_frame(W, H, U)
    return wrap(W, H, defs, body, CSS, "Owsper on GitHub: activity card waiting for its first run")

def main():
    OUT.parent.mkdir(exist_ok=True)
    if "--placeholder" in sys.argv:
        svg = placeholder()
    else:
        try:
            data = demo() if "--demo" in sys.argv else fetch()
        except Exception as e:
            print(f"activity: GitHub API unavailable ({e}); keeping the previous asset")
            return
        svg = render(*data)
    OUT.write_text(svg, encoding="utf-8")
    print("wrote", OUT)

if __name__ == "__main__":
    main()
