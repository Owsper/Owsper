// Draws every card (light + dark) into assets/ and writes README.md.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import { readFileSync } from 'node:fs';
const ICONS = JSON.parse(readFileSync(new URL('../assets/icons.json', import.meta.url), 'utf8'));

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const cfg = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const cardsDir = path.join(root, 'assets');
await mkdir(cardsDir, { recursive: true });

// ---------- fonts ----------
const fontFile = (w) => path.join(root, 'node_modules/@fontsource/jetbrains-mono/files', `jetbrains-mono-latin-${w}-normal.woff`);
const fontSrc = { 400: await readFile(fontFile(400)), 600: await readFile(fontFile(600)) };
const subsetCache = new Map();
async function fontFace(weight, chars) {
  const text = [...new Set(chars + ' ')].sort().join('');
  const key = weight + text;
  if (!subsetCache.has(key)) {
    const buf = await subsetFont(fontSrc[weight], text, { targetFormat: 'woff2' });
    subsetCache.set(key, `@font-face{font-family:'JBM';font-weight:${weight};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
  }
  return subsetCache.get(key);
}

// ---------- data (real or sample) ----------
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const dataPath = path.join(here, 'data', 'github.json');
let data, sample = false;
if (existsSync(dataPath)) data = JSON.parse(await readFile(dataPath, 'utf8'));
else {
  sample = true;
  const r = rng(7), cal = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 52 * 7 - end.getUTCDay());
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const wk = d.getUTCDay(); const v = r();
    cal.push({ date: d.toISOString().slice(0, 10), count: v < 0.42 ? 0 : v < 0.72 ? 1 + Math.floor(r() * 3) : v < 0.9 ? 4 + Math.floor(r() * 4) : 8 + Math.floor(r() * 8) });
    if (wk === 9) break;
  }
  data = { commits: 412, prs: 23, issues: 9, stars: 6, repos: 12, total: cal.reduce((s, d) => s + d.count, 0), calendar: cal,
    languages: [{ name: 'JavaScript', size: 46 }, { name: 'C#', size: 24 }, { name: 'Python', size: 14 }, { name: 'HTML', size: 9 }, { name: 'CSS', size: 7 }] };
}

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
function shades(levels, n) { // interpolate the 5 stops into n shades
  return Array.from({ length: n }, (_, i) => {
    const p = (i / (n - 1)) * (levels.length - 1), a = Math.floor(p), b = Math.min(levels.length - 1, a + 1), t = p - a;
    const A = hex(levels[a]), B = hex(levels[b]);
    return toHex(A.map((v, k) => v + (B[k] - v) * t));
  });
}

// Animation registry: every card loops on one shared clock; bucketed keyframes carry each element's delay.
class Anim {
  constructor(T) { this.T = T; this.sw = { lo: "#000", hi: "#fff" }; this.used = new Map(); }
  c(kind, delay, extra = {}) {
    if (kind === 'waveCell') {
      const pct = Math.min(70, Math.round((Math.round(delay * 4) / 4 / this.T) * 1000) / 10);
      const col = extra.col ?? 0;
      const row = extra.row ?? 0;
      const name = `waveCell${col}_${row}_${String(pct).replace('.', '_')}`;
      this.used.set(name, { kind, pct, col, row });
      return name;
    }
    if (kind === 'labelFade') {
      const pct = Math.min(70, Math.round((Math.round(delay * 4) / 4 / this.T) * 1000) / 10);
      const name = `labelFade${String(pct).replace('.', '_')}`;
      this.used.set(name, { kind, pct });
      return name;
    }
    if (kind === 'diagCell') {
      const diag = extra.diag ?? 0;
      const maxDiag = extra.maxDiag ?? 58;
      const name = `diagCell${diag}`;
      this.used.set(name, { kind, diag, maxDiag });
      return name;
    }
    if (kind === 'diagFade') {
      const diag = extra.diag ?? 0;
      const maxDiag = extra.maxDiag ?? 4;
      const name = `diagFade${diag}`;
      this.used.set(name, { kind, diag, maxDiag });
      return name;
    }
    if (kind === 'popTile') {
      const idx = extra.idx ?? 0;
      const name = `popTile${idx}`;
      this.used.set(name, { kind, idx });
      return name;
    }
    if (kind === 'popDiag') {
      const r = extra.r ?? 0;
      const c = extra.c ?? 0;
      const maxD = extra.maxD ?? 4;
      const name = `popDiag_r${r}_c${c}`;
      this.used.set(name, { kind, r, c, maxD });
      return name;
    }
    if (kind === 'barWave') {
      const i = extra.i ?? 0;
      const n = extra.n ?? 27;
      const name = `barWave${i}`;
      this.used.set(name, { kind, i, n });
      return name;
    }
    if (kind === 'snakePop') {
      const order = extra.order ?? 0;
      const total = extra.total ?? 6;
      const name = `snakePop${order}`;
      this.used.set(name, { kind, order, total });
      return name;
    }
    if (kind === 'popDrop') {
      const pct = Math.min(80, Math.round((Math.round(delay * 4) / 4 / this.T) * 1000) / 10);
      const idx = extra.idx ?? 0;
      const name = `popDrop${idx}_${String(pct).replace('.', '_')}`;
      this.used.set(name, { kind, pct, idx });
      return name;
    }
    if (kind === 'lineGrow') {
      const name = 'lineGrow';
      this.used.set(name, { kind });
      return name;
    }
    if (kind === 'dropExit') {
      const pct = Math.min(80, Math.round((Math.round(delay * 4) / 4 / this.T) * 1000) / 10);
      const idx = extra.idx ?? 0;
      const name = `dropExit${idx}_${String(pct).replace('.', '_')}`;
      this.used.set(name, { kind, pct, idx });
      return name;
    }
    if (kind === 'wiggleIn') {
      const name = 'wiggleIn';
      this.used.set(name, { kind });
      return name;
    }
    if (kind === 'rolePop') {
      const name = 'rolePop';
      this.used.set(name, { kind });
      return name;
    }
    if (kind === 'bgCell') {
      const fb = Math.max(0, Math.min(9, Math.round(extra.fadeBucket ?? delay)));
      const inStart = Math.round(fb * (15 / 9));
      const inEnd = inStart + 10;
      const outStart = 30 + Math.round(fb * (10 / 9));
      const name = `bgCell_${fb}`;
      this.used.set(name, { kind, fb, inStart, inEnd, outStart });
      return name;
    }
    if (kind === 'nameCell') {
      const cb = Math.max(0, Math.min(11, Math.round(delay)));
      const inStart = 50 + Math.round(cb * (10 / 11));
      const inEnd = inStart + 8;
      const outStart = 80 + Math.round(cb * (10 / 11));
      const glareStart = 58 + Math.round(cb * (10 / 11));
      const glareEnd = glareStart + 3;
      const name = `nameCell${cb}`;
      this.used.set(name, { kind, cb, inStart, inEnd, outStart, glareStart, glareEnd });
      return name;
    }
    if (kind === 'bloom') {
      const b = Math.max(0, Math.min(9, Math.round(delay)));
      const inStart = b * 4;
      const inEnd = inStart + 6;
      const outStart = 92 - b * 2;
      const name = `bloom${b}`;
      this.used.set(name, { kind, b, inStart, inEnd, outStart });
      return name;
    }
    if (kind === 'slideLR') {
      const b = Math.max(0, Math.min(11, Math.round(delay)));
      const inStart = Math.round(b * 2.5);
      const inEnd = inStart + 5;
      const outStart = 55 + b * 2.5;
      const name = `slideLR${b}`;
      this.used.set(name, { kind, b, inStart, inEnd, outStart });
      return name;
    }
    const pct = Math.min(80, Math.round((Math.round(delay * 4) / 4 / this.T) * 1000) / 10);
    const name = `${kind}${String(pct).replace('.', '_')}`;
    this.used.set(name, { kind, pct });
    return name;
  }
  css() {
    const hide = { pop: 'opacity:0;transform:scale(.3)', fade: 'opacity:0', drop: 'opacity:0;transform:translateY(-46px)', flip: 'opacity:0;transform:scaleX(0)', grow: 'opacity:0;transform:scaleY(0)', slide: 'opacity:0;transform:translateX(-18px)' };
    const show = 'opacity:1;transform:none';
    let out = '';
    for (const [name, info] of this.used) {
      const T = this.T;
      if (info.kind === 'dropExit') {
        const { pct, idx } = info;
        const exitStart = 84 + idx * 2;
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,${pct}%{opacity:0;transform:translateY(-10px)} ${(pct + 3.5).toFixed(1)}%,${exitStart}%{opacity:1;transform:none} ${exitStart + 4}%,100%{opacity:0;transform:translateY(16px)}}`;
        continue;
      }
      if (info.kind === 'popDrop') {
        const { pct, idx } = info;
        const exitStart = 84 + idx * 2;
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${pct}%{opacity:0;transform:scale(.4)} ${(pct + 2).toFixed(1)}%,${exitStart}%{opacity:1;transform:none} ${exitStart + 3}%,100%{opacity:0;transform:translateY(12px)}}`;
        continue;
      }
      if (info.kind === 'diagIn') {
        const { pct } = info;
        const exitStart = Math.min(92, pct + 45);
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,${pct}%{opacity:0;transform:translateY(-6px)} ${(pct + 3).toFixed(1)}%,${exitStart}%{opacity:1;transform:none} ${exitStart + 3}%,100%{opacity:0;transform:translateY(6px)}}`;
        continue;
      }
      if (info.kind === 'waveCell') {
        const { pct, col, row } = info;
        const exitStart = 78 + col * 0.3 + row * 0.15;
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,${pct}%{opacity:0;transform:scale(.4)} ${(pct + 3).toFixed(1)}%,${exitStart}%{opacity:1;transform:scale(1)} ${exitStart + 3}%,100%{opacity:0;transform:scale(.4)}}`;
        continue;
      }
      if (info.kind === 'barWave') {
        const { i, n } = info;
        const inStart = (i / n) * 20;
        const inPeak = inStart + 3;
        const inEnd = inStart + 6;
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
        const zipStart = 86 + (i / n) * 6;
        out += `@keyframes ${name}{0%,${inStart.toFixed(1)}%{opacity:0;transform:scale(.4)} ${inPeak.toFixed(1)}%{opacity:1;transform:scale(1.35)} ${inEnd.toFixed(1)}%,${zipStart.toFixed(1)}%{opacity:1;transform:scale(1)} ${(zipStart + 2).toFixed(1)}%,100%{opacity:0;transform:scale(.4)}}`;
        continue;
      }
      if (info.kind === 'snakePop') {
        const { order, total } = info;
        const inStart = order * 2;
        const inPeak = inStart + 4;
        const inEnd = inStart + 7;
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${inStart.toFixed(1)}%{opacity:0;transform:scale(.3)} ${inPeak.toFixed(1)}%{opacity:1;transform:scale(1.25)} ${inEnd.toFixed(1)}%,86%{opacity:1;transform:scale(1)} 92%,100%{opacity:0;transform:scale(.4)}}`;
        continue;
      }
      if (info.kind === 'labelFade') {
        const { pct } = info;
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,${pct}%{opacity:0} ${(pct + 4).toFixed(1)}%,84%{opacity:1} 88%,100%{opacity:0}}`;
        continue;
      }
      if (info.kind === 'diagCell') {
        const { diag, maxDiag } = info;
        const entryDur = 1.0, exitDur = 1.0, holdEnd = T * 0.7;
        const entryDelay = (diag / maxDiag) * entryDur;
        const exitDelay = holdEnd + ((maxDiag - diag) / maxDiag) * exitDur;
        const entryPct = (entryDelay / T) * 100;
        const exitPct = (exitDelay / T) * 100;
        out += `.${name}{animation:${name} ${T}s ease-in-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${entryPct.toFixed(1)}%{opacity:0;transform:scale(.92)} ${(entryPct + 2.14).toFixed(1)}%,${exitPct.toFixed(1)}%{opacity:1;transform:scale(1)} ${(exitPct + 2.14).toFixed(1)}%,100%{opacity:0;transform:scale(.92)}}`;
        continue;
      }
      if (info.kind === 'diagFade') {
        const { diag, maxDiag } = info;
        const T = this.T;
        const entryDur = 0.6;
        const entryDelay = (diag / maxDiag) * entryDur;
        const entryPct = (entryDelay / T) * 100;
        out += `.${name}{animation:${name} ${T}s ease-in-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${entryPct.toFixed(1)}%{opacity:0;transform:scale(.92)} ${(entryPct + 2).toFixed(1)}%,92%{opacity:1;transform:scale(1)} 96%,100%{opacity:0;transform:scale(.92)}}`;
        continue;
      }
      if (info.kind === 'popTile') {
        const { idx } = info;
        const T = this.T;
        const delay = 0.15 + idx * 0.08;
        const pct = (delay / T) * 100;
        const inPeak = pct + 4;
        const inEnd = pct + 8;
        const exitStart = 86 + (idx % 9) * 0.5;
        const exitEnd = Math.min(96, exitStart + 3);
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${pct.toFixed(1)}%{opacity:0;transform:scale(.3) translateY(12px) rotate(-4deg)} ${inPeak.toFixed(1)}%{opacity:1;transform:scale(1.15) translateY(-4px) rotate(2deg)} ${inEnd.toFixed(1)}%,84%{opacity:1;transform:scale(1) translateY(0) rotate(0deg)} ${exitStart.toFixed(1)}%,${exitEnd.toFixed(1)}%{opacity:0;transform:scale(.7) translateY(8px) rotate(0deg)} 100%{opacity:0;transform:scale(.7) translateY(8px) rotate(0deg)}}`;
        continue;
      }
      if (info.kind === 'popDiag') {
        const { r, c, maxD } = info;
        const T = this.T;
        const diag = r + c;
        const entryDur = 0.8;
        const entryDelay = (diag / maxD) * entryDur;
        const entryPct = (entryDelay / T) * 100;
        const inPeak = entryPct + 3;
        const inEnd = entryPct + 7;
        // exit: top to bottom, row by row, 86% -> 96%
        const exitStart = 86 + r * 2;
        const exitEnd = Math.min(96, exitStart + 4);
        out += `.${name}{animation:${name} ${T}s ease-in-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${entryPct.toFixed(1)}%{opacity:0;transform:scale(.3)} ${inPeak.toFixed(1)}%{opacity:.9;transform:scale(1.25)} ${inEnd.toFixed(1)}%{opacity:1;transform:scale(1)} 16%{opacity:1;transform:scale(1.06)} 25%{opacity:1;transform:scale(1)} 34%{opacity:1;transform:scale(1.06)} 43%{opacity:1;transform:scale(1)} 52%{opacity:1;transform:scale(1.06)} 61%{opacity:1;transform:scale(1)} 70%{opacity:1;transform:scale(1.06)} 79%{opacity:1;transform:scale(1)} 84%{opacity:1;transform:scale(1)} ${exitStart.toFixed(1)}%,${exitEnd.toFixed(1)}%{opacity:0;transform:scale(.4)} 100%{opacity:0;transform:scale(.4)}}`;
        continue;
      }
      if (info.kind === 'lineGrow') {
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:50% 0}`;
        out += `@keyframes ${name}{0%,4%{opacity:0;transform:scaleY(0)} 15%{opacity:1;transform:scaleY(1)} 88%{opacity:1;transform:scaleY(1)} 96%,100%{opacity:0;transform:scaleY(1)}}`;
        continue;
      }
      if (info.kind === 'wiggleIn') {
        out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,3%{opacity:0;transform:translateX(-12px) rotate(-1.5deg)} 15%{opacity:.5;transform:translateX(-6px) rotate(1deg)} 30%{opacity:.85;transform:translateX(-2px) rotate(-.5deg)} 40%,88%{opacity:1;transform:translateX(0) rotate(0)} 100%{opacity:0;transform:translateX(0) translateY(6px)}}`;
        continue;
      }
      if (info.kind === 'rolePop') {
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,10%{opacity:0;transform:translateY(6px) scale(.92)} 15%,80%{opacity:1;transform:translateY(0) scale(1)} 100%{opacity:0;transform:translateY(6px) scale(1)}}`;
        continue;
      }
      if (info.kind === 'bgCell') {
        const { inStart, inEnd, outStart } = info;
        out += `.${name}{animation:${name} ${T}s ease-in-out infinite}`;
        out += `@keyframes ${name}{0%,${inStart}%{opacity:0} ${inEnd}%,${outStart}%{opacity:1} ${outStart + 3}%,100%{opacity:0}}`;
        continue;
      }
      if (info.kind === 'nameCell') {
        const { inStart, inEnd, outStart, glareStart, glareEnd } = info;
        out += `.${name}{animation:${name} ${T}s ease-in-out infinite}`;
        out += `@keyframes ${name}{0%,45%{opacity:0;fill:${this.sw.lo}} ${inStart}%,${glareStart}%{opacity:1;fill:${this.sw.lo}} ${glareEnd}%{opacity:1;fill:${this.sw.hi}} ${glareEnd + 2}%,${outStart}%{opacity:1;fill:${this.sw.lo}} 100%{opacity:0;fill:${this.sw.lo}}}`;
        continue;
      }
      if (info.kind === 'bloom') {
        const { inStart, inEnd, outStart } = info;
        out += `.${name}{animation:${name} 8s ease-in-out infinite;transform-origin:center}`;
        out += `@keyframes ${name}{0%,${inStart}%{opacity:0;transform:scale(.25)}${inEnd}%,${outStart}%{opacity:1;transform:scale(1)}${outStart + 4}%,100%{opacity:0;transform:scale(1)}}`;
        continue;
      }
      if (info.kind === 'slideLR') {
        const { inStart, inEnd, outStart } = info;
        out += `.${name}{animation:${name} ${T}s ease-out infinite}`;
        out += `@keyframes ${name}{0%,${inStart}%{opacity:0;transform:translateX(-18px)}${inEnd}%,${outStart}%{opacity:1;transform:none}${outStart + 4}%,100%{opacity:0;transform:translateX(-18px)}}`;
        continue;
      }
      const { kind, pct } = info;
      out += `.${name}{animation:${name} ${T}s ease-out infinite;transform-origin:center}`;
      if (kind === 'sweep') {
        out += `@keyframes ${name}{0%,${pct}%{fill:${this.sw.lo}}${(pct + 2.5).toFixed(1)}%{fill:${this.sw.hi}}${(pct + 7).toFixed(1)}%,100%{fill:${this.sw.lo}}}`;
        continue;
      }
      const mid = kind === 'pop' ? `${(pct + 2.5).toFixed(1)}%{opacity:1;transform:scale(1.18)}` : '';
      out += `@keyframes ${name}{0%,${pct}%{${hide[kind]}}${mid}${(pct + 4.5).toFixed(1)}%,92%{${show}}96%,100%{${hide[kind]}}}`;
    }
    return out;
  }
}

function shell({ w, h, title, desc, pal, anim, chars, body, css = '', ox = 0, canvas = w }) {
  return async () => {
    const faces = (await fontFace(400, chars.r)) + (await fontFace(600, chars.b));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas}" height="${h}" viewBox="0 0 ${canvas} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title><desc>${esc(desc)}</desc>
<style>${faces}
text{font-family:'JBM',ui-monospace,monospace}
.a{transform-box:fill-box;transform-origin:center}.g{transform-box:fill-box;transform-origin:50% 0}
${css}${anim.css()}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<rect x="${ox + 0.5}" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${pal.card}" stroke="${pal.border}"/>
<g transform="translate(${ox} 0)">${body}</g>
</svg>`;
  };
}

// text builder that records the glyphs it needs
function textKit(pal) {
  const chars = { r: '', b: '' };
  const t = (x, y, s, { size = 16, fill = pal.text, bold = false, anchor = 'start', cls = '' } = {}) => {
    chars[bold ? 'b' : 'r'] += s;
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="600"' : ''}${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${cls ? ` class="${cls}"` : ''}>${esc(s)}</text>`;
  };
  // typed text: one <text> per character so it can appear letter by letter (monospace advance = 0.6em)
  const typed = (x, y, s, anim, delay, step, opts = {}) => {
    const size = opts.size ?? 16; let out = '';
    [...s].forEach((ch, i) => { if (ch !== ' ') out += t(x + i * size * 0.6, y, ch, { ...opts, cls: anim.c('fade', delay + i * step) }); else chars.r += ' '; });
    return out;
  };
  return { chars, t, typed };
}

// ---------- icons ----------
const ICONS_DATA = ICONS;
function icon(name, x, y, size, color) {
  const d = ICONS_DATA[name];
  if (!d) {
    const mono = (name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    const fs = size * 0.45;
    return `<text x="${x + size/2}" y="${y + size/2 + fs*0.34}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${color}">${mono}</text>`;
  }
  const vb = d.viewBox.split(/\s+/);
  const vw = parseFloat(vb[2]) || 24, vh = parseFloat(vb[3]) || 24;
  const sc = size / Math.max(vw, vh);
  let inner = d.inner || '';
  inner = inner.replace(/fill="(?!#fff|#FFF|#ffffff|#FFFFFF)[^"]*"/g, `fill="${color}"`);
  inner = inner.replace(/stroke="[^"]*"/g, `stroke="${color}"`);
  return `<g transform="translate(${x},${y}) scale(${sc})" fill="${color}">${inner}</g>`;
}

// ---------- 5x7 pixel font ----------
const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'], D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'], F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#..##', '#...#', '#...#', '.###.'], H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'], J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'], L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'], N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'], T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'], X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'], Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
};
function nameCells(name) {
  const cells = []; let col = 0;
  for (const ch of name.toUpperCase().slice(0, 8)) {
    const g = FONT[ch];
    if (!g) { col += 3; continue; }
    g.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') cells.push([col + x, y]); }));
    col += 6;
  }
  return { cells, cols: col - 1 };
}

// ---------- photo -> 40x40 grid of 7 shades ----------
async function photoGrid() {
  const p = cfg.photo, c = p.crop;
  const file = path.join(root, p.file);
  if (!existsSync(file)) return null;
  const meta = await sharp(file).metadata();
  const size = Math.min(c.size, meta.width, meta.height);
  const { data: px } = await sharp(file).extract({ left: Math.min(c.left, meta.width - size), top: Math.min(c.top, meta.height - size), width: size, height: size })
    .greyscale().resize(20, 20, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
  const v = [...px].sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.04)], hi = v[Math.floor(v.length * 0.97)];
  return Array.from({ length: 400 }, (_, i) => clamp((px[i] - lo) / Math.max(1, hi - lo), 0, 1)); // 0 dark .. 1 bright
}
const photoLum = await photoGrid();

// ---------- streak ----------
function streaks(cal) {
  let best = { len: 0, s: 0, e: -1 }, cur = 0, curStart = 0;
  cal.forEach((d, i) => {
    if (d.count > 0) { if (cur === 0) curStart = i; cur++; if (cur > best.len) best = { len: cur, s: curStart, e: i }; } else cur = 0;
  });
  let cs = 0, i = cal.length - 1;
  if (i >= 0 && cal[i].count === 0) i--; // today may still be empty
  const end = i; while (i >= 0 && cal[i].count > 0) { cs++; i--; }
  return { best, current: { len: cs, s: i + 1, e: end } };
}
const fmtDate = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const hash7 = (s) => createHash('sha1').update(s).digest('hex').slice(0, 7);
const wrap = (s, n) => { const out = []; let line = ''; for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };

// ---------- the nine cards ----------
const SAMPLE = 'Sample data';
function levelCss(pal) {
  const l = pal.levels, s7 = shades(l, 7);
  return { l, s7, css: l.map((c, i) => `.l${i}{fill:${c}}`).join('') + s7.map((c, i) => `.s${i}{fill:${c}}`).join('') };
}

function header(pal) {
  const W = 1280, H = 420, A = new Anim(14), { chars, t } = textKit(pal), { l, s7, css } = levelCss(pal);
  const dark = pal.card[1] < '5';
  A.sw = { lo: l[4], hi: "#FFFFFF" };
  let body = '';
  // photo
  if (photoLum) {
    const pitch = 16, ox = 48, oy = 52, maxD = Math.sqrt(2) * 10;
    for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) {
      const lum = photoLum[j * 20 + i], idx = clamp(Math.round((dark ? lum : 1 - lum) * 6), 0, 6);
      const d = Math.sqrt((i - 9.5) * (i - 9.5) + (j - 9.5) * (j - 9.5)) / maxD;
      const bucket = Math.round(d * 9);
      body += `<rect x="${ox + i * pitch}" y="${oy + j * pitch}" width="12" height="12" rx="2.4" class="s${idx} a ${A.c('bloom', bucket)}"/>`;
    }
  }
  // name grid
  const cols = 47, rows = 15, pitch = 16, gx = 480, gy = 40, r = rng(11);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = r(), lv = v < 0.55 ? 0 : v < 0.8 ? 1 : v < 0.95 ? 2 : 3;
    const fb = Math.round((x / cols) * 9);
    if (lv === 0) {
      body += `<rect x="${gx + x * pitch}" y="${gy + y * pitch}" width="12" height="12" rx="2" class="l0"/>`;
    } else {
      body += `<rect x="${gx + x * pitch}" y="${gy + y * pitch}" width="12" height="12" rx="2" class="l${lv} a ${A.c('bgCell', fb, { fadeBucket: fb })}"/>`;
    }
  }
  const { cells, cols: nc } = nameCells(cfg.name), off = Math.floor((cols - nc) / 2), top = 4;
  for (const [cx, cy] of cells) {
    const x = gx + (off + cx) * pitch, y = gy + (top + cy) * pitch;
    const b = Math.round((cx / Math.max(1, nc)) * 11);
    body += `<g class="a ${A.c('nameCell', b)}"><rect x="${x}" y="${y}" width="12" height="12" rx="2" class="nm"/></g>`;
  }
  const cxm = gx + (cols * pitch) / 2 - 2;
  body += t(cxm, 324, cfg.role, { size: 28, bold: true, anchor: 'middle', cls: `a ${A.c('rolePop')}` });
  body += t(cxm, 358, `@${cfg.username}`, { size: 16, fill: l[3], anchor: 'middle' });
  return shell({ w: W, h: H, title: `${cfg.name} — ${cfg.role}`, desc: `Profile header of ${cfg.username}: pixel-art portrait and the name ${cfg.name} lit up on a contribution grid.`, pal, anim: A, chars, body,
    css: css + `.nm{fill:${l[4]}}` });
}

function about(pal) {
  const W = 1280, A = new Anim(12), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const items = cfg.about, rowH = 64;
  const innerX = 32, innerY = 80, innerW = W - 64, innerH = 56 + (items.length - 1) * rowH + 56;
  const y0 = innerY + 80;
  const H = innerY + innerH + 24;
  const innerFill = pal.card;
  let body = '';
  // title row: 2x3 green icon + About + git log --graph (outside inner box) with good padding
  const aboutIconShades = [l[2], l[3], l[4], l[2], l[1], l[4]];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${aboutIconShades[r * 3 + c]}" class="a ${A.c('snakePop', 0, { order: [2, 3, 4, 1, 0, 5][r * 3 + c], total: 6 })}"/>`;
  }
  body += t(90, 56, 'About', { size: 24, bold: true, cls: A.c('fade', 0.2) });
  body += t(172, 56, 'git log --graph', { size: 20, fill: pal.muted, cls: A.c('fade', 0.3) });
  // inner terminal box
  body += `<rect x="${innerX}" y="${innerY}" width="${innerW}" height="${innerH}" rx="8" fill="${innerFill}" stroke="${pal.border}"/>`;
  // command prompt inside inner box (with padding)
  body += t(innerX + 24, innerY + 32, '$ git log --graph --oneline --decorate', { size: 20, fill: pal.muted, cls: `a ${A.c('wiggleIn')}` });
  // vertical green line inside inner box
  body += `<rect x="${innerX + 30}" y="${y0 - 7}" width="4" height="${(items.length - 1) * rowH}" rx="2" class="l2 g ${A.c('lineGrow')}"/>`;
  items.forEach((it, i) => {
    const y = y0 + i * rowH, d = 0.5 + i * 0.5, head = i === 0;
    body += `<rect x="${innerX + 26}" y="${y - 13}" width="12" height="12" rx="4" class="${head ? 'l4' : 'l3'} a ${A.c('popDrop', d, { idx: i })}"/>`;
    body += t(innerX + 56, y, hash7(it.message), { size: 20, fill: l[3], bold: true, cls: A.c('dropExit', d + 0.15, { idx: i }) });
    let x = innerX + 56 + 7 * 12 + 12;
    if (head) { body += t(x, y, '(HEAD -> main)', { size: 20, fill: l[4], bold: true, cls: A.c('dropExit', d + 0.2, { idx: i }) }); x += 15 * 12 + 16; }
    body += t(x, y, it.message, { size: 20, cls: A.c('dropExit', d + 0.3, { idx: i }) });
    body += t(innerX + innerW - 24, y, it.date, { size: 20, fill: pal.muted, anchor: 'end', cls: A.c('dropExit', d + 0.4, { idx: i }) });
  });
  return shell({ w: W, h: H, title: 'About', desc: 'git log --graph of what I am building, learning and have shipped.', pal, anim: A, chars, body, css });
}

function stack(pal) {
  const W = 1280, A = new Anim(12), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const groups = cfg.stack_groups || { 'Tools': cfg.stack };
  const tileW = 112, tileH = 84, gap = 12, per = 9, y0 = 90, rowH = tileH + 16;
  const totalTools = Object.values(groups).reduce((a, b) => a + b.length, 0);
  const rows = Object.values(groups).reduce((a, g) => a + Math.ceil(g.length / per), 0);
  const H = y0 + rows * rowH + 16;
  const stackIconShades = [l[2], l[3], l[4], l[2], l[1], l[4]];
  let body = '';
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${stackIconShades[r * 3 + c]}" class="a ${A.c('snakePop', 0, { order: [2, 3, 4, 1, 0, 5][r * 3 + c], total: 6 })}"/>`;
  body += t(90, 56, 'Stack', { size: 24, bold: true, cls: A.c('fade', 0.3) }) + t(W - 36, 56, `${totalTools} tools`, { size: 16, fill: pal.muted, anchor: 'end', cls: A.c('fade', 0.5) });
  let y = y0;
  for (const [grp, items] of Object.entries(groups)) {
    const rowsG = Math.ceil(items.length / per);
    body += t(36, y + tileH / 2 + 4, grp.toUpperCase(), { size: 13, bold: true, fill: pal.muted });
    for (let i = 0; i < items.length; i++) {
      const r = Math.floor(i / per), c = i % per;
      const x = 200 + c * (tileW + gap);
      const yy = y + r * rowH;
      const name = items[i];
      body += `<g class="a ${A.c('popTile', 0, { idx: i })}"><rect x="${x}" y="${yy}" width="${tileW}" height="${tileH}" rx="6" class="l0"/><rect x="${x + 0.5}" y="${yy + 0.5}" width="${tileW - 1}" height="${tileH - 1}" rx="6" fill="none" stroke="${pal.border}"/>`
        + icon(name, x + tileW / 2 - 14, yy + 10, 28, l[3])
        + t(x + tileW / 2, yy + 62, name, { size: 12, anchor: 'middle', bold: true })
        + '</g>';
    }
    y += rowsG * rowH;
  }
  return shell({ w: W, h: H, title: 'Stack', desc: `Tools I use: ${Object.values(groups).flat().join(', ')}.`, pal, anim: A, chars, body, css });
}

function stats(pal, ox = 0) {
  const W = 636, H = 480, A = new Anim(11), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const commitsVal = (data.commits == null) ? data.total : data.commits;
  const commitsLabel = (data.commits == null) ? 'contrib.' : 'commits';
  const cols = [[commitsLabel, commitsVal], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  let body = '';
  const iconShades = [l[2], l[3], l[4], l[2], l[1], l[4]];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${iconShades[r * 3 + c]}" class="a ${A.c('snakePop', 0, { order: [2, 3, 4, 1, 0, 5][r * 3 + c], total: 6 })}"/>`;
  body += t(90, 56, 'Stats', { size: 24, bold: true, cls: A.c('fade', 0.2) });
  body += t(172, 56, 'last 12 months', { size: 20, fill: pal.muted, cls: A.c('fade', 0.3) });
  if (sample) body += t(W - 32, 48, SAMPLE, { size: 16, fill: pal.muted, anchor: 'end' });
  const bh = 20, bw = 64, base = 360, colW = (W - 64) / 5, lead = cols.reduce((m, c, i) => (c[1] > cols[m][1] ? i : m), 0);
  cols.forEach(([label, v], ci) => {
    const n = v > 0 ? clamp(Math.ceil(Math.log2(v + 1)) + 1, 1, 9) : 0, x = 32 + ci * colW + (colW - bw) / 2;
    for (let k = 0; k < n; k++) body += `<rect x="${x}" y="${base - (k + 1) * (bh + 4)}" width="${bw}" height="${bh}" rx="3" ${ci === lead ? `class="l3 ` : `fill="${pal.muted}" fill-opacity=".35" class="`}${A.c('drop', 0.3 + ci * 0.35 + k * 0.1)}"/>`;
    body += t(x + bw / 2, base - n * (bh + 4) - 4, String(v), { size: 28, bold: true, anchor: 'middle', cls: A.c('fade', 0.3 + ci * 0.35 + n * 0.1 + 0.2) });
    body += t(x + bw / 2, base + 36, label, { size: 20, fill: pal.muted, anchor: 'middle', cls: A.c('fade', 0.6 + ci * 0.2) });
  });
  return shell({ w: W, h: H, ox, canvas: 640, title: 'Stats', desc: `Contributions ${commitsVal}, pull requests ${data.prs}, issues ${data.issues}, stars ${data.stars}, repositories ${data.repos}, followers ${data.followers}.`, pal, anim: A, chars, body, css });
}

function languages(pal, ox = 0) {
    const W = 636, H = 480, A = new Anim(12), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const allowed = (cfg.languages || ['Python', 'C', 'C++', 'C#']).map((x) => x.toLowerCase());
  const filtered = data.languages.filter((x) => allowed.includes(x.name.toLowerCase()));
  const total = filtered.reduce((s, x) => s + x.size, 0) || 1;
  let top = filtered.map((x) => ({ name: x.name, pct: (x.size / total) * 100 }));
  const other = 100 - top.reduce((s, x) => s + x.pct, 0); if (other > 0.5) top.push({ name: 'Other', pct: other });
  const sq = top.map((x) => Math.floor(x.pct)); let rem = 100 - sq.reduce((a, b) => a + b, 0);
  top.map((x, i) => [x.pct - Math.floor(x.pct), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rem-- > 0) sq[i]++; });
  const colors = [l[3], mix(pal.muted, pal.card, 0), mix(pal.muted, pal.card, 0.4), mix(pal.muted, pal.card, 0.65), pal.border];
  let body = '';
  const iconShades2 = [l[2], l[3], l[4], l[2], l[1], l[4]];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${iconShades2[r * 3 + c]}" class="a ${A.c('snakePop', 0, { order: [2, 3, 4, 1, 0, 5][r * 3 + c], total: 6 })}"/>`;
  body += t(90, 56, 'Languages', { size: 24, bold: true, cls: A.c('fade', 0.2) });
  body += t(244, 56, 'by repository', { size: 20, fill: pal.muted, cls: A.c('fade', 0.3) });
  if (sample) body += t(W - 32, 48, SAMPLE, { size: 16, fill: pal.muted, anchor: 'end' });
  const owner = []; sq.forEach((n, i) => { for (let k = 0; k < n; k++) owner.push(i); });
  const p = 34, gx = 32, gy = 104;
  owner.forEach((o, i) => body += `<rect x="${gx + (i % 10) * p}" y="${gy + Math.floor(i / 10) * p}" width="28" height="28" rx="4" fill="${colors[o]}" class="a ${A.c('pop', 0.2 + i * 0.04)}"/>`);
  const lx = 384;
  top.forEach((x, i) => {
    const y = 110 + i * 56, d = 0.6 + i * 0.5;
    body += `<rect x="${lx}" y="${y - 14}" width="16" height="16" rx="3" fill="${colors[i]}" class="${A.c('fade', d)}"/>` + t(lx + 28, y, x.name, { size: 20, bold: true, cls: A.c('fade', d) }) + t(lx + 28, y + 24, `${x.pct.toFixed(1)}%`, { size: 16, fill: pal.muted, cls: A.c('fade', d) });
  });
  body += t(32, H - 24, '1 square = 1% of code', { size: 16, fill: pal.muted });
  return shell({ w: W, h: H, ox, canvas: 640, title: 'Languages', desc: 'Language share: ' + top.map((x) => `${x.name} ${x.pct.toFixed(0)}%`).join(', '), pal, anim: A, chars, body, css });
}

function streak(pal) {
  const W = 1280, H = 400, A = new Anim(14), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const cal = data.calendar, { best, current } = streaks(cal), pitch = 16, gx = 56, gy = 160;
  const contribIconShades = [l[2], l[3], l[4], l[2], l[1], l[4]];
  let body = '';
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${contribIconShades[r * 3 + c]}" class="a ${A.c('snakePop', 0, { order: [2, 3, 4, 1, 0, 5][r * 3 + c], total: 6 })}"/>`;
  body += t(90, 56, 'Contributions', { size: 24, bold: true, cls: A.c('fade', 0.3) });
  body += t(298, 56, 'last 12 months', { size: 20, fill: pal.muted, cls: A.c('fade', 0.4) });
  if (sample) body += t(W - 40, 48, SAMPLE, { size: 16, fill: pal.muted, anchor: 'end' });
  const first = new Date(cal[0].date + 'T00:00:00Z').getUTCDay();
  const lvl = (c) => (c === 0 ? 0 : c < 3 ? 1 : c < 7 ? 2 : 3);
  const pos = (i) => { const k = i + first; return [gx + Math.floor(k / 7) * pitch, gy + (k % 7) * pitch]; };
  // Month labels across top
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const monthStarts = [];
  for (let i = 0; i < cal.length; i++) {
    const m = new Date(cal[i].date).getMonth();
    if (i === 0 || m !== new Date(cal[i-1].date).getMonth()) monthStarts.push({ i, month: m });
  }
  monthStarts.forEach(({ i, month }, mi) => {
    if (month === 0) return; // skip January to avoid overlap
    const [mx] = pos(i);
    body += t(mx, gy - 12, monthNames[month], { size: 11, fill: pal.muted, anchor: 'middle', cls: A.c('labelFade', 0.3 + mi * 0.08) });
  });
  // Day labels on left
  const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  for (const d of [1, 3, 5]) {
    body += t(gx - 28, gy + d * pitch + 10, dayNames[d], { size: 11, fill: pal.muted, cls: A.c('labelFade', 0.2 + d * 0.05) });
  }
  cal.forEach((d, i) => { const [x, y] = pos(i); const col = Math.floor((i + first) / 7); const row = (i + first) % 7; const inBest = best.len > 0 && i >= best.s && i <= best.e; body += `<rect x="${x}" y="${y}" width="12" height="12" rx="2" class="l${inBest ? 4 : lvl(d.count)} a ${A.c('diagCell', 0, { diag: col + row, maxDiag: 52 + 6 })}"/>`; });
  const sx = 930;
  const stat = (y, label, val, sub, d) => t(sx, y, val, { size: 32, bold: true, fill: label === 'longest streak' ? l[3] : pal.text, cls: A.c('fade', d) }) + t(sx, y + 24, label, { size: 18, bold: true, cls: A.c('fade', d) }) + t(sx, y + 44, sub, { size: 14, fill: pal.muted, cls: A.c('fade', d) });
  body += stat(110, 'total contributions', String(data.total), `${fmtDate(cal[0].date)} – ${fmtDate(cal[cal.length - 1].date)}`, 1.1);
  body += stat(210, 'current streak', `${current.len} days`, current.len ? `${fmtDate(cal[current.s].date)} – ${fmtDate(cal[current.e].date)}` : 'no active streak', 1.4);
  // Footer: longest streak indicator + Less/More legend + total
  const footY = gy + 7 * pitch + 24;
  body += `<rect x="${gx}" y="${footY}" width="12" height="12" rx="2" fill="none" stroke="${l[3]}"/>`;
  body += t(gx + 18, footY + 10, 'longest streak', { size: 13, fill: pal.muted });
  const legendX = gx + 200;
  body += t(legendX, footY + 10, 'Less', { size: 13, fill: pal.muted });
  const shades5 = [l[0] || pal.border, l[1], l[2], l[3], l[4]];
  for (let i = 0; i < 5; i++) body += `<rect x="${legendX + 40 + i * 14}" y="${footY}" width="10" height="10" rx="2" fill="${shades5[i]}"/>`;
  body += t(legendX + 40 + 5 * 14 + 4, footY + 10, 'More', { size: 13, fill: pal.muted });
  body += t(gx, footY + 32, `${Number(data.total).toLocaleString()} contributions in the last year`, { size: 16, fill: pal.text });
  body += stat(310, 'longest streak', `${best.len} days`, best.len ? `${fmtDate(cal[best.s].date)} – ${fmtDate(cal[best.e].date)}` : '–', 1.8);
  const H2 = H;
  return shell({ w: W, h: H2, title: 'Contributions', desc: `${data.total} contributions in the last year, current streak ${current.len} days, longest streak ${best.len} days.`, pal, anim: A, chars, body, css });
}

function projectsHead(pal) {
  const W = 1280, H = 96, A = new Anim(11), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const count = 30;
  const shades27 = shades([l[0], l[1], l[2], l[3], l[4]], count);
  let body = '';
  // left icon: 2x3 grid of varied green squares (same as other titles)
  const projIconShades = [l[2], l[3], l[4], l[2], l[1], l[4]];
  const snakeOrder = [2, 3, 4, 1, 0, 5];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const pos = r * 3 + c;
    body += `<rect x="${40 + c * 11}" y="${34 + r * 11}" width="8" height="8" rx="1.5" fill="${projIconShades[pos]}" class="a ${A.c('snakePop', 0, { order: snakeOrder[pos], total: 6 })}"/>`;
  }
  body += t(90, 56, 'Projects', { size: 28, bold: true, fill: l[4], cls: A.c('fade', 0.3) });
  body += t(244, 56, 'click a card to open it', { size: 20, fill: pal.muted, cls: A.c('fade', 0.5) });
  // right progress bar: 27 squares fading dim -> bright
  const sq = 10, pitch = 12, barW = count * pitch, startX = W - 40 - barW, y0 = 43;
  for (let i = 0; i < count; i++) {
    body += `<rect x="${startX + i * pitch}" y="${y0}" width="${sq}" height="${sq}" rx="2" fill="${shades27[i]}" class="a ${A.c('barWave', 0, { i, n: count })}"/>`;
  }
  return shell({ w: W, h: H, title: 'Projects', desc: 'Selected repositories.', pal, anim: A, chars, body, css });
}

function project(pal, p, idx, ox = 0) {
  const W = 636, H = 260, A = new Anim(11), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  const langColor = { 'C++': '#F85149', Python: '#58A6FF', TypeScript: '#3178C6', HLSL: '#AACE60', JavaScript: '#F1E05A', Java: '#B07219', 'C#': '#178600' }[p.language] ?? l[3];
  const subtitle = `github.com/owsper/${(p.url || '').split('/').pop() || p.name}`;
  let body = '';
  // bookmark icon (top-left)
  body += `<g class="a ${A.c('fade', 0.15)}"><path d="M32 24 L32 48 L42 40 L52 48 L52 24 Z" fill="${l[4]}"/></g>`;
  // title
  body += t(72, 42, p.name, { size: 20, bold: true, fill: l[4], cls: A.c('fade', 0.3) });
  // subtitle (url)
  body += t(32, 82, subtitle, { size: 13, fill: pal.muted, cls: A.c('fade', 0.2) });
  // description
  wrap(p.description || '', 50).slice(0, 2).forEach((ln, i) => body += t(32, 118 + i * 22, ln, { size: 17, fill: pal.muted, cls: A.c('fade', 0.35 + i * 0.15) }));
  // 3x3 grid icon (top-right) with gradient and diagonal wave
  const projShades = shades([l[0], l[4]], 9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const idx = r * 3 + c;
    body += `<rect x="${W - 52 + c * 9}" y="${20 + r * 9}" width="7" height="7" rx="1" fill="${projShades[idx]}" class="a ${A.c('popDiag', 0, { r, c, maxD: 4 })}"/>`;
  }
  // bottom-left: language indicator + name
  body += `<rect x="32" y="${H - 40}" width="12" height="12" rx="2" fill="${langColor}" class="a ${A.c('pop', 1.0)}"/>`;
  body += t(52, H - 28, p.language, { size: 16, bold: true, cls: A.c('fade', 1.0) });
  // bottom-right: star icon + count
  const scx = W - 62, scy = H - 32;
  body += `<g class="a ${A.c('fade', 1.1)}"><polygon points="${scx},${scy-9} ${scx+2.5},${scy-3} ${scx+9},${scy-3} ${scx+3.5},${scy+1} ${scx+5.5},${scy+8} ${scx},${scy+4} ${scx-5.5},${scy+8} ${scx-3.5},${scy+1} ${scx-9},${scy-3} ${scx-2.5},${scy-3}" fill="${pal.muted}"/></g>`;
  body += t(W - 48, H - 25, '0', { size: 18, fill: pal.muted, cls: A.c('fade', 1.1) });
  return shell({ w: W, h: H, ox, canvas: 640, title: `${p.name}: ${p.description}`, desc: `${p.name} (${p.language}); ${p.description}`, pal, anim: A, chars, body, css });
}

function linkBtn(pal, k, i) {
  const W = 314, H = 96, ox = 2 * i, A = new Anim(10), { chars, t } = textKit(pal), { l, css } = levelCss(pal);
  let body = `<g class="a ${A.c('pop', 0.2 + i * 0.25)}"><rect x="24" y="24" width="48" height="48" rx="6" class="l0"/>${icon(k.icon, 36, 36, 24, pal.text)}</g>`;
  body += t(88, 56, k.label, { size: 24, bold: true, cls: A.c('slide', 0.4 + i * 0.25) });
  return shell({ w: W, h: H, ox, canvas: 320, title: k.label, desc: `Link to ${k.label}.`, pal, anim: A, chars, body, css });
}

// ---------- build ----------
  const jobs = [
  ['header', header, 'Header: pixel portrait and name on a contribution grid'],
  ['about', about, 'About: git log graph of what I am building and learning'],
  ['stack', stack, 'Tech stack tiles'],
  ['stats', (pal) => stats(pal, 0), 'GitHub stats as block towers'],
  ['languages', (pal) => languages(pal, 4), 'Language share grid'],
  ['streak', streak, 'Contribution graph and streaks'],
  ['projects', projectsHead, 'Projects heading'],
  ...cfg.projects.map((p, i) => [`project-${i + 1}`, (pal) => project(pal, p, i, i % 2 ? 4 : 0), `Project ${p.name}: ${p.description}`, p.url]),
  ...cfg.links.map((k, i) => [`link-${i + 1}`, (pal) => linkBtn(pal, k, i), `${k.label} link`, k.url]),
];
const sizes = {};
for (const [name, fn, alt] of jobs) for (const mode of ['light', 'dark']) {
  const svg = await (await fn(cfg.colors[mode]))();
  await writeFile(path.join(cardsDir, `${name}-${mode}.svg`), svg);
  sizes[`${name}-${mode}`] = svg.length;
}

// ---------- README ----------
const pic = (name, alt, width, href) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="assets/${name}-dark.svg"><img src="assets/${name}-light.svg" alt="${esc(alt)}" width="${width}" style="vertical-align: top"></picture>`;
  return href ? `<a href="${esc(href)}">${img}</a>` : img;
};
const get = (n) => jobs.find((j) => j[0] === n);
const row = (names, width) => `<p align="center">${width === '100%' ? '' : '\n'}${names.map((n) => pic(n, get(n)[2], width, get(n)[3])).join('')}${width === '100%' ? '' : '\n'}</p>`;
const projNames = cfg.projects.map((_, i) => `project-${i + 1}`);
const linkNames = cfg.links.map((_, i) => `link-${i + 1}`);
const linkWidth = (100 / Math.max(1, linkNames.length) - 0.05).toFixed(2) + '%';
const blocks = [
  [['header'], '100%'], [['about'], '100%'], [['stats', 'languages'], '49.95%'], [['stack'], '100%'], [['streak'], '100%'], [['projects'], '100%'],
  ...projNames.reduce((a, n, i) => (i % 2 ? a : [...a, [projNames.slice(i, i + 2), '49.95%']]), []), [linkNames, linkWidth],
];
const readme = blocks.map(([n, w]) => row(n, w)).join('\n\n') + '\n';
await writeFile(path.join(root, 'README.md'), readme);
await writeFile(path.join(cardsDir, 'manifest.json'), JSON.stringify(blocks.map(([n, w]) => ({ width: w, items: n.map((x) => ({ name: x, alt: get(x)[2], href: get(x)[3] ?? null })) })), null, 1));
console.log(`Rendered ${jobs.length * 2} cards${sample ? ' (sample data)' : ''}. Line-icon fallbacks: none`);
console.log(Object.entries(sizes).filter(([k]) => k.endsWith('dark')).map(([k, v]) => `${k} ${(v / 1024).toFixed(0)}KB`).join('  '));
