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

# ---- stack: a scattered plate of tool marks, grouped only by colour ----
def stack():
    W, H, u = 1200, 460, "st"
    defs, body, x, y, w, h = window(W, H, u, "~/stack", [(1000, 320, 380, 130, FOG1, .5), (120, 0, 300, 110, FOG2, .4)])
    lx = x + 26
    body += f'<text x="{lx}" y="{y+60}" font-family="{MONO}" font-size="13" fill="{MUTED}"><tspan fill="{CYAN}">$</tspan> ls ~/stack</text>'
    tools = [(k, t) for k in ("sys", "sw", "fw", "hw") for t in CFG["stack"][k]]
    rnd = random.Random(7); rnd.shuffle(tools)
    cols = 6; rows = -(-len(tools) // cols)
    ax0, ax1 = x + 40, x + w - 40
    ay0, ay1 = y + 92, y + h - 50
    cw = (ax1 - ax0) / cols
    placed = []
    for i, (k, tool) in enumerate(tools):
        c = i % cols                                  # column only sets the x band
        cellx = ax0 + c * cw
        want = rnd.uniform(44, 62)
        for attempt in range(80):
            s = want if attempt < 55 else want * .86   # shrink only if the band is crowded
            tx = min(max(cellx + rnd.uniform(4, max(5, cw - s - 4)), ax0 + 4), ax1 - s - 4)
            ty = rnd.uniform(ay0 + 4, max(ay0 + 5, ay1 - s - 4))
            pad = 4
            if all(tx + s + pad <= px or px + ps + pad <= tx
                   or ty + s + pad <= py or py + ps + pad <= ty for px, py, ps in placed):
                break
        placed.append((tx, ty, s))
        cx, cy, rot = tx + s / 2, ty + s / 2, rnd.uniform(-7, 7)
        body += (f'<g transform="rotate({rot:.1f} {cx:.1f} {cy:.1f})">'
                 f'{tool_tile(tx, ty, s, tool, LAYER[k])}</g>')
    ly, gx = y + h - 16, lx
    for k in ("sys", "sw", "fw", "hw"):          # colour key, no rows to read
        body += (f'<circle cx="{gx+3}" cy="{ly-3.5}" r="3" fill="{LAYER[k]}"/>'
                 f'<text x="{gx+12}" y="{ly}" font-family="{MONO}" font-size="10.5" letter-spacing=".6" fill="{MUTED}">{k}</text>')
        gx += 32 + len(k) * 7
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
    body += "".join(tool_tile(lx + j * 34, y + 136, 26, t, accent) for j, t in enumerate(tools))
    body += (f'<text x="{lx}" y="{y+176}" font-family="{MONO}" font-size="12" fill="{MUTED}">{tags}   status: '
             f'<tspan fill="{sc}">{esc(p["status"])}</tspan><tspan class="cur" fill="{CYAN}"> ▍</tspan></text>')
    body += grain_and_frame(W, H, u)
    return wrap(W, H, defs, body, CSS_CUR, f'{p["name"]}: {p["desc"]}')

def slug(s): return "".join(ch if ch.isalnum() else "-" for ch in s.lower()).strip("-")

# ---- stack constellation: real marks, hand-placed, no grid -----------------
SI = "https://cdn.simpleicons.org/"
DV = "https://cdn.jsdelivr.net/gh/devicons/devicon/icons/"
_si = lambda slug: SI + slug
_dv = lambda name: f"{DV}{name}/{name}-original.svg"

# five uneven rows: counts differ, sizes differ inside every row
STACK_ROWS = [
    [(58, "Python", _si("python")), (50, "Unity 6", _dv("unity")),
     (46, "PostgreSQL", _si("postgresql")), (44, "Arduino", _si("arduino")),
     (32, "SQLite", _si("sqlite"))],
    [(52, "C++", _si("cplusplus")), (54, "PyTorch", _si("pytorch")),
     (42, "FastAPI", _si("fastapi")), (40, "Supabase", _si("supabase")),
     (36, "Git", _si("git")), (30, "CSS", _si("css")), (34, "pytest", _si("pytest"))],
    [(46, "C#", _dv("csharp")), (38, "Flask", _si("flask")),
     (48, "OpenCV", _si("opencv")), (44, "ESP32-S3", _si("espressif")),
     (32, "Gradle", _si("gradle")), (32, "HTML5", _si("html5"))],
    [(40, "Java 17", _dv("java")), (38, "SQLAlchemy 2.0", _si("sqlalchemy")),
     (42, "MediaPipe hand tracking", _si("mediapipe")),
     (44, "PlatformIO", _si("platformio")), (38, "GitHub Actions", _si("githubactions")),
     (26, "JSON Web Tokens", _si("jsonwebtokens"))],
    [(34, "Qt 6, through PySide6", _si("qt")), (40, "Streamlit", _si("streamlit")),
     (42, "PaddleOCR", _si("paddlepaddle")), (40, "Gradio", _si("gradio")),
     (42, "React 19", _si("react")), (34, "FFmpeg, through PyAV", _si("ffmpeg"))],
]

# each row aims at a different width, so the block never squares off
STACK_TARGETS = [430, 470, 404, 452, 418]


def constellation(nbsp_px=4.4):
    """Centred mark cluster: uneven rows, mixed sizes, spacing that never repeats."""
    out = ['<p align="center">']
    for i, row in enumerate(STACK_ROWS):
        gaps = len(row) - 1
        delta = max(0.0, STACK_TARGETS[i] - sum(size for size, _, _ in row))
        weights = [1 + (j % 3) for j in range(gaps)]      # 1, 2, 3, 1, 2, 3 ...
        wsum = sum(weights) or 1
        counts = [max(2, round(delta * w / wsum / nbsp_px)) for w in weights]
        parts = []
        for k, (size, name, url) in enumerate(row):
            parts.append(f'<img src="{url}" width="{size}" height="{size}" alt="{esc(name)}">')
            if k < gaps:
                parts.append("&nbsp;" * counts[k])
        out.append("  " + "".join(parts))
        if i != len(STACK_ROWS) - 1:
            out.append("  <br>")
    out.append("</p>")
    return "\n".join(out)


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
        + constellation() + "\n\n"
        + "\n\n".join(rows) +
        f'\n\n<img src="assets/activity.svg" width="100%" alt="Public GitHub activity, refreshed weekly">\n')
    (ROOT / "README.md").write_text(readme, encoding="utf-8")
    print("built", len(imgs), "cards")

if __name__ == "__main__":
    main()
