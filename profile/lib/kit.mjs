// Fonts, letter outlines, SVG paths and the neon card builder.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';
import * as hb from 'harfbuzzjs';

const require = createRequire(import.meta.url);
const source = {
  head: await readFile(require.resolve('@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2')),
  mono: await readFile(require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2')),
};
const HEAD_WEIGHT = { wght: 760 };

const printable = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '·−–—’…%';
const ttf = await subsetFont(source.head, printable, { targetFormat: 'truetype', variationAxes: HEAD_WEIGHT });
const face = new hb.Face(new hb.Blob(new Uint8Array(ttf)), 0);
const font = new hb.Font(face);
const UPEM = face.upem;

function shape(text) {
  const buf = new hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  hb.shape(font, buf);
  return buf.getGlyphInfosAndPositions();
}

export const headWidth = (text, size, track = 0) =>
  shape(text).reduce((n, g) => n + (g.xAdvance * size) / UPEM + track, -track);
export const monoWidth = (text, size) => [...text].length * size * 0.6;

// Break an SVG path into absolute-coordinate subpaths, so each can be drawn as its own tube.
export function subpaths(d) {
  const out = [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '', cur = '';
  const skip = () => { while (/[\s,]/.test(d[i] ?? '')) i++; };
  const num = () => {
    skip();
    const m = /[-+]?(\d*\.\d+|\d+\.?)([eE][-+]?\d+)?/y;
    m.lastIndex = i;
    const r = m.exec(d);
    if (!r) throw new Error(`Bad path near ${d.slice(i, i + 20)}`);
    i = m.lastIndex;
    return +r[0];
  };
  const flag = () => { skip(); return +d[i++]; };
  const f = (v) => +v.toFixed(2);
  while ((skip(), i < d.length)) {
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
    const C = cmd.toUpperCase(), rel = cmd !== C;
    const X = () => num() + (rel ? x : 0), Y = () => num() + (rel ? y : 0);
    if (C === 'Z') { cur += 'Z'; x = sx; y = sy; out.push(cur); cur = ''; cmd = ''; continue; }
    if (C === 'M') {
      if (cur) out.push(cur);
      x = X(); y = Y(); sx = x; sy = y;
      cur = `M${f(x)} ${f(y)}`;
      cmd = rel ? 'l' : 'L';
      continue;
    }
    if (!cur) cur = `M${f(x)} ${f(y)}`;
    if (C === 'H') { x = X(); cur += `H${f(x)}`; }
    else if (C === 'V') { y = Y(); cur += `V${f(y)}`; }
    else if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag();
      x = X(); y = Y();
      cur += `A${rx} ${ry} ${rot} ${large} ${sweep} ${f(x)} ${f(y)}`;
    } else {
      const pairs = { L: 1, T: 1, Q: 2, S: 2, C: 3 }[C];
      let nx, ny;
      const parts = [];
      for (let k = 0; k < pairs; k++) { nx = X(); ny = Y(); parts.push(`${f(nx)} ${f(ny)}`); }
      x = nx; y = ny;
      cur += C + parts.join(' ');
    }
  }
  if (cur) out.push(cur);
  return out;
}

// Text as outline contours, letter by letter, placed at (x, baseline y).
export function tubeText(text, x, y, size, track = 0) {
  const s = size / UPEM;
  let pen = x;
  const letters = [];
  for (const g of shape(text)) {
    const raw = font.glyphToPath(g.codepoint);
    if (raw) {
      const ox = pen + g.xOffset * s, oy = y - g.yOffset * s;
      const contours = subpaths(raw).map((c) =>
        // font units are y-up; every command left after normalising is x,y pairs
        c.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${(ox + a * s).toFixed(1)} ${(oy - b * s).toFixed(1)}`)
          .replace(/H(-?[\d.]+)/g, (_, a) => `H${(ox + a * s).toFixed(1)}`)
          .replace(/V(-?[\d.]+)/g, (_, b) => `V${(oy - b * s).toFixed(1)}`));
      letters.push(contours);
    }
    pen += g.xAdvance * s + track;
  }
  return letters;
}

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last && (last + ' ' + word).length > max) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

const pct = (v) => +Math.min(100, Math.max(0, v)).toFixed(3);

// One card. Times are in seconds from the start of its loop. The un-animated SVG is the finished card.
export class Card {
  constructor({ w, h, loop, off, theme, colors }) {
    Object.assign(this, { w, h, loop, theme, c: colors, dark: theme === 'dark' });
    this.off = off * 100; // percent of the loop where switching off starts
    this.gone = this.off + (0.5 / loop) * 100;
    this.back = []; this.tubes = []; this.front = []; this.defs = []; this.rules = []; this.frames = [];
    this.used = { head: new Set(), mono: new Set() };
    this.n = 0;
  }

  at(s) { return pct((s / this.loop) * 100); }

  anim(name, frames, timing = 'linear') {
    this.frames.push(`@keyframes ${name}{${frames}}`);
    this.rules.push(`.${name}{animation:${name} ${this.loop}s ${timing} infinite}`);
    return name;
  }

  // A glowing line drawn from `start` to `end`.
  tube(d, start, end, { width = 3, color, core, fill = 'none', extra = '' } = {}) {
    const name = `t${this.n++}`;
    const s = Math.max(0.02, this.at(start)), e = Math.max(s + 0.05, this.at(end));
    const hidden = 'opacity:0;stroke-dashoffset:1';
    this.anim(name, `0%,${pct(s - 0.01)}%{${hidden}}${s}%{opacity:1;stroke-dashoffset:1}${e}%,${this.off}%{opacity:1;stroke-dashoffset:0}`
      + `${pct(this.gone)}%{opacity:1;stroke-dashoffset:1}${pct(this.gone + 0.01)}%,100%{${hidden}}`);
    const path = (stroke, sw) => `<path class="t ${name}" d="${d}" pathLength="1" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
    this.tubes.push(path(color ?? this.c.tube, width));
    if (this.dark && (core ?? width >= 3)) this.tubes.push(path(this.c.core, +(width * 0.34).toFixed(2)));
  }

  // Class for anything that fades in, stays, then leaves with the tubes.
  fade(start, end = start + 0.3) {
    const name = `f${this.n++}`;
    const s = this.at(start), e = Math.max(s + 0.05, this.at(end));
    return this.anim(name, `0%,${s}%{opacity:0}${e}%,${this.off}%{opacity:1}${pct(this.gone)}%,100%{opacity:0}`);
  }

  font(kind, str) { for (const ch of str) this.used[kind].add(ch); }

  text(str, x, y, { size = 18, kind = 'mono', fill, anchor = 'start', cls = '', layer = 'front', track = 0 } = {}) {
    this.font(kind, str);
    this[layer].push(`<text x="${x}" y="${y}" class="${kind} ${cls}" font-size="${size}" fill="${fill ?? this.c.text}" text-anchor="${anchor}" letter-spacing="${track}">${esc(str)}</text>`);
  }

  // Mono text that types in one character at a time.
  type(str, x, y, start, end, opts = {}) {
    const size = opts.size ?? 18;
    const w = monoWidth(str, size) + str.length * (opts.track ?? 0) + 4;
    const name = `y${this.n++}`, clip = `c${name}`;
    const s = this.at(start), e = Math.max(s + 0.05, this.at(end));
    const none = `transform:translateX(-${w.toFixed(1)}px)`;
    this.anim(name, `0%{${none};opacity:1;animation-timing-function:linear}${s}%{${none};opacity:1;animation-timing-function:steps(${Math.max(1, str.length)},end)}`
      + `${e}%,${this.off}%{transform:none;opacity:1}${pct(this.gone)}%{transform:none;opacity:0}${pct(this.gone + 0.01)}%,100%{${none};opacity:0}`);
    this.defs.push(`<clipPath id="${clip}"><rect class="${name}" x="${x - 2}" y="${y - size}" width="${w.toFixed(1)}" height="${(size * 1.4).toFixed(1)}"/></clipPath>`);
    this.font('mono', str);
    // the class is on the clip rect for movement and on the text so it can fade out
    const out = this.fade(0, 0.01);
    this.front.push(`<g class="${out}"><text x="${x}" y="${y}" class="mono" font-size="${size}" fill="${opts.fill ?? this.c.text}" letter-spacing="${opts.track ?? 0}" clip-path="url(#${clip})">${esc(str)}</text></g>`);
  }

  // Text drawn as tubes, one letter after another.
  neonText(str, x, y, size, start, end, { width = 3, track = 0, anchor = 'start', fill = true } = {}) {
    const total = headWidth(str, size, track);
    const left = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x;
    const letters = tubeText(str, left, y, size, track);
    const each = (end - start) / Math.max(1, letters.length);
    letters.forEach((contours, i) => {
      contours.forEach((d, k) => {
        const s = start + i * each + (k * each) / contours.length;
        this.tube(d, s, s + (each / contours.length) * 1.6, { width });
      });
    });
    if (fill) this.back.push(`<path class="${this.fade(end, end + 0.7)}" d="${letters.flat().join('')}" fill="${this.c.soft}" fill-opacity="${this.dark ? 0.22 : 0.16}"/>`);
    return total;
  }

  sample() {
    this.text('Sample data', this.w - 20, 26, { size: 14, fill: this.c.muted, anchor: 'end' });
  }

  async svg(label) {
    const faces = [];
    for (const [kind, set] of Object.entries(this.used)) {
      if (!set.size) continue;
      const buf = await subsetFont(source[kind], [...set].sort().join(''),
        { targetFormat: 'woff2', ...(kind === 'head' ? { variationAxes: HEAD_WEIGHT } : {}) });
      faces.push(`@font-face{font-family:'n-${kind}';src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
    }
    const { w, h, c } = this;
    const css = [
      ...faces,
      `.head{font-family:'n-head',Arial,sans-serif;font-weight:760}.mono{font-family:'n-mono',monospace;white-space:pre}`,
      `.t{stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 1;stroke-dashoffset:0}`,
      `@media (prefers-reduced-motion:no-preference){${this.rules.join('')}${this.frames.join('')}}`,
    ].join('');
    const glow = this.dark
      ? `<filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">`
      + `<title>${esc(label)}</title><style>${css}</style><defs>${glow}${this.defs.join('')}</defs>`
      + `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.edge}" stroke-width="2"/>`
      + `${this.back.join('')}<g${this.dark ? ' filter="url(#glow)"' : ''}>${this.tubes.join('')}</g>${this.front.join('')}</svg>\n`;
  }
}

// Shapes
export const line = (x1, y1, x2, y2) => `M${x1} ${y1}L${x2} ${y2}`;
export const circle = (cx, cy, r) => `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`;
export const roundRect = (x, y, w, h, r) =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;

// Simple 24x24 line icons for things simple-icons doesn't have.
export const lineIcons = {
  sheet: ['M4 3H20V21H4Z', 'M4 9H20', 'M4 15H20', 'M10 3V21'],
  database: ['M4 6C4 2 20 2 20 6C20 10 4 10 4 6Z', 'M4 6V18C4 22 20 22 20 18V6', 'M4 12C4 16 20 16 20 12'],
  server: ['M3 4H21V10H3Z', 'M3 14H21V20H3Z', 'M7 7H8', 'M7 17H8', 'M13 7H17', 'M13 17H17'],
  bars: ['M4 21V13H8V21Z', 'M10 21V8H14V21Z', 'M16 21V3H20V21Z'],
  repo: ['M5 19V5Q5 3 7 3H19V17H7Q5 17 5 19Q5 21 7 21H19V17', 'M9 7H15', 'M9 11H15'],
  linkedin: ['M3 3H21V21H3Z', 'M7 10V17', 'M7 7V7.2', 'M11 17V10', 'M11 13C11 9 17 9 17 13V17'],
  mail: ['M3 5H21V19H3Z', 'M3 6L12 13L21 6'],
};
