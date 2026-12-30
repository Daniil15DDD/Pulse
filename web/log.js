'use strict';
/* Activities and tags you add yourself. Oura only lets apps read, so these stay in Pulse, next to the ones Oura sends. */
const ACTS = [['Walking', 'walk'], ['Running', 'run'], ['Strength training', 'gym'], ['Cycling', 'bike'], ['Swimming', 'swim'], ['Yoga', 'yoga'], ['Hiking', 'hike'], ['Football', 'football'], ['Basketball', 'hoop'], ['Tennis', 'tennis'], ['Boxing', 'box'], ['Rowing', 'row'], ['Skiing', 'ski'], ['Snowboarding', 'board']];
const TAGS = [['Caffeine', 'coffee'], ['Alcohol', 'wine'], ['Late meal', 'meal'], ['Late screen time', 'phone'], ['Stressful day', 'stress'], ['Sauna', 'sauna'], ['Cold shower', 'cold'], ['Hot bath', 'bath'], ['Reading in bed', 'book'], ['Supplement', 'pill'], ['Travel', 'plane'], ['Feeling sick', 'sick'], ['Late work', 'work'], ['Low mood', 'sad']];
const same = (a, b) => a.toLowerCase() === b.toLowerCase(), iconOf = (kind, name) => { const hit = (kind === 'tag' ? TAGS : ACTS).find(x => same(x[0], name)); return hit ? hit[1] : kind === 'tag' ? 'tag' : /strength|weight/i.test(name) ? 'gym' : /walk/i.test(name) ? 'walk' : /cycl|bik/i.test(name) ? 'bike' : /snowb/i.test(name) ? 'board' : /ski/i.test(name) ? 'ski' : 'run'; };
/* Both kinds in one list, oldest first */
async function logItems(a, b = a) {
  const d = await docs('workout,enhanced_tag', a, b);
  return [...d.workout.map(w => ({kind: 'workout', id: w.id, day: w.day, a: +new Date(w.start_datetime), b: +new Date(w.end_datetime), name: w.label || words(w.activity), effort: w.intensity, note: w.comment || '', own: w.source === 'pulse', sport: words(w.activity), kcal: w.calories, km: w.distance})),
    ...d.enhanced_tag.map(t => ({kind: 'tag', id: t.id, day: t.start_day, a: t.start_time ? +new Date(t.start_time) : noon(t.start_day), timed: !!t.start_time, name: t.custom_name || words(t.tag_type_code), note: t.comment || '', own: t.source === 'pulse'}))].sort((x, y) => x.a - y.a);
}
const logChanged = () => { if (['log', 'home'].includes(page)) document.dispatchEvent(new Event('log')); else if (page !== 'coach') render(true); };
/* A small message at the bottom, with a way back */
function toast(text, action, act) {
  document.querySelector('.toast')?.remove(); const t = el('div', {class: 'toast', role: 'status'}, el('span', {}, text), action ? el('button', {onclick: () => { bye(); act(); }}, action) : null), bye = () => { clearTimeout(timer); if (!t.isConnected) return; if (calm()) return t.remove(); t.animate([{}, {opacity: 0, transform: 'translate(-50%,1rem)'}], {duration: 180, easing: 'ease-in'}).onfinish = () => t.remove(); }; let timer = setTimeout(bye, 6000);
  t.addEventListener('pointerenter', () => clearTimeout(timer)); t.addEventListener('pointerleave', () => { timer = setTimeout(bye, 3000); }); document.body.append(t); if (!calm()) t.animate([{opacity: 0, transform: 'translate(-50%,1.4rem) scale(.94)'}, {opacity: 1, transform: 'translate(-50%,0)'}], {duration: 420, easing: css('--spring')});
}
const asEntry = x => ({id: x.id, kind: x.kind, name: x.name, day: x.day, start: Math.round(x.a / 1e3), minutes: x.b ? Math.round((x.b - x.a) / MIN) : null, effort: x.effort, note: x.note});
async function forget(x) { try { await api('forget', {id: x.id}); logChanged(); toast(`${x.name} removed`, 'Undo', async () => { try { await api('entry', asEntry(x)); logChanged(); } catch (e) { toast(e.message); } }); } catch (e) { toast(e.message); } }

/* A window with a form in it. A card in the middle on a computer, a sheet from the bottom on a phone. */
function formBox(title, form, from) {
  const box = el('dialog', {class: 'form', 'aria-label': title}, form), down = innerWidth <= 760, away = down ? 'translateY(100%)' : 'translateY(1.6rem) scale(.95)';
  let closing = false; const shut = () => { if (closing) return; closing = true; const end = () => { box.close(); box.remove(); from?.focus?.({preventScroll: true}); }; if (calm()) return end(); box.classList.add('going'); box.animate([{}, {transform: away, opacity: down ? 1 : 0}], {duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards'}).onfinish = end; };
  box.addEventListener('cancel', e => { e.preventDefault(); shut(); }); let press = null; box.addEventListener('pointerdown', e => { press = e.target; }); box.addEventListener('click', e => { if (e.target === box && press === box) shut(); });
  document.body.append(box); box.showModal(); if (!calm()) box.animate([{transform: away, opacity: down ? 1 : 0}, {transform: 'none', opacity: 1}], {duration: down ? 480 : 420, easing: css('--spring')}); return {box, shut};
}
/* Add or change an activity or a tag */
function logForm(kind, old = {}) {
  const from = document.activeElement, now = Date.now(), minutes = old.b ? Math.round((old.b - old.a) / MIN) : 45, at = new Date(old.a || (kind === 'tag' ? now : Math.floor((now - minutes * MIN) / (5 * MIN)) * 5 * MIN)), list = kind === 'tag' ? TAGS : ACTS;
  let name = old.name || '', effort = old.effort || 'moderate', turn = 0, timer;
  const own = el('input', {type: 'text', maxlength: 40, placeholder: kind === 'tag' ? 'Or your own tag' : 'Or something else', 'aria-label': 'Your own name', autocomplete: 'off', value: name && !list.some(x => same(x[0], name)) ? name : ''}), date = el('input', {type: 'date', value: iso(at), max: today(), required: true}), time = el('input', {type: 'time', value: `${pad(at.getHours())}:${pad(at.getMinutes())}`, required: true}), long = el('input', {type: 'number', min: 1, max: 1440, inputmode: 'numeric', value: minutes, 'aria-label': 'Minutes'}), note = el('input', {type: 'text', maxlength: 300, value: old.note || '', autocomplete: 'off'}), fail = el('p', {class: 'fail', role: 'alert'}), peek = el('div', {class: 'peek'});
  const chips = el('div', {class: 'chips2', role: 'group', 'aria-label': kind === 'tag' ? 'Tag' : 'Activity'}, list.map(([n, i]) => el('button', {type: 'button', 'data-n': n, 'aria-pressed': 'false', onclick: () => { name = n; own.value = ''; mark(); }}, icon(i), n))), mark = () => { fail.textContent = ''; for (const b of chips.children) b.setAttribute('aria-pressed', String(!own.value && same(b.dataset.n, name))); };
  own.addEventListener('input', () => { name = own.value.trim(); mark(); }); mark();
  const quick = [15, 30, 45, 60, 90].map(m => el('button', {type: 'button', 'data-m': m, onclick: () => { long.value = m; look(); }}, m < 60 ? `${m}m` : m === 60 ? '1h' : '1h 30m'));
  const start = () => +new Date(`${date.value}T${time.value}`);
  /* Shows your heart rate for the time you picked, so you can check it is the right one */
  const look = () => { for (const b of quick) b.setAttribute('aria-pressed', String(+b.dataset.m === +long.value)); if (kind === 'tag') return; clearTimeout(timer); timer = setTimeout(async () => {
    const n = ++turn, a = start(), b = a + long.value * MIN; if (!(b > a)) return; const [{rows}, near] = await Promise.all([heart(a, b), docs('workout', addDays(date.value, -1), date.value)]).catch(() => [{rows: []}, {workout: []}]); if (n !== turn) return;
    const twin = near.workout.find(w => w.id !== old.id && +new Date(w.start_datetime) < b && +new Date(w.end_datetime) > a), v = rows.map(r => r[1]);
    peek.replaceChildren(...[v.length > 2 ? plot(rows.map(r => ({x: r[0] * 1e3, y: r[1]})), {domain: [a, b], color: 'var(--heart)', height: 84, label: 'Heart rate in this time', fmt: q => Math.round(q) + ' bpm', when: x => clock(x), bare: true, pad: 4}) : null, el('small', {}, v.length > 2 ? `Your heart rate then: average ${Math.round(mean(v))}, highest ${Math.max(...v)} bpm` : 'No heart rate readings for this time yet.'), twin ? el('small', {class: 'watch'}, `You already have ${twin.label || words(twin.activity)} at ${clock(twin.start_datetime)}.`) : null].filter(Boolean));
  }, 220); };
  for (const i of [date, time, long]) i.addEventListener('input', look);
  const effortSeg = kind === 'tag' ? null : segmented('Effort', [['Easy', 'easy'], ['Moderate', 'moderate'], ['Hard', 'hard']], v => { effort = v; effortSeg.set(v); });
  const title = `${old.id ? 'Edit' : 'Add'} ${kind === 'tag' ? 'a tag' : 'an activity'}`.replace(/Edit an? /, 'Edit '), save = el('button', {class: 'btn main'}, old.id ? 'Save changes' : kind === 'tag' ? 'Add tag' : 'Add activity');
  const form = el('form', {onsubmit: async e => { e.preventDefault(); if (!name) { fail.textContent = kind === 'tag' ? 'Pick a tag or type your own.' : 'Pick an activity or type your own.'; return; } save.disabled = true;
    try { await api('entry', {id: old.id, kind, name, day: date.value, start: Math.round(start() / 1e3), minutes: +long.value, effort, note: note.value}); shut(); logChanged(); toast(`${name} ${old.id ? 'saved' : 'added'}`); } catch (x) { fail.textContent = x.message; save.disabled = false; } }},
    el('header', {}, el('h2', {}, title), el('button', {type: 'button', class: 'btn', 'aria-label': 'Close', onclick: () => shut()}, icon('close', ''))), chips, own,
    el('div', {class: 'when'}, el('label', {class: 'field'}, 'Day', date), el('label', {class: 'field'}, kind === 'tag' ? 'Time' : 'Started', time)),
    kind === 'tag' ? null : [el('div', {class: 'field'}, 'Length in minutes', el('div', {class: 'lengths'}, quick, long)), peek, el('div', {class: 'field'}, 'Effort', effortSeg)],
    el('label', {class: 'field'}, 'Note, if you like', note), fail, el('div', {class: 'end'}, old.id ? el('button', {type: 'button', class: 'btn', onclick: () => { shut(); forget(old); }}, icon('bin', ''), 'Remove') : null, save));
  const {shut} = formBox(title, form, from); effortSeg?.set(effort); look(); if (matchMedia('(hover:hover)').matches) (chips.querySelector('[aria-pressed=true]') || chips.firstChild).focus();
}
/* One tap tags for today: your most used first */
async function quickTags(most = 8) {
  const all = (await logItems(addDays(today(), -60), today())).filter(x => x.kind === 'tag'), n = new Map(); for (const x of all) { const k = [...n.keys()].find(q => same(q, x.name)) || x.name; n.set(k, (n.get(k) || 0) + 1); }
  const names = [...[...n].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 6), ...TAGS.map(x => x[0])].filter((x, i, l) => l.findIndex(q => same(q, x)) === i).slice(0, most), now = all.filter(x => x.day === today());
  return el('div', {class: 'chips2 fast', role: 'group', 'aria-label': 'Tags for today'}, names.map(name => { let on = now.filter(x => same(x.name, name)).at(-1); const b = el('button', {'aria-pressed': String(!!on), title: on && !on.own ? 'Added in the Oura app' : null, onclick: async () => {
    if (on && !on.own) return toast('This one was added in the Oura app. Remove it there.'); b.disabled = true;
    try { if (on) { const x = on; await api('forget', {id: x.id}); on = null; toast(`${name} removed`, 'Undo', async () => { await api('entry', asEntry(x)); logChanged(); }); } else { const t = Date.now(), r = await api('entry', {kind: 'tag', name, day: today(), start: Math.floor(t / 1e3)}); on = {kind: 'tag', id: r.id, day: today(), a: t, name, note: '', own: true}; } b.setAttribute('aria-pressed', String(!!on)); if (!calm()) b.animate([{transform: 'scale(.9)'}, {transform: 'scale(1.05)'}, {transform: 'none'}], {duration: 420, easing: css('--spring')}); if (page === 'log') logChanged(); } catch (e) { toast(e.message); } b.disabled = false; }}, icon(iconOf('tag', name)), name); return b; }));
}
/* What your nights look like after a tagged day, against the nights without it */
function tagEffects(items, rows) {
  const by = Object.fromEntries(rows.map(r => [r.day, r])), sets = new Map(); for (const x of items.filter(q => q.kind === 'tag')) { const k = [...sets.keys()].find(q => same(q, x.name)) || x.name, night = x.timed && new Date(x.a).getHours() < 5 ? x.day : addDays(x.day, 1); if (!sets.has(k)) sets.set(k, new Set()); sets.get(k).add(night); }
  return [...sets].map(([name, nights]) => { const first = [...nights].sort()[0], yes = [...nights].map(d => by[d]).filter(r => r?.total_sleep), no = rows.filter(r => r.day >= addDays(first, -14) && r.total_sleep && !nights.has(r.day)), found = [];
    if (yes.length >= 5 && no.length >= 5) for (const k of ['sleep_score', 'hrv', 'rhr', 'total_sleep']) { const p = yes.map(r => r[k]).filter(v => v != null), q = no.map(r => r[k]).filter(v => v != null); if (p.length < 5 || q.length < 5) continue; const d = median(p) - median(q), s = usual(rows, k)?.sd || 1; if (Math.abs(d) >= STEP[k] && Math.abs(d) / s >= .4) found.push({k, d, size: Math.abs(d) / s, good: d * DIR[k] > 0}); }
    return {name, n: yes.length, others: no.length, found: found.sort((a, b) => b.size - a.size).slice(0, 2)}; }).sort((a, b) => b.n - a.n);
}
const effectText = f => `${METRIC[f.k].name} ${METRIC[f.k].fmt(Math.abs(f.d))} ${f.k === 'total_sleep' ? f.d > 0 ? 'more' : 'less' : f.d > 0 ? 'higher' : 'lower'}`;
const addButtons = () => el('div', {class: 'dates'}, el('button', {class: 'btn', onclick: () => logForm('tag')}, icon('tag', ''), 'Tag'), el('button', {class: 'btn main', onclick: () => logForm('workout')}, icon('plus', ''), 'Activity'));
const logRow = (x, i = 0) => el('li', {class: x.own ? 'own' : '', style: `--i:${Math.min(i, 12)}`, 'data-id': x.id}, el('span', {class: 'spot ' + x.kind}, icon(iconOf(x.kind, x.own ? x.name : x.sport || x.name))), el('div', {}, el('strong', {}, x.name), el('span', {}, [x.kind === 'workout' ? `${clock(x.a)}, ${dur((x.b - x.a) / 1e3)}` : x.timed ? clock(x.a) : '', x.effort ? `${x.effort} effort` : '', x.kcal ? `${num(x.kcal)} kcal` : '', x.km ? `${(x.km / 1000).toFixed(1)} km` : ''].filter(Boolean).join(', '), x.note ? el('em', {}, x.note) : null)),
  el('div', {class: 'does'}, x.kind === 'workout' ? el('button', {class: 'btn', 'aria-label': `Heart rate during ${x.name}`, onclick: () => openHeart(x.a - 10 * MIN, x.b + 10 * MIN)}, icon('heart')) : null, x.own ? el('button', {class: 'btn', 'aria-label': `Edit ${x.name}`, onclick: () => logForm(x.kind, x)}, icon('edit', '')) : el('small', {}, 'Oura')));
let logDays = 14;
async function logView() {
  const list = el('div', {class: 'logs'}), tagsBox = el('div'), links = el('div'), more = el('button', {class: 'btn', onclick: () => { logDays += 30; fill(); }}, 'Show 30 more days'); let turn = 0;
  const fill = async () => {
    const n = ++turn, end = today(), [items, rows, fast] = await Promise.all([logItems(addDays(end, -Math.max(logDays, 120)), end), api(`daily?from=${addDays(end, -120)}&to=${end}`), quickTags(12)]); if (n !== turn) return;
    const was = new Set([...list.querySelectorAll('[data-id]')].map(x => x.dataset.id)), begun = was.size > 0, cut = addDays(end, -logDays + 1), days = [...new Set(items.filter(x => x.day >= cut).map(x => x.day))].sort().reverse(); if (!days.includes(end)) days.unshift(end); let i = 0;
    tagsBox.replaceChildren(fast); list.replaceChildren(...days.map(d => el('section', {}, el('h3', {}, el('button', {onclick: () => openDay(d)}, longDay(d))), el('ul', {}, items.filter(x => x.day === d).reverse().map(x => logRow(x, i++))), items.some(x => x.day === d) ? null : el('p', {class: 'empty'}, 'Nothing added yet today.'))));
    if (!calm()) for (const li of list.querySelectorAll('li')) if (begun ? !was.has(li.dataset.id) : true) li.animate([{opacity: 0, transform: begun ? 'scale(.94)' : 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: begun ? 480 : 360, delay: begun ? 0 : Math.min(+li.style.getPropertyValue('--i'), 12) * 28, fill: 'backwards', easing: css('--spring')});
    const fx = tagEffects(items, rows).slice(0, 8); links.replaceChildren(panel('What follows your tags', 'The night after, against nights without it', fx.length ? el('ul', {class: 'notes fx'}, fx.map(f => el('li', {}, el('span', {class: 'spot tag'}, icon(iconOf('tag', f.name))), el('div', {}, el('strong', {}, f.name), f.n < 5 ? el('span', {}, `${f.n} of the 5 nights needed to compare`) : f.found.length ? f.found.map(x => el('span', {class: x.good ? 'good' : 'watch'}, icon(x.good ? 'good' : 'watch'), effectText(x))) : el('span', {}, 'No clear difference so far'), f.n >= 5 ? el('small', {}, `${f.n} nights with it, ${f.others} without`) : null)))) : el('p', {class: 'empty'}, 'Tag a few days, for example with caffeine or a late meal, and Pulse compares the nights that follow.'), el('p', {class: 'soft small'}, 'A pattern in your own data, not proof of cause.')));
  };
  const again = () => { if (!list.isConnected) return document.removeEventListener('log', again); fill(); }; await fill(); document.addEventListener('log', again);
  return [el('div', {class: 'head'}, el('h1', {}, 'Log'), addButtons()), panel('Tag today', 'Tap to add, tap again to remove', tagsBox), el('div', {class: 'two wide'}, el('section', {class: 'panel'}, el('header', {}, el('h2', {}, icon('log'), 'Your log')), list, more), links),
    el('p', {class: 'soft small'}, 'What you add here is saved on your computer. Oura does not let other apps write to your account, so it will not show up in the Oura app.')];
}
/* Home widget */
function logTile() {
  const box = el('div', {class: 'logtile'}), fill = async () => { const t = await quickTags(7), items = (await logItems(today())).filter(x => x.kind === 'workout'); box.replaceChildren(t, el('div', {class: 'foot'}, el('small', {}, items.length ? items.map(x => `${x.name}, ${dur((x.b - x.a) / 1e3)}`).join('. ') : 'No activity today yet'), el('button', {class: 'btn', onclick: () => logForm('workout')}, icon('plus', ''), 'Activity'))); };
  const again = () => { if (!box.isConnected) return document.removeEventListener('log', again); fill(); }; fill().catch(() => {}); document.addEventListener('log', again); return box;
}
