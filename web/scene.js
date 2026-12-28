'use strict';
/* Pictures. All of them were rendered for Pulse, nothing is loaded from the internet. */
const scene = (name, ...kids) => {
  const pic = livePic, art = el('div', {class: 'art', 'aria-hidden': 'true'}, pic(name)), box = el('div', {class: 'scene', 'data-art': name}, art, ...kids);
  // The picture leans a little towards the pointer, on a spring so it never jumps.
  let at = [0, 0], move = null; const lean = to => { if (calm()) return; const old = move?.stop(); move = spring({from: at, to, velocity: old?.v, response: .9, rest: .02, step: v => { at = v; art.style.transform = `translate(${v[0]}px,${v[1]}px)`; }, done: () => { move = null; }}); };
  box.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = box.getBoundingClientRect(); lean([(.5 - (e.clientX - r.left) / r.width) * 16, (.5 - (e.clientY - r.top) / r.height) * 9]); }); box.addEventListener('pointerleave', () => lean([0, 0]));
  box.lean = (x, y) => lean([(.5 - x) * 22, (.5 - y) * 14]);
  box.show = n => { if (box.dataset.art === n) return; box.dataset.art = n; const next = pic(n), old = [...art.children]; art.append(next); if (calm()) return old.forEach(o => o.remove()); next.animate([{opacity: 0}, {opacity: 1}], {duration: 700, easing: 'ease'}).finished.then(() => old.forEach(o => o.remove())).catch(() => {}); };
  return box;
};
/* The picture behind the whole Assistant page. It fades to black as you scroll into the details. */
function sky(name) {
  const box = scene(name); box.classList.add('sky'); box.setAttribute('aria-hidden', 'true');
  let placed = false; const gone = () => box.isConnected ? !(placed = true) : placed, fade = () => { if (gone()) return removeEventListener('scroll', fade); const o = Math.max(0, Math.min(1, 1 - (scrollY - 30) / (innerHeight * .62))); box.style.opacity = o; box.style.display = o ? '' : 'none'; }, move = e => { if (gone()) return removeEventListener('pointermove', move); if (e.pointerType === 'mouse') box.lean(e.clientX / innerWidth, e.clientY / innerHeight); };
  setTimeout(() => { addEventListener('scroll', fade, {passive: true}); addEventListener('pointermove', move, {passive: true}); fade(); }); return box;
}
/* Which version of a picture fits a number: clear and bright when it is good for you, dim and rough when it is low.
   Judged the same way as the red and green: on a fixed scale where there is one, otherwise against your own median. */
const level = (k, v, base, good = 85, fine = 70) => { if (v == null) return ''; const w = worth(k, v); if (w != null) return w >= .4 ? '' : w > 0 ? '-mid' : '-low'; const t = base ? versus(k, v, base) : v >= good ? 1 : v >= fine ? 0 : -1; return t >= .3 ? '' : t <= -.3 ? '-low' : '-mid'; };
const SHOT = {sleep_score: 'night', readiness_score: 'dawn', activity_score: 'activity'};
/* Text that arrives word by word. Screen readers get it whole. */
const words2 = (text, step = 38, from = 0) => calm() ? [text] : String(text).split(/(\s+)/).map((w, i) => w.trim() ? el('span', {class: 'word', style: `animation-delay:${from + Math.min(i / 2, 60) * step}ms`}, w) : w);
/* Top of a page: the picture, the one number that matters and a plain line about it */
const banner = (art, value, unit, line, ...more) => scene(art, el('div', {class: 'over'}, value == null ? null : el('strong', {class: 'huge'}, value, unit ? el('small', {}, ' ' + unit) : null), line ? el('p', {class: value == null ? 'say' : ''}, line) : null, ...more));
/* A card with a picture on top, for a place to go next */
const picture = (art, title, line, href, onclick) => el('a', {class: 'picture', href, onclick}, el('span', {class: 'shot'}, el('img', {src: `art/${art}.webp`, alt: '', decoding: 'async', draggable: 'false'})), el('strong', {}, title), el('span', {}, line));
