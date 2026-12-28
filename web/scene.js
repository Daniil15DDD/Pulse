'use strict';
/* Pictures. All of them were rendered for Pulse, nothing is loaded from the internet. */
/* Film grain per picture. Bright ones need less, because it shows more there. The rest use the amount in style.css. */
const GRAIN = {'active-4b': .14, 'active-5b': .11, history: .17, 'home-day-good': .09, 'home-day-low': .11, 'home-day-ok': .09, 'home-evening-good': .09, 'home-evening-ok': .11, 'home-morning-good': .11, 'home-morning-low': .13, 'home-morning-ok': .11, 'home-night-good': .1, 'home-night-low': .19, 'home-night-ok': .12, ranges: .19, 'ready-3a': .18, 'ready-4a': .14, 'ready-4b': .16, 'ready-5a': .11, 'ready-5b': .13, 'sleep-3a': .16, 'sleep-4a': .12, 'sleep-4b': .13, 'sleep-5a': .1, 'sleep-5b': .1, trends: .16};
const grain = (box, name) => { GRAIN[name] ? box.style.setProperty('--grain', GRAIN[name]) : box.style.removeProperty('--grain'); return box; };
const scene = (name, ...kids) => {
  const pic = livePic, art = el('div', {class: 'art', 'aria-hidden': 'true'}, pic(name)), box = el('div', {class: 'scene', 'data-art': name}, art, ...kids);
  grain(art, name);
  // The picture leans a little towards the pointer, on a spring so it never jumps.
  let at = [0, 0], move = null; const lean = to => { if (calm()) return; const old = move?.stop(); move = spring({from: at, to, velocity: old?.v, response: .9, rest: .02, step: v => { at = v; art.style.transform = `translate(${v[0]}px,${v[1]}px)`; }, done: () => { move = null; }}); };
  box.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = box.getBoundingClientRect(); lean([(.5 - (e.clientX - r.left) / r.width) * 16, (.5 - (e.clientY - r.top) / r.height) * 9]); }); box.addEventListener('pointerleave', () => lean([0, 0]));
  box.lean = (x, y) => lean([(.5 - x) * 22, (.5 - y) * 14]);
  box.show = n => { if (box.dataset.art === n) return; box.dataset.art = n; grain(art, n); const next = pic(n), old = [...art.children]; art.append(next); if (calm()) return old.forEach(o => o.remove()); next.animate([{opacity: 0}, {opacity: 1}], {duration: 700, easing: 'ease'}).finished.then(() => old.forEach(o => o.remove())).catch(() => {}); };
  return box;
};
/* The picture behind the whole Assistant page. It fades to black as you scroll into the details. */
function sky(name) {
  const box = scene(name); box.classList.add('sky'); box.setAttribute('aria-hidden', 'true');
  let placed = false; const gone = () => box.isConnected ? !(placed = true) : placed, fade = () => { if (gone()) return removeEventListener('scroll', fade); const o = Math.max(0, Math.min(1, 1 - (scrollY - 30) / (innerHeight * .62))); box.style.opacity = o; box.style.display = o ? '' : 'none'; }, move = e => { if (gone()) return removeEventListener('pointermove', move); if (e.pointerType === 'mouse') box.lean(e.clientX / innerWidth, e.clientY / innerHeight); };
  setTimeout(() => { addEventListener('scroll', fade, {passive: true}); addEventListener('pointermove', move, {passive: true}); fade(); }); return box;
}
/* How good a number is, in three steps, for places with three pictures. Judged the same way as the red and green. */
const level = (k, v, base, good = 85, fine = 70) => { if (v == null) return ''; const w = worth(k, v); if (w != null) return w >= .4 ? '' : w > 0 ? '-mid' : '-low'; const t = base ? versus(k, v, base) : v >= good ? 1 : v >= fine ? 0 : -1; return t >= .3 ? '' : t <= -.3 ? '-low' : '-mid'; };
/* Pictures for scores come in five steps: 5 is clear, bright and green, 1 is dark, rough and red. There are two of each, used on alternating days. */
const rank = (k, v) => { if (k.endsWith('_score')) { v = Math.round(v); return v >= 90 ? 5 : v >= 80 ? 4 : v >= 70 ? 3 : v >= 60 ? 2 : 1; } const w = worth(k, v) ?? .2; return w >= .85 ? 5 : w >= .4 ? 4 : w > 0 ? 3 : w > -.45 ? 2 : 1; };
const shotFor = (kind, k, v, d = day) => kind + '-' + (v == null ? 3 : rank(k, v)) + 'ab'[Math.round(noon(d) / DAY) % 2];
const SHOT = {sleep_score: 'sleep', readiness_score: 'ready', activity_score: 'active'};
/* Home and the Assistant follow the clock, and the weather in the picture follows how you are doing */
const partOfDay = (h = new Date().getHours()) => h < 5 || h >= 21 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'day' : 'evening';
const moodOf = t => t.state === 'wait' ? 'ok' : t.state === 'off' || t.state === 'easy' ? 'low' : t.state === 'go' || t.value('readiness_score') >= 85 ? 'good' : 'ok';
const homeArt = t => `home-${partOfDay()}-${moodOf(t)}`;
/* Keep the picture in step with the clock while the page stays open */
const follow = (box, name) => { const id = setInterval(() => box.isConnected ? box.show(name()) : clearInterval(id), 60000); return box; };
/* Text that arrives word by word. Screen readers get it whole. */
const words2 = (text, step = 38, from = 0) => calm() ? [text] : String(text).split(/(\s+)/).map((w, i) => w.trim() ? el('span', {class: 'word', style: `animation-delay:${from + Math.min(i / 2, 60) * step}ms`}, w) : w);
/* Top of a page: the picture, the one number that matters and a plain line about it */
const banner = (art, value, unit, line, ...more) => scene(art, el('div', {class: 'over'}, value == null ? null : el('strong', {class: 'huge'}, value, unit ? el('small', {}, ' ' + unit) : null), line ? el('p', {class: value == null ? 'say' : ''}, line) : null, ...more));
/* A card with a picture on top, for a place to go next */
const picture = (art, title, line, href, onclick) => el('a', {class: 'picture', href, onclick}, grain(el('span', {class: 'shot'}, el('img', {src: `art/${art}.webp?v=3`, alt: '', decoding: 'async', draggable: 'false'})), art), el('strong', {}, title), el('span', {}, line));
