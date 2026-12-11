// Picture signs over the face, so games make sense without words: a big picture card that says
// what to do (with a one-line caption a parent can read out), a traffic light, a score of stars,
// a dot that shows what Scrappy is following, and a "BOO!"-style burst.
const $ = (id) => document.getElementById(id);
let cardTimer = null;

// Big picture in the middle with a caption underneath. ms = 0 keeps it up until clearCard().
export function card(icon, caption = '', ms = 2200) {
  const c = $('card'); c.querySelector('.icon').textContent = icon; c.querySelector('.cap').textContent = caption;
  c.hidden = false; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  clearTimeout(cardTimer); if (ms) cardTimer = setTimeout(clearCard, ms);
  return new Promise((r) => setTimeout(r, ms || 0));
}
export function clearCard() { $('card').hidden = true; clearTimeout(cardTimer); }

// Game strip at the top: the game's picture and its stars. null hides it.
export function status(icon, score = 0, max = 0) {
  const s = $('status');
  if (!icon) { s.hidden = true; return; }
  s.hidden = false;
  s.innerHTML = `<span class="g">${icon}</span>` + (max ? Array.from({ length: max }, (_, i) => `<span class="star ${i < score ? 'on' : ''}">★</span>`).join('') : '');
}

// Coloured glow round the screen edge plus a traffic-light picture: 'green' | 'red' | null.
export function light(colour) {
  const l = $('light');
  if (!colour) { l.hidden = true; document.body.classList.remove('glow-green', 'glow-red'); return; }
  l.hidden = false; l.className = colour;
  document.body.classList.toggle('glow-green', colour === 'green');
  document.body.classList.toggle('glow-red', colour === 'red');
}

// A soft dot where Scrappy is looking (x, y as fractions of the screen), or null to hide.
export function dot(p) {
  const d = $('dot');
  if (!p) { d.hidden = true; return; }
  d.hidden = false; d.style.left = p.x * 100 + '%'; d.style.top = p.y * 100 + '%';
}

// Big word or picture that pops and fades: "BOO!", "⭐", "🎉".
export function burst(text) {
  const b = $('burst'); b.textContent = text; b.hidden = false;
  b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  setTimeout(() => { b.hidden = true; }, 1300);
}
export function clearAll() { clearCard(); status(null); light(null); dot(null); }
