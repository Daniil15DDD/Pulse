'use strict';
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style') n.style.cssText = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return n;
};
const svg = (tag, props = {}, ...kids) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
const clock = (t, sec) => new Date(t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', second: sec ? '2-digit' : undefined});
const shortDay = t => new Date(t).toLocaleDateString([], {day: 'numeric', month: 'short'});
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Spring over one or more numbers. Starts from the values it is given, keeps their speed, and can be stopped at any frame. */
function spring({from, to, velocity = from.map(() => 0), response = .4, damping = 1, rest = .5, step, done}) {
  const w = 2 * Math.PI / response, x = [...from], v = [...velocity]; let id, last, over = false;
  const end = () => { over = true; step(to); done?.(); };
  const tick = now => {
    if (over) return;
    let dt = Math.min(.05, (now - (last ?? now - 16)) / 1e3); last = now;
    for (; dt > 0; dt -= 1 / 240) { const h = Math.min(dt, 1 / 240); x.forEach((_, i) => { v[i] += (-w * w * (x[i] - to[i]) - 2 * damping * w * v[i]) * h; x[i] += v[i] * h; }); }
    if (x.every((q, i) => Math.abs(q - to[i]) < rest && Math.abs(v[i]) < rest * 12)) return end();
    step(x); id = requestAnimationFrame(tick);
  };
  if (calm()) end(); else id = requestAnimationFrame(tick);
  return {stop() { over = true; cancelAnimationFrame(id); return {x, v}; }};
}
const project = v => v / 1e3 * .998 / .002; // where a flick at v px/s comes to rest
const rubber = (over, size) => over * size * .55 / (size + .55 * Math.abs(over));
/* Speed of the pointer over the last 100 ms */
const tracker = () => { let h = []; return {add(x) { const t = performance.now(); h.push([t, x]); h = h.filter(p => t - p[0] < 100); }, speed() { const a = h[0], b = h[h.length - 1]; return h.length < 2 || performance.now() - b[0] > 60 || b[0] - a[0] < 5 ? 0 : (b[1] - a[1]) / (b[0] - a[0]) * 1e3; }}; };
const tip = {
  show(x, y, title, ...lines) {
    const t = document.getElementById('tip');
    t.replaceChildren(el('b', {}, title), ...lines.filter(Boolean).map(l => el('div', {}, l)));
    t.hidden = false;
    const r = t.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 16)), top = y - r.height - 14 < 8 ? y + 22 : y - r.height - 14;
    t.style.transform = `translate(${left}px, ${top}px)`;
  },
  hide() { document.getElementById('tip').hidden = true; },
};
addEventListener('scroll', () => tip.hide(), {passive: true});

function niceTicks(lo, hi, n = 4) {
  const raw = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * p).find(s => s >= raw * .999);
  const out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(6));
  return out;
}
const FONT = n => `${n}px ${getComputedStyle(document.body).fontFamily}`;
const MIN = 60e3, HOUR = 3600e3, DAY = 864e5;
function timeTicks(a, b, max) {
  const steps = [MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR];
  const step = steps.find(s => (b - a) / s <= max);
  const out = [];
  if (step) {
    // Count from local midnight so labels land on round local times.
    const m = new Date(a); m.setHours(0, 0, 0, 0);
    for (let t = +m + Math.ceil((a - m) / step) * step; t <= b; t += step) out.push(t);
    return out;
  }
  const days = Math.ceil((b - a) / DAY / max), d = new Date(a);
  d.setHours(0, 0, 0, 0); if (+d < a) d.setDate(d.getDate() + 1);
  for (; +d <= b; d.setDate(d.getDate() + days)) out.push(+d);
  return out;
}
const tickLabel = (t, span) => span > 2.5 * DAY || !new Date(t).getHours() && !new Date(t).getMinutes() && span > 26 * HOUR ? shortDay(t) : clock(t).replace(':00', '');
// Leave out a label that would touch the one before it.
const spaced = (ticks, X, room) => { let last = -1e9; return ticks.filter(t => X(t) - last >= room ? (last = X(t), true) : false); };

/* Small line or bar chart. points: [{x: ms, y: number|null}] */
function plot(points, o) {
  const box = el('div', {class: 'plot'});
  const good = points.filter(p => p.y != null);
  if (good.length < (o.min || 1)) return el('p', {class: 'empty'}, o.empty || 'No data for this period.');
  let first = true;
  const draw = () => {
    const W = box.clientWidth, H = o.height || 170, L = o.bare ? 4 : 42, R = o.bare ? 4 : 10, T = o.bare ? 6 : 12, B = o.bare ? 6 : 24;
    if (!W) return;
    const xs = o.domain || [good[0].x, good[good.length - 1].x];
    const band = o.band;
    const gapX = points.length > 1 ? median(points.slice(1).map((p, i) => p.x - points[i].x)) : 0, pad = o.bars ? gapX / 2 || DAY / 2 : 0;
    const x0 = xs[0] - pad, x1 = xs[1] + pad || x0 + 1;
    let lo = o.bars ? 0 : Math.min(...good.map(p => p.y)), hi = Math.max(...good.map(p => p.y));
    if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (band) { if (band[0] != null) { if (o.bars || band[0] > hi) hi = Math.max(hi, band[0] * 1.04); lo = Math.min(lo, band[0]); } if (band[1] != null && band[0] == null) { hi = Math.max(hi, band[1]); if (!o.bars) lo = Math.min(lo, band[1]); } }
    if (!o.bars) { const m = Math.max((hi - lo) * .12, o.pad || .5); lo -= m; hi += m; } if (o.base != null) lo = o.base;
    const U = o.unit || 1, ticks = o.bare ? [] : niceTicks(lo / U, (hi || 1) / U, H > 200 ? 5 : 3).map(v => v * U); hi = Math.max(hi, ticks.length ? ticks[ticks.length - 1] : hi) || 1;
    const X = t => L + (t - x0) / (x1 - x0) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const s = svg('svg', {height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.label});
    if (band) { const top = Y(Math.min(hi, band[1] ?? hi)), low = Y(Math.max(lo, band[0] ?? lo)); s.append(svg('rect', {x: L, width: W - L - R, y: top, height: Math.max(2, low - top), fill: 'var(--good)', opacity: .13})); for (const e of [band[0], band[1]]) if (e != null && e <= hi && e >= lo) s.append(svg('line', {x1: L, x2: W - R, y1: Y(e), y2: Y(e), stroke: 'var(--good)', opacity: .6, 'stroke-dasharray': '3 4'})); }
    for (const v of ticks) {
      s.append(svg('line', {x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: 'var(--line)', 'stroke-width': v === 0 && o.zero ? 2 : 1}));
      const t = svg('text', {x: L - 8, y: Y(v) + 4, 'text-anchor': 'end'}); t.textContent = o.tick ? o.tick(v) : v; s.append(t);
    }
    if (!o.bare) for (const t of spaced(timeTicks(x0 + pad, x1, Math.floor((W - L) / 64)), X, 58)) {
      if (X(t) > W - 14) continue;
      const n = svg('text', {x: X(t), y: H - 5, 'text-anchor': X(t) < L + 24 ? 'start' : 'middle'}); n.textContent = tickLabel(t, x1 - x0); s.append(n);
    }
    if (o.bars) {
      const slot = (W - L - R) * (gapX || DAY) / (x1 - x0), w = Math.min(24, Math.max(1.2, slot - (slot > 5 ? 2 : .6)));
      for (const p of good) if (p.y > 0 && p.x >= x0 && p.x <= x1) { // never draw outside the chart
        const h = Math.max(1, Y(0) - Y(p.y)), r = Math.min(4, w / 2, h), x = X(p.x) - w / 2, y = Y(p.y);
        s.append(svg('path', {d: `M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`, fill: p.color || o.color, class: first ? 'grow' : '', style: `transform-origin:0 ${Y(0)}px;animation-delay:${Math.round((X(p.x) - L) / (W - L) * 320)}ms`}));
      }
    } else {
      const line = (pts, color, width, op) => {
        let d = '', prev = null;
        for (const p of pts) { if (p.y == null) { if (!o.join) prev = null; continue; } d += (prev && !(o.gap && p.x - prev.x > o.gap) ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1); prev = p; }
        if (op === 1 && !o.zero) { // soft fill below the line, one piece per unbroken stretch
          const id = 'f' + Math.random().toString(36).slice(2), grad = svg('linearGradient', {id, x1: 0, x2: 0, y1: 0, y2: 1}, svg('stop', {offset: 0, 'stop-color': color, 'stop-opacity': .28}), svg('stop', {offset: 1, 'stop-color': color, 'stop-opacity': 0}));
          const area = d.split('M').filter(Boolean).map(q => { const n = q.match(/-?[\d.]+/g); return `M${q}L${n[n.length - 2]} ${H - B}L${n[0]} ${H - B}Z`; }).join('');
          s.append(grad, svg('path', {d: area, fill: `url(#${id})`, class: first ? 'appear' : ''}));
        }
        s.append(svg('path', {d, class: first ? 'trace' : '', ...(first ? {pathLength: 1} : {}), fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: op}));
      };
      line(points, o.color, o.smooth ? 1.3 : 2, o.smooth ? .45 : 1);
      if (o.smooth) line(o.smooth, o.color, 2.5, 1);
      if (good.length < 40 && !o.smooth) for (const p of good) s.append(svg('circle', {cx: X(p.x), cy: Y(p.y), r: 3, fill: o.color}));
    }
    const cross = svg('line', {y1: T, y2: H - B, stroke: 'var(--soft)', visibility: 'hidden'});
    const dot = svg('circle', {r: 5, fill: o.color, stroke: 'var(--panel)', 'stroke-width': 2, visibility: 'hidden'});
    const pick = (i, cx, cy) => {
      const p = good[i]; cross.setAttribute('x1', X(p.x)); cross.setAttribute('x2', X(p.x));
      dot.setAttribute('cx', X(p.x)); dot.setAttribute('cy', Y(p.y));
      cross.setAttribute('visibility', o.bars ? 'hidden' : 'visible'); dot.setAttribute('visibility', o.bars ? 'hidden' : 'visible');
      const r = s.getBoundingClientRect();
      tip.show(cx ?? r.left + X(p.x), cy ?? r.top + Y(p.y), o.fmt(p.y), p.note, (o.when || (t => shortDay(t)))(p.x));
    };
    const off = () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hide(); };
    let at = good.length - 1;
    s.setAttribute('tabindex', 0);
    s.addEventListener('pointermove', e => {
      const t = x0 + (e.clientX - s.getBoundingClientRect().left - L) / (W - L - R) * (x1 - x0);
      at = nearest(good, t, p => p.x); pick(at, e.clientX, e.clientY);
    });
    s.addEventListener('pointerleave', off); s.addEventListener('blur', off);
    s.addEventListener('keydown', e => {
      const d = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!d) return;
      e.preventDefault(); at = Math.max(0, Math.min(good.length - 1, at + d)); pick(at);
    });
    s.append(cross, dot); box.replaceChildren(s); first = false;
  };
  new ResizeObserver(draw).observe(box);
  return box;
}
function nearest(list, t, get) {
  let a = 0, b = list.length - 1;
  while (a < b) { const m = (a + b) >> 1; get(list[m]) < t ? a = m + 1 : b = m; }
  return a > 0 && Math.abs(get(list[a - 1]) - t) <= Math.abs(get(list[a]) - t) ? a - 1 : a;
}

const STAGE = {4: 'Awake', 3: 'REM', 2: 'Light', 1: 'Deep'};
function hypnogram(night) {
  const code = night.sleep_phase_5_min, start = +new Date(night.bedtime_start), end = +new Date(night.bedtime_end);
  if (!code) return el('p', {class: 'empty'}, 'No sleep stages for this night.');
  const box = el('div', {class: 'plot'});
  const draw = () => {
    const W = box.clientWidth, H = 168, L = 42, R = 10, row = 34; if (!W) return;
    const X = t => L + (t - start) / (end - start) * (W - L - R);
    const s = svg('svg', {height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Sleep stages through the night'});
    ['Awake', 'REM', 'Light', 'Deep'].forEach((n, i) => {
      const t = svg('text', {x: 0, y: i * row + 24}); t.textContent = n;
      s.append(t, svg('line', {x1: L, x2: W - R, y1: i * row + 20, y2: i * row + 20, stroke: 'var(--line)'}));
    });
    const runs = [];
    [...code].forEach((c, i) => { const last = runs[runs.length - 1]; last && last.c === c ? last.n++ : runs.push({c, i, n: 1}); });
    // Bars overlap by the width of the joining line, so both edges of every join sit exactly flush with the bars above and below it.
    const top = c => (4 - c) * row + 7, BH = 26, J = 1, at = runs.map(r => Math.round(X(start + r.i * 5 * MIN))); at.push(Math.round(X(end)));
    const defs = svg('defs'), joins = svg('g'), bars = svg('g');
    runs.forEach((r, k) => {
      const x = at[k] - (k ? J : 0), x2 = at[k + 1] + (k < runs.length - 1 ? J : 0), w = Math.max(2, x2 - x), y = top(r.c), q = Math.min(6, w / 2), p = runs[k - 1], n = runs[k + 1];
      // A corner is square where a join leaves it and round everywhere else.
      const [tl, bl] = p ? (p.c > r.c ? [0, q] : [q, 0]) : [q, q], [tr, br] = n ? (n.c > r.c ? [0, q] : [q, 0]) : [q, q];
      const b = svg('path', {d: `M${x + tl} ${y}H${x + w - tr}Q${x + w} ${y} ${x + w} ${y + tr}V${y + BH - br}Q${x + w} ${y + BH} ${x + w - br} ${y + BH}H${x + bl}Q${x} ${y + BH} ${x} ${y + BH - bl}V${y + tl}Q${x} ${y} ${x + tl} ${y}Z`, fill: `var(--s${r.c})`});
      b.addEventListener('pointermove', e => tip.show(e.clientX, e.clientY, STAGE[r.c], `${clock(start + r.i * 5 * MIN)} to ${clock(Math.min(end, start + (r.i + r.n) * 5 * MIN))}`, `${r.n * 5} min`));
      b.addEventListener('pointerleave', tip.hide); bars.append(b);
      if (p) {
        const hi = Math.max(p.c, r.c), lo = Math.min(p.c, r.c), y1 = top(hi) + BH, y2 = top(lo), id = `j${hi}${lo}`;
        if (!defs.querySelector('#' + id)) defs.append(svg('linearGradient', {id, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1, y2}, svg('stop', {offset: 0, 'stop-color': `var(--s${hi})`}), svg('stop', {offset: 1, 'stop-color': `var(--s${lo})`})));
        // Small curves on both sides ease the line into the bars. They shrink with very short stages.
        const wl = at[k] - at[k - 1], wr = at[k + 1] - at[k], cl = Math.max(0, Math.min(4, wl / 2 - J)), cr = Math.max(0, Math.min(4, wr / 2 - J)), a = at[k] - J, z = at[k] + J, down = p.c > r.c;
        // The bar before the join lies to its left, the bar after it to its right.
        const [lt, lb, rt, rb] = down ? [cl, 0, 0, cr] : [0, cl, cr, 0];
        joins.append(svg('path', {d: `M${a - lt} ${y1 - .5}H${z + rt}V${y1}Q${z} ${y1} ${z} ${y1 + rt}V${y2 - rb}Q${z} ${y2} ${z + rb} ${y2}V${y2 + .5}H${a - lb}V${y2}Q${a} ${y2} ${a} ${y2 - lb}V${y1 + lt}Q${a} ${y1} ${a - lt} ${y1}Z`, fill: `url(#${id})`}));
      }
    });
    s.append(defs, joins, bars);
    for (const t of spaced(timeTicks(start, end, Math.floor((W - L) / 64)), X, 58)) { const n = svg('text', {x: X(t), y: H - 5, 'text-anchor': X(t) < L + 24 ? 'start' : X(t) > W - 34 ? 'end' : 'middle'}); n.textContent = tickLabel(t, end - start); s.append(n); }
    box.replaceChildren(s);
  };
  new ResizeObserver(draw).observe(box);
  return box;
}

/* Zoomable heart rate timeline. Wheel or pinch zooms, dragging moves through time. */
class HeartChart {
  constructor(o) {
    Object.assign(this, {rows: [], bucket: 0, bands: [], loaded: [0, 0], height: 330, seq: 0}, o);
    this.canvas = el('canvas', {tabindex: 0, role: 'img', 'aria-label': 'Heart rate over time. Arrow keys move, plus and minus zoom.'});
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(this.canvas);
    if (this.interactive !== false) this.listen(); else this.hover();
  }
  /* Limits: you can go back to the first reading and forward to the end of today. */
  clamp(a, b) {
    const [lo, hi] = this.bounds ? this.bounds() : [-Infinity, Infinity], span = Math.max(5 * MIN, Math.min(400 * DAY, Math.max(hi - lo, 0) || 400 * DAY, b - a)), mid = (a + b) / 2;
    [a, b] = [mid - span / 2, mid + span / 2];
    if (b > hi) [a, b] = [hi - span, hi]; if (a < lo) [a, b] = [lo, lo + span];
    return [a, b];
  }
  set(a, b) { [this.a, this.b] = [a, b]; this.draw(); this.onmove?.(a, b); }
  view(a, b, quiet) {
    this.anim?.stop(); this.anim = null; if (!quiet) this.cursor = null;
    this.set(...this.clamp(a, b)); return this.fetch(this.a, this.b);
  }
  /* Move with a spring. Starts from what is on screen, so a new move can take over at any moment. */
  glide(a, b, {velocity = [0, 0], response = .4} = {}) {
    const old = this.anim?.stop(); this.cursor = null; tip.hide(); const to = this.clamp(a, b);
    this.fetch(...to);
    this.anim = spring({from: [this.a, this.b], to, velocity: old && !velocity[0] ? old.v : velocity, response, rest: (to[1] - to[0]) / 150,
      step: ([x, y]) => this.set(x, y > x ? y : x + MIN), done: () => { this.anim = null; this.fetch(this.a, this.b); }});
  }
  async fetch(a, b) {
    const span = b - a, inside = a >= this.loaded[0] && b <= this.loaded[1], n = ++this.seq;
    // Raw readings are only sent for ranges up to 3 days, so long and short views load separately.
    if (inside && (!this.bucket || span > 3 * DAY && (this.loaded[1] - this.loaded[0]) / span < 4)) { this.settle(); return; }
    if (this.rows.length) await new Promise(r => setTimeout(r, 60));
    if (n !== this.seq) return;
    const room = Math.max(0, span > 3 * DAY ? span / 2 : Math.min(span, (2.95 * DAY - span) / 2)), from = a - room, to = b + room;
    try {
      const d = await this.load(from, to);
      if (n !== this.seq) return;
      this.rows = d.rows; this.bucket = d.bucket; this.loaded = [from, to];
      this.draw(); this.settle();
    } catch (e) { this.onerror?.(e); }
  }
  /* The slower work (totals, table) waits until movement has stopped. */
  settle() { clearTimeout(this.rest); const go = () => this.anim || this.drag ? this.rest = setTimeout(go, 80) : this.onview?.(this.a, this.b, true); this.rest = setTimeout(go, 40); }
  between(a, b) { const f = t => { let x = 0, y = this.rows.length; while (x < y) { const m = (x + y) >> 1; this.rows[m][0] * 1e3 < t ? x = m + 1 : y = m; } return x; }; return this.rows.slice(f(a), f(b + 1)); }
  visible() { return this.between(this.a, this.b); }
  X(t) { return this.L + (t - this.a) / (this.b - this.a) * (this.W - this.L - 8); }
  time(x) { return this.a + (x - this.L) / (this.W - this.L - 8) * (this.b - this.a); }
  draw() {
    const c = this.canvas, W = c.clientWidth, H = this.height; if (!W || !this.a) return;
    const k = devicePixelRatio || 1; c.style.height = H + 'px';
    if (c.width !== Math.round(W * k) || c.height !== Math.round(H * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
    this.W = W; this.L = 40; const g = c.getContext('2d'), L = this.L, T = 14, strip = this.bands.length ? 26 : 0, B = 26 + strip;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.font = FONT(12);
    const soft = css('--soft'), line = css('--line'), heart = css('--heart'), panel = css('--panel');
    const vis = this.visible(), low = r => this.bucket ? r[2] : r[1], high = r => this.bucket ? r[3] : r[1];
    let lo = Infinity, hi = -Infinity; for (const r of vis) { lo = Math.min(lo, low(r)); hi = Math.max(hi, high(r)); }
    if (lo === Infinity) { lo = 50; hi = 100; }
    lo = Math.floor((lo - 5) / 10) * 10; hi = Math.ceil((hi + 5) / 10) * 10;
    const Y = v => T + (hi - v) / (hi - lo) * (H - T - B); this.Y = Y;
    g.textBaseline = 'middle'; g.textAlign = 'right';
    for (const v of niceTicks(lo, hi, 5)) { g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - 8, Y(v)); g.stroke(); g.fillStyle = soft; g.fillText(v, L - 8, Y(v)); }
    g.save(); g.beginPath(); g.rect(L, 0, W - L - 8, H); g.clip();
    for (const b of this.bands) {
      const x = this.X(b.a), w = this.X(b.b) - x; if (x > W || x + w < L) continue;
      g.globalAlpha = .1; g.fillStyle = css(b.color); g.fillRect(x, T, w, H - T - B); g.globalAlpha = 1;
      g.beginPath(); g.roundRect(x, H - B + 6, Math.max(3, w), 16, 4); g.fill();
      const at = Math.max(L, x) + 7, room = Math.min(W - 8, x + w) - at - 5;
      if (g.measureText(b.name).width < room) { g.fillStyle = panel; g.textAlign = 'left'; g.fillText(b.name, at, H - B + 14.5); }
    }
    const near = this.between(this.a - (this.b - this.a) * .1, this.b + (this.b - this.a) * .1);
    const gap = this.bucket ? this.bucket * 3 : 21 * 60; // a longer pause means the ring took no reading
    g.lineJoin = 'round';
    if (this.bucket) {
      g.fillStyle = heart; g.globalAlpha = .2; const w = Math.max(1.5, this.bucket * 1e3 / (this.b - this.a) * (W - L));
      for (const r of near) g.fillRect(this.X(r[0] * 1e3) - w / 2, Y(r[3]), w, Math.max(1, Y(r[2]) - Y(r[3]))); g.globalAlpha = 1;
    }
    g.strokeStyle = heart; g.lineWidth = 1.8; g.beginPath(); let p = 0;
    for (const r of near) { r[0] - p > gap ? g.moveTo(this.X(r[0] * 1e3), Y(r[1])) : g.lineTo(this.X(r[0] * 1e3), Y(r[1])); p = r[0]; } g.stroke();
    if (!this.bucket) {
      const size = vis.length && (W - L) / vis.length > 9 ? 3.2 : 1.2; g.fillStyle = heart;
      near.forEach((r, i) => { if (size > 2 || r[0] - (near[i - 1]?.[0] || 0) > gap) { g.beginPath(); g.arc(this.X(r[0] * 1e3), Y(r[1]), Math.max(size, 2), 0, 7); g.fill(); } });
    }
    if (this.cursor) {
      const x = this.X(this.cursor[0] * 1e3), y = Y(this.cursor[1]);
      g.strokeStyle = soft; g.lineWidth = 1; g.beginPath(); g.moveTo(x, T); g.lineTo(x, H - B); g.stroke();
      g.fillStyle = heart; g.strokeStyle = panel; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.stroke();
    }
    g.restore(); g.fillStyle = soft;
    for (const t of spaced(timeTicks(this.a, this.b, Math.floor((W - L) / 70)), t => this.X(t), 62)) { const x = this.X(t); g.textAlign = x < L + 26 ? 'left' : x > W - 36 ? 'right' : 'center'; g.fillText(tickLabel(t, this.b - this.a), Math.min(x, W - 4), H - 10); }
    if (!vis.length && this.loaded[1]) { g.textAlign = 'center'; g.font = FONT(15); g.fillText('No readings in this time range', (W + L) / 2, (H - B) / 2); }
  }
  point(t, show) {
    const v = this.visible(); if (!v.length) return null;
    this.cursor = v[nearest(v, t / 1e3, r => r[0])]; this.draw();
    if (show) { const r = this.canvas.getBoundingClientRect(); this.tell(r.left + this.X(this.cursor[0] * 1e3), r.top + this.Y(this.cursor[1])); }
    return this.cursor;
  }
  tell(x, y) {
    const r = this.cursor, long = this.b - this.a > 20 * HOUR;
    if (this.bucket) tip.show(x, y, `${Math.round(r[1])} bpm average`, `${r[2]} to ${r[3]} bpm`, `${shortDay(r[0] * 1e3)}, around ${clock(r[0] * 1e3)}`);
    else tip.show(x, y, `${r[1]} bpm`, (long ? shortDay(r[0] * 1e3) + ', ' : '') + clock(r[0] * 1e3, true), SOURCE[r[2]] || r[2]);
  }
  hover() {
    const c = this.canvas;
    c.addEventListener('pointermove', e => { if (this.drag) return; if (this.point(this.time(e.clientX - c.getBoundingClientRect().left))) this.tell(e.clientX, e.clientY); });
    c.addEventListener('pointerleave', () => { if (!this.drag) { this.cursor = null; tip.hide(); this.draw(); } });
    c.addEventListener('blur', () => tip.hide());
  }
  zoom(f, at = (this.a + this.b) / 2, smooth = true) {
    const base = [this.a, this.b], s = Math.max(5 * MIN, (base[1] - base[0]) * f), r = (at - base[0]) / (base[1] - base[0]);
    smooth ? this.glide(at - s * r, at + s * (1 - r)) : this.view(at - s * r, at + s * (1 - r));
  }
  listen() {
    const c = this.canvas, live = new Map(), x = e => e.clientX - c.getBoundingClientRect().left; let last = 0; this.hover();
    const grab = () => { this.drag = {a: this.a, b: this.b, at: [...live.values()], moved: this.drag?.moved || live.size > 1, track: tracker()}; };
    c.addEventListener('wheel', e => { e.preventDefault(); tip.hide(); const k = e.deltaMode ? 30 : 1; Math.abs(e.deltaX) > Math.abs(e.deltaY) ? this.view(this.a + e.deltaX * k / this.W * (this.b - this.a), this.b + e.deltaX * k / this.W * (this.b - this.a)) : this.zoom(Math.exp(Math.max(-80, Math.min(80, e.deltaY * k)) * .004), this.time(x(e)), false); }, {passive: false});
    c.addEventListener('pointerdown', e => { if (e.button) return; this.anim?.stop(); this.anim = null; c.setPointerCapture(e.pointerId); live.set(e.pointerId, x(e)); grab(); });
    c.addEventListener('pointermove', e => {
      if (!live.has(e.pointerId)) return; live.set(e.pointerId, x(e)); const now = [...live.values()], d = this.drag, w = this.W - this.L - 8, per = (d.b - d.a) / w;
      if (now.length === 1) {
        if (!d.moved) { if (Math.abs(now[0] - d.at[0]) < 6) return; d.moved = true; d.at = now; this.cursor = null; tip.hide(); c.style.cursor = 'grabbing'; }
        const m = now[0] - d.at[0]; d.track.add(now[0]); let a = d.a - m * per; const [ok] = this.clamp(a, a + d.b - d.a), over = (a - ok) / per;
        a = ok + (over ? rubber(over, w) * per : 0); this.set(a, a + d.b - d.a);
      } else { const s0 = Math.max(20, Math.abs(d.at[1] - d.at[0])), s1 = Math.max(20, Math.abs(now[1] - now[0])), t0 = d.a + ((d.at[0] + d.at[1]) / 2 - this.L) * per, np = Math.max(5 * MIN / w, per * s0 / s1), a = t0 - ((now[0] + now[1]) / 2 - this.L) * np; tip.hide(); this.cursor = null; this.set(...this.clamp(a, a + np * w)); }
    });
    const up = e => {
      if (!live.delete(e.pointerId)) return; const d = this.drag; if (live.size) { this.drag = null; return grab(); } this.drag = null; c.style.cursor = '';
      if (d.moved) { // carry the speed of the flick on, and land where it would come to rest
        const v = d.track.speed(), per = (this.b - this.a) / (this.W - this.L - 8), go = -project(v) * per, [a, b] = this.clamp(this.a + go, this.b + go), free = Math.abs(a - this.a - go) < 1;
        return Math.abs(v) > 40 || a !== this.a ? this.glide(a, b, {velocity: [-v * per, -v * per], response: free && Math.abs(v) > 40 ? 1.5 : .4}) : this.fetch(this.a, this.b);
      }
      if (e.type !== 'pointerup') return; const t = this.time(x(e)), now = performance.now();
      if (now - last < 320) { last = 0; return this.zoom(.4, t); } last = now;
      if (this.point(t)) this.tell(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('keydown', e => {
      const k = {ArrowLeft: () => this.shift(-.25), ArrowRight: () => this.shift(.25), '+': () => this.zoom(.6), '=': () => this.zoom(.6), '-': () => this.zoom(1.7)}[e.key];
      if (k) { e.preventDefault(); k(); }
    });
  }
  shift(f) { const d = (this.b - this.a) * f; this.glide(this.a + d, this.b + d); }
}
const SOURCE = {awake: 'Awake', rest: 'Resting', sleep: 'Asleep', workout: 'Workout', live: 'Live check', session: 'Session'};

/* Buttons in a row with a marker that slides to the chosen one */
function segmented(label, options, choose) {
  const mark = el('span', {class: 'mark', 'aria-hidden': 'true'}), box = el('div', {class: 'seg', role: 'group', 'aria-label': label}, mark, options.map(([name, value]) => el('button', {type: 'button', 'data-v': value, onclick: () => choose(value)}, name)));
  let now = null;
  const place = () => { const b = [...box.children].find(x => x.dataset?.v === String(now)); mark.style.opacity = b ? 1 : 0; if (b) { mark.style.width = b.offsetWidth + 'px'; mark.style.height = b.offsetHeight + 'px'; mark.style.transform = `translate(${b.offsetLeft}px,${b.offsetTop}px)`; } };
  box.set = v => { now = v; for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); place(); };
  new ResizeObserver(place).observe(box);
  return box;
}
