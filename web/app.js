'use strict';
const main = document.getElementById('main'), nav = document.getElementById('nav');
const pad = n => String(n).padStart(2, '0');
const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const noon = day => +new Date(day + 'T12:00');
const midnight = day => +new Date(day + 'T00:00');
const addDays = (day, n) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(Date.now());
const longDay = day => day === today() ? 'Today' : day === addDays(today(), -1) ? 'Yesterday' : new Date(day + 'T12:00').toLocaleDateString([], {weekday: 'long', day: 'numeric', month: 'long'});
const dur = s => s == null ? '-' : s < 3570 ? `${Math.round(s / 60)}m` : `${Math.floor((s + 30) / 3600)}h ${pad(Math.floor((s + 30) % 3600 / 60))}m`;
const num = n => n == null ? '-' : Math.round(n).toLocaleString();
const signed = (v, d) => { const n = +v.toFixed(d); return n === 0 ? '0' : (n > 0 ? '+' : '') + n.toFixed(d); };
const words = s => { s = String(s || '').replace(/^tag_(generic|sleep|\w+?)_/, '').replace(/_/g, ' '); return s ? (s[0].toUpperCase() + s.slice(1)).replace(/\b(rem|hrv|spo2)\b/i, m => m.toLowerCase() === 'spo2' ? 'blood oxygen' : m.toUpperCase()) : ''; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let status = {}, day = today(), page = '', run = 0, trend = {metric: 'hrv', second: '', days: 90};

async function api(path, post) {
  let r;
  try { r = await fetch('/api/' + path, post ? {method: 'POST', headers: {'X-Pulse': '1'}, body: JSON.stringify(post)} : {}); }
  catch { throw new Error(`This page cannot reach Pulse at ${location.host}. Start Pulse again on your computer. If it opens at another address, close this tab.`); }
  const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d;
}
const docs = (types, a, b = a) => api(`docs?types=${types}&from=${a}&to=${b}`);
const heart = (a, b) => api(`hr?from=${Math.floor(a / 1e3)}&to=${Math.ceil(b / 1e3)}`);

const PAGES = {home: 'Home', coach: 'Assistant', day: 'Day view', log: 'Log', heart: 'Heart rate', sleep: 'Sleep', readiness: 'Readiness', activity: 'Activity', gym: 'Gym', comp: 'Body composition', body: 'Stress and body', trends: 'Trends', history: 'History', guide: 'Ideal ranges', settings: 'Settings'};
const TITLE = {'Your year': 'today', 'What you': 'comp', 'What changed': 'wave', 'Over time': 'trends', 'Weigh-ins': 'list', Goals: 'trophy', 'Use Claude': 'coach', 'Renpho scale': 'comp', 'Sleep debt': 'sleep', 'Last night': 'sleep', 'Body weight': 'body', Body: 'body', 'Sleep score': 'spark', Details: 'list', Movement: 'move', Naps: 'bed', Score: 'readiness', 'What went': 'list', 'Day in': 'list', Workouts: 'run', 'Connect openGym': 'gym', 'AI assistant': 'coach', 'Sets for today': 'list', 'Sets for tomorrow': 'list', openGym: 'gym', 'This week': 'today', 'Sets for': 'gym', 'Personal bests': 'trophy', 'Gym and': 'wave', 'Next 7': 'today', 'No workouts': 'gym', 'Daytime stress': 'stress', Resilience: 'shield', 'Heart health': 'heart', Tags: 'tag', 'Oura account': 'person', 'Oura keys': 'key', Connection: 'key', 'Your data': 'down', Appearance: 'palette', 'Start with': 'today', 'About you': 'person', 'What stands out': 'eye', 'In this range': 'list', 'Heart rate': 'heart', HRV: 'wave'};
// Fact label: icon, and the metric it is judged by
const FACT = {HRV: ['wave', 'hrv'], 'Lowest heart rate': ['heart', 'rhr'], Breathing: ['wind', 'breath'], 'Skin temperature': ['temp', 'temp'], 'Blood oxygen': ['drop', 'spo2'], 'High stress': ['stress', 'stress'], Recovery: ['readiness', 'recovery'], 'Active calories': ['flame'], 'Total calories': ['flame'], 'Time in bed': ['bed'], Efficiency: ['sleep', 'efficiency'], 'Time to fall asleep': ['clock', 'latency'], 'Breathing disturbance': ['wind', 'breathing'], 'Suggested bedtime': ['clock'], 'Walking equivalent': ['steps'], 'High activity': ['activity'], 'Medium activity': ['activity'], 'Low activity': ['activity'], Sitting: ['clock', 'sedentary'], 'Inactivity alerts': ['watch'], 'Cardiovascular age': ['body', 'heart_age'], 'Pulse wave velocity': ['wave', 'pwv'], 'Cardio capacity (VO2 max)': ['run', 'vo2'], Average: ['minus'], Lowest: ['dn'], Highest: ['up'], Readings: ['list'], 'Before that': ['clock'], 'Heart rate readings': ['heart'], 'History from': ['today'], 'Ring software': ['settings']};
let ctx = {row: {}, base: {}};
/* The day's numbers and your usual level over the 60 days before it */
const parts = kind => ctx.parts?.[kind] || {};
async function context() {
  const [rows, made] = await Promise.all([api(`daily?from=${addDays(day, -60)}&to=${day}`), docs('daily_sleep,daily_readiness,daily_activity,daily_resilience', addDays(day, -60), addDays(day, -1))]), row = {...rows.find(r => r.day === day)}, past = rows.filter(r => r.day !== day), base = {};
  for (const k of ['heart_age', 'pwv', 'vo2']) if (row[k] == null) row[k] = rows.findLast(r => r[k] != null)?.[k];
  for (const k in DIR) base[k] = usual(past, k);
  if (day === today()) for (const k of OPEN) delete base[k];
  ctx = {row, base, rows, parts: Object.fromEntries(Object.entries(made).map(([k, l]) => [k, contribBase(l)]))}; return ctx;
}
const OPEN = ['steps', 'sedentary', 'stress', 'recovery', 'activity_score', 'active_cal', 'total_cal']; // still counting until midnight
const isOpen = k => day === today() && OPEN.includes(k);
const verdictOf = k => isOpen(k) ? null : judge(k, ctx.row[k], ctx.base[k]);
const tagOf = j => j && el('span', {class: 'tag ' + j.tone}, icon(j.way ? {up: 'up', down: 'dn', flat: 'flat'}[j.way] : j.tone), j.text);
function drawNav() {
  const first = ['home', 'coach', 'heart', 'sleep'], secs = status.last_sync ? Date.now() / 1e3 - status.last_sync : 0;
  const ago = !status.last_sync ? '' : secs < 90 ? 'Updated just now' : secs < 5400 ? `Updated ${Math.round(secs / 60)} min ago` : `Updated ${shortDay(status.last_sync * 1e3)}, ${clock(status.last_sync * 1e3)}`;
  if (!nav.firstChild) nav.append(el('span', {class: 'mark', 'aria-hidden': 'true'}), el('b', {}, icon('heart', 'logo'), 'Pulse'),
    ...Object.entries(PAGES).map(([k, n]) => el('a', {href: '#' + k, 'data-k': k, class: first.includes(k) ? null : 'extra'}, icon(k, 'both'), el('span', {}, n))),
    el('a', {href: '#more', id: 'more', role: 'button', onclick: e => { e.preventDefault(); openSheet(); }}, icon('more', ''), 'More'), el('div', {class: 'sync'}));
  for (const a of nav.querySelectorAll('a')) { const on = a.id === 'more' ? !first.includes(page) : a.dataset.k === page; on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
  nav.querySelector('[data-k=heart] span').textContent = innerWidth <= 760 ? 'Heart' : 'Heart rate';
  const line = () => [status.demo ? 'Sample data' : status.busy ? status.note || 'Updating' : ago, status.battery ? el('div', {}, `Ring battery ${status.battery.level}%`) : null, status.connected && !status.demo && !status.busy ? el('button', {class: 'link', onclick: sync}, 'Update now') : null].filter(Boolean);
  for (const box of document.querySelectorAll('.sync')) box.replaceChildren(...line());
  moveMark();
}
function moveMark() {
  const m = nav.querySelector('.mark'), on = [...nav.querySelectorAll('a[aria-current]')].find(a => a.offsetWidth); if (!m || !on) return;
  m.style.width = on.offsetWidth + 'px'; m.style.height = on.offsetHeight + 'px'; m.style.transform = `translate(${on.offsetLeft}px,${on.offsetTop}px)`;
}
new ResizeObserver(() => page && drawNav()).observe(nav);

/* Bottom sheet for the other pages. Follows the finger, and a flick down throws it away. */
const sheet = document.getElementById('sheet'), scrim = document.getElementById('scrim');
let sheetY = 0, sheetAnim = null, sheetFrom = null;
const sheetH = () => sheet.offsetHeight - 80;
function placeSheet(y) { sheetY = y; sheet.style.transform = `translateY(${y}px)`; scrim.style.opacity = Math.max(0, .5 * (1 - y / sheetH())); }
function moveSheet(to, v = 0, damping = 1) {
  const old = sheetAnim?.stop(), shut = to > 0;
  sheetAnim = spring({from: [sheetY], to: [to], velocity: [v || old?.v[0] || 0], response: .32, damping, step: ([y]) => placeSheet(y), done: () => { sheetAnim = null; if (shut) sheet.hidden = scrim.hidden = true; }});
  if (shut) { main.inert = nav.inert = false; sheetFrom?.focus({preventScroll: true}); }
}
function openSheet() {
  sheetFrom = document.activeElement; tip.hide();
  sheet.replaceChildren(...Object.keys(PAGES).filter(k => !['home', 'coach', 'heart', 'sleep'].includes(k)).map(k => el('a', {href: '#' + k, 'aria-current': page === k ? 'page' : null, onclick: closeSheet}, icon(k, ''), PAGES[k])), el('div', {class: 'sync'}));
  const fresh = sheet.hidden; sheet.hidden = scrim.hidden = false; drawNav(); if (fresh) placeSheet(sheetH());
  main.inert = nav.inert = true; moveSheet(0); sheet.focus({preventScroll: true});
}
function closeSheet() { if (!sheet.hidden) moveSheet(sheetH()); }
scrim.addEventListener('click', closeSheet);
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
{
  let grab = null, speed, dragged = -1e3;
  sheet.addEventListener('click', e => { if (performance.now() - dragged < 80) { e.preventDefault(); e.stopPropagation(); } }, true); // a drag is not a tap
  sheet.addEventListener('pointerdown', e => { sheetAnim?.stop(); sheetAnim = null; grab = {y: e.clientY, at: sheetY, moved: false}; speed = tracker(); });
  sheet.addEventListener('pointermove', e => {
    if (!grab) return; const d = e.clientY - grab.y; if (!grab.moved) { if (Math.abs(d) < 8) return; grab.moved = true; grab.y = e.clientY; sheet.setPointerCapture(e.pointerId); return; }
    speed.add(e.clientY); const y = grab.at + d; placeSheet(y < 0 ? rubber(y, 80) : y);
  });
  const end = () => { if (!grab) return; const g = grab; grab = null; if (!g.moved) return sheetY > 0 && sheetAnim === null && !sheet.hidden ? moveSheet(0) : null; dragged = performance.now(); const v = speed.speed(); sheetY + project(v) > sheetH() / 2 ? moveSheet(sheetH(), v) : moveSheet(0, v, .8); };
  sheet.addEventListener('pointerup', end); sheet.addEventListener('pointercancel', end);
}
async function sync() { await api('sync', {}); status.busy = true; status.note = 'Updating'; drawNav(); setTimeout(poll, 1500); }

/* Building blocks */
const HUE = {heart: '--heart', body: '--heart', temp: '--heart', stress: '--heart', sleep: '--sleep', bed: '--sleep', spark: '--sleep', move: '--sleep', wave: '--ready', readiness: '--ready', shield: '--ready', steps: '--active', activity: '--active', flame: '--active', run: '--active', drop: '--s3', wind: '--s3', eye: '--ready'};
const hued = k => { const i = icon(k); if (HUE[k]) i.style.color = `var(${HUE[k]})`; return i; };
const iconFor = t => { const k = Object.keys(TITLE).find(x => t.startsWith(x)); return k ? hued(TITLE[k]) : null; };
const panel = (title, note, ...kids) => el('section', {class: 'panel'}, el('header', {}, el('h2', {}, iconFor(title), title), typeof note === 'object' && note ? note : note ? el('span', {class: 'soft small'}, note) : null), ...kids);
/* Missing numbers are left out, so a day with little data stays readable. */
const facts = (list, judged) => {
  const have = list.filter(f => f && f[1] != null && f[1] !== '-' && f[1] !== 'NaN');
  return have.length ? el('dl', {class: 'facts'}, have.map(([k, v, u]) => { const f = FACT[k] || []; return el('div', {}, el('dt', {}, f[0] ? hued(f[0]) : null, k), el('dd', {}, String(v), u ? el('small', {}, ' ' + u) : null), judged && f[1] ? tagOf(verdictOf(f[1])) : null); })) : el('p', {class: 'empty'}, 'No numbers for this day yet.');
};
const meter = (v, c) => el('div', {class: 'meter', style: `--c:${c}`}, el('i', {style: `width:${v || 0}%`}));
const contributors = (c, color, base = {}) => c && Object.values(c).some(v => v != null) ? el('div', {class: 'contrib'}, Object.entries(c).filter(([, v]) => v != null).map(([k, v]) => {
  const b = base[k], m = meter(v, color); if (b) m.append(el('u', {style: `left:${b.m}%`})); m.classList.add('noted');
  return [el('span', {}, words(k)), m, el('b', {class: v < 70 ? 'tag watch' : v >= 85 ? 'tag good' : '', title: b ? `Your median is ${Math.round(b.m)}` : null}, String(Math.round(v)))];
})) : el('p', {class: 'empty'}, 'Not available for this day.');
function head(title, dates = true) {
  const go = d => { if (d && d <= today()) { const way = Math.sign(noon(d) - noon(day)); day = d; render(true, way); } };
  return el('div', {class: 'head'}, el('h1', {}, title), dates ? el('div', {class: 'dates'},
    el('button', {class: 'btn', onclick: () => go(addDays(day, -1)), 'aria-label': 'Previous day', 'data-f': 'prev'}, icon('left')),
    el('input', {type: 'date', value: day, max: today(), 'aria-label': 'Date', 'data-f': 'date', onchange: e => go(e.target.value)}),
    el('button', {class: 'btn', onclick: () => go(addDays(day, 1)), 'aria-label': 'Next day', 'data-f': 'next', disabled: day >= today()}, icon('right')),
    day !== today() ? el('button', {class: 'btn', onclick: () => go(today())}, 'Today') : null) : null);
}
const mainNight = list => { const l = (list || []).filter(n => !['deleted', 'rest'].includes(n.type)), long = l.filter(n => n.type === 'long_sleep'); return (long.length ? long : l).sort((a, b) => (b.total_sleep_duration || 0) - (a.total_sleep_duration || 0))[0]; };
const sample = s => s?.items ? s.items.map((y, i) => ({x: +new Date(s.timestamp) + i * s.interval * 1e3, y: y === 0 ? null : y})) : [];
const bandsOf = d => [...(d.sleep || []).filter(n => n.type !== 'deleted').map(n => ({a: +new Date(n.bedtime_start), b: +new Date(n.bedtime_end), color: '--sleep', name: 'Sleep'})),
  ...(d.workout || []).map(w => ({a: +new Date(w.start_datetime), b: +new Date(w.end_datetime), color: '--active', name: w.label || words(w.activity)})),
  ...(d.session || []).map(w => ({a: +new Date(w.start_datetime), b: +new Date(w.end_datetime), color: '--ready', name: words(w.type)}))];
/* Steps so far, stretched to a whole day. Too early to say in the first hours. */
const pace = v => { const n = new Date(), part = (n.getHours() + n.getMinutes() / 60 - 7) / 14; return v == null || part < .2 ? null : v / Math.min(1, part); };
const scored = k => versusTag(k, ctx.row[k], ctx.base[k]) || '';
const openHeart = (a, b) => { sessionView = [a, b]; location.hash = 'heart'; };
let sessionView = null;

/* While the day is still running the picture fills up with your steps */
const VIEWS = {
  home: homeView,
  history: historyView,
  coach: coachView,
  log: logView,
  gym: gymView, comp: compView,
  async day() {
    const d = await docs('sleep,daily_sleep,daily_readiness,daily_activity,daily_stress,daily_spo2,workout,session,enhanced_tag', day);
    const next = await docs('sleep', addDays(day, 1)); await context();
    const night = mainNight(d.sleep), s = d.daily_sleep[0], r = d.daily_readiness[0], a = d.daily_activity[0], st = d.daily_stress[0];
    const c = new HeartChart({load: heart, interactive: false, height: 270, bands: bandsOf({...d, sleep: [...d.sleep, ...next.sleep]})});
    const t0 = midnight(day), t1 = midnight(addDays(day, 1)), info = el('span', {class: 'soft small'});
    c.onview = (x, y, done) => { const v = c.visible().map(q => q[1]); if (done) info.textContent = v.length ? `${Math.min(...v)} to ${Math.max(...v)} bpm, ${v.length} readings` : ''; };
    c.view(t0, t1);
    const score = (k, n, v, col, note) => el('a', {class: 'score', href: '#' + k, style: `--c:var(--${col})`}, el('span', {}, el('span', {}, badge(k + '_score'), n), v == null ? el('em', {}, day === today() ? 'No score yet' : 'No score') : el('strong', {}, String(v))), meter(v, `var(--${col})`), el('small', {}, v == null ? note : isOpen(k + '_score') ? `Still counting. ${note}` : [scored(k + '_score'), note ? el('span', {class: 'extra'}, note) : null]));
    const mine = await logItems(day);
    return [head(longDay(day)),
      el('section', {class: 'panel'}, el('header', {}, el('h2', {style: '--c:var(--heart)'}, icon('heart'), 'Heart rate through the day'), info), c.canvas,
        el('p', {style: 'margin:12px 0 0'}, el('button', {class: 'btn', onclick: () => openHeart(t0, t1)}, icon('heart', ''), 'Zoom in or find a time'))),
      el('div', {class: 'scores'}, score('sleep', 'Sleep', s?.score, 'sleep', night ? dur(night.total_sleep_duration) + ' asleep' : ''), score('readiness', 'Readiness', r?.score, 'ready', night?.lowest_heart_rate ? `Resting at ${night.lowest_heart_rate} bpm` : ''), score('activity', 'Activity', a?.score, 'active', a ? num(a.steps) + ' steps' : '')),
      standouts(),
      el('div', {class: 'two'},
        panel('Last night', night ? `${clock(night.bedtime_start)} to ${clock(night.bedtime_end)}` : '', night ? night.sleep_phase_5_min ? hypnogram(night) : stageList(night) : el('p', {class: 'empty'}, 'No sleep recorded for this day yet. Open the Oura app on your phone so the ring can upload.')),
        panel('Body', '', facts([['HRV', night?.average_hrv, 'ms'], ['Lowest heart rate', night?.lowest_heart_rate, 'bpm'], ['Breathing', night?.average_breath?.toFixed(1), 'per min'], ['Skin temperature', r?.temperature_deviation == null ? null : signed(r.temperature_deviation, 1), '°C vs normal'],
          ['Blood oxygen', d.daily_spo2[0]?.spo2_percentage?.average?.toFixed(1), '%'], ['High stress', st ? dur(st.stress_high) : null], ['Active calories', a ? num(a.active_calories) : null, 'kcal'], ['Total calories', a ? num(a.total_calories) : null, 'kcal']], true))),
      el('section', {class: 'panel'}, el('header', {}, el('h2', {}, icon('log'), 'Tags and activities'), el('div', {class: 'adds'}, el('button', {class: 'btn', onclick: () => logForm('tag', {a: day === today() ? Date.now() : midnight(day) + 20 * HOUR})}, icon('plus', ''), 'Tag'), el('button', {class: 'btn', onclick: () => logForm('workout', day === today() ? {} : {a: midnight(day) + 17 * HOUR})}, icon('plus', ''), 'Activity'))), mine.length ? el('ul', {class: 'logs flat'}, mine.map(logRow)) : el('p', {class: 'empty'}, 'Nothing added for this day.'))];
  },
  async heart() {
    const [v0, v1] = sessionView || [midnight(day), midnight(addDays(day, 1))]; sessionView = null; const near24 = (await heart(Date.now() - DAY, Date.now())).rows, latest = near24.at(-1); if (latest) livePic.bpm = latest[1];
    const chart = new HeartChart({load: heart, bounds: () => [status.first_day || status.hr_first ? midnight(iso((status.hr_first || noon(status.first_day) / 1e3) * 1e3)) : 0, midnight(addDays(today(), 1))], height: innerWidth < 760 ? 300 : 400, onerror: e => { answer.textContent = e.message; }});
    const answer = el('p', {class: 'answer', 'aria-live': 'polite'}), stats = el('div'), label = el('span', {class: 'soft small'}), table = el('tbody'), csv = el('a', {class: 'btn', download: true}, icon('down', ''), 'Download these readings');
    const f = {date: el('input', {type: 'date', max: today()}), a: el('input', {type: 'time'}), b: el('input', {type: 'time'}), at: el('input', {type: 'time', step: 1})};
    const say = (...k) => answer.replaceChildren(...k);
    const seg = segmented('Length of time shown', [['15m', 15 * MIN], ['1h', HOUR], ['3h', 3 * HOUR], ['6h', 6 * HOUR], ['24h', DAY], ['7d', 7 * DAY], ['30d', 30 * DAY]], s => {
      // Zoom towards the chosen reading, or the newest reading on screen.
      const seen = chart.visible(), mid = chart.cursor ? chart.cursor[0] * 1e3 : chart.b - chart.a > s && seen.length && chart.b > Date.now() ? seen[seen.length - 1][0] * 1e3 - s / 2 : (chart.a + chart.b) / 2; seg.set(s);
      if (s >= DAY) { const end = midnight(addDays(iso(Math.min(chart.b - 1, Date.now())), 1)); chart.glide(end - s, end); } else chart.glide(mid - s / 2, mid + s / 2); });
    const showRows = () => { if (!list.open) return; const v = chart.visible(); table.replaceChildren(...(chart.bucket ? [el('tr', {}, el('td', {colspan: 3}, 'Zoom in to 3 days or less to list single readings.'))] : v.slice(0, 1000).map(r => el('tr', {}, el('td', {}, `${shortDay(r[0] * 1e3)}, ${clock(r[0] * 1e3, true)}`), el('td', {}, `${r[1]} bpm`), el('td', {}, SOURCE[r[2]] || r[2]))))); };
    const list = el('details', {ontoggle: showRows}, el('summary', {}, 'All readings in this range'), el('div', {class: 'scroll'}, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Time'), el('th', {}, 'Heart rate'), el('th', {}, 'State'))), table)));
    let have = '';
    chart.onmove = (a, b) => {
      stats.style.opacity = .4;
      if (document.activeElement !== f.date) f.date.value = iso(a);
      if (document.activeElement !== f.a) f.a.value = `${pad(new Date(a).getHours())}:${pad(new Date(a).getMinutes())}`;
      if (document.activeElement !== f.b) f.b.value = `${pad(new Date(b).getHours())}:${pad(new Date(b).getMinutes())}`;
      label.textContent = b - a === DAY && a === midnight(iso(a)) ? `${longDay(iso(a))}, all day` : iso(a) === iso(b - 1) ? `${longDay(iso(a))}, ${clock(a)} to ${clock(b)}` : `${shortDay(a)}, ${clock(a)} to ${shortDay(b)}, ${clock(b)}`;
      seg.set([15 * MIN, HOUR, 3 * HOUR, 6 * HOUR, DAY, 7 * DAY, 30 * DAY].find(x => Math.abs(x - (b - a)) < Math.max(2e3, x / 500)));
    };
    chart.onview = (a, b, done) => {
      chart.onmove(a, b); stats.style.opacity = 1;
      const v = chart.visible(), k = chart.bucket, n = k ? v.reduce((s, r) => s + r[4], 0) : v.length;
      const avg = k ? v.reduce((s, r) => s + r[1] * r[4], 0) / n : v.reduce((s, r) => s + r[1], 0) / n;
      const lows = v.map(r => k ? r[2] : r[1]), highs = v.map(r => k ? r[3] : r[1]);
      stats.replaceChildren(facts([['Average', n ? Math.round(avg) : null, 'bpm'], ['Lowest', n ? Math.min(...lows) : null, 'bpm'], ['Highest', n ? Math.max(...highs) : null, 'bpm'], ['Readings', n ? num(n) : null]]));
      csv.href = `/api/export?what=heart&from=${Math.floor(a / 1e3)}&to=${Math.ceil(b / 1e3)}`;
      showRows();
      const span = `${iso(a - 2 * DAY)}|${iso(b + 2 * DAY)}`;
      if (done && have !== span && b - a < 40 * DAY) { have = span; docs('sleep,workout,session', ...span.split('|')).then(d => { chart.bands = bandsOf(d); chart.draw(); }).catch(() => {}); }
    };
    const range = () => { if (!f.date.value || !f.a.value || !f.b.value) return; let a = +new Date(`${f.date.value}T${f.a.value}`), b = +new Date(`${f.date.value}T${f.b.value}`); if (b <= a) b = +new Date(`${addDays(f.date.value, 1)}T${f.b.value}`); say(); chart.glide(a, b); };
    f.a.onchange = f.b.onchange = range;
    f.date.onchange = () => { if (!f.date.value) return; const s = chart.b - chart.a, a0 = new Date(chart.a), a = +new Date(`${f.date.value}T${pad(a0.getHours())}:${pad(a0.getMinutes())}`); say(); chart.glide(a, a + s); };
    const find = async e => {
      e.preventDefault(); if (!f.at.value || !f.date.value) return f.at.focus();
      const t = +new Date(`${f.date.value}T${f.at.value}`);
      const {rows} = await heart(t - 12 * HOUR, t + 12 * HOUR);
      if (!rows.length) return say(`No readings within 12 hours of ${clock(t)}.`);
      const r = rows[nearest(rows, t / 1e3, q => q[0])], off = Math.abs(r[0] - t / 1e3), s = Math.max(30 * MIN, off * 2500);
      await chart.view(t - s, t + s); chart.point(r[0] * 1e3);
      say(el('b', {}, `${r[1]} bpm`), ` at ${clock(r[0] * 1e3, true)}`, off < 60 ? '' : `, the closest reading to ${clock(t)} (${Math.round(off / 60)} min away)`);
    };
    setTimeout(() => chart.view(v0, v1));
    return [head('Heart rate', false), latest ? banner('heart', count(latest[1]), 'bpm', `Latest reading, ${iso(latest[0] * 1e3) === today() ? '' : shortDay(latest[0] * 1e3) + ' at '}${clock(latest[0] * 1e3)}. Between ${Math.min(...near24.map(q => q[1]))} and ${Math.max(...near24.map(q => q[1]))} in the last 24 hours.`) : null,
      el('section', {class: 'panel'},
        el('div', {class: 'tools'}, el('label', {class: 'field wide'}, 'Date', f.date), el('label', {class: 'field'}, 'From', f.a), el('label', {class: 'field'}, 'To', f.b),
          el('form', {class: 'tools', style: 'margin:0', onsubmit: find}, el('label', {class: 'field'}, 'Exact time', f.at), el('button', {class: 'btn main'}, 'Find heart rate'))),
        answer, chart.canvas,
        el('div', {class: 'tools', style: 'margin:16px 0 0;align-items:center;justify-content:space-between'}, seg, el('div', {class: 'dates', style: 'width:auto'}, el('button', {class: 'btn', onclick: () => chart.shift(-.5), 'aria-label': 'Earlier'}, icon('left')), el('button', {class: 'btn', onclick: () => chart.shift(.5), 'aria-label': 'Later'}, icon('right')), el('button', {class: 'btn', onclick: () => chart.zoom(1.7), 'aria-label': 'Zoom out'}, icon('minus')), el('button', {class: 'btn', onclick: () => chart.zoom(.6), 'aria-label': 'Zoom in'}, icon('plus')))),
        el('p', {class: 'soft small', style: 'margin:14px 0 0'}, 'Scroll, pinch or double-click to zoom. Drag or flick to move. Breaks in the line are times the ring took no reading. While you are awake and resting, 60 to 100 bpm is the normal adult range, and fit people are often lower.')),
      el('section', {class: 'panel'}, el('header', {}, el('h2', {}, icon('list'), 'In this range'), label), stats),
      el('section', {class: 'panel'}, list, el('p', {style: 'margin:.5rem 0 0'}, csv))];
  },
  async sleep() {
    const d = await docs('sleep,daily_sleep,daily_spo2,sleep_time', day), n = mainNight(d.sleep), s = d.daily_sleep[0], t = d.sleep_time[0]; await context();
    if (!n) return [head('Sleep'), el('p', {class: 'empty'}, 'No sleep recorded for this day. If you wore the ring, open the Oura app on your phone so it can upload.')];
    const a = +new Date(n.bedtime_start), b = +new Date(n.bedtime_end), naps = d.sleep.filter(x => x !== n && !['deleted', 'rest'].includes(x.type));
    const moves = n.movement_30_sec ? Array.from({length: Math.ceil(n.movement_30_sec.length / 10)}, (_, i) => { const c = [...n.movement_30_sec.slice(i * 10, i * 10 + 10)]; return {x: a + (i + .5) * 5 * MIN, y: c.reduce((q, v) => q + (+v - 1), 0)}; }) : [];
    const night = {domain: [a, b], when: x => clock(x), height: 160, gap: 16 * MIN};
    return [head('Sleep'), banner(s?.score ? shotFor('sleep', 'sleep_score', s.score) : shotFor('sleep', 'total_sleep', n.total_sleep_duration), ...(s?.score ? [count(s.score), 'sleep', `${dur(n.total_sleep_duration)} asleep, ${clock(a)} to ${clock(b)}`, scored('sleep_score')] : [dur(n.total_sleep_duration), 'asleep', `${clock(a)} to ${clock(b)}`, tagOf(verdictOf('total_sleep'))])),
      el('section', {class: 'panel'}, el('header', {}, el('h2', {style: '--c:var(--sleep)'}, icon('sleep'), 'Sleep stages')), n.sleep_phase_5_min ? [hypnogram(n), el('div', {style: 'height:1.2rem'})] : null, stageList(n)),
      await sleepDebt(),
      n.heart_rate || n.hrv ? el('div', {class: 'two'}, panel('Heart rate', n.lowest_heart_rate ? `Lowest ${n.lowest_heart_rate} bpm, average ${num(n.average_heart_rate)}` : '', plot(sample(n.heart_rate), {...night, color: 'var(--heart)', label: 'Heart rate overnight', fmt: v => Math.round(v) + ' bpm', pad: 2})),
        panel('HRV', n.average_hrv ? `Average ${n.average_hrv} ms` : '', plot(sample(n.hrv), {...night, color: 'var(--ready)', label: 'HRV overnight', fmt: v => Math.round(v) + ' ms', pad: 3}))) : null,
      el('div', {class: 'two'}, panel(s?.score ? `Sleep score ${s.score}` : 'Sleep score', scored('sleep_score'), contributors(s?.contributors, 'var(--sleep)', parts('daily_sleep'))),
        panel('Details', '', facts([['Time in bed', dur(n.time_in_bed)], ['Efficiency', n.efficiency, '%'], ['Awake', dur(n.awake_time)], ['Time to fall asleep', dur(n.latency)], ['Breathing', n.average_breath?.toFixed(1), 'per min'], ['Blood oxygen', d.daily_spo2[0]?.spo2_percentage?.average?.toFixed(1), '%'], ['Breathing disturbance', d.daily_spo2[0]?.breathing_disturbance_index], t?.optimal_bedtime ? ['Suggested bedtime', `${clock(midnight(day) + t.optimal_bedtime.start_offset * 1e3)} to ${clock(midnight(day) + t.optimal_bedtime.end_offset * 1e3)}`] : null], true))),
      moves.length ? panel('Movement', 'Taller means more restless', plot(moves, {...night, bars: true, height: 110, color: 'var(--soft)', label: 'Movement overnight', fmt: v => v < 1 ? 'Still' : v < 6 ? 'Some movement' : 'Restless', tick: () => ''})) : null,
      naps.length ? panel('Naps', '', el('table', {}, el('tbody', {}, naps.map(x => el('tr', {}, el('td', {}, `${clock(x.bedtime_start)} to ${clock(x.bedtime_end)}`), el('td', {}, dur(x.total_sleep_duration))))))) : null,
      await nightTable(), await spark([['total_sleep', 'Time asleep'], ['deep', 'Deep sleep']])];
  },
  async readiness() {
    const d = await docs('daily_readiness,sleep', day), r = d.daily_readiness[0], n = mainNight(d.sleep); await context();
    return [head('Readiness'), r?.score ? banner(shotFor('ready', 'readiness_score', r.score), count(r.score), 'readiness', ['Your body is asking for an easier day.', 'Not fully recovered. Keep something in reserve today.', 'Enough recovery for a normal day.', 'Well recovered. You can take on a lot today.', 'Your body looks ready for a demanding day.'][rank('readiness_score', r.score) - 1], scored('readiness_score')) : banner(shotFor('ready', 'readiness_score', null), null, null, 'No readiness score for this day.'), el('div', {class: 'two'}, panel('Body signals', 'Overnight',
        facts([['Lowest heart rate', n?.lowest_heart_rate, 'bpm'], ['HRV', n?.average_hrv, 'ms'], ['Skin temperature', r?.temperature_deviation == null ? null : signed(r.temperature_deviation, 2), '°C'], ['Breathing', n?.average_breath?.toFixed(1), 'per min']], true)),
        panel('What went into it', 'The notch is your median', contributors(r?.contributors, 'var(--ready)', parts('daily_readiness')))), await spark([['hrv', 'HRV'], ['rhr', 'Lowest heart rate']]), await spark([['temp', 'Skin temperature vs normal'], ['readiness_score', 'Readiness']])];
  },
  async activity() {
    const d = await docs('daily_activity,workout', day), a = d.daily_activity[0], month = (await docs('workout', addDays(day, -29), day)).workout; await context();
    if (!a) return [head('Activity'), el('p', {class: 'empty'}, 'No activity recorded for this day.')];
    const m = sample(a.met), half = []; // average intensity per 15 minutes
    for (let i = 0; i < m.length; i += 15) { const c = m.slice(i, i + 15).filter(p => p.y != null); half.push({x: m[i].x + 7.5 * MIN, y: c.length ? c.reduce((s, p) => s + p.y, 0) / c.length : null}); }
    return [head('Activity'), banner(a.score ? shotFor('active', 'activity_score', a.score) : shotFor('active', 'steps', isOpen('steps') ? pace(a.steps) : a.steps), count(a.steps || 0), 'steps', [a.equivalent_walking_distance ? `About ${(a.equivalent_walking_distance / 1000).toFixed(1)} km of walking` : '', a.active_calories ? `${num(a.active_calories)} active kcal` : '', a.score ? `activity score ${a.score}` : ''].filter(Boolean).join(', ') + (isOpen('steps') ? '. Still counting.' : ''), tagOf(verdictOf('steps'))), el('section', {class: 'panel'}, el('header', {}, el('h2', {style: '--c:var(--active)'}, icon('steps'), 'Movement through the day')), plot(half.map(p => ({...p, y: p.y && Math.max(0, p.y - .8)})), {bars: true, domain: half.length ? [half[0].x, half[0].x + DAY - 15 * MIN] : null, color: 'var(--active)', label: 'Movement through the day', when: x => clock(x), fmt: v => `${(v + .8).toFixed(1)} METs`, tick: () => '', height: 170, empty: 'No movement detail for this day.'}), half.length ? el('p', {class: 'soft small', style: 'margin:.5rem 0 0'}, `Movement intensity in 15 minute steps. Oura counts an activity day from ${clock(m[0].x).replace(':00', '')} to ${clock(m[0].x).replace(':00', '')}.`) : null),
      el('div', {class: 'two'}, panel('Day in numbers', '', facts([['Active calories', num(a.active_calories), a.target_calories ? `of ${num(a.target_calories)}` : ''], ['Total calories', num(a.total_calories), 'kcal'], ['Walking equivalent', a.equivalent_walking_distance == null ? null : (a.equivalent_walking_distance / 1000).toFixed(1), 'km'], ['High activity', dur(a.high_activity_time)], ['Medium activity', dur(a.medium_activity_time)], ['Low activity', dur(a.low_activity_time)], ['Sitting', dur(a.sedentary_time)], ['Inactivity alerts', a.inactivity_alerts]], true)),
        panel('What went into the score', 'The notch is your median', contributors(a.contributors, 'var(--active)', isOpen('steps') ? {} : parts('daily_activity')))),
      workouts(month.reverse(), 'Workouts in the last 30 days'), await spark([['steps', 'Steps'], ['active_cal', 'Active calories']])];
  },
  async body() {
    const d = await docs('daily_stress,daily_resilience,daily_spo2,daily_cardiovascular_age', day), wide = await docs('vO2_max,daily_cardiovascular_age', addDays(day, -90), day), st = d.daily_stress[0], re = d.daily_resilience[0], age = d.daily_cardiovascular_age[0] || wide.daily_cardiovascular_age.at(-1), vo = wide.vO2_max.at(-1); await context();
    return [head('Stress and body'), st?.stress_high != null ? banner({'': 'body-low', '-mid': 'body-mid', '-low': 'body'}[ctx.base.stress ? level('stress', st.stress_high, ctx.base.stress) : st.stress_high < 3600 ? '' : st.stress_high < 7200 ? '-mid' : '-low'], dur(st.stress_high), 'of high stress', `${dur(st.recovery_high || 0)} of recovery${isOpen('stress') ? ' so far today' : ' that day'}`, tagOf(verdictOf('stress'))) : banner('body', null, null, 'No stress reading for this day yet.'), el('div', {class: 'two'}, panel('Daytime stress', st?.day_summary ? words(st.day_summary) + ' day' : '', facts([['High stress', st ? dur(st.stress_high) : null], ['Recovery', st ? dur(st.recovery_high) : null]], true)),
      panel('Resilience', re?.level ? words(re.level) : 'Needs about two weeks of data', contributors(re?.contributors, 'var(--ready)', parts('daily_resilience')))),
      panel('Heart health and oxygen', '', facts([['Cardiovascular age', age?.vascular_age, 'years'], ['Pulse wave velocity', age?.pulse_wave_velocity?.toFixed(1), 'm/s'], ['Cardio capacity (VO2 max)', vo?.vo2_max, vo ? shortDay(noon(vo.day)) : ''], ['Blood oxygen', d.daily_spo2[0]?.spo2_percentage?.average?.toFixed(1), '%'], ['Breathing disturbance', d.daily_spo2[0]?.breathing_disturbance_index]], true)),
      await spark([['stress', 'High stress'], ['recovery', 'Recovery time']]), await spark([['spo2', 'Blood oxygen'], ['breath', 'Breathing rate']]), await spark([['heart_age', 'Cardiovascular age'], ['vo2', 'Cardio capacity']])];
  },
  async trends() {
    const out = el('div'), pick = (label, k, set, none) => picker(label, [...(none ? [['', 'Nothing']] : []), ...Object.entries(METRIC).map(([m, v]) => [m, v.name])], k, v => { set(v); fill(); });
    const block = (k, rows, cut, end) => {
      const M = METRIC[k], g = ideals()[k], cur = rows.filter(r => r.day >= cut && r[k] != null && !(r.day === end && OPEN.includes(k))), old = rows.filter(r => r.day < cut && r[k] != null), avg = l => l.length ? mean(l.map(r => r[k])) : null, by = new Map(rows.map(r => [r.day, r[k]]));
      const A = avg(cur), pts = []; for (let i = 0; i < trend.days; i++) { const x = addDays(cut, i); pts.push({x: noon(x), y: by.get(x) ?? null}); }
      const smooth = pts.map((p, i) => { const w = pts.slice(Math.max(0, i - 6), i + 1).filter(q => q.y != null); return {x: p.x, y: w.length > 2 ? mean(w.map(q => q.y)) : null}; });
      const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => [n, avg(cur.filter(r => (new Date(r.day + 'T12:00').getDay() + 6) % 7 === i))]), min = cur.length && cur.reduce((a, b) => b[k] < a[k] ? b : a), max = cur.length && cur.reduce((a, b) => b[k] > a[k] ? b : a);
      // Compare with the period before, or with the first half when there is not enough history.
      const full = old.length >= cur.length * .6, h = cur.length >> 1, was = full ? avg(old) : cur.length >= 8 ? avg(cur.slice(0, h)) : null, is = full ? A : avg(cur.slice(h)), u = usual(cur, k);
      const c = was != null ? change(k, is, was, u?.sd) : null, j = A != null && g ? judge(k, A) : null, diff = was != null ? Math.abs(is - was) : 0;
      return panel(M.name, M.bars ? '' : 'Thin line is each day, thick line is the 7 day average',
        plot(pts, {domain: [noon(cut), noon(end)], color: M.color, bars: M.bars, smooth: M.bars ? null : smooth, join: true, label: M.name, fmt: M.fmt, tick: M.tick, unit: M.tick === hrs ? 3600 : 1, height: 250, zero: k === 'temp', pad: k === 'temp' ? .1 : .5, band: g && [g.lo, g.hi]}),
        g ? el('p', {class: 'soft small', style: 'margin:.6rem 0 0'}, `Green area: ${g.normal ? 'normal' : 'ideal'}${profile().age ? ' for your age' : ''}, ${g.text}`) : null,
        c ? el('p', {class: 'call'}, tagOf(c), el('span', {class: 'soft'}, c.way === 'flat' ? (full ? 'compared with the period before' : 'across this period') : `by ${M.fmt(diff)} ${full ? 'compared with the period before' : 'since the first half of this period'}`)) : null,
        WHY[k] ? el('p', {class: 'why', style: 'margin-bottom:1.2rem'}, WHY[k]) : null,
        cur.length ? facts([['Average', M.fmt(A)], full ? ['Before that', M.fmt(avg(old))] : null, ['Lowest', M.fmt(min[k]), shortDay(noon(min.day))], ['Highest', M.fmt(max[k]), shortDay(noon(max.day))]]) : null, j ? el('p', {style: 'margin:.7rem 0 0'}, 'Your average: ', tagOf(j)) : null,
        cur.length > 13 ? el('details', {style: 'margin-top:.6rem'}, el('summary', {}, 'Average by weekday'), el('table', {}, el('tbody', {}, week.map(([n, v]) => el('tr', {}, el('td', {}, n), el('td', {}, v == null ? '-' : M.fmt(v))))))) : null);
    };
    let turn = 0;
    const seg = segmented('Period', [['2w', 14], ['1m', 30], ['3m', 90], ['6m', 180], ['1y', 365], ['3y', 1095]], n => { trend.days = n; fill(); });
    const fill = async () => { const n = ++turn, end = today(), cut = addDays(end, -trend.days + 1); seg.set(trend.days); const rows = await api(`daily?from=${addDays(end, -trend.days * 2 + 1)}&to=${end}`); if (n !== turn) return; out.replaceChildren(...[block(trend.metric, rows, cut, end), trend.second && trend.second !== trend.metric ? block(trend.second, rows, cut, end) : null].filter(Boolean)); };
    await fill();
    return [head('Trends', false), await (async () => { const r = recap(await coachData(), 30); return banner('trends', null, null, r.title, el('p', {}, r.text + ' Last 30 days against the 90 before.')); })(), el('div', {class: 'tools'}, el('div', {class: 'field'}, 'Show', pick('Number to show', trend.metric, v => trend.metric = v)), el('div', {class: 'field'}, 'Compare with', pick('Number to compare with', trend.second, v => trend.second = v, true)), seg), out];
  },
  guide: guideView,
  async settings() {
    const msg = {expired: 'That sign-in took too long. Press Connect again.', denied: 'Access was not approved on Oura. Press Connect to try again.', keys: 'Oura did not accept the sign-in. Check that the Client ID and Client Secret are correct, save them again, then press Connect.'}[new URLSearchParams(location.search).get('problem')];
    const id = el('input', {type: 'text', autocomplete: 'off', spellcheck: 'false'}), sec = el('input', {type: 'password', autocomplete: 'off'}), note = el('p', {class: 'small', role: 'alert', style: 'margin:0'});
    const save = async e => { e.preventDefault(); try { await api('keys', {client_id: id.value, client_secret: sec.value}); location.href = '/connect'; } catch (x) { note.textContent = x.message; } };
    const form = el('form', {onsubmit: save, style: 'display:grid;gap:14px;max-width:460px'}, el('label', {class: 'field'}, 'Client ID', id), el('label', {class: 'field'}, 'Client Secret', sec), note, el('div', {}, el('button', {class: 'btn main'}, 'Save and connect')));
    const theme = picker('Theme', [['black', 'Black (OLED)'], ['light', 'Light'], ['auto', 'Match this device']], store.get('theme') || 'black', v => { store.set('theme', v); setTheme(); });
    const fail = el('p', {class: 'small', role: 'alert', style: 'margin:.6rem 0 0'});
    const gone = Object.keys(status.missing || {});
    const stopper = () => el('button', {class: 'btn', onclick: async () => { try { await api('quit', {}); clearTimeout(poll.t); main.replaceChildren(head('Pulse is stopped', false), el('p', {}, 'You can close this page. To start it again, open Pulse the same way as before.')); } catch (e) { fail.textContent = e.message; } }}, 'Stop Pulse');
    return [head(status.connected ? 'Settings' : 'Connect your ring', false), msg ? el('div', {class: 'banner err'}, msg) : null,
      status.demo ? null : !status.local ? panel('Connection', '', el('p', {}, 'Connect or disconnect on the computer that runs the app.')) :
        status.connected ? panel('Oura account', 'Connected', facts([['Heart rate readings', num(status.hr_count)], ['History from', status.first_day ? new Date(status.first_day + 'T12:00').toLocaleDateString([], {day: 'numeric', month: 'short', year: 'numeric'}) : '-'], ['Ring software', status.ring?.firmware_version]]), el('p', {class: 'soft', style: 'margin:16px 0'}, status.history_done ? 'All of your available history is saved on this computer.' : 'Your older history is still being copied. You can use the app while this runs.'),
          gone.length ? el('p', {class: 'soft'}, 'Oura did not provide: ' + gone.map(words).join(', ') + '.') : null, el('button', {class: 'btn', onclick: async () => { await api('disconnect', {}); await poll(); render(); }}, 'Disconnect')) :
        panel('Oura keys', '', el('ol', {}, el('li', {}, 'Open your application on ', el('a', {href: 'https://cloud.ouraring.com/oauth/applications', target: '_blank', rel: 'noopener'}, 'Oura’s developer page'), '.'), el('li', {}, 'Check that its redirect URI is exactly ', el('code', {}, status.redirect), '.'), el('li', {}, 'Copy the two keys here. They are saved only on this computer.')), form, status.has_keys ? el('p', {style: 'margin:16px 0 0'}, 'Keys already saved? ', el('a', {href: '/connect'}, 'Connect with them')) : null),
      status.connected ? panel('Your data', '', el('p', {}, 'Download everything as spreadsheet files.'), el('div', {class: 'tools', style: 'margin:0'}, el('a', {class: 'btn', href: '/api/export?what=daily', download: true}, 'Daily numbers'), el('a', {class: 'btn', href: '/api/export?what=heart', download: true}, 'All heart rate readings'), el('a', {class: 'btn', href: '/api/export?what=log', download: true}, 'Activities and tags'))) : null,
      status.connected ? gymSettings() : null, status.connected ? renphoSettings() : null, status.connected ? aiSettings() : null, status.connected ? mcpSettings() : null,
      status.connected ? panel('About you', 'Used for the ideal ranges', el('div', {class: 'tools', style: 'margin:0'},
        el('label', {class: 'field'}, 'Age', el('input', {type: 'number', min: 1, max: 110, inputmode: 'numeric', value: profile().age, onchange: e => store.set('age', e.target.value)})),
        el('label', {class: 'field'}, 'Sex', el('select', {onchange: e => store.set('sex', e.target.value)}, [['', 'Not set'], ['male', 'Male'], ['female', 'Female']].map(([v, n]) => el('option', {value: v, selected: profile().sex === v}, n)))),
        el('div', {class: 'field'}, 'Sleep need, from the Oura app', needPicker(() => render(true)))), el('p', {class: 'soft small', style: 'margin:.8rem 0 0'}, 'Filled in from your Oura profile when available. Changes are kept in this browser.')) : null,
      status.startup != null ? panel('Start with Windows', status.startup ? 'On' : 'Off', el('p', {class: 'soft'}, 'Pulse starts hidden when you sign in, with no window. Open it any time at ', el('code', {}, location.host.startsWith('localhost') ? location.host : 'localhost:8765'), '.'), el('div', {class: 'tools', style: 'margin:0'},
        el('button', {class: 'btn main', onclick: async () => { try { await api('startup', {on: !status.startup}); await poll(); render(true); } catch (e) { fail.textContent = e.message; } }}, status.startup ? 'Turn off' : 'Turn on'), stopper()), fail) : status.local ? panel('Stop Pulse', '', el('p', {class: 'soft'}, 'Pulse keeps running in the background after you close this page, so new data keeps arriving.'), stopper(), fail) : null,
      panel('Appearance', '', el('div', {class: 'field', style: 'justify-items:start'}, 'Theme', theme)), el('p', {class: 'soft small'}, 'Pulse is not made by Oura and is not a medical device.')];
  },
};
const C = {h: 'var(--heart)', s: 'var(--sleep)', r: 'var(--ready)', a: 'var(--active)'}, unit = (u, d = 0) => v => `${v.toFixed(d)}${u === '%' ? '' : ' '}${u}`.trim(), hrs = v => (v / 3600).toFixed(v % 3600 ? 1 : 0) + 'h';
const METRIC = {sleep_score: {name: 'Sleep score', color: C.s, fmt: unit('')}, readiness_score: {name: 'Readiness score', color: C.r, fmt: unit('')}, activity_score: {name: 'Activity score', color: C.a, fmt: unit('')}, hrv: {name: 'HRV', short: v => String(Math.round(v)), color: C.r, fmt: unit('ms')}, rhr: {name: 'Lowest heart rate', short: v => String(Math.round(v)), color: C.h, fmt: unit('bpm')}, sleep_hr: {name: 'Average sleeping heart rate', color: C.h, fmt: unit('bpm')},
  total_sleep: {name: 'Time asleep', color: C.s, fmt: dur, tick: hrs, bars: true}, deep: {name: 'Deep sleep', color: C.s, fmt: dur, tick: hrs, bars: true}, rem: {name: 'REM sleep', color: C.s, fmt: dur, tick: hrs, bars: true}, light: {name: 'Light sleep', color: C.s, fmt: dur, tick: hrs, bars: true}, awake: {name: 'Time awake in bed', color: C.s, fmt: dur, tick: hrs, bars: true}, efficiency: {name: 'Sleep efficiency', color: C.s, fmt: unit('%')}, latency: {name: 'Time to fall asleep', color: C.s, fmt: dur, tick: v => Math.round(v / 60) + 'm', bars: true}, breath: {name: 'Breathing rate', color: C.s, fmt: unit('per min', 1)},
  temp: {name: 'Skin temperature vs normal', color: C.h, fmt: unit('°C', 2)}, steps: {name: 'Steps', color: C.a, fmt: v => num(v), short: v => (Math.floor(v / 100) / 10).toFixed(1) + 'k', tick: v => v >= 1000 ? v / 1000 + 'k' : v, bars: true}, active_cal: {name: 'Active calories', short: v => num(v), color: C.a, fmt: v => num(v) + ' kcal', bars: true}, total_cal: {name: 'Total calories', color: C.a, fmt: v => num(v) + ' kcal', bars: true}, sedentary: {name: 'Time sitting', color: C.a, fmt: dur, tick: hrs, bars: true},
  stress: {name: 'High stress time', color: C.h, fmt: dur, tick: hrs, bars: true}, recovery: {name: 'Recovery time', color: C.r, fmt: dur, tick: hrs, bars: true}, spo2: {name: 'Blood oxygen', color: C.r, fmt: unit('%', 1)}, breathing: {name: 'Breathing disturbance', color: C.r, fmt: unit('')}, heart_age: {name: 'Cardiovascular age', color: C.h, fmt: v => `${Math.round(v)} ${Math.round(v) === 1 ? 'year' : 'years'}`}, pwv: {name: 'Pulse wave velocity', color: C.h, fmt: unit('m/s', 2)}, vo2: {name: 'Cardio capacity (VO2 max)', color: C.h, fmt: unit('')}};
const SICON = {total_sleep: 'sleep', deep: 'sleep', hrv: 'wave', rhr: 'heart', temp: 'temp', readiness_score: 'readiness', steps: 'steps', active_cal: 'flame', stress: 'stress', recovery: 'readiness', spo2: 'drop', breath: 'wind', heart_age: 'body', vo2: 'run'};
function stageList(n) {
  const all = [n.awake_time, n.rem_sleep_duration, n.light_sleep_duration, n.deep_sleep_duration], total = all.reduce((x, y) => x + (y || 0), 0); if (!total) return el('p', {class: 'empty'}, 'No sleep stages for this night.');
  return el('div', {}, el('div', {class: 'stack'}, all.map((v, i) => el('i', {style: `--c:var(--s${4 - i});flex:${v || 0}`}))), el('div', {class: 'stages'}, ['Awake', 'REM', 'Light', 'Deep'].flatMap((k, i) => [el('i', {style: `--c:var(--s${4 - i})`}), el('span', {}, k), el('b', {}, dur(all[i])), el('span', {class: 'soft'}, Math.round((all[i] || 0) / total * 100) + '%')])));
}
/* The few things most worth knowing about this day */
function standouts() {
  const page = {total_sleep: 'sleep', efficiency: 'sleep', latency: 'sleep', hrv: 'readiness', rhr: 'readiness', temp: 'readiness', steps: 'activity', stress: 'body', spo2: 'body'}, found = [];
  for (const k in page) {
    const v = ctx.row[k], b = ctx.base[k], j = verdictOf(k); if (!j) continue;
    const z = b ? (v - b.m) / b.sd : 0; if (k === 'temp' ? Math.abs(z) < 2 : j.tone === 'plain') continue;
    if (j.tone === 'good' && ['spo2', 'latency', 'efficiency'].includes(k)) continue; // only worth a line when off
    const g = ideals()[k]; found.push({j, k, z: Math.abs(z), text: `${METRIC[k].name}: ${METRIC[k].fmt(v)}`, note: g ? j.tone === 'good' ? `In the ${g.normal ? 'normal' : 'ideal'} range of ${g.text}.` : `${j.text}. ${g.normal ? 'Normal' : 'Ideal'} is ${g.text}.` : b ? `${j.text} of ${METRIC[k].fmt(b.m)}.${DIR[k] ? DIR[k] > 0 ? ' Higher is usually better.' : ' Lower is usually better.' : ''}` : j.text});
  }
  const list = [...found.filter(f => f.j.tone !== 'good').sort((a, b) => b.z - a.z).slice(0, 3), ...found.filter(f => f.j.tone === 'good').sort((a, b) => b.z - a.z).slice(0, 2)];
  return ctx.row.day ? panel('What stands out', 'Compared with ideal ranges and your last 60 days', list.length ? el('ul', {class: 'notes'}, list.map(f => el('li', {}, el('span', {class: f.j.tone}, icon(f.j.tone)), el('a', {href: '#' + page[f.k]}, el('div', {}, el('strong', {}, f.text), el('span', {}, f.note)))))) : el('p', {class: 'empty'}, 'Nothing unusual. Your numbers are close to your normal.')) : null;
}
async function spark(list) {
  const from = addDays(day, -29), rows = await api(`daily?from=${from}&to=${day}`);
  return el('div', {class: 'two'}, list.map(([k, name]) => { const M = METRIC[k]; const pts = rows.map(r => ({x: noon(r.day), y: r[k] ?? null})); const v = rows.filter(r => r[k] != null && !(r.day === today() && OPEN.includes(k))).map(r => r[k]), c = v.length >= 14 ? change(k, mean(v.slice(-7)), mean(v.slice(0, -7)), usual(rows, k)?.sd) : null; return el('section', {class: 'panel'}, el('header', {}, el('h2', {}, hued(SICON[k]), name), c ? tagOf(c) : el('span', {class: 'soft small'}, 'Last 30 days')), plot(pts, {domain: [noon(from), noon(day)], color: M.color, bars: M.bars, join: true, label: `${name}, last 30 days`, fmt: M.fmt, tick: M.tick, unit: M.tick === hrs ? 3600 : 1, height: 150, zero: k === 'temp', pad: k === 'temp' ? .1 : .5})); }));
}
function workouts(list, title = 'Workouts') {
  return panel(title, list.length ? 'Open one to see its heart rate' : '', list.length ? el('ul', {class: 'rows scroll'}, list.map(w => { const a = +new Date(w.start_datetime), b = +new Date(w.end_datetime); return el('li', {}, el('a', {href: '#heart', onclick: () => { sessionView = [a - 10 * MIN, b + 10 * MIN]; }}, el('div', {style: 'min-width:0'}, el('strong', {}, w.label || words(w.activity)), el('span', {}, `${shortDay(a)}, ${clock(a)}`)), el('span', {style: 'text-align:right'}, [dur((b - a) / 1e3), w.distance ? (w.distance / 1000).toFixed(1) + ' km' : '', w.calories ? num(w.calories) + ' kcal' : ''].filter(Boolean).join(', ')))); })) : el('p', {class: 'empty'}, 'No workouts in this period.'));
}

async function render(keep, way = 0) {
  const n = ++run; const held = document.activeElement?.dataset?.f; let p = location.hash.slice(1) || 'home'; if (!VIEWS[p]) p = 'home'; if (!status.connected && p !== 'settings') p = 'settings';
  const moved = p !== page; page = p; main.dataset.page = p; tip.hide(); drawNav(); document.title = `${PAGES[p] || 'More'} - Pulse`;
  let kids; try { kids = await VIEWS[p](); } catch (e) { kids = [head(PAGES[p] || 'Pulse'), el('div', {class: 'banner err'}, e.message)]; }
  if (n !== run) return;
  const top = scrollY, slot = el('div', {class: 'slot'}); slot.append(...[status.demo ? el('div', {class: 'banner'}, 'This is made-up sample data. Start the app without --demo to see your own.') : status.error ? el('div', {class: 'banner err'}, status.error.startsWith('Could not reach Oura') ? 'Could not reach Oura. Check your internet connection. Pulse keeps trying, and your saved data still works.' : status.error, status.error.includes('connect again') ? el('span', {}, ' ', el('a', {href: '#settings'}, 'Open Settings')) : null) : status.connected && !status.history_done && status.busy ? el('div', {class: 'banner'}, status.note + '. You can use the app while this runs.') : null].filter(Boolean));
  paint(); main.replaceChildren(...[slot, ...kids].filter(Boolean));
  if (moved) { scrollTo(0, 0); if (!keep) main.focus({preventScroll: true}); }
  else { scrollTo(0, top); if (held) main.querySelector(`[data-f=${held}]:not(:disabled)`)?.focus({preventScroll: true}); }
  // New days arrive from the side you are heading to; the header stays put.
  main.classList.toggle('fresh', (moved || !!way) && !calm());
  if ((moved || way) && !calm()) { let i = 0; for (const k of main.querySelectorAll(':scope > :not(.head,.slot,.grid,.two,.scores,.sky), .two > *, .scores > *, .tile')) !(render.morph && k.matches('.scene')) && k.animate([{opacity: 0, transform: way ? `translateX(${way * 26}px)` : 'scale(.94)', filter: way ? 'none' : 'blur(6px)'}, {opacity: 1, transform: 'none', filter: 'none'}], {duration: way ? 340 : 460, delay: way ? 0 : Math.min(i++, 14) * 32, fill: 'backwards', easing: 'cubic-bezier(.2,.85,.25,1)'}); }
  if (moved) waitToSee(main);
}
async function poll() {
  const now = today(); if (poll.day && poll.day !== now && day === poll.day) { day = now; if (page) render(true); } poll.day = now;
  const before = status; try { status = await api('status'); } catch (e) { status = {...status, error: e.message}; }
  // The sleep need set on any device counts everywhere. One set before Pulse kept it on the computer is handed over once.
  if ('my_need' in status) { const mine = store.get('need') || ''; if (status.my_need == null && +mine && !store.get('needkept')) keepNeed(+mine); else if (String(status.my_need ?? '') !== mine) store.set('need', String(status.my_need ?? '')); store.set('needkept', '1'); }
  drawNav();
  const fresh = before.last_sync !== status.last_sync || before.connected !== status.connected || before.error !== status.error || before.gym?.synced !== status.gym?.synced && page === 'gym';
  // Never redraw while someone is using the heart rate explorer or typing keys.
  if (before.redirect && fresh && !['heart', 'settings', 'trends', 'guide', 'history', 'coach'].includes(page) && !(page === 'home' && editing) && !document.querySelector('main input:focus')) render(true);
  clearTimeout(poll.t); poll.t = setTimeout(poll, status.busy ? 4000 : 60000);
}
function setTheme() { if (!store.get('v3')) { store.set('v3', '1'); if (store.get('theme') !== 'light') store.set('theme', 'black'); } paint(); if (page) render(true); }
/* The Assistant sits on a dark picture, so it is always dark */
function paint() { let t = store.get('theme') || 'black'; if (t === 'dark') t = 'black'; if (t === 'auto') t = matchMedia('(prefers-color-scheme:dark)').matches ? 'black' : 'light'; document.documentElement.dataset.theme = page === 'coach' ? 'black' : t; document.querySelector('meta[name=theme-color]').content = css('--bg'); }
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', setTheme);
/* A picture card you press grows into the picture at the top of the page it opens */
let pressed = null; document.addEventListener('click', e => { const c = e.target.closest('.picture'); pressed = c && !e.ctrlKey && !e.metaKey && !e.shiftKey && c.getAttribute('href') !== location.hash ? c.querySelector('.shot') : null; }, true);
addEventListener('hashchange', () => {
  const from = pressed; pressed = null; if (!from?.isConnected || !document.startViewTransition || calm()) return render();
  from.style.viewTransitionName = 'hero'; const t = document.startViewTransition(async () => { render.morph = true; await render(); render.morph = false; const to = main.querySelector('.scene'); if (to) { to.style.viewTransitionName = 'hero'; render.hero = to; } });
  t.finished.finally(() => { if (render.hero) render.hero.style.viewTransitionName = ''; render.hero = null; from.style.viewTransitionName = ''; }).catch(() => {}); t.ready.catch(() => {});
});
setTheme(); poll().then(async () => { render(true); });
addEventListener('scroll', () => main.classList.toggle('scrolled', scrollY > 6), {passive: true});
document.addEventListener('touchstart', () => {}, {passive: true}); // lets iPhones show the pressed state at once
