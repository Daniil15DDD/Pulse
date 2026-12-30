'use strict';
/* Home: a page of widgets you can move, remove and add. */
const TINT = {heart: '--heart', sleep: '--sleep', ready: '--ready', active: '--active', air: '--s3'};
const ease = t => 1 - (1 - t) ** 3;
/* Run once over ms, from 0 to 1. Skips straight to the end when motion is reduced. */
function sweep(ms, step, delay = 0) {
  if (calm()) return step(1);
  let start; const tick = now => { start ??= now + delay; const t = Math.max(0, Math.min(1, (now - start) / ms)); step(ease(t)); if (t < 1) requestAnimationFrame(tick); };
  step(0); requestAnimationFrame(tick);
}
const count = (v, fmt = num, ms = 900) => { const s = el('span', {'data-to': fmt(v)}); sweep(ms, t => { s.textContent = t === 1 ? fmt(v) : fmt(v * t); }); return s; };
const mix = (c, p) => `color-mix(in srgb, ${c} ${Math.round(p)}%, transparent)`;

/* The dial: the last 24 hours around a clock face, midnight at the top, newest reading at the marker. */
function dial(rows, d) {
  const now = Date.now(), from = now - DAY, pts = rows.map(r => [r[0] * 1e3, r[1], r[2]]).filter(p => p[0] >= from);
  if (!pts.length) return el('p', {class: 'empty'}, 'No heart rate in the last 24 hours. Open the Oura app on your phone so the ring can upload.');
  const c = el('canvas', {class: 'dialc', tabindex: 0, role: 'slider', 'aria-label': 'Heart rate over the last 24 hours. Use the arrow keys to move through time.', 'aria-valuemin': 0, 'aria-valuemax': pts.length - 1}), big = el('strong'), when = el('span'), heart = icon('body', 'beat'), box = el('div', {class: 'dial'}, c, el('div', {class: 'core'}, heart, big, el('small', {}, 'bpm'), when));
  const last = pts[pts.length - 1]; livePic.bpm = last[1]; heart.style.animationDuration = Math.max(.5, 60 / last[1]) + 's'; const still = document.createElement('canvas'); let grown = 0, pick = null, S = 0, k = 1, seen = null;
  const bpm = pts.map(p => p[1]), lo = Math.min(...bpm) - 4, hi = Math.max(...bpm, lo + 50) + 4;
  const ang = t => { const x = new Date(t); return ((x.getHours() + x.getMinutes() / 60 + x.getSeconds() / 3600) / 24) * 2 * Math.PI - Math.PI / 2; };
  const rad = v => S * (.29 + .115 * (v - lo) / (hi - lo));
  const at = (t, r) => [S / 2 + Math.cos(ang(t)) * r, S / 2 + Math.sin(ang(t)) * r];
  const nights = d.nights.filter(n => +new Date(n.bedtime_end) > from), jobs = d.work.filter(w => +new Date(w.end_datetime) > from);
  // Colour runs from calm violet through red to amber as the heart works harder.
  const stops = () => ['--sleep', '--heart', '--s4'].map(css), blend = (v, [a, b, e]) => { const x = Math.max(0, Math.min(1, (v - 50) / 90)); return x < .45 ? `color-mix(in oklab, ${a}, ${b} ${x / .45 * 100}%)` : `color-mix(in oklab, ${b}, ${e} ${(x - .45) / .55 * 100}%)`; };
  const paint = upto => {
    const g = still.getContext('2d'), end = from + DAY * upto; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, S, S); g.lineCap = 'butt';
    const ring = (a, b, r, w, col) => { a = Math.max(a, from); b = Math.min(b, end); if (b <= a) return; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(S / 2, S / 2, r, ang(a), ang(a) + (b - a) / DAY * 2 * Math.PI); g.stroke(); };
    g.strokeStyle = css('--sunk'); g.lineWidth = S * .022; g.beginPath(); g.arc(S / 2, S / 2, S * .262, 0, 7); g.stroke();
    for (const n of nights) { const s = +new Date(n.bedtime_start), codes = n.sleep_phase_5_min; if (!codes) ring(s, +new Date(n.bedtime_end), S * .262, S * .022, css('--s2')); else [...codes].forEach((q, i) => ring(s + i * 3e5, s + (i + 1) * 3e5 + 2e4, S * .262, S * .022, css('--s' + q))); }
    for (const w of jobs) ring(+new Date(w.start_datetime), +new Date(w.end_datetime), S * .262, S * .022, css('--active'));
    g.font = FONT(Math.max(11, S * .03)); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let h = 0; h < 24; h++) { const a = h / 24 * 2 * Math.PI - Math.PI / 2, main = h % 6 === 0; g.fillStyle = css(main ? '--soft' : '--line'); if (main) g.fillText(['12 am', '6 am', '12 pm', '6 pm'][h / 6], S / 2 + Math.cos(a) * S * .457, S / 2 + Math.sin(a) * S * .472); else { g.beginPath(); g.arc(S / 2 + Math.cos(a) * S * .457, S / 2 + Math.sin(a) * S * .457, 1.6, 0, 7); g.fill(); } }
    const cols = stops(); g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = Math.max(1.8, S * .0065);
    for (let i = 1; i < pts.length && pts[i][0] <= end; i++) {
      const [t, v] = pts[i], [t0, v0] = pts[i - 1]; if (t - t0 > 21 * MIN) continue;
      g.globalAlpha = .3 + .7 * (t - from) / DAY; g.strokeStyle = blend(v, cols); g.beginPath(); g.moveTo(...at(t0, rad(v0))); g.lineTo(...at(t, rad(v))); g.stroke();
    }
    g.globalAlpha = 1;
  };
  const draw = () => {
    if (!S) return; const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.save(); g.filter = `blur(${S * .014 * k}px)`; g.globalAlpha = .55; g.drawImage(still, 0, 0); g.restore(); g.drawImage(still, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0); const p = pick ?? last; if (grown < 1 && !pick) return;
    const [x, y] = at(p[0], rad(p[1])), [x0, y0] = at(p[0], S * .245), [x1, y1] = at(p[0], S * .415);
    g.strokeStyle = css('--soft'); g.lineWidth = 1; g.globalAlpha = .6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = css('--ink'); g.beginPath(); g.arc(x, y, S * .017, 0, 7); g.fill();
  };
  const tell = () => { const p = pick ?? last; if (seen === p) return; seen = p; big.textContent = p[1]; when.textContent = (pick ? '' : 'Latest, ') + (iso(p[0]) === today() ? '' : 'yesterday ') + clock(p[0]); heart.style.animationDuration = `${60 / p[1]}s`; c.setAttribute('aria-valuenow', pts.indexOf(p)); c.setAttribute('aria-valuetext', `${p[1]} bpm at ${clock(p[0])}`); };
  const choose = e => { const r = c.getBoundingClientRect(), x = e.clientX - r.left - S / 2, y = e.clientY - r.top - S / 2; if (Math.hypot(x, y) < S * .16) return; let h = (Math.atan2(y, x) + Math.PI / 2) / (2 * Math.PI); h = (h + 1) % 1; const m = new Date(now); m.setHours(0, 0, 0, 0); let t = +m + h * DAY; if (t > now) t -= DAY; pick = pts[nearest(pts, t, p => p[0])]; tell(); draw(); };
  const rest = () => { pick = null; tell(); draw(); };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); choose(e); }); c.addEventListener('pointermove', choose);
  c.addEventListener('pointerleave', rest); c.addEventListener('pointerup', e => e.pointerType !== 'mouse' && setTimeout(rest, 1600)); c.addEventListener('blur', rest);
  c.addEventListener('keydown', e => { const s = {ArrowLeft: -1, ArrowRight: 1}[e.key]; if (!s) return; e.preventDefault(); pick = pts[Math.max(0, Math.min(pts.length - 1, pts.indexOf(pick ?? last) + s))]; tell(); draw(); });
  new ResizeObserver(() => { const w = c.clientWidth; if (!w || w === S) return; S = w; k = Math.min(3, devicePixelRatio || 1); c.width = c.height = still.width = still.height = Math.round(S * k); if (grown === 1) { paint(1); draw(); } else if (!grown) sweep(1500, t => { grown = t; paint(t); draw(); }, 120); }).observe(c);
  tell(); return box;
}
function gauge(v, color) {
  const r = 42, len = 2 * Math.PI * r * .75, arc = c => svg('circle', {cx: 50, cy: 50, r, fill: 'none', stroke: c, 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-dasharray': `${len} 999`, transform: 'rotate(135 50 50)'}), top = arc(`var(${color})`);
  sweep(1100, t => top.setAttribute('stroke-dasharray', `${Math.max(.01, len * (v || 0) / 100 * t)} 999`));
  return el('div', {class: 'gauge'}, svg('svg', {viewBox: '0 0 100 92', 'aria-hidden': 'true'}, arc('var(--sunk)'), v == null ? '' : top), el('strong', {}, v == null ? '-' : count(v)));
}
const dayName = (d, long) => d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : new Date(d + 'T12:00').toLocaleDateString([], long ? {weekday: 'short', day: 'numeric', month: 'short'} : {weekday: 'short'});
const openDay = (d, where = 'day') => { day = d; location.hash === '#' + where ? render() : location.hash = where; };
/* Bars that grow in, with a tooltip each. rows: [{parts: [{v, color, name}], label, tip, day}] */
function columns(rows, {max, line, fmt, gap = 5} = {}) {
  const top = max || Math.max(...rows.map(r => r.parts.reduce((s, p) => s + p.v, 0)), 1);
  return el('div', {class: 'cols', style: `gap:${gap}px`}, line ? el('i', {class: 'goal', style: `bottom:calc(1.35rem + (100% - 1.35rem) * ${line / top})`}) : null, rows.map((r, i) => { const sum = r.parts.reduce((s, p) => s + p.v, 0);
    const b = el('button', {'aria-label': `${r.tip[0]}, ${r.tip.slice(1).join(', ')}`, onclick: () => openDay(r.day, r.page)}, el('span', {class: 'bar', style: `height:${sum / top * 100}%;animation-delay:${i * 35}ms`}, r.parts.map(p => el('i', {style: `flex:${p.v};background:${p.color}`}))), el('em', {}, r.label));
    b.addEventListener('pointermove', e => tip.show(e.clientX, e.clientY, ...r.tip)); b.addEventListener('pointerleave', tip.hide); return b; }));
}
/* Table cell tinted by how good the number is */
function heatCell(k, v, base, live) {
  if (v == null) return el('td', {class: 'none'}, '-');
  const t = live ? 0 : quality(k, v, base);
  return el('td', {style: Math.abs(t) >= .1 ? `background:${mix(`var(${t > 0 ? '--better' : '--worse'})`, 10 + Math.abs(t) * 48)}` : null, title: base && !live ? apart(k, v, base) : null}, METRIC[k].short ? METRIC[k].short(v) : METRIC[k].fmt(v));
}
const COLS = [['sleep_score', 'Sleep'], ['readiness_score', 'Ready'], ['activity_score', 'Active'], ['total_sleep', 'Asleep'], ['hrv', 'HRV'], ['rhr', 'Low HR'], ['steps', 'Steps']];

const WIDGETS = {
  dial: {name: 'Last 24 hours', size: 'l', tint: 'heart', icon: 'heart', go: 'heart', body: d => dial(d.hr, d)},
  sleep: {name: 'Sleep', size: 's', tint: 'sleep', icon: 'sleep', go: 'sleep', body: d => score(d, 'sleep_score', r => r.total_sleep && dur(r.total_sleep) + ' asleep')},
  ready: {name: 'Readiness', size: 's', tint: 'ready', icon: 'readiness', go: 'readiness', body: d => score(d, 'readiness_score', r => r.rhr && `Lowest ${r.rhr} bpm`)},
  active: {name: 'Activity', size: 's', tint: 'active', icon: 'activity', go: 'activity', body: d => score(d, 'activity_score', r => r.steps && num(r.steps) + ' steps')},
  hrv: {name: 'HRV', size: 's', tint: 'ready', icon: 'wave', go: 'trends', metric: 'hrv', body: d => usualBand(d, 'hrv')},
  steps: {name: 'Steps', size: 's', tint: 'active', icon: 'steps', go: 'activity', body: d => { const v = d.now.steps || 0, g = ideals().steps?.lo || 8000, bar = el('i', {style: 'width:0'}); requestAnimationFrame(() => requestAnimationFrame(() => bar.style.width = Math.min(100, v / g * 100) + '%'));
    return [el('strong', {class: 'num'}, count(v)), el('div', {class: 'meter thick', style: '--c:var(--active)'}, bar), el('small', {}, v >= g ? `Past ${num(g)} today` : `${num(g - v)} to go for ${num(g)}`)]; }},
  streak: {name: 'Streaks', size: 's', tint: 'active', icon: 'flame', body: d => { const run = (k, ok) => { let n = 0; for (let i = d.rows.length - 1; i >= 0; i--) { const r = d.rows[i]; if (r.day === today() && !(r[k] != null && ok(r[k]))) continue; if (r[k] != null && ok(r[k]) && (i === d.rows.length - 1 || d.rows[i + 1].day === addDays(r.day, 1))) n++; else break; } return n; }, a = run('total_sleep', v => v >= sleepLo()), b = run('steps', v => v >= (ideals().steps?.lo || 8000));
    const one = (n, ic, t) => el('div', {class: 'streak'}, icon(ic), el('strong', {}, count(n, x => String(Math.round(x)))), el('small', {}, `${n === 1 ? 'day' : 'days'} ${t}`)); return [one(a, 'sleep', `of ${hm(sleepNeed() - .5)}+ sleep`), one(b, 'steps', `of ${num((ideals().steps?.lo || 8000) / 1000)}k+ steps`)]; }},
  stress: {name: 'Stress and recovery', size: 's', tint: 'heart', icon: 'stress', go: 'body', body: d => { const s = d.now.stress, r = d.now.recovery; if (s == null && r == null) return el('p', {class: 'empty'}, 'No stress data yet today.');
    const t = (s || 0) + (r || 0) || 1; return [el('div', {class: 'split'}, el('i', {style: `flex:${(s || 0) / t + .001};background:var(--heart)`}), el('i', {style: `flex:${(r || 0) / t + .001};background:var(--ready)`})), el('div', {class: 'pair'}, el('div', {}, el('strong', {}, dur(s || 0)), el('small', {}, 'Stressed')), el('div', {}, el('strong', {}, dur(r || 0)), el('small', {}, 'Recovering')))]; }},
  temp: {name: 'Skin temperature', size: 's', tint: 'heart', icon: 'temp', go: 'readiness', body: d => usualBand(d, 'temp', v => signed(v, 1) + '°')},
  week: {name: 'Your week', size: 'l', tint: 'sleep', icon: 'list', go: 'history', body: d => { const base = Object.fromEntries(COLS.map(([k]) => [k, usual(d.rows.slice(-90), k)])), days = Array.from({length: 7}, (_, i) => addDays(today(), -i));
    return el('div', {class: 'tablebox'}, el('table', {class: 'heat'}, el('thead', {}, el('tr', {}, el('th', {}, 'Day'), COLS.map(([k, n]) => el('th', {}, badge(k), el('span', {}, n))))), el('tbody', {}, days.map((x, i) => { const r = d.by[x] || {}; return el('tr', {class: 'go', style: `animation-delay:${i * 45}ms`, onclick: () => openDay(x)}, el('td', {}, el('a', {href: '#day', onclick: e => { e.preventDefault(); e.stopPropagation(); openDay(x); }}, dayName(x))), COLS.map(([k]) => heatCell(k, r[k], base[k], x === today() && OPEN.includes(k)))); })))); }},
  nights: {name: 'Last 7 nights', size: 'm', tint: 'sleep', icon: 'sleep', go: 'sleep', body: d => { const rows = Array.from({length: 7}, (_, i) => addDays(today(), i - 6)).map(x => { const r = d.by[x] || {}; return {day: x, page: 'sleep', label: new Date(x + 'T12:00').toLocaleDateString([], {weekday: 'short'}), tip: [r.total_sleep ? dur(r.total_sleep) : 'No data', dayName(x, true), r.deep != null ? `Deep ${dur(r.deep)}, REM ${dur(r.rem)}` : ''], parts: r.total_sleep ? [{v: r.rem || 0, color: 'var(--s3)'}, {v: r.light || 0, color: 'var(--s2)'}, {v: r.deep || 0, color: 'var(--s1)'}] : []}; });
    return [columns(rows, {max: 36000, line: sleepNeed() * 3600}), el('div', {class: 'legend'}, [['REM', 3], ['Light', 2], ['Deep', 1]].map(([n, i]) => el('span', {}, el('i', {style: `--c:var(--s${i})`}), n)), el('span', {}, el('i', {class: 'dash'}), `${hm(sleepNeed())} need`))]; }},
  bedtime: {name: 'Bedtime rhythm', size: 'm', tint: 'sleep', icon: 'bed', go: 'sleep', body: d => { const list = d.main.slice(-14); if (list.length < 2) return el('p', {class: 'empty'}, 'Needs a few nights of sleep.');
    const hour = (t, day) => (+new Date(t) - midnight(day)) / HOUR, a = list.map(n => hour(n.bedtime_start, n.day)), b = list.map(n => hour(n.bedtime_end, n.day)), lo = Math.floor(Math.min(...a)), hi = Math.ceil(Math.max(...b)), m = mean(a), off = mean(a.map(x => Math.abs(x - m))) * 60;
    const time = h => clock(midnight(today()) + h * HOUR);
    return [el('div', {class: 'rhythm'}, list.map((n, i) => { const x = el('button', {'aria-label': `${dayName(n.day, true)}, ${clock(n.bedtime_start)} to ${clock(n.bedtime_end)}`, onclick: () => openDay(n.day, 'sleep')}, el('i', {style: `top:${(a[i] - lo) / (hi - lo) * 100}%;height:${(b[i] - a[i]) / (hi - lo) * 100}%;animation-delay:${i * 30}ms`})); x.addEventListener('pointermove', e => tip.show(e.clientX, e.clientY, `${clock(n.bedtime_start)} to ${clock(n.bedtime_end)}`, dayName(n.day, true))); x.addEventListener('pointerleave', tip.hide); return x; })), el('small', {}, `Around ${time(m)}, usually within ${Math.max(1, Math.round(off))} min`)]; }},
  records: {name: 'Personal bests', size: 'l', tint: 'ready', icon: 'trophy', body: d => { const best = (k, s) => d.rows.filter(r => r[k] != null).reduce((x, r) => !x || (r[k] - x[k]) * s > 0 ? r : x, null), list = [['hrv', 1, 'Highest HRV', 'wave'], ['rhr', -1, 'Lowest heart rate', 'heart'], ['sleep_score', 1, 'Best sleep score', 'spark'], ['readiness_score', 1, 'Best readiness', 'readiness'], ['deep', 1, 'Most deep sleep', 'sleep'], ['steps', 1, 'Most steps', 'steps'], ['active_cal', 1, 'Most active calories', 'flame']];
    return el('table', {class: 'best'}, el('tbody', {}, list.map(([k, s, n, ic], i) => { const r = best(k, s); return r ? el('tr', {class: 'go', style: `animation-delay:${i * 45}ms`, onclick: () => openDay(r.day)}, el('td', {}, el('span', {class: 'name'}, icon(ic), n)), el('td', {}, el('b', {}, METRIC[k].fmt(r[k]))), el('td', {class: 'soft'}, el('a', {href: '#day', onclick: e => { e.preventDefault(); e.stopPropagation(); openDay(r.day); }}, new Date(r.day + 'T12:00').toLocaleDateString([], {day: 'numeric', month: 'short'})))) : null; }))); }, note: 'Last 12 months'},
  workout: {name: 'Last workout', size: 'm', tint: 'active', icon: 'run', body: d => { const w = d.work.findLast(isTraining); if (!w) return el('p', {class: 'empty'}, 'No workouts in the last two weeks.');
    const a = +new Date(w.start_datetime), b = +new Date(w.end_datetime), hold = el('div', {class: 'mini'}), info = el('small', {}, `${dayName(w.day, true)}, ${clock(a)}`);
    heart(a, b).then(({rows}) => { if (rows.length < 2) return; hold.append(plot(rows.map(r => ({x: r[0] * 1e3, y: r[1]})), {domain: [a, b], color: 'var(--active)', height: 68, label: 'Heart rate during the workout', fmt: v => Math.round(v) + ' bpm', when: x => clock(x), bare: true, pad: 4})); info.textContent += `, average ${Math.round(mean(rows.map(r => r[1])))} and peak ${Math.max(...rows.map(r => r[1]))} bpm`; }).catch(() => {});
    return [el('div', {class: 'row'}, el('strong', {}, w.label || words(w.activity)), el('span', {class: 'soft'}, [dur((b - a) / 1e3), w.calories ? num(w.calories) + ' kcal' : ''].filter(Boolean).join(', '))), hold, info]; }},
  ranges: {name: 'Heart rate ranges', size: 'm', tint: 'heart', icon: 'heart', go: 'heart', note: 'Last 24 hours', body: d => { const sets = [['Under 60', 0, 60, '--sleep'], ['60 to 99', 60, 100, '--ready'], ['100 to 139', 100, 140, '--heart'], ['140 and up', 140, 999, '--s4']], tot = sets.map(() => 0);
    d.hr.forEach((r, i) => { const next = d.hr[i + 1], s = next ? Math.min(600, next[0] - r[0]) : 60; tot[sets.findIndex(([, a, b]) => r[1] >= a && r[1] < b)] += s; }); const all = tot.reduce((x, y) => x + y, 0); if (!all) return el('p', {class: 'empty'}, 'No heart rate in the last 24 hours.');
    const top = Math.max(...tot); return el('div', {class: 'lanes'}, sets.map(([n, , , c], i) => [el('span', {}, n), el('div', {}, el('i', {style: `width:${tot[i] / top * 100}%;background:var(${c});animation-delay:${i * 80}ms`})), el('b', {}, dur(tot[i]))])); }},
  gym: {name: 'Gym', size: 'm', tint: 'active', icon: 'gym', go: 'gym', body: d => gymTile(d)},
  gymyear: {name: 'Gym year', size: 'm', tint: 'active', icon: 'gym', go: 'gym', body: d => yearTile(d)},
  log: {name: 'Tag your day', size: 'm', tint: 'ready', icon: 'log', go: 'log', body: () => logTile()},
  explore: {name: 'Explore', size: 'w bare', tint: 'ready', icon: 'eye', body: d => exploreTile(d)},
  coach: {name: 'Assistant', size: 'w cover', tint: 'ready', icon: 'coach', go: 'coach', body: d => coachTile(d)},
  calendar: {name: 'Calendar', size: 'w cal2', tint: 'sleep', icon: 'today', note: 'Green is good, red is low', body: d => calendar(d)},
  spo2: {name: 'Blood oxygen', size: 's', tint: 'air', icon: 'drop', go: 'body', body: d => usualBand(d, 'spo2', v => v.toFixed(1) + '%')},
  breath: {name: 'Breathing rate', size: 's', tint: 'air', icon: 'wind', go: 'body', body: d => usualBand(d, 'breath', v => v.toFixed(1))},
  rhr: {name: 'Lowest heart rate', size: 's', tint: 'heart', icon: 'heart', go: 'readiness', body: d => usualBand(d, 'rhr', v => Math.round(v) + ' bpm')},
  age: {name: 'Cardiovascular age', size: 's', tint: 'heart', icon: 'body', go: 'body', body: d => latest(d, 'heart_age', ' years')},
  vo2: {name: 'Cardio capacity', size: 's', tint: 'active', icon: 'run', go: 'body', body: d => latest(d, 'vo2', '')},
  battery: {name: 'Ring battery', size: 's', tint: 'ready', icon: 'activity', body: () => { const b = status.battery; return b ? [gauge(b.level, b.level < 25 ? '--warn' : '--ready'), el('small', {}, `At ${clock(b.ts * 1e3)}`)] : el('p', {class: 'empty'}, 'No battery level yet.'); }},
};
const START = ['coach', 'dial', 'sleep', 'ready', 'active', 'hrv', 'steps', 'streak', 'stress', 'temp', 'explore', 'gym', 'gymyear', 'week', 'log', 'nights', 'bedtime', 'records', 'calendar', 'workout', 'ranges'];
/* Newest day that has this number, so the tile is never blank before the ring uploads */
const newest = (d, k) => { for (let i = d.rows.length - 1; i >= Math.max(0, d.rows.length - 14); i--) if (d.rows[i][k] != null) return d.rows[i]; return null; };
const stale = r => r && r.day !== today() ? el('small', {}, dayName(r.day)) : null;
function score(d, k, line) { const r = newest(d, k); return r ? [gauge(r[k], TINTOF[k]), r.day !== today() ? el('small', {}, dayName(r.day)) : OPEN.includes(k) ? el('small', {}, 'Still counting') : versusTag(k, r[k], usual(d.rows.slice(-61).filter(x => x !== r), k)) || el('small', {}, line(r) || '')] : el('p', {class: 'empty'}, 'No score yet.'); }
const TINTOF = {sleep_score: '--sleep', readiness_score: '--ready', activity_score: '--active'};
function latest(d, k, u) { const r = d.rows.findLast(x => x[k] != null); return r ? [el('strong', {class: 'num'}, count(r[k], x => String(Math.round(x))), el('small', {}, u)), tagOf(judge(k, r[k]))] : el('p', {class: 'empty'}, 'Not available yet.'); }
/* Where today's number sits inside your usual range */
function usualBand(d, k, fmt = METRIC[k].fmt) {
  const r = newest(d, k); if (!r) return el('p', {class: 'empty'}, 'No data yet.');
  const base = usual(d.rows.slice(-61).filter(x => x !== r), k), v = r[k], j = judge(k, v, base); if (!base) return [el('strong', {class: 'num'}, fmt(v)), tagOf(j)];
  const lo = Math.min(base.m - 2.6 * base.sd, v), hi = Math.max(base.m + 2.6 * base.sd, v), at = x => (x - lo) / (hi - lo) * 100, dot = el('i', {class: 'dot', style: 'left:50%'}); requestAnimationFrame(() => requestAnimationFrame(() => dot.style.left = Math.max(4, Math.min(96, at(v))) + '%'));
  return [el('strong', {class: 'num'}, fmt(v)), el('div', {class: 'usual', title: 'The wide part is your usual range'}, el('i', {style: `left:${at(base.m - base.sd)}%;width:${at(base.m + base.sd) - at(base.m - base.sd)}%`}), dot), r.day === today() ? tagOf(j) : stale(r)];
}
/* The day in one or two plain sentences */
function summary(d) {
  const r = d.now, out = [], base = k => usual(d.rows.slice(-61, -1), k);
  if (r.total_sleep) { const j = judge('total_sleep', r.total_sleep); out.push(`You slept ${dur(r.total_sleep)}${j ? j.tone === 'good' ? ', right in the ideal range' : j.tone === 'watch' ? ', shorter than ideal' : ', longer than the usual advice' : ''}.`); } else out.push('Last night has not arrived yet. Open the Oura app on your phone to upload it.');
  const h = r.hrv != null && judge('hrv', r.hrv, base('hrv')), l = r.rhr != null && judge('rhr', r.rhr, base('rhr'));
  if (h?.tone === 'good') out.push('Your HRV is above your usual, a good sign for recovery.'); else if (h?.tone === 'watch') out.push('Your HRV is below your usual, so an easier day may suit you.'); else if (l?.tone === 'watch') out.push('Your heart rate stayed higher than usual overnight.'); else if (h) out.push('Your recovery numbers are close to your usual.');
  return out.join(' ');
}
let editing = false;
const layout = () => { try { const l = JSON.parse(store.get('home')); if (Array.isArray(l)) { if (!store.get('v4')) { store.set('v4', '1'); if (!l.includes('coach')) l.unshift('coach'); store.set('home', JSON.stringify(l)); } if (!store.get('v5')) { store.set('v5', '1'); if (!l.includes('explore')) { l.splice(Math.min(l.length, 11), 0, 'explore'); store.set('home', JSON.stringify(l)); } } if (!store.get('v6')) { store.set('v6', '1'); if (!l.includes('log')) { const i = l.indexOf('week'); l.splice(i < 0 ? l.length : i + 1, 0, 'log'); store.set('home', JSON.stringify(l)); } } if (status.gym?.on && !store.get('v7')) { store.set('v7', '1'); if (!l.includes('gym')) { const i = l.indexOf('week'); l.splice(i < 0 ? l.length : i, 0, 'gym'); store.set('home', JSON.stringify(l)); } } if (status.gym?.on && !store.get('v8')) { store.set('v8', '1'); if (!l.includes('gymyear')) { const i = l.indexOf('gym'); l.splice(i < 0 ? l.length : i + 1, 0, 'gymyear'); store.set('home', JSON.stringify(l)); } } return l.filter(k => WIDGETS[k]); } } catch {} return START.filter(k => !['gym', 'gymyear'].includes(k) || status.gym?.on); };
const save = grid => store.set('home', JSON.stringify([...grid.children].map(t => t.dataset.w)));
async function homeView() {
  const end = today(), [rows, soon, hr, gym] = await Promise.all([api(`daily?from=${addDays(end, -364)}&to=${end}`), docs('sleep,workout', addDays(end, -60), addDays(end, 1)), heart(Date.now() - DAY, Date.now()), gymMaybe()]);
  const by = Object.fromEntries(rows.map(r => [r.day, r])), nights = soon.sleep.filter(n => n.type !== 'deleted'), work = soon.workout.sort((a, b) => new Date(a.start_datetime) - new Date(b.start_datetime)), d = {rows, by, now: by[end] || {}, nights, main: [...new Set(nights.map(n => n.day))].sort().map(x => mainNight(nights.filter(n => n.day === x))).filter(Boolean), work, hr: hr.rows, gym};
  const grid = el('div', {class: 'grid'}), shelf = el('div', {class: 'shelf'}), hours = new Date().getHours();
  const tile = (k, i = 0) => {
    const w = WIDGETS[k], open = () => { if (w.metric) trend.metric = w.metric; if (w.go) day = today(); };
    const t = el('section', {class: `tile ${w.size}`, 'data-w': k, 'aria-label': w.name, style: `--c:var(${TINT[w.tint]});--i:${i}`}, el('header', {}, el('h2', {}, badge({sleep: 'sleep_score', ready: 'readiness_score', active: 'activity_score', age: 'heart_age'}[k] || k) || icon(w.icon), w.go ? el('a', {href: '#' + w.go, onclick: open}, w.name) : w.name), w.note ? el('span', {class: 'soft small'}, w.note) : null), el('div', {class: 'inside'}, w.body(d)),
      el('div', {class: 'handles'}, el('button', {class: 'btn', 'aria-label': `Move ${w.name} earlier`, onclick: () => step(t, -1)}, icon('left', '')), el('button', {class: 'btn', 'aria-label': `Move ${w.name} later`, onclick: () => step(t, 1)}, icon('right', '')), el('button', {class: 'btn', 'aria-label': `Remove ${w.name}`, onclick: () => shift(grid, () => { t.remove(); save(grid); stock(); })}, icon('minus', ''))));
    drag(t, grid); return t;
  };
  const step = (t, n) => { const o = n < 0 ? t.previousElementSibling : t.nextElementSibling; if (o) shift(grid, () => { n < 0 ? o.before(t) : o.after(t); save(grid); }); };
  const stock = () => { const have = new Set([...grid.children].map(t => t.dataset.w)), out = Object.keys(WIDGETS).filter(k => !have.has(k)); shelf.replaceChildren(el('h2', {}, out.length ? 'Add a widget' : 'Every widget is on your page'), el('div', {class: 'tools', style: 'margin:.8rem 0 0'}, out.map(k => el('button', {class: 'btn', onclick: () => { shift(grid, () => grid.append(tile(k))); save(grid); stock(); grid.lastChild.scrollIntoView({behavior: calm() ? 'auto' : 'smooth', block: 'center'}); }}, icon('plus', ''), WIDGETS[k].name)), el('button', {class: 'link', onclick: () => { store.set('home', ''); render(true); }}, 'Reset to the original layout'))); };
  const button = el('button', {class: 'btn', 'aria-pressed': String(editing), onclick: () => set(!editing)});
  const set = on => { editing = on; grid.classList.toggle('editing', on); button.replaceChildren(icon(on ? 'good' : 'settings', ''), on ? 'Done' : 'Edit widgets'); button.setAttribute('aria-pressed', String(on)); shelf.hidden = !on; if (on) stock(); };
  grid.append(...layout().map(tile)); set(editing);
  return [el('div', {class: 'head slim'}, el('h1', {}, hours < 5 ? 'Good night' : hours < 12 ? 'Good morning' : hours < 17 ? 'Good afternoon' : 'Good evening'), el('div', {class: 'dates'}, el('button', {class: 'btn amb', 'aria-label': 'Ambient mode', onclick: ambient}, icon('full', ''), el('span', {}, 'Ambient')), button)), layout().includes('coach') ? null : el('p', {class: 'lede'}, summary(d)), grid, shelf];
}
/* Change the order, then let every tile travel from where it is on screen now */
function shift(grid, act, skip) {
  const was = new Map([...grid.children].map(t => [t, t.getBoundingClientRect()])); act(); if (calm()) return;
  for (const [t, a] of was) { if (t === skip || !t.isConnected) continue; t.move?.cancel(); const b = t.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top; if (x || y) t.move = t.animate([{transform: `translate(${x}px,${y}px)`}, {transform: 'none'}], {duration: 380, easing: css('--spring') || 'ease-out'}); }
}
function drag(t, grid) {
  let g = null; const follow = () => { t.style.transform = `translate(${g.x - g.dx - t.offsetLeft}px,${g.y + scrollY - g.dy - t.offsetTop}px) scale(1.03)`; };
  t.addEventListener('pointerdown', e => { if (!editing || e.button || e.target.closest('button,select')) return; g = {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, dx: e.clientX - t.offsetLeft, dy: e.clientY + scrollY - t.offsetTop, on: false}; t.setPointerCapture(e.pointerId); });
  t.addEventListener('pointermove', e => {
    if (!g) return; g.x = e.clientX; g.y = e.clientY; if (!g.on) { if (Math.hypot(g.x - g.sx, g.y - g.sy) < 8) return; g.on = true; tip.hide(); t.classList.add('held'); }
    follow(); const edge = e.clientY < 90 ? -9 : e.clientY > innerHeight - 110 ? 9 : 0; if (edge) { scrollBy(0, edge); follow(); }
    const over = document.elementsFromPoint(g.x, g.y).map(x => x.closest('.tile')).find(x => x && x !== t); if (!over || over === g.over) { if (!over) g.over = null; return; }
    g.over = over; const all = [...grid.children]; shift(grid, () => all.indexOf(over) > all.indexOf(t) ? over.after(t) : over.before(t), t); follow();
  });
  const end = () => { if (!g) return; const on = g.on; g = null; if (!on) return; const from = t.style.transform; t.style.transform = ''; t.classList.remove('held'); save(grid); if (!calm()) t.move = t.animate([{transform: from}, {transform: 'none'}], {duration: 420, easing: css('--spring') || 'ease-out'}); };
  t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end);
  t.addEventListener('click', e => { if (editing && !e.target.closest('.handles')) { e.preventDefault(); e.stopPropagation(); } }, true);
}

/* History: every day in one sortable table */
const hist = {days: 30, key: 'day', dir: -1};
async function historyView() {
  const box = el('div'), all = [...COLS, ['deep', 'Deep'], ['stress', 'Stress'], ['active_cal', 'Calories']]; let turn = 0;
  const seg = segmented('Period', [['2w', 14], ['1m', 30], ['3m', 90], ['1y', 365]], n => { hist.days = n; fill(); });
  const fill = async () => { const n = ++turn; seg.set(hist.days); const wide = await api(`daily?from=${addDays(today(), -Math.max(hist.days, 60) - 60)}&to=${today()}`); if (n !== turn) return; const cut = addDays(today(), -hist.days + 1), rows = wide.filter(r => r.day >= cut), base = Object.fromEntries(all.map(([k]) => [k, usual(wide.filter(r => r.day !== today()), k)]));
    const show = () => { rows.sort((a, b) => (a[hist.key] == null) - (b[hist.key] == null) || (a[hist.key] < b[hist.key] ? -1 : a[hist.key] > b[hist.key] ? 1 : 0) * hist.dir);
      const th = (k, name) => el('th', {'aria-sort': hist.key === k ? hist.dir > 0 ? 'ascending' : 'descending' : null}, el('button', {'data-s': k, onclick: () => { hist.dir = hist.key === k ? -hist.dir : -1; hist.key = k; show(); box.querySelector(`[data-s=${k}]`).focus({preventScroll: true}); }}, badge(k), name, hist.key === k ? icon(hist.dir > 0 ? 'up' : 'dn') : null));
      const av = k => { const v = rows.filter(r => r[k] != null && !(r.day === today() && OPEN.includes(k))).map(r => r[k]); return v.length ? METRIC[k].short ? METRIC[k].short(mean(v)) : METRIC[k].fmt(mean(v)) : '-'; };
      box.replaceChildren(el('div', {class: 'tablebox tall'}, el('table', {class: 'heat'}, el('thead', {}, el('tr', {}, th('day', 'Day'), all.map(([k, n]) => th(k, n)))), el('tbody', {}, el('tr', {class: 'avg'}, el('td', {}, 'Average'), all.map(([k]) => el('td', {}, av(k)))), rows.map((r, i) => el('tr', {class: 'go', style: `animation-delay:${Math.min(i, 20) * 22}ms`, onclick: () => openDay(r.day)}, el('td', {}, el('a', {href: '#day', onclick: e => { e.preventDefault(); e.stopPropagation(); openDay(r.day); }}, dayName(r.day, true))), all.map(([k]) => heatCell(k, r[k], base[k], r.day === today() && OPEN.includes(k))))))))); };
    show(); };
  await fill();
  return [head('History', false), status.first_day ? banner('history', count(Math.round((noon(today()) - noon(status.first_day)) / DAY) + 1), 'days', `Of sleep, recovery and movement, since ${new Date(status.first_day + 'T12:00').toLocaleDateString([], {day: 'numeric', month: 'long', year: 'numeric'})}.`) : null, el('div', {class: 'tools'}, seg), el('section', {class: 'panel flush'}, box), el('p', {class: 'soft small'}, el('span', {class: 'key', style: '--c:var(--better)'}), 'Good ', el('span', {class: 'key', style: '--c:var(--worse)'}), 'Low. Heart rate, HRV and stress have no fixed scale, so they are compared with your usual'), el('p', {class: 'soft small'}, 'Press a heading to sort, or a day to open it.')];
}
/* Recent nights with their stages drawn as a bar */
async function nightTable() {
  const list = (await docs('sleep,daily_sleep', addDays(day, -13), day)), days = [...new Set(list.sleep.map(n => n.day))].sort().reverse();
  return panel('Last 14 nights', 'Press a night to open it', el('div', {class: 'tablebox'}, el('table', {class: 'heat nightly'}, el('thead', {}, el('tr', {}, ['Night', 'Stages', 'Asleep', 'HRV', 'Low HR', 'Score'].map(t => el('th', {}, t)))), el('tbody', {}, days.map((x, i) => { const n = mainNight(list.sleep.filter(q => q.day === x)); if (!n) return null; const p = [n.awake_time, n.rem_sleep_duration, n.light_sleep_duration, n.deep_sleep_duration]; return el('tr', {class: 'go', style: `animation-delay:${i * 35}ms`, onclick: () => openDay(x, 'sleep')}, el('td', {}, el('a', {href: '#sleep', onclick: e => { e.preventDefault(); e.stopPropagation(); openDay(x, 'sleep'); }}, dayName(x, true))), el('td', {}, el('div', {class: 'stack', style: `width:${Math.min(100, (n.time_in_bed || 0) / 360)}%`}, p.map((v, j) => el('i', {style: `--c:var(--s${4 - j});flex:${v || 0}`})))), heatCell('total_sleep', n.total_sleep_duration, ctx.base.total_sleep), heatCell('hrv', n.average_hrv, ctx.base.hrv), heatCell('rhr', n.lowest_heart_rate, ctx.base.rhr), heatCell('sleep_score', list.daily_sleep.find(q => q.day === x)?.score, ctx.base.sleep_score)); })))));
}
const keepNeed = v => { store.set('need', v == null ? '' : String(v)); status.my_need = v; api('need', {need: v}).catch(() => {}); };
/* Type the sleep you need each night: hours and minutes, or all of it in minutes (498 is 8 h 18 min). Everything about sleep time follows it. */
function needPicker(done) {
  const now = Math.round(sleepNeed() * 60), box = (label, v) => el('input', {type: 'text', inputmode: 'numeric', maxlength: 3, autocomplete: 'off', 'aria-label': label, value: v, onfocus: e => e.target.select()});
  const h = box('Sleep need, hours', Math.floor(now / 60)), m = box('Sleep need, minutes', now % 60), note = el('small', {class: 'bad', role: 'alert'}), own = !!store.get('need');
  const read = () => { const [a, b] = [h, m].map(x => x.value.trim() || '0'); if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return null; const t = +b >= 240 ? +b : +a >= 240 ? +a : a * 60 + +b; return t >= 240 && t <= 720 ? t : null; };
  const save = () => { const t = read(); if (t == null) { note.textContent = 'Enter 4 to 12 hours'; return false; } note.textContent = ''; if (t === now) { h.value = Math.floor(now / 60); m.value = now % 60; return true; } keepNeed(t / 60); done(); return true; };
  // Moving from hours to minutes does not save yet, leaving both or pressing Enter does
  const all = el('span', {class: 'field needs', onfocusout: e => { if (!all.contains(e.relatedTarget) && all.isConnected) save(); }, onkeydown: e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); save(); } if (e.key === 'Escape') { h.value = Math.floor(now / 60); m.value = now % 60; note.textContent = ''; } }},
    el('label', {class: 'unit'}, h, 'h'), el('label', {class: 'unit'}, m, 'min'), own && status.need ? el('button', {class: 'link', onclick: () => { keepNeed(null); done(); }}, `Use estimate (${hm(status.need)})`) : null, note); return all;
}
const asleepDocs = async (d, n) => (await docs('sleep', addDays(d, -n), d)).sleep.filter(x => !['deleted', 'rest'].includes(x.type)), asleepBy = list => { const o = {}; for (const n of list) if (n.total_sleep_duration) o[n.day] = (o[n.day] || 0) + n.total_sleep_duration; return o; };
/* Sleep debt over the last 14 nights, naps included. The latest night counts in full and older ones fade out evenly, because Oura also
   counts recent days more (it does not say by how much). Longer nights pay it back. */
const debtOn = (slept, d, span = 14) => { const need = Math.round(sleepNeed() * 60) * 60; let sum = 0, n = 0; for (let i = 0; i < span; i++) { const v = slept[addDays(d, -i)]; if (v) { sum += (need - v) * (1 - i / span); n++; } } return n < 7 ? null : {v: Math.max(0, sum), n}; };
async function sleepDebt() {
  const span = 14, all = await asleepDocs(day, 42), slept = asleepBy(all); let need = sleepNeed(); const owed = d => debtOn(slept, d);
  const box = el('div', {class: 'debt'}), name = hm;
  const pick = needPicker(() => { need = sleepNeed(); render(true); });
  // What the latest sleep did to the debt. Only time really asleep counts: falling asleep and lying awake do not.
  const lastNight = () => {
    const v = slept[day]; if (!v) return el('p', {class: 'soft small'}, 'Last night has not arrived yet.');
    const l = all.filter(n => n.day === day && n.total_sleep_duration), sum = k => l.reduce((s, n) => s + (n[k] || 0), 0), awake = sum('awake_time'), late = sum('latency'), gap = Math.round(need * 60) - Math.round(v / 60);
    return el('dl', {class: 'sum'}, [['In bed', dur(v + awake)], awake ? [`Awake${late ? `, with ${dur(late)} to fall asleep` : ''}`, '-' + dur(awake)] : null, ['Asleep', dur(v)], ['You need', name(need)], [gap > 0 ? 'Adds to your debt' : gap < 0 ? 'Pays back' : 'Right on your need', gap ? dur(Math.abs(gap) * 60) : '0m', gap > 0 ? 'watch' : 'good']].filter(Boolean).map(([k, x, c]) => el('div', {class: c || ''}, el('dt', {}, k), el('dd', {}, x))));
  };
  const moved = () => { const a = owed(addDays(day, -1)), b = owed(day); if (!slept[day] || !a || !b || Math.abs(b.v - a.v) < 60) return null; return el('p', {class: 'soft small', style: 'margin:.6rem 0 0'}, `With older nights fading, your debt went ${b.v > a.v ? 'up' : 'down'} from ${dur(a.v)} to ${dur(b.v)}.`); };
  const fill = () => {
    const now = owed(day), week = owed(addDays(day, -7)), d = now && week ? now.v - week.v : null, flat = d != null && Math.abs(d) < 1800;
    if (!now) return box.replaceChildren(el('p', {class: 'empty', style: 'grid-column:1/-1'}, 'This needs at least 7 nights from the last two weeks.'));
    const line = Array.from({length: 30}, (_, i) => { const x = addDays(day, i - 29); return {x: noon(x), y: owed(x)?.v ?? null}; });
    box.replaceChildren(
      el('div', {}, el('p', {class: 'now'}, now.v < 900 ? 'None' : dur(now.v)), d == null ? null : el('span', {class: 'tag ' + (flat ? 'plain' : d < 0 ? 'good' : 'watch')}, icon(flat ? 'flat' : d < 0 ? 'dn' : 'up'), flat ? 'Same as a week ago' : `${dur(Math.abs(d))} ${d < 0 ? 'less' : 'more'} than a week ago`),
        el('p', {class: 'small'}, now.v < 900 ? `Your last two weeks cover the ${name(need)} a night you need.` : `Sleep you missed over the last two weeks. Recent nights count most and older ones fade out. Longer nights pay it back.`), lastNight(), moved()),
      el('div', {}, el('h3', {}, `Each night against ${name(need)}`), nightBalance(Array.from({length: span}, (_, i) => { const x = addDays(day, i - span + 1); return {day: x, v: slept[x] ? slept[x] - need * 3600 : null, slept: slept[x]}; }))),
      el('div', {}, el('h3', {}, 'Debt over the last 30 days'), plot(line, {domain: [line[0].x, line[29].x], color: 'var(--sleep)', join: true, label: 'Sleep debt, last 30 days', fmt: v => v < 900 ? 'No debt' : dur(v), tick: hrs, unit: 3600, height: 176, pad: 1800, base: 0, empty: 'The line appears after 7 nights.'})));
  };
  fill(); return panel('Sleep debt', el('div', {class: 'need'}, el('span', {class: 'soft small'}, 'I need'), pick), box, el('p', {class: 'soft small', style: 'margin:1rem 0 0;max-width:none'}, `${store.get('need') || !status.need ? '' : `Your need of ${hm(status.need)} is estimated from your last 90 days without unusual nights, the way Oura describes it. `}Oura shows its own Sleep Need and debt only in its app, under Sleep Health. If its number differs, set it here. Oura does not say exactly how much more it counts recent days, so its debt can differ a little.`));
}
/* One bar per night: up for longer than you need, down for shorter */
function nightBalance(list) {
  const box = el('div', {class: 'plot'}); let first = true;
  const draw = () => {
    const W = box.clientWidth, H = 176, L = 34, B = 24, T = 8; if (!W) return;
    const max = Math.max(3600, ...list.map(p => Math.abs(p.v || 0))), step = max > 14400 ? 7200 : max > 5400 ? 3600 * (max > 9000 ? 2 : 1) : 1800, mid = T + (H - T - B) / 2, Y = v => mid - v / max * (mid - T), slot = (W - L) / list.length, w = Math.min(18, Math.round(slot * .62));
    const s = svg('svg', {height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Sleep above or below your need, last 14 nights'}), label = (x, y, t, a) => { const n = svg('text', {x, y, 'text-anchor': a}); n.textContent = t; s.append(n); };
    for (let v = -Math.floor(max / step) * step; v <= max; v += step) { s.append(svg('line', {x1: L, x2: W, y1: Math.round(Y(v)) + .5, y2: Math.round(Y(v)) + .5, stroke: v ? 'var(--line)' : 'var(--soft)', opacity: v ? 1 : .7})); if (Math.abs(v) % (step * 2) === 0 || max / step < 3) label(L - 8, Y(v) + 4, v ? `${v > 0 ? '+' : '-'}${Math.abs(v) / 3600}h` : '0', 'end'); }
    list.forEach((p, i) => {
      const c = Math.round(L + (i + .5) * slot), x = c - w / 2; if (i % 2 === (list.length - 1) % 2 || slot > 30) label(c, H - 5, new Date(p.day + 'T12:00').toLocaleDateString([], {weekday: 'short'}).slice(0, 2), 'middle');
      if (p.v == null) s.append(svg('circle', {cx: c, cy: mid, r: 2.5, fill: 'var(--soft)'}));
      else { const h = Math.max(2, Math.abs(Y(p.v) - mid)), r = Math.min(4, w / 2, h), up = p.v >= 0, k = up ? -1 : 1, y0 = Math.round(mid) + .5; s.append(svg('path', {d: `M${x} ${y0}V${y0 + k * (h - r)}Q${x} ${y0 + k * h} ${x + r} ${y0 + k * h}H${x + w - r}Q${x + w} ${y0 + k * h} ${x + w} ${y0 + k * (h - r)}V${y0}Z`, fill: up ? 'var(--better)' : 'var(--worse)', class: first ? 'grow' : '', style: `transform-origin:0 ${y0}px;animation-delay:${i * 22}ms`})); }
      const hit = svg('rect', {x: L + i * slot, y: 0, width: slot, height: H, fill: 'transparent'}); hit.addEventListener('pointermove', e => tip.show(e.clientX, e.clientY, p.v == null ? 'No data' : `${dur(p.slept)} asleep`, p.v == null ? '' : Math.abs(p.v) < 60 ? 'Exactly what you need' : `${dur(Math.abs(p.v))} ${p.v > 0 ? 'more' : 'less'} than you need`, dayName(p.day, true))); hit.addEventListener('pointerleave', tip.hide); s.append(hit);
    });
    box.replaceChildren(s); first = false;
  };
  new ResizeObserver(draw).observe(box); return box;
}
