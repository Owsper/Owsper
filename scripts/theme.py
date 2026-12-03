#!/usr/bin/env python3
"""Shared theme for the Owsper profile: ambient palette, fog/grain backdrop, PCB traces, current streaks, header."""
import random, math, re
from pathlib import Path

from icons import ICONS, ALIASES

OUT = Path(__file__).parent
# ---- ambient palette (from dark-ambient cover art: navy void, teal fog, cold light) ----
VOID = "#04070D"; DEEP = "#081221"; NAVY = "#0C1C33"
FOG1 = "#0E4A6B"; FOG2 = "#16306B"; FOG3 = "#0B5B66"
CYAN = "#6FDCF7"; ICE = "#BDEFFF"
TEXT = "#DCEBF5"; MUTED = "#7C93A8"; FAINT = "#3A4D63"; TRACE = "#163049"
LAYER = {"hw": "#C98E68", "fw": "#C4B06C", "sw": "#8FA6E6", "sys": "#7CC6A8"}
MONO = "'JetBrains Mono','SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace"
SANS = "Geist,'SF Pro Display','Segoe UI Variable Display',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"
REDUCED = "@media (prefers-reduced-motion: reduce){*{animation:none!important}}"

def wrap(w, h, defs, body, css, title="Owsper"):
    t = title.replace("&", "&amp;").replace("<", "&lt;")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img">'
            f'<title>{t}</title><defs>{defs}</defs><style>{css}{REDUCED}</style>{body}</svg>')

def ambient_defs(w, h, uid, orbs):
    """Background: void gradient, blurred fog orbs, film grain."""
    d = (f'<linearGradient id="bg{uid}" x1="0" y1="0" x2="1" y2="1">'
         f'<stop offset="0" stop-color="{DEEP}"/><stop offset=".55" stop-color="{VOID}"/>'
         f'<stop offset="1" stop-color="#060B16"/></linearGradient>'
         f'<filter id="fog{uid}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>'
         f'<filter id="glow{uid}" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="3.2"/></filter>'
         f'<filter id="grain{uid}"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/>'
         f'<feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0"/></filter>'
         f'<clipPath id="clip{uid}"><rect width="{w}" height="{h}" rx="14"/></clipPath>')
    b = (f'<g clip-path="url(#clip{uid})"><rect width="{w}" height="{h}" fill="url(#bg{uid})"/>'
         f'<g filter="url(#fog{uid})" class="fog">' +
         "".join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}" opacity="{o}"/>' for x, y, rx, ry, c, o in orbs) +
         '</g>')
    return d, b

def grain_and_frame(w, h, uid):
    return (f'<rect width="{w}" height="{h}" filter="url(#grain{uid})" opacity=".07"/></g>'
            f'<rect x=".5" y=".5" width="{w-1}" height="{h-1}" rx="14" fill="none" stroke="#1A2C44" stroke-opacity=".8"/>')

def pcb_traces(rnd, w, h, n, y0, y1, avoid=None):
    """Horizontal PCB lanes with 45-degree jogs, ending in vias. Returns list of (d, end points)."""
    paths = []
    step = (y1 - y0) / (n - 1)
    for i in range(n):
        y = y0 + i * step
        x = rnd.choice([-20, -20, rnd.randint(40, 300)])
        pts = [(x, y)]
        xend = rnd.choice([w + 20, w + 20, rnd.randint(w - 380, w - 60)])
        while x < xend - 60:
            x += rnd.randint(60, 190)
            x = min(x, xend)
            pts.append((x, y))
            if rnd.random() < .55 and x < xend - 40:
                dy = rnd.choice([-1, 1]) * step / 2 * rnd.choice([1, 1, 2])
                if y0 - 10 < y + dy < y1 + 10:
                    x += abs(dy); y += dy
                    pts.append((x, y))
        pts.append((xend, y))
        d = "M" + " L".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        paths.append((d, pts[0], pts[-1]))
    return paths

def streak_layer(paths, rnd, uid, color=CYAN, min_s=3.5, max_s=8.0, frac=.6):
    """Current pulses: a glowing dash travelling along a subset of traces."""
    out_glow, out_core, css = [], [], []
    for k, (d, a, b) in enumerate(paths):
        if rnd.random() > frac: continue
        dur = rnd.uniform(min_s, max_s); delay = -rnd.uniform(0, dur)
        cls = f"s{uid}{k}"
        css.append(f".{cls}{{animation:run{uid} {dur:.2f}s cubic-bezier(.45,0,.2,1) {delay:.2f}s infinite}}")
        out_glow.append(f'<path class="{cls}" d="{d}" pathLength="1000" stroke-dasharray="70 930" stroke="{color}" stroke-width="5" fill="none" opacity=".55"/>')
        out_core.append(f'<path class="{cls}" d="{d}" pathLength="1000" stroke-dasharray="70 930" stroke="{ICE}" stroke-width="1.3" fill="none" stroke-linecap="round"/>')
    css.append(f"@keyframes run{uid}{{from{{stroke-dashoffset:1000}}to{{stroke-dashoffset:0}}}}")
    return (f'<g filter="url(#glow{uid})">{"".join(out_glow)}</g><g>{"".join(out_core)}</g>', "".join(css))

def base_traces(paths, op=1):
    s = "".join(f'<path d="{d}" stroke="{TRACE}" stroke-width="1.6" fill="none" opacity="{op}"/>' for d, _, _ in paths)
    s += "".join(f'<circle cx="{b[0]:.1f}" cy="{b[1]:.1f}" r="3.2" fill="{VOID}" stroke="{TRACE}" stroke-width="1.5"/>' for _, _, b in paths)
    return s

# ---- tool marks: brand glyphs from icons.py, monogram tiles as fallback ----
TILE_BG = "#0B1728"
TILE_LINE = "#1C3350"

def _rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def _lin(c):
    c /= 255
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

def _lum(h):
    r, g, b = (_lin(c) for c in _rgb(h))
    return .2126 * r + .7152 * g + .0722 * b

def _contrast(a, b):
    hi, lo = sorted((_lum(a), _lum(b)), reverse=True)
    return (hi + .05) / (lo + .05)

def legible(color, bg=TILE_BG, target=3.6):
    """Lift a brand colour toward ice until it reads on the dark tile."""
    if _contrast(color, bg) >= target:
        return color
    c, t = _rgb(color), (0xBD, 0xEF, 0xFF)
    for step in range(1, 11):
        k = step / 10
        mixed = "#%02X%02X%02X" % tuple(round(c[i] + (t[i] - c[i]) * k) for i in range(3))
        if _contrast(mixed, bg) >= target:
            return mixed
    return "#BDEFFF"

def _norm(name):
    return re.sub(r"[^a-z0-9]", "", str(name).lower().replace("#", "sharp").replace("++", "plusplus"))

def icon_of(name):
    """ICONS key for a tool name, or None when there is no brand mark."""
    n = _norm(name)
    return ALIASES.get(n) or ALIASES.get(re.sub(r"\d+$", "", n))

def tool_tile(x, y, size, name, accent):
    """A rounded tile holding the tool's brand glyph, or a monogram when none exists."""
    label = str(name).replace("&", "&amp;").replace("<", "&lt;")
    tile = (f'<rect x="{x:.1f}" y="{y:.1f}" width="{size}" height="{size}" rx="{size * .28:.1f}" '
            f'fill="{TILE_BG}" stroke="{accent}" stroke-opacity=".5"/>')
    key = icon_of(name)
    if key:
        d, color = ICONS[key]
        inner, pad = size * .56, size * .22
        glyph = (f'<g transform="translate({x + pad:.2f},{y + pad:.2f}) scale({inner / 24:.4f})">'
                 f'<path d="{d}" fill="{legible(color)}"/></g>')
    else:
        mono = re.sub(r"[^A-Za-z0-9]", "", str(name)).upper()[:3] or "?"
        fs = size * (.40 if len(mono) < 3 else .32)
        glyph = (f'<text x="{x + size / 2:.1f}" y="{y + size / 2 + fs * .34:.1f}" text-anchor="middle" '
                 f'font-family="{MONO}" font-size="{fs:.1f}" fill="{legible(accent)}">{mono}</text>')
    return f'<g><title>{label}</title>{tile}{glyph}</g>'

# =========================== A · afterglow board ===========================
def header():
    W, H, u = 1200, 360, "a"
    rnd = random.Random(11)
    defs, bg = ambient_defs(W, H, u, [(260, 300, 360, 160, FOG2, .55), (930, 60, 380, 170, FOG1, .5), (1080, 330, 240, 120, FOG3, .35)])
    paths = pcb_traces(rnd, W, H, 15, 24, 336)
    streaks, scss = streak_layer(paths, rnd, u, frac=.7)
    # dim traces behind the name with a soft mask
    defs += (f'<radialGradient id="hole{u}" cx=".27" cy=".55" r=".42"><stop offset="0" stop-color="#000"/>'
             f'<stop offset=".55" stop-color="#000" stop-opacity=".85"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>')
    body = bg + f'<g>{base_traces(paths)}{streaks}</g>'
    body += f'<rect width="{W}" height="{H}" fill="url(#hole{u})"/>'
    body += (f'<text x="88" y="196" font-family="{SANS}" font-size="74" font-weight="300" letter-spacing="-2" fill="{TEXT}">Owsper</text>'
             f'<text x="92" y="236" font-family="{MONO}" font-size="15" fill="{MUTED}">systems, firmware and software,</text>'
             f'<text x="92" y="258" font-family="{MONO}" font-size="15" fill="{MUTED}">with my hands on the hardware underneath<tspan class="cur" fill="{CYAN}">_</tspan></text>')
    body += grain_and_frame(W, H, u)
    css = scss + f".fog{{animation:drift 18s cubic-bezier(.645,.045,.355,1) infinite alternate}}@keyframes drift{{to{{transform:translate(-40px,14px)}}}}" \
                 f".cur{{animation:blink 1.1s steps(1) infinite}}@keyframes blink{{50%{{opacity:0}}}}"
    return wrap(W, H, defs, body, css, "Owsper: systems, firmware and software, with hands on the hardware underneath")

