#!/usr/bin/env python3
"""Build the Owsper profile: header, stack panel, project cards and README, from config.json.

    python scripts/build.py

The weekly activity card is made separately by scripts/generate_activity.py (GitHub Action).
"""
import json, random, textwrap, html
from pathlib import Path
from theme import *  # palette, backdrop helpers, header()

ROOT = Path(__file__).resolve().parent.parent
CFG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)
GH = f"https://github.com/{CFG['handle']}"
esc = lambda s: html.escape(str(s), quote=True)
STATUS = {"active": CYAN, "bring-up": CYAN, "completed": LAYER["sys"], "prototype": LAYER["fw"], "early": LAYER["fw"]}

def window(W, H, u, title, orbs):
    """Ambient backdrop + terminal window chrome. Returns (defs, body, x, y, w, h)."""
    defs, body = ambient_defs(W, H, u, orbs)
    x, y, w, h = 14, 14, W - 28, H - 28
    body += (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="#060D18" fill-opacity=".9" stroke="#1F3A57"/>'
             f'<line x1="{x}" y1="{y+30}" x2="{x+w}" y2="{y+30}" stroke="#16283E"/>' +
             "".join(f'<circle cx="{x+20+i*14}" cy="{y+15}" r="4" fill="#1F3550"/>' for i in range(3)) +
             f'<text x="{x+w-18}" y="{y+19}" text-anchor="end" font-family="{MONO}" font-size="11" fill="{FAINT}">{esc(title)}</text>')
    return defs, body, x, y, w, h

CSS_CUR = ".cur{animation:blink 1.1s steps(1) infinite}@keyframes blink{50%{opacity:0}}"
CSS_FOG = ".fog{animation:drift 22s cubic-bezier(.645,.045,.355,1) infinite alternate}@keyframes drift{to{transform:translate(-26px,8px)}}"

# ---- stack: `ls ~/stack`, one row per layer, top of the stack first ----
def stack():
    W, H, u = 1200, 268, "st"
    defs, body, x, y, w, h = window(W, H, u, "~/stack", [(1000, 280, 380, 110, FOG1, .5), (120, 0, 300, 90, FOG2, .4)])
    lx = x + 26
    body += f'<text x="{lx}" y="{y+60}" font-family="{MONO}" font-size="13" fill="{MUTED}"><tspan fill="{CYAN}">$</tspan> ls ~/stack</text>'
    for i, k in enumerate(["sys", "sw", "fw", "hw"]):
        c = LAYER[k]; ry = y + 96 + i * 38
        body += (f'<rect x="{lx}" y="{ry-13}" width="3" height="18" rx="1.5" fill="{c}"/>'
                 f'<text x="{lx+14}" y="{ry+1}" font-family="{MONO}" font-size="13" fill="{c}">{k}/</text>')
        cx = lx + 74
        for tool in CFG["stack"][k]:
            body += tool_tile(cx, ry - 15, 30, tool, c)
            cx += 37
    body += grain_and_frame(W, H, u)
    return wrap(W, H, defs, body, CSS_FOG, "Stack: systems, software, firmware, hardware")

# ---- project card, K2: each repo as a terminal session ----
def card(p, i):
    W, H, u = 580, 222, f"c{i}"
    orbs = [[(480, 230, 260, 90, FOG1, .5), (60, 0, 200, 70, FOG2, .35)],
            [(90, 230, 260, 90, FOG2, .5), (540, 0, 200, 70, FOG3, .35)]][i % 2]
    defs, body, x, y, w, h = window(W, H, u, "~/" + p["repo"].lower(), orbs)
    lx = x + 22
    body += (f'<text x="{lx}" y="{y+58}" font-family="{MONO}" font-size="13" fill="{MUTED}"><tspan fill="{CYAN}">$</tspan> {esc(p["cmd"])}</text>'
             f'<text x="{lx}" y="{y+88}" font-family="{SANS}" font-size="23" font-weight="400" letter-spacing="-.4" fill="{TEXT}">{esc(p["name"])}</text>')
    for j, line in enumerate(textwrap.wrap(p["desc"], 64)[:2]):
        body += f'<text x="{lx}" y="{y+112+j*20}" font-family="{SANS}" font-size="13.5" fill="{MUTED}">{esc(line)}</text>'
    tags = " ".join(f'<tspan fill="{LAYER[k]}">{k}</tspan>' for k in p["layers"])
    sc = STATUS.get(p["status"], MUTED)
    tools = [t.strip() for t in p["stack"].split("/") if t.strip()]
    accent = LAYER[p["layers"][0]]
    body += "".join(tool_tile(lx + j * 31, y + 138, 24, t, accent) for j, t in enumerate(tools))
    body += (f'<text x="{lx}" y="{y+176}" font-family="{MONO}" font-size="12" fill="{MUTED}">{tags}   status: '
             f'<tspan fill="{sc}">{esc(p["status"])}</tspan><tspan class="cur" fill="{CYAN}"> ▍</tspan></text>')
    body += grain_and_frame(W, H, u)
    return wrap(W, H, defs, body, CSS_CUR, f'{p["name"]}: {p["desc"]}')

def slug(s): return "".join(ch if ch.isalnum() else "-" for ch in s.lower()).strip("-")

def main():
    (ASSETS / "header.svg").write_text(header(), encoding="utf-8")
    (ASSETS / "stack.svg").write_text(stack(), encoding="utf-8")
    for old in ASSETS.glob("card-*.svg"): old.unlink()
    imgs = []
    for i, p in enumerate(CFG["projects"]):
        fn = f"card-{slug(p['name'])}.svg"
        (ASSETS / fn).write_text(card(p, i), encoding="utf-8")
        imgs.append(f'<a href="{GH}/{esc(p["repo"])}"><img src="assets/{fn}" width="49%" alt="{esc(p["name"])}: {esc(p["desc"])}"></a>')
    rows = []
    for k in range(0, len(imgs), 2):
        pair = imgs[k:k+2]
        align = ' align="center"' if len(pair) == 1 else ""
        rows.append(f"<p{align}>\n  " + "\n  ".join(pair) + "\n</p>")
    readme = (
        f'<img src="assets/header.svg" width="100%" alt="Owsper: systems, firmware and software, with hands on the hardware underneath">\n\n'
        f'<img src="assets/stack.svg" width="100%" alt="Stack: systems, software, firmware, hardware">\n\n'
        + "\n\n".join(rows) +
        f'\n\n<img src="assets/activity.svg" width="100%" alt="Public GitHub activity, refreshed weekly">\n')
    (ROOT / "README.md").write_text(readme, encoding="utf-8")
    print("built", len(imgs), "cards")

if __name__ == "__main__":
    main()
