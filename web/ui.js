'use strict';
const near = (k, v, g) => { const low = g.lo != null && v < g.lo, d = Math.abs(v - (low ? g.lo : g.hi)); return d < (STEP[k] || 0) ? (low ? 'Just short' : 'Just over') : `${METRIC[k].fmt(d)} ${low ? 'short' : 'over'}`; };

/* A menu that grows out of its button and always shows what is chosen */
function picker(label, options, value, choose) {
  const button = el('button', {class: 'btn pick', type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': label}); let now = value, menu = null;
  const face = () => { const o = options.find(x => x[0] === now) || options[0]; button.replaceChildren(...[badge(o[0]), el('span', {}, o[1]), icon('fold', 'ic fold')].filter(Boolean)); };
  const close = back => { if (!menu) return; const m = menu; menu = null; button.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); removeEventListener('scroll', gone, true); if (back) button.focus({preventScroll: true}); const from = getComputedStyle(m), a = calm() ? null : m.animate([{opacity: from.opacity, transform: from.transform}, {opacity: 0, transform: 'scale(.9)'}], {duration: 150, easing: 'ease-in'}); a ? a.onfinish = () => m.remove() : m.remove(); };
  const out = e => { if (menu && !menu.contains(e.target) && !button.contains(e.target)) close(); }, gone = e => { if (menu && !menu.contains(e.target)) close(); };
  const open = () => {
    menu = el('div', {class: 'menu', role: 'listbox', 'aria-label': label}, options.map(([v, n]) => el('button', {type: 'button', role: 'option', 'aria-selected': String(v === now), onclick: () => { now = v; face(); close(true); choose(v); }}, badge(v) || el('span', {class: 'glyph'}), el('span', {}, n), v === now ? icon('good') : null)));
    document.body.append(menu); const r = button.getBoundingClientRect(), h = Math.min(menu.scrollHeight, 420), up = r.bottom + h + 12 > innerHeight && r.top > innerHeight - r.bottom;
    menu.style.maxHeight = Math.max(180, (up ? r.top : innerHeight - r.bottom) - 20) + 'px'; menu.style.minWidth = r.width + 'px'; menu.style.left = Math.max(10, Math.min(innerWidth - menu.offsetWidth - 10, r.left)) + 'px'; up ? menu.style.bottom = innerHeight - r.top + 6 + 'px' : menu.style.top = r.bottom + 6 + 'px';
    menu.style.transformOrigin = `${Math.max(0, r.left - parseFloat(menu.style.left) + 30)}px ${up ? '100%' : '0'}`; button.setAttribute('aria-expanded', 'true');
    if (!calm()) menu.animate([{opacity: 0, transform: 'scale(.82)', filter: 'blur(8px)'}, {opacity: 1, transform: 'none', filter: 'none'}], {duration: 330, easing: css('--spring')});
    const on = menu.querySelector('[aria-selected=true]') || menu.firstChild; on.focus({preventScroll: true}); on.scrollIntoView({block: 'nearest'});
    menu.addEventListener('keydown', e => { const all = [...menu.children], i = all.indexOf(document.activeElement), to = {ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1}[e.key]; if (to != null) { e.preventDefault(); all[(to + all.length) % all.length].focus(); } if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); } });
    addEventListener('pointerdown', out, true); addEventListener('scroll', gone, true);
  };
  button.addEventListener('click', () => menu ? close(true) : open()); face(); return button;
}

/* Red to green, from quality() */
const tone = t => Math.abs(t) < .1 ? 'var(--even)' : `color-mix(in oklab, var(${t > 0 ? '--better' : '--worse'}) ${Math.round(22 + Math.abs(t) * 78)}%, var(--even))`;
const apart = (k, v, base) => { const d = v - base.m; return Math.abs(d) < (STEP[k] || 0) / 2 ? 'Same as your median' : `${METRIC[k].fmt(Math.abs(d))} ${d > 0 ? 'above' : 'below'} your median`; };
/* Tag for one number: the colour says if it is good, the text how it compares with your median */
function versusTag(k, v, base) {
  const fixed = worth(k, v), score = k.endsWith('_score'); if (v == null || !base && fixed == null) return null;
  const q = quality(k, v, base), d = base ? v - base.m : 0, name = score ? grade(v) : fixed == null ? '' : judge(k, v, base)?.text, by = base ? apart(k, v, base) : '';
  return el('span', {class: 'tag ' + (Math.abs(q) < .1 ? 'plain' : q > 0 ? 'good' : 'watch')}, icon(!base || Math.abs(d) < (STEP[k] || 0) / 2 ? 'plain' : d > 0 ? 'up' : 'dn'), name && by ? `${name}, ${by[0].toLowerCase() + by.slice(1)}` : name || by);
}

const CAL = [['sleep_score', 'Sleep'], ['readiness_score', 'Readiness'], ['activity_score', 'Activity'], ['total_sleep', 'Asleep'], ['hrv', 'HRV'], ['rhr', 'Low HR'], ['steps', 'Steps'], ['stress', 'Stress']];
function calendar(d) {
  let k = store.get('cal'); if (!CAL.some(c => c[0] === k)) k = 'sleep_score';
  const small = matchMedia('(max-width:760px)').matches, dow = (new Date(today() + 'T12:00').getDay() + 6) % 7, weeks = small ? 17 : Math.max(26, Math.min(52, Math.ceil(d.rows.length / 7) + 1)), first = addDays(today(), -(weeks - 1) * 7 - dow), days = [];
  for (let i = 0; i < weeks * 7; i++) { const x = addDays(first, i); if (x > today()) break; days.push(x); }
  const chips = segmented('Number shown in the calendar', CAL.map(([m, n]) => [[badge(m), n], m]), m => { k = m; store.set('cal', m); paint(); }); chips.classList.add('chips');
  const cells = days.map((x, i) => el('i', {style: `transition-delay:${Math.floor(i / 7) * 7}ms;animation-delay:${Math.floor(i / 7) * 9 + i % 7 * 12}ms`})), ring = el('span', {class: 'ring', 'aria-hidden': 'true'});
  const board = el('div', {class: 'cells', tabindex: 0, role: 'application', style: `--w:${weeks}`}, ring, cells), months = el('div', {class: 'months', style: `--w:${weeks}`}), says = el('div', {class: 'says', 'aria-live': 'polite'});
  let at = days.length - 1, base, shown = -9;
  for (let w = 0; w < weeks; w++) { const x = days[w * 7], m = x && new Date(x + 'T12:00'); if (m && (w === 0 ? m.getDate() < 18 : m.getDate() <= 7) && w - shown > 2 && w < weeks - 1) { shown = w; months.append(el('span', {style: `grid-column:${w + 1}/span 3`}, m.toLocaleDateString([], {month: 'short'}))); } }
  const place = () => { const c = cells[at]; if (!c.offsetWidth) return; ring.style.width = c.offsetWidth + 'px'; ring.style.height = c.offsetHeight + 'px'; ring.style.transform = `translate(${c.offsetLeft}px,${c.offsetTop}px)`; };
  const tell = () => { const x = days[at], v = d.by[x]?.[k]; board.setAttribute('aria-label', `${METRIC[k].name}, ${dayName(x, true)}: ${v == null ? 'no data' : METRIC[k].fmt(v)}. Use the arrow keys to change day, Enter to open it.`);
    says.replaceChildren(el('div', {}, el('span', {class: 'soft'}, new Date(x + 'T12:00').toLocaleDateString([], {weekday: 'long', day: 'numeric', month: 'long'})), el('strong', {}, v == null ? 'No data' : METRIC[k].fmt(v)), x === today() && OPEN.includes(k) ? el('span', {class: 'soft small'}, 'Still counting today') : versusTag(k, v, base) || ''), el('button', {class: 'btn', onclick: () => openDay(x)}, 'Open this day', icon('right', ''))); };
  const pick = i => { i = Math.max(0, Math.min(days.length - 1, i)); if (i !== at) { at = i; place(); tell(); } };
  const paint = () => {
    chips.set(k); const on = chips.querySelector('[aria-pressed=true]'); if (on && chips.scrollWidth > chips.clientWidth) chips.scrollTo({left: on.offsetLeft - chips.clientWidth / 2 + on.offsetWidth / 2, behavior: calm() ? 'auto' : 'smooth'});
    base = usual(d.rows.filter(r => r.day !== today() || !OPEN.includes(k)), k);
    cells.forEach((c, i) => { const v = d.by[days[i]]?.[k], live = days[i] === today() && OPEN.includes(k); c.classList.toggle('blank', v == null); c.style.backgroundColor = v == null ? '' : live ? 'var(--even)' : tone(quality(k, v, base)); });
    const fixed = k.endsWith('_score') || !!ideals()[k]; key.replaceChildren(fixed ? 'Low' : 'Worse than usual', el('i', {class: 'ramp'}), fixed ? 'Great' : 'Better than usual', el('span', {}, base ? `Your median: ${METRIC[k].fmt(base.m)}` : 'Needs 10 days of data')); tell();
  };
  const key = el('div', {class: 'calkey'}), hit = e => { const r = board.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * weeks), y = Math.floor((e.clientY - r.top) / r.height * 7); return Math.max(0, Math.min(weeks - 1, x)) * 7 + Math.max(0, Math.min(6, y)); };
  let held = false;
  board.addEventListener('pointerdown', e => { held = true; board.setPointerCapture(e.pointerId); pick(hit(e)); }); board.addEventListener('pointermove', e => { if (held) return pick(hit(e)); const i = hit(e), x = days[i]; if (!x || e.pointerType !== 'mouse') return tip.hide(); const v = d.by[x]?.[k]; tip.show(e.clientX, e.clientY, v == null ? 'No data' : METRIC[k].fmt(v), dayName(x, true), ...(v != null && !(x === today() && OPEN.includes(k)) ? [k.endsWith('_score') ? grade(v) : '', base ? apart(k, v, base) : ''] : [])); });
  for (const t of ['pointerup', 'pointercancel']) board.addEventListener(t, () => held = false); board.addEventListener('pointerleave', tip.hide); board.addEventListener('dblclick', () => openDay(days[at]));
  board.addEventListener('keydown', e => { const n = {ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1}[e.key]; if (n) { e.preventDefault(); pick(at + n); } if (e.key === 'Enter') openDay(days[at]); });
  new ResizeObserver(place).observe(board); paint();
  return [chips, el('div', {class: 'board'}, el('div', {class: 'dows'}, ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map(t => el('span', {}, t))), el('div', {}, months, board)), el('div', {class: 'foot'}, says, key)];
}

/* Ideal ranges you can explore: every day is a dot, and the age slider moves the green zones */
const SCALE = {total_sleep: [4 * 3600, 11 * 3600], efficiency: [65, 100], latency: [0, 2700], steps: [0, 20000], vo2: [20, 65], spo2: [91, 100], breath: [8, 24]};
async function guideView() {
  const all = await api(`daily?from=${addDays(today(), -89)}&to=${today()}`), rows = all.filter(r => r.day !== today()), last = rows.slice(-30), me = profile(); let age = me.age || 25, open = null;
  if (me.age && me.age < 18) return [head('Ideal ranges', false), el('div', {class: 'banner'}, 'These published ranges are for adults, so they are not shown for your age.')];
  const list = ['total_sleep', 'efficiency', 'latency', 'steps', 'vo2', 'heart_age', 'spo2', 'breath', 'hrv', 'rhr'].map(k => {
    const vals = (['vo2', 'heart_age'].includes(k) ? rows : last).filter(r => r[k] != null), own = ['hrv', 'rhr'].includes(k), v = vals.map(r => r[k]), mid = median(v), base = usual(rows, k);
    let [a, b] = SCALE[k] || (k === 'heart_age' ? [15, 85] : v.length ? [Math.min(...v) - STEP[k] * 2, Math.max(...v) + STEP[k] * 2] : [0, 1]); if (v.length) { a = Math.min(a, ...v); b = Math.max(b, ...v); }
    const at = x => Math.max(0, Math.min(100, (x - a) / (b - a) * 100)), band = el('i', {class: 'zone' + (own ? ' own' : '')});
    const thumb = el('i', {class: 'thumb', style: `left:${v.length ? at(mid) : 50}%`}), mark = el('b', {class: 'mid'}, v.length ? METRIC[k].fmt(mid) : ''), pile = el('div', {class: 'pile'}), ends = [el('span', {}, METRIC[k].fmt(a)), el('span', {}, METRIC[k].fmt(b))], says = el('span', {class: 'verdict'}), text = el('span', {class: 'soft small'}), more = el('div', {class: 'more', hidden: true});
    const track = el('div', {class: 'strip'}, pile, el('div', {class: 'rail'}, band), v.length ? [thumb, mark] : null, el('div', {class: 'ends'}, ends)); let heaps = [], fresh = true;
    /* Every dot sits on one grid, so rows and columns line up in every card. If a column would get too tall, a dot stands for more than one day. */
    const lay = () => {
      const w = track.clientWidth; if (!w || !vals.length) return; const cols = Math.floor(w / 9), step = w / cols, by = new Map();
      for (const r of [...vals].sort((p, q) => p[k] - q[k])) { const c = Math.max(0, Math.min(cols - 1, Math.floor(at(r[k]) / 100 * cols))); by.has(c) ? by.get(c).push(r) : by.set(c, [r]); }
      const per = Math.ceil(Math.max(...[...by.values()].map(l => l.length)) / 6); heaps = [...by].map(([c, l]) => ({x: (c + .5) * step, l, dots: Array.from({length: Math.ceil(l.length / per)}, (_, i) => el('i', {style: `left:${((c + .5) * step).toFixed(2)}px;bottom:${i * 9}px;animation-delay:${c * 7 + i * 30}ms`}))}));
      pile.classList.toggle('fresh', fresh); fresh = false; pile.replaceChildren(...heaps.flatMap(h => h.dots)); shade();
      const m = mark.offsetWidth / 2, x = Math.max(m, Math.min(w - m, at(mid) / 100 * w)); mark.style.left = x + 'px'; ends[0].style.opacity = x - m < ends[0].offsetWidth + 8 ? 0 : 1; ends[1].style.opacity = x + m > w - ends[1].offsetWidth - 8 ? 0 : 1;
    };
    const shade = () => { const g = item.g; for (const h of heaps) { const y = median(h.l.map(r => r[k])), ok = g && (g.lo == null || y >= g.lo) && (g.hi == null || y <= g.hi); for (const o of h.dots) o.classList.toggle('in', !!ok); } };
    new ResizeObserver(lay).observe(track);
    track.addEventListener('pointermove', e => { if (!heaps.length) return; const x = e.clientX - track.getBoundingClientRect().left, h = heaps.reduce((p, q) => Math.abs(q.x - x) < Math.abs(p.x - x) ? q : p), lo = METRIC[k].fmt(h.l[0][k]), hi = METRIC[k].fmt(h.l.at(-1)[k]); for (const q of heaps) for (const o of q.dots) o.classList.toggle('on', q === h); tip.show(e.clientX, e.clientY, lo === hi ? lo : `${lo} to ${hi}`, h.l.length > 1 ? `${h.l.length} days` : dayName(h.l[0].day, true)); });
    track.addEventListener('pointerleave', () => { tip.hide(); for (const q of heaps) for (const o of q.dots) o.classList.remove('on'); });
    const card = el('section', {class: 'panel range', style: `--c:${METRIC[k].color}`}, el('button', {class: 'top', 'aria-expanded': 'false', onclick: () => toggle(item)}, badge(k), el('span', {class: 'title'}, el('strong', {}, METRIC[k].name), text), says, icon('fold', 'ic fold')), track, more);
    const item = {k, card, more, vals, set(t) { const g = own ? base && {lo: base.m - base.sd, hi: base.m + base.sd} : ideals(t)[k]; item.g = g; band.style.opacity = g ? 1 : 0; if (g) { const x = at(g.lo ?? a), y = at(g.hi ?? b); band.style.left = x + '%'; band.style.width = Math.max(1, y - x) + '%'; }
      shade(); item.ok = !v.length || !g ? null : (g.lo == null || mid >= g.lo) && (g.hi == null || mid <= g.hi); text.textContent = own ? 'No universal target, so this is your own usual zone' : g ? `Ideal: ${k === 'heart_age' ? `${t} or younger` : g.text}${k === 'vo2' && t < 20 ? ' (table starts at age 20)' : ''}` : 'Add your sex in Settings to see this range';
      says.replaceChildren(!v.length ? el('span', {class: 'soft small'}, 'No data yet') : own ? '' : g ? el('span', {class: 'tag ' + (item.ok ? 'good' : 'watch')}, icon(item.ok ? 'good' : 'watch'), item.ok ? 'In the zone' : near(k, mid, g)) : ''); }};
    return item;
  });
  const toggle = it => { const was = open; for (const x of list) if (x !== it || was === it) { x.more.hidden = true; x.card.querySelector('.top').setAttribute('aria-expanded', 'false'); } open = was === it ? null : it; if (!open) return; const k = it.k, g = it.g, src = SRC[ideals(age)[k]?.src || (k === 'hrv' ? 'hrv' : '')];
    it.card.querySelector('.top').setAttribute('aria-expanded', 'true'); it.more.hidden = false; it.more.replaceChildren(el('p', {class: 'why'}, WHY[k]), plot(rows.map(r => ({x: noon(r.day), y: r[k] ?? null})), {domain: [noon(addDays(today(), -89)), noon(today())], color: METRIC[k].color, bars: METRIC[k].bars, join: true, height: 190, label: `${METRIC[k].name}, last 90 days`, fmt: METRIC[k].fmt, tick: METRIC[k].tick, unit: METRIC[k].tick === hrs ? 3600 : 1, band: g && [g.lo, g.hi]}), src ? el('p', {class: 'small', style: 'margin:.8rem 0 0'}, 'Source: ', el('a', {href: src[1], target: '_blank', rel: 'noopener'}, src[0])) : ''); if (!calm()) it.more.animate([{opacity: 0, transform: 'translateY(-10px)'}, {opacity: 1, transform: 'none'}], {duration: 320, easing: css('--spring')}); };
  const big = el('strong'), slider = el('input', {type: 'range', min: 18, max: 80, value: age, 'aria-label': 'Age the ranges are shown for'}), back = el('button', {class: 'btn', onclick: () => { slider.value = me.age || 25; apply(); }}, 'Back to my age'), total = el('div', {class: 'zonering'}), gist = el('p', {class: 'lede', style: 'margin:0'});
  const apply = () => { age = +slider.value; slider.style.setProperty('--p', (age - 18) / 62 * 100 + '%'); big.textContent = age; for (const x of list) x.set(age); const judged = list.filter(x => x.ok != null && !['hrv', 'rhr'].includes(x.k)), good = judged.filter(x => x.ok).length, len = 2 * Math.PI * 42; back.hidden = !me.age || age === me.age;
    if (!total.firstChild) total.append(svg('svg', {viewBox: '0 0 100 100', 'aria-hidden': 'true'}, svg('circle', {cx: 50, cy: 50, r: 42, fill: 'none', stroke: 'var(--sunk)', 'stroke-width': 9}), svg('circle', {class: 'fill', cx: 50, cy: 50, r: 42, fill: 'none', stroke: 'var(--better)', 'stroke-width': 9, 'stroke-linecap': 'round', transform: 'rotate(-90 50 50)', 'stroke-dasharray': `0 ${len}`})), el('strong'));
    requestAnimationFrame(() => { total.querySelector('.fill').style.strokeDasharray = `${good / (judged.length || 1) * len} ${len}`; }); total.lastChild.textContent = `${good}/${judged.length}`;
    const off = judged.filter(x => !x.ok); gist.textContent = !judged.length ? 'Your numbers will appear here once there is some data.' : off.length ? `${good} of ${judged.length} numbers are in the ideal zone${me.age && age !== me.age ? ` for age ${age}` : ''}. Furthest from it: ${off.map(x => METRIC[x.k].name.toLowerCase().replace('vo2', 'VO2')).slice(0, 2).join(' and ')}.` : `All ${good} numbers are in the ideal zone${me.age && age !== me.age ? ` for age ${age}` : ''}.`; };
  slider.addEventListener('input', apply); apply();
  return [head('Ideal ranges', false), scene('ranges', el('div', {class: 'hero'}, total, el('div', {}, gist, el('div', {class: 'agebar'}, el('span', {}, 'Age ', big), slider, back), el('p', {class: 'soft small', style: 'margin:.5rem 0 0'}, 'Drag to see how the ideal zones move with age. The dots are your days, and the marker is your median.')))), el('div', {class: 'ranges'}, list.map(x => x.card)),
    !me.sex ? el('p', {}, 'Add your sex in ', el('a', {href: '#settings'}, 'Settings'), ' to see the fitness range.') : null, el('p', {class: 'soft small'}, 'General guidance for healthy adults, and ring readings are estimates. If a number worries you or stays unusual, or you feel unwell, check with a doctor.')];
}
