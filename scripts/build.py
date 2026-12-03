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

# ---- stack constellation: real marks, curated, centred, no rows of cards ---
SI = "https://cdn.simpleicons.org/"
DV = "https://cdn.jsdelivr.net/gh/devicons/devicon/icons/"
_si = lambda slug: SI + slug
_dv = lambda name: f"{DV}{name}/{name}-original.svg"

STACK_ROWS = [
    [(58, "Python", _si("python")), (54, "C++", _si("cplusplus")),
     (48, "C#", _dv("csharp")), (42, "Java 17", _dv("java")),
     (48, "Unity 6", _dv("unity")), (54, "PyTorch", _si("pytorch")),
     (44, "React 19", _si("react")), (34, "Qt 6, through PySide6", _si("qt"))],
    [(48, "FastAPI", _si("fastapi")), (42, "Flask", _si("flask")),
     (52, "PostgreSQL", _si("postgresql")), (44, "Supabase", _si("supabase")),
     (40, "SQLAlchemy 2.0", _si("sqlalchemy")), (38, "SQLite", _si("sqlite")),
     (30, "JSON Web Tokens", _si("jsonwebtokens"))],
    [(52, "OpenCV", _si("opencv")), (46, "MediaPipe hand tracking", _si("mediapipe")),
     (46, "PaddleOCR", _si("paddlepaddle")), (44, "Gradio", _si("gradio")),
     (44, "Streamlit", _si("streamlit")), (50, "Arduino", _si("arduino")),
     (46, "ESP32-S3", _si("espressif"))],
    [(46, "PlatformIO", _si("platformio")), (42, "GitHub Actions", _si("githubactions")),
     (40, "Git", _si("git")), (40, "pytest", _si("pytest")),
     (36, "Gradle", _si("gradle")), (36, "FFmpeg, through PyAV", _si("ffmpeg")),
     (34, "HTML5", _si("html5")), (32, "CSS", _si("css"))],
]

STACK_TEXT = [
    "models: ConvNeXt-Tiny &middot; EfficientNetV2 &middot; TrOCR &middot; Whisper large-v3 "
    "&middot; Qwen3-ASR &middot; Qwen3-TTS &middot; Kokoro TTS &middot; Grad-CAM &middot; SHAP",
    "no logo mark: MuJoCo &middot; Tesseract &middot; EasyOCR &middot; HLSL &middot; HDRP "
    "&middot; ShaderGraph &middot; Fabric &middot; Mixin &middot; Minecraft 1.19.2 &middot; psycopg 3 "
    "&middot; uvicorn &middot; bcrypt &middot; USB HID &middot; serial bring-up &middot; HC-SR04 "
    "&middot; PIR &middot; breadboard &middot; local-first",
]

def constellation(target=470, nbsp_px=4.4):
    """Centred cluster of brand marks: four rows, no grid, original colours."""
    out = ['<p align="center">']
    for i, row in enumerate(STACK_ROWS):
        total = sum(size for size, _, _ in row)
        gaps = len(row) - 1
        pad = max(2, min(6, round(((target - total) / gaps) / nbsp_px)))
        sep = "&nbsp;" * pad
        out.append("  " + sep.join(
            f'<img src="{url}" width="{size}" height="{size}" alt="{esc(name)}">'
            for size, name, url in row))
        if i != len(STACK_ROWS) - 1:
            out.append("  <br>")
    out.append("</p>")
    out.append("")
    out.append('<p align="center">')
    for j, line in enumerate(STACK_TEXT):
        out.append(f"  <sub>{line}</sub>" + ("<br>" if j < len(STACK_TEXT) - 1 else ""))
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
