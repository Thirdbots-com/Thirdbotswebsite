/* Card motion: a small drawn network in each card, light that follows the mouse, a gentle tilt. Styles are in dark.css. */
(() => {
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, CARDS = '.svs>.sv,.pr>div,.team>.mate,#form';
// each picture: points, then the lines between them (all on a 72 by 48 grid)
const ICONS = {
  one: [[[8, 8], [8, 40], [26, 24], [60, 24], [28, 6], [28, 42]], '0-2 1-2 4-2 5-2 2-3'],
  rise: [[[6, 42], [20, 32], [34, 35], [48, 18], [64, 8], [34, 44], [48, 42]], '0-1 1-2 2-3 3-4 2-5 5-6 6-3'],
  own: [[[36, 5], [58, 16], [58, 34], [36, 44], [14, 34], [14, 16], [36, 24]], '0-1 1-2 2-3 3-4 4-5 5-0 6-0 6-2 6-4'],
  chat: [[[8, 8], [62, 8], [62, 34], [30, 34], [18, 44], [18, 34], [8, 34], [26, 21], [44, 21]], '0-1 1-2 2-3 3-4 4-5 5-6 6-0 7-8'],
  date: [[[10, 10], [62, 10], [62, 42], [10, 42], [10, 20], [62, 20], [28, 30], [35, 36], [48, 26]], '0-1 1-5 5-2 2-3 3-4 4-0 4-5 6-7 7-8'],
  follow: [[[8, 24], [28, 10], [28, 38], [48, 24], [64, 10], [64, 38]], '0-1 0-2 1-3 2-3 3-4 3-5'],
  bill: [[[18, 4], [46, 4], [56, 14], [56, 44], [18, 44], [28, 22], [46, 22], [28, 32], [40, 32]], '0-1 1-2 2-3 3-4 4-0 5-6 7-8'],
  sheet: [[[8, 8], [36, 8], [64, 8], [8, 26], [36, 26], [64, 26], [8, 43], [36, 43], [64, 43]], '0-1 1-2 3-4 4-5 6-7 7-8 0-3 3-6 1-4 4-7 2-5 5-8'],
  watch: [[[4, 24], [20, 9], [52, 9], [68, 24], [52, 39], [20, 39], [36, 24]], '0-1 1-2 2-3 3-4 4-5 5-0 6-1 6-4']
};
const PICK = [[/quote/i, 'one'], [/progress|report/i, 'rise'], [/keep watch/i, 'watch'], [/keep/i, 'own'], [/answer/i, 'chat'], [/book/i, 'date'], [/follow|learn/i, 'follow'], [/invoice/i, 'bill'], [/sheet|crm|build/i, 'sheet']];
const picture = key => {
  const [p, l] = ICONS[key], E = l.split(' ').map(e => e.split('-').map(Number));
  const d = E.map(([a, b], i) => '<path pathLength="1" style="--i:' + i + '" d="M' + p[a] + 'L' + p[b] + '"/>').join('');
  return '<span class="ic" data-ic="' + key + '" aria-hidden="true"><svg viewBox="0 0 72 48"><g class="ln">' + d + '</g><g class="pt">' + p.map((q, i) => '<circle style="--i:' + i + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + (i % 3 ? 1.9 : 2.7) + '"/>').join('') + '</g></svg><i class="go"></i></span>';
};
// a small light that travels along the picture's lines. It only moves and fades, which costs the browser almost nothing.
const travel = (box, key) => {
  const [p, l] = ICONS[key], E = l.split(' ').map(e => e.split('-').map(Number)), at = [];
  let len = 0; E.forEach(([a, b], i) => { if (!i || E[i - 1][1] !== a) at.push([len, a, 0], [len, a, 1]); len += Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]); at.push([len, b, 1]); if (!E[i + 1] || E[i + 1][0] !== b) at.push([len, b, 0]); });
  const go = box.querySelector('.go'), k = 108 / 72; if (!go.animate) return null;
  const a = go.animate(at.map(([d, n, o]) => ({ offset: Math.min(1, d / len), opacity: o, transform: 'translate(' + (p[n][0] * k).toFixed(1) + 'px,' + (p[n][1] * k).toFixed(1) + 'px)' })), { duration: 4600, delay: 1600, iterations: Infinity, fill: 'both' });
  a.pause(); return a;
};
const runs = new Map();
// the light that runs round a card's edge
const edge = c => { if (!c.querySelector(':scope>.edge')) c.insertAdjacentHTML('beforeend', '<i class="edge" aria-hidden="true"><i></i></i>'); };
document.querySelectorAll(CARDS).forEach(edge);
document.querySelectorAll('main .pr>div').forEach(c => { const h = c.querySelector('h3'); if (!h || c.querySelector('.ic')) return; const m = PICK.find(([r]) => r.test(h.textContent)); c.insertAdjacentHTML('afterbegin', picture(m ? m[1] : 'follow')); });
if (RM) return;
document.querySelectorAll('.ic[data-ic]').forEach(b => { const a = travel(b, b.dataset.ic); if (a) runs.set(b.parentElement, a); });

// cards only move while they are on screen
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => es.forEach(e => { e.target.classList.toggle('on', e.isIntersecting); const a = runs.get(e.target); if (a) e.isIntersecting ? a.play() : a.pause(); }), { threshold: .15 });
  const watch = () => document.querySelectorAll(CARDS).forEach(c => { edge(c); io.observe(c); }); watch();
  const sv = document.querySelector('.svs'); if (sv) new MutationObserver(watch).observe(sv, { childList: true });
}
if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
let card = null, box = null, ev = null, raf = 0;
const leave = () => { if (card) { card.classList.remove('hot'); card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); } card = null; };
const paint = () => { raf = 0; if (!card) return; const x = ev.clientX - box.left, y = ev.clientY - box.top, u = x / box.width - .5, v = y / box.height - .5, k = card.matches('#form') ? 0 : card.matches('.wide') ? 2.4 : 6;
  card.style.setProperty('--mx', x.toFixed(0) + 'px'); card.style.setProperty('--my', y.toFixed(0) + 'px'); card.style.setProperty('--rx', (-v * k).toFixed(2) + 'deg'); card.style.setProperty('--ry', (u * k).toFixed(2) + 'deg'); };
document.addEventListener('pointermove', e => { const c = e.target.closest ? e.target.closest(CARDS) : null; if (c !== card) { leave(); card = c; if (c) { box = c.getBoundingClientRect(); c.classList.add('hot'); } } if (card) { ev = e; if (!raf) raf = requestAnimationFrame(paint); } }, { passive: true });
document.documentElement.addEventListener('pointerleave', leave);
addEventListener('scroll', () => { if (card) box = card.getBoundingClientRect(); }, { passive: true });
})();
