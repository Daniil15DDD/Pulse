'use strict';
/* Pictures. All of them were rendered for Pulse, nothing is loaded from the internet. */
const scene = (name, ...kids) => {
  const pic = n => el('img', {src: `art/${n}.webp`, alt: '', draggable: 'false', decoding: 'async'}), art = el('div', {class: 'art', 'aria-hidden': 'true'}, pic(name)), box = el('div', {class: 'scene', 'data-art': name}, art, ...kids);
  // The picture leans a little towards the pointer, on a spring so it never jumps.
  let at = [0, 0], move = null; const lean = to => { if (calm()) return; const old = move?.stop(); move = spring({from: at, to, velocity: old?.v, response: .9, rest: .02, step: v => { at = v; art.style.transform = `translate(${v[0]}px,${v[1]}px)`; }, done: () => { move = null; }}); };
  box.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const r = box.getBoundingClientRect(); lean([(.5 - (e.clientX - r.left) / r.width) * 16, (.5 - (e.clientY - r.top) / r.height) * 9]); }); box.addEventListener('pointerleave', () => lean([0, 0]));
  box.show = n => { if (box.dataset.art === n) return; box.dataset.art = n; const next = pic(n), old = [...art.children]; art.append(next); if (calm()) return old.forEach(o => o.remove()); next.animate([{opacity: 0}, {opacity: 1}], {duration: 700, easing: 'ease'}).finished.then(() => old.forEach(o => o.remove())).catch(() => {}); };
  return box;
};
/* Text that arrives word by word. Screen readers get it whole. */
const words2 = (text, step = 38, from = 0) => calm() ? [text] : String(text).split(/(\s+)/).map((w, i) => w.trim() ? el('span', {class: 'word', style: `animation-delay:${from + Math.min(i / 2, 60) * step}ms`}, w) : w);
/* Top of a page: the picture, the one number that matters and a plain line about it */
const banner = (art, value, unit, line, ...more) => scene(art, el('div', {class: 'over'}, value == null ? null : el('strong', {class: 'huge'}, value, unit ? el('small', {}, ' ' + unit) : null), line ? el('p', {class: value == null ? 'say' : ''}, line) : null, ...more));
/* A card with a picture on top, for a place to go next */
const picture = (art, title, line, href, onclick) => el('a', {class: 'picture', href, onclick}, el('span', {class: 'shot'}, el('img', {src: `art/${art}.webp`, alt: '', decoding: 'async', draggable: 'false'})), el('strong', {}, title), el('span', {}, line));
