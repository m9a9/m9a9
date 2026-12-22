// Draws every card (light and dark) into profile/cards/ and writes README.md.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as icons from 'simple-icons';
import { Card, line, circle, roundRect, lineIcons, subpaths, wrap, headWidth, monoWidth, esc } from './lib/kit.mjs';
import { tracePortrait } from './lib/trace.mjs';
import { sampleData } from './lib/sample.mjs';

const dir = new URL('.', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', dir), 'utf8'));
const dataFile = new URL('data/github.json', dir);
const sample = !existsSync(dataFile);
const data = sample ? sampleData() : JSON.parse(await readFile(dataFile, 'utf8'));
const tz = config.timeZone ?? 'UTC';
const fmtDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: iso.length === 10 ? 'UTC' : tz, ...opts }).format(new Date(iso));

const cardsDir = new URL('cards/', dir);
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

const portraitFile = fileURLToPath(new URL(config.portrait, dir));
const face = existsSync(portraitFile) ? await tracePortrait(portraitFile, { x: 30, y: 8, w: 440, h: 430 }) : null;

const card = (theme, w, h, loop, off) => new Card({ w, h, loop, off, theme, colors: config.colors[theme] });

// An icon (simple-icons or line icon) as tubes, `size` px square.
function icon(k, spec, x, y, size, start, end, width = 2.5) {
  const [kind, id] = spec.split(':');
  const parts = kind === 'si' && icons[id] ? subpaths(icons[id].path) : (lineIcons[id] ?? lineIcons.repo);
  const s = size / 24;
  const step = (end - start) / parts.length;
  parts.forEach((d, i) => k.tube(d, start + i * step, start + (i + 1) * step, {
    width: +(width / s).toFixed(3), core: false,
    extra: `transform="translate(${x} ${y}) scale(${s.toFixed(3)})"`,
  }));
}

function heading(k, title, x = 40, y = 58, start = 0.1) {
  k.text(title, x, y, { kind: 'head', size: 34, cls: k.fade(start) });
  k.tube(line(x, y + 16, x + headWidth(title, 34), y + 16), start, start + 0.6, { width: 4 });
}

/* 1. Header */
function header(k) {
  if (face) {
    const total = face.reduce((n, l) => n + l.len, 0);
    let done = 0;
    for (const l of face) {
      const s = 0.1 + (done / total) * 4;
      done += l.len;
      k.tube(l.d, s, 0.1 + (done / total) * 4, { width: l.outline ? 3.2 : 1.8, core: l.outline });
    }
  } else {
    // placeholder until profile/portrait.jpg exists
    k.tube('M250 70C310 70 340 115 340 175C340 240 300 290 250 290C200 290 160 240 160 175C160 115 190 70 250 70Z', 0.1, 2, { width: 3.2 });
    k.tube('M215 280C212 320 200 335 160 350C100 372 80 395 75 438', 1.6, 3, { width: 3.2 });
    k.tube('M285 280C288 320 300 335 340 350C400 372 420 395 425 438', 1.6, 3, { width: 3.2 });
    k.text('add profile/portrait.jpg', 250, 190, { size: 15, anchor: 'middle', fill: k.c.muted });
  }
  const names = [].concat(config.name);
  const x = 510, room = 1280 - x - 40;
  const size = Math.min(names.length > 1 ? 112 : 170, ...names.map((n) => (room / headWidth(n.toUpperCase(), 100, 4)) * 100));
  const first = names.length > 1 ? 140 : 220;
  names.forEach((n, i) => k.neonText(n.toUpperCase(), x, Math.round(first + i * size * 1.02), Math.floor(size), 0.3 + i * 1.3, 1.7 + i * 1.3, { width: 3.2, track: 4 }));

  const base = Math.round(first + (names.length - 1) * size * 1.02);
  k.type(config.role, x, base + 58, 3.0, 3.7, { size: 30, fill: k.c.soft, track: 2 });
  const py = base + 112;
  k.tube(`M${x + 11} ${py + 6}C${x + 2} ${py - 6} ${x} ${py - 11} ${x} ${py - 15}A11 11 0 1 1 ${x + 22} ${py - 15}C${x + 22} ${py - 11} ${x + 20} ${py - 6} ${x + 11} ${py + 6}Z`, 3.5, 4.0, { width: 2.5 });
  k.tube(circle(x + 11, py - 15, 3.5), 3.9, 4.2, { width: 2 });
  k.text(`${config.location}  ·  @${config.username}`, x + 40, py, { size: 21, fill: k.c.muted, cls: k.fade(4.0, 4.5) });
}

/* 2. About */
const about = config.about.map((e) => ({ ...e, lines: wrap(e.text, 86) }));
const aboutHeight = 120 + about.reduce((n, e) => n + 66 + e.lines.length * 34, 0);
function aboutCard(k) {
  heading(k, 'About');
  const rail = 62, top = 120;
  let y = top;
  const chars = about.reduce((n, e) => n + e.text.length, 0);
  let t = 0.5;
  k.tube(line(rail, top - 20, rail, k.h - 40), 0.2, 2.8, { width: 3 });
  about.forEach((e, i) => {
    k.tube(circle(rail, y + 8, 11), t, t + 0.3, { width: 3, fill: i === 0 ? k.c.tube : k.c.card });
    k.type(e.date.toUpperCase(), 100, y + 15, t, t + 0.2, { size: 18, fill: k.c.soft, track: 1 });
    t += 0.2;
    e.lines.forEach((l, j) => {
      const d = (l.length / chars) * 1.8;
      k.type(l, 100, y + 52 + j * 34, t, t + d, { size: 20 });
      t += d;
    });
    y += 66 + e.lines.length * 34;
  });
}

/* 3. Stack */
const PER_ROW = 8;
const stackHeight = 110 + Math.ceil(config.stack.length / PER_ROW) * 160;
function stack(k) {
  heading(k, 'Stack');
  const tw = 139, gap = 12;
  config.stack.forEach((item, i) => {
    const x = 42 + (i % PER_ROW) * (tw + gap), y = 100 + Math.floor(i / PER_ROW) * 160;
    const s = 0.4 + i * 0.35;
    k.tube(roundRect(x, y, tw, 144, 16), s, s + 0.9, { width: 2.5, core: false });
    icon(k, item.icon, x + tw / 2 - 30, y + 24, 60, s + 0.5, s + 1.7, 2);
    k.text(item.name, x + tw / 2, y + 122, { size: 17, anchor: 'middle', cls: k.fade(s + 1.6, s + 2.1) });
  });
}

/* 4. Stats */
function stats(k) {
  heading(k, 'Stats', 32, 54);
  if (sample) k.sample();
  const items = [
    ['Commits, past year', data.commits], ['Pull requests', data.pullRequests], ['Issues', data.issues],
    ['Stars', data.stars], ['Repositories', data.repos], ['Followers', data.followers],
  ];
  items.forEach(([label, value], i) => {
    const x = 36 + (i % 3) * 196, y = 172 + Math.floor(i / 3) * 122;
    const str = compact(value);
    const size = Math.min(62, (170 / headWidth(str, 100, 3)) * 100);
    k.neonText(str, x, y, size, 0.5 + i * 0.4, 1.3 + i * 0.4, { width: 2.6, track: 3, fill: false });
    k.text(label, x, y + 30, { size: 15, fill: k.c.muted, cls: k.fade(1.1 + i * 0.4) });
  });
}
const compact = (n) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));

/* 5. Languages */
function languages(k) {
  heading(k, 'Languages', 32, 54);
  if (sample) k.sample();
  const all = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
  const total = all.reduce((n, [, v]) => n + v, 0);
  const rows = all.length > 5 ? [...all.slice(0, 4), ['Other', all.slice(4).reduce((n, [, v]) => n + v, 0)]] : all;
  if (!total) k.text('No public code yet.', 32, 150, { fill: k.c.muted });
  rows.forEach(([name, size], i) => {
    const y = 114 + i * 46;
    const share = size / total;
    const s = 0.5 + i * 0.35;
    k.text(name, 32, y, { size: 16, cls: k.fade(s) });
    k.text(`${(share * 100).toFixed(1)}%`, 598, y, { size: 16, anchor: 'end', fill: k.c.muted, cls: k.fade(s + 0.8) });
    k.back.push(`<path d="${line(36, y + 16, 594, y + 16)}" stroke="${k.c.faint}" stroke-width="10" stroke-linecap="round"/>`);
    k.tube(line(36, y + 16, +(36 + Math.max(1, 558 * share)).toFixed(1), y + 16), s, s + 1.2, { width: 9, core: true });
  });
}

/* 6. Contributions */
function streaks(days) {
  let best = { len: 0 }, run = 0, start = 0;
  days.forEach((d, i) => {
    if (!d.count) { run = 0; return; }
    if (!run) start = i;
    run++;
    if (run > best.len) best = { len: run, from: start, to: i };
  });
  let end = days.length - 1;
  if (end >= 0 && !days[end].count) end--; // today isn't over yet
  let i = end;
  while (i >= 0 && days[i].count) i--;
  return { best, current: { len: end - i, from: i + 1, to: end } };
}
function contributions(k) {
  heading(k, 'Contributions', 32, 54);
  if (sample) k.sample();
  const weeks = data.weeks;
  const days = weeks.flat();
  const max = Math.max(1, ...days.map((d) => d.count));
  const cell = 13, step = 16, x0 = 40, y0 = 126;
  const at = (w, d) => [x0 + w * step, y0 + d * step];
  const weekday = (date) => new Date(date).getUTCDay();
  const squares = [];
  let month = '', lastLabel = -5;
  weeks.forEach((week, w) => {
    const cells = week.map((day) => {
      const [x, y] = at(w, weekday(day.date));
      squares.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3"/>`);
      const level = day.count ? 0.25 + 0.75 * Math.ceil((day.count / max) * 4) / 4 : 0;
      return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${k.c.tube}" fill-opacity="${level}" stroke="${day.count ? k.c.tube : k.c.faint}" stroke-width="1.3"/>`;
    }).join('');
    k.back.push(`<g class="${k.fade(0.4 + w * 0.09, 0.8 + w * 0.09)}">${cells}</g>`);
    const m = fmtDate(week[0].date, { month: 'short' });
    if (m !== month && w - lastLabel > 2 && w < weeks.length - 2) { k.text(m, x0 + w * step, y0 - 12, { size: 13, fill: k.c.muted }); lastLabel = w; }
    month = m;
  });

  // pale light running across the year, once every square is lit
  const name = 'pulse';
  const from = 'transform:translateX(-160px)', to = `transform:translateX(${weeks.length * step}px)`;
  k.anim(name, `0%,${k.at(5.8)}%{${from};opacity:1}${k.at(8.3)}%{${to};opacity:1}${k.at(8.31)}%,100%{${to};opacity:0}`);
  const light = k.dark ? k.c.core : '#FFFFFF';
  k.defs.push(`<linearGradient id="pl"><stop offset="0" stop-color="${light}" stop-opacity="0"/><stop offset=".5" stop-color="${light}" stop-opacity=".85"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></linearGradient>`);
  k.defs.push(`<clipPath id="sq">${squares.join('')}</clipPath>`);
  k.front.push(`<g clip-path="url(#sq)"><rect class="${name}" x="${x0}" y="${y0}" width="140" height="${7 * step}" fill="url(#pl)" opacity="0"/></g>`);

  const { best, current } = streaks(days);
  if (best.len) {
    const week = (i) => weeks.findIndex((w) => w.includes(days[i]));
    const a = x0 + week(best.from) * step, b = x0 + week(best.to) * step + cell;
    k.tube(line(a, y0 + 7 * step + 12, b, y0 + 7 * step + 12), 6.0, 6.8, { width: 4 });
    k.text('longest streak', Math.max(96, (a + b) / 2), y0 + 7 * step + 38, { size: 13, anchor: 'middle', fill: k.c.muted, cls: k.fade(6.5) });
  }
  const span = (s) => (s.len ? `${fmtDate(days[s.from].date, { day: 'numeric', month: 'short' })} – ${fmtDate(days[s.to].date, { day: 'numeric', month: 'short' })}` : 'none right now');
  const rows = [
    ['Total contributions', data.totalContributions, days.length ? `${fmtDate(days[0].date)} – ${fmtDate(days.at(-1).date)}` : ''],
    ['Current streak (days)', current.len, span(current)],
    ['Longest streak (days)', best.len, span(best)],
  ];
  rows.forEach(([label, value, dates], i) => {
    const y = 108 + i * 90;
    k.neonText(compact(value), 1010, y + 28, 48, 1 + i * 1.2, 2 + i * 1.2, { width: 2.4, track: 2, anchor: 'end', fill: false });
    k.text(label, 1030, y + 6, { size: 15, cls: k.fade(1.6 + i * 1.2) });
    k.text(dates, 1030, y + 28, { size: 12, fill: k.c.muted, cls: k.fade(1.8 + i * 1.2) });
  });
}

/* 7. Projects */
function projectsHeading(k) {
  heading(k, 'Projects', 40, 62);
}
function project(p) {
  return (k) => {
    k.tube(roundRect(14, 14, 602, 202, 14), 0.2, 2.2, { width: 2.5, core: false });
    icon(k, 'line:repo', 36, 38, 34, 0.6, 1.8, 2.2);
    const size = Math.min(30, (500 / headWidth(p.name, 100)) * 100);
    k.text(p.name, 86, 66, { kind: 'head', size: +size.toFixed(1), cls: k.fade(1.2) });
    const lines = wrap(p.description, 50);
    if (lines.length > 2) lines.splice(1, lines.length - 1, `${lines[1].slice(0, 48)}…`);
    lines.forEach((l, i) => k.type(l, 36, 118 + i * 30, 1.6 + i * 0.8, 2.4 + i * 0.8, { size: 18, fill: k.c.muted }));
    const language = data.repoList?.find((r) => p.url.toLowerCase().replace(/\.git$/, '') === r.url.toLowerCase())?.language || p.language;
    if (language) {
      k.tube(circle(43, 184, 6), 3.0, 3.4, { width: 3, fill: k.c.tube });
      k.text(language, 60, 190, { size: 16, cls: k.fade(3.2) });
    }
  };
}

/* 8. Links */
function link(l) {
  return (k) => {
    k.tube('M50 10H250A40 40 0 0 1 250 90H50A40 40 0 0 1 50 10Z', 0.2, 2, { width: 3 });
    const x = 150 - (44 + headWidth(l.label, 28)) / 2;
    icon(k, l.icon, x, 34, 32, 0.8, 2.4, 2.2);
    k.text(l.label, x + 46, 60, { kind: 'head', size: 28, cls: k.fade(1.8, 2.4) });
  };
}

/* 9. Footer */
function footer(k) {
  const str = config.footer.toUpperCase();
  const size = Math.min(84, (1180 / headWidth(str, 100, 4)) * 100);
  k.neonText(str, 640, 118, Math.floor(size), 0.3, 4.3, { width: 2.8, track: 4, anchor: 'middle' });
  k.text(`Lit up ${fmtDate(data.fetchedAt)}. It refreshes every day.`, 640, 176, { size: 19, anchor: 'middle', fill: k.c.muted, cls: k.fade(4.4, 5) });
  if (sample) k.sample();
}

const links = config.links.filter((l) => l.url);
const projectLabel = (p) => `${p.name}: ${p.description}`;
const list = [
  ['header', 1280, 440, 7.2, 0.917, header, `${[].concat(config.name).join(' ')}, ${config.role}, ${config.location}, @${config.username}`],
  ['about', 1280, aboutHeight, 6.7, 0.918, aboutCard, `About: ${config.about.map((e) => `${e.date}. ${e.text}`).join(' ')}`],
  ['stack', 1280, stackHeight, 13, 0.86, stack, `Stack: ${config.stack.map((s) => s.name).join(', ')}`],
  ['stats', 630, 340, 11, 0.84, stats, `${sample ? 'Sample data. ' : ''}${data.commits} commits, ${data.pullRequests} pull requests, ${data.issues} issues, ${data.stars} stars, ${data.repos} repositories, ${data.followers} followers`],
  ['languages', 630, 340, 12, 0.85, languages, `${sample ? 'Sample data. ' : ''}Languages: ${Object.keys(data.languages).join(', ')}`],
  ['contributions', 1280, 364, 13, 0.78, contributions, `${sample ? 'Sample data. ' : ''}${data.totalContributions} contributions in the past year`],
  ['projects', 1280, 100, 10, 0.9, projectsHeading, 'Projects'],
  ...config.projects.map((p) => [`project-${p.id}`, 630, 230, 10, 0.9, project(p), projectLabel(p)]),
  ...links.map((l) => [`link-${l.id}`, 300, 100, 10, 0.9, link(l), l.label]),
  ['footer', 1280, 210, 10, 0.88, footer, config.footer],
];

const labels = {};
for (const [name, w, h, loop, off, draw, label] of list) {
  labels[name] = label;
  for (const theme of ['dark', 'light']) {
    const k = card(theme, w, h, loop, off);
    draw(k);
    await writeFile(new URL(`${name}-${theme}.svg`, cardsDir), await k.svg(label));
  }
}

const picture = (name, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(labels[name])}"></picture>`;
const linked = (url, name, width) => `<a href="${esc(url)}">${picture(name, width)}</a>`;
const rows = [];
for (let i = 0; i < config.projects.length; i += 2) {
  rows.push(`<p align="center">\n${config.projects.slice(i, i + 2).map((p) => linked(p.url, `project-${p.id}`, '49%')).join('\n')}\n</p>`);
}
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->
<p align="center">${picture('header', '100%')}</p>
<p align="center">${picture('about', '100%')}</p>
<p align="center">${picture('stack', '100%')}</p>
<p align="center">
${picture('stats', '49%')}
${picture('languages', '49%')}
</p>
<p align="center">${picture('contributions', '100%')}</p>
<p align="center">${picture('projects', '100%')}</p>
${rows.join('\n')}
<p align="center">
${links.map((l) => linked(l.url, `link-${l.id}`, '23%')).join('\n')}
</p>
<p align="center">${picture('footer', '100%')}</p>
`;
await writeFile(new URL('../README.md', dir), readme);
console.log(`Drew ${list.length} cards x 2 themes${sample ? ' with sample data' : ''}${face ? `, ${face.length} face lines` : ', no portrait yet'}.`);
