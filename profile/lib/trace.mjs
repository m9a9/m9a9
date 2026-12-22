// Turns a portrait photo into smooth SVG lines: marching squares, then simplify and smooth.
import sharp from 'sharp';

const WIDTH = 360;

// Marching squares over a scalar field. Returns polylines where the field crosses `level`.
function contours(field, w, h, level) {
  const pts = new Map(); // edge id -> [x, y]
  const next = new Map(); // edge id -> neighbouring edge ids
  const edgePoint = (id, x0, y0, x1, y1) => {
    if (!pts.has(id)) {
      const a = field[y0 * w + x0], b = field[y1 * w + x1];
      const t = (level - a) / (b - a);
      pts.set(id, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
    return id;
  };
  const link = (a, b) => {
    (next.get(a) ?? next.set(a, []).get(a)).push(b);
    (next.get(b) ?? next.set(b, []).get(b)).push(a);
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = field[y * w + x] > level, tr = field[y * w + x + 1] > level;
      const bl = field[(y + 1) * w + x] > level, br = field[(y + 1) * w + x + 1] > level;
      const cut = [];
      if (tl !== tr) cut.push(edgePoint(`h${x},${y}`, x, y, x + 1, y));
      if (tr !== br) cut.push(edgePoint(`v${x + 1},${y}`, x + 1, y, x + 1, y + 1));
      if (bl !== br) cut.push(edgePoint(`h${x},${y + 1}`, x, y + 1, x + 1, y + 1));
      if (tl !== bl) cut.push(edgePoint(`v${x},${y}`, x, y, x, y + 1));
      if (cut.length === 2) link(cut[0], cut[1]);
      if (cut.length === 4) { link(cut[0], cut[1]); link(cut[2], cut[3]); }
    }
  }
  const seen = new Set();
  const lines = [];
  const walk = (start) => {
    const line = [];
    let id = start;
    while (id && !seen.has(id)) {
      seen.add(id);
      line.push(pts.get(id));
      id = next.get(id).find((n) => !seen.has(n));
    }
    if (line.length > 2 && next.get(start).length === 2) line.push(line[0]); // closed loop
    return line;
  };
  for (const [id, n] of next) if (n.length === 1 && !seen.has(id)) lines.push(walk(id));
  for (const id of next.keys()) if (!seen.has(id)) lines.push(walk(id));
  return lines;
}

// Ramer-Douglas-Peucker
function simplify(p, eps) {
  if (p.length < 3) return p;
  const [ax, ay] = p[0], [bx, by] = p[p.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  let max = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i];
    const d = len < 1e-6 ? Math.hypot(x - ax, y - ay) : Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
    if (d > max) { max = d; at = i; }
  }
  if (max <= eps) return [p[0], p[p.length - 1]];
  return [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

const length = (p) => p.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

// Catmull-Rom through the points, written as cubic curves.
function smooth(p, map) {
  const f = (q) => map(q).map((v) => +v.toFixed(1)).join(' ');
  const closed = p.length > 3 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 0.01;
  const n = p.length;
  const at = (i) => (closed ? p[(i + n - 1) % (n - 1)] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(p[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2);
    d += `C${f([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6])} ${f([c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6])} ${f(c)}`;
  }
  return d;
}

// Split a line wherever `keep` says a point should not be drawn.
function split(line, keep) {
  const out = [[]];
  for (const q of line) {
    if (keep(q)) out.at(-1).push(q);
    else if (out.at(-1).length) out.push([]);
  }
  return out.filter((l) => l.length > 1);
}

export async function tracePortrait(file, box) {
  const { data, info } = await sharp(file).rotate().resize({ width: WIDTH }).toColourspace('srgb').ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const rgb = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];

  // 1. Cut-out: use transparency if the photo has it, otherwise flood-fill the pale background.
  const mask = new Uint8Array(n).fill(1);
  let clear = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) clear++;
  if (clear > n * 0.01) {
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  } else {
    const pale = (i) => { const c = rgb(i); return Math.min(...c) > 190 && Math.max(...c) - Math.min(...c) < 30; };
    const stack = [];
    for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
    while (stack.length) {
      const i = stack.pop();
      if (!mask[i] || !pale(i)) continue;
      mask[i] = 0;
      const x = i % w;
      if (x > 0) stack.push(i - 1);
      if (x < w - 1) stack.push(i + 1);
      if (i >= w) stack.push(i - w);
      if (i < n - w) stack.push(i + w);
    }
  }

  // Pixels at least `r` away from the background, so features don't repeat the outline.
  const inside = ([x, y], r = 5) => {
    for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const px = Math.min(w - 1, Math.max(0, Math.round(x + dx))), py = Math.min(h - 1, Math.max(0, Math.round(y + dy)));
      if (!mask[py * w + px]) return false;
    }
    return true;
  };

  // Outline (padded with empty pixels, then cut where it runs along the photo's edge).
  const pw = w + 2, ph = h + 2;
  const padded = new Float32Array(pw * ph);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) padded[(y + 1) * pw + x + 1] = mask[y * w + x];
  const outline = contours(padded, pw, ph, 0.5)
    .map((l) => l.map(([x, y]) => [x - 1, y - 1]))
    .flatMap((l) => split(l, ([x, y]) => x > 0.5 && y > 0.5 && x < w - 1.5 && y < h - 1.5));

  // 2. Features: brightness crossing 36%.
  const grey = await sharp(data, { raw: info }).flatten({ background: '#fff' }).greyscale().blur(1.1)
    .raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = grey.data[i * grey.info.channels] / 255;
  const features = contours(lum, w, h, 0.36).flatMap((l) => split(l, (q) => inside(q)));

  // 3. Lips: red minus green crossing 30%.
  const redness = new Float32Array(n);
  for (let i = 0; i < n; i++) redness[i] = (data[i * 4] - data[i * 4 + 1]) / 255;
  const lips = contours(redness, w, h, 0.3).flatMap((l) => split(l, (q) => inside(q)));

  const scale = Math.min(box.w / w, box.h / h);
  const ox = box.x + (box.w - w * scale) / 2, oy = box.y + box.h - h * scale;
  const map = ([x, y]) => [ox + x * scale, oy + y * scale];

  return [
    ...outline.filter((l) => length(l) > 30).map((l) => ({ l, outline: true })),
    ...features.filter((l) => length(l) > 22).map((l) => ({ l })),
    ...lips.filter((l) => length(l) > 14).map((l) => ({ l })),
  ]
    .map(({ l, outline }) => ({
      top: Math.min(...l.map((q) => q[1])),
      len: length(l),
      outline: !!outline,
      d: smooth(simplify(l, 0.9), map),
    }))
    .sort((a, b) => a.top - b.top);
}
