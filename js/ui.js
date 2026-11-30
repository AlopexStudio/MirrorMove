// Screen routing and small UI helpers.
const registry = {};
let current = null;
let switching = Promise.resolve();

export const $ = (sel, root = document) => root.querySelector(sel);

export function registerScreen(name, mod) { registry[name] = mod; }

export function showScreen(name, params = {}) {
  // serialize transitions so leave() always finishes before the next enter()
  switching = switching.then(async () => {
    try { await current?.mod?.leave?.(); } catch (e) { console.error(e); }
    document.querySelectorAll('.screen').forEach((s) => { s.hidden = s.id !== `screen-${name}`; });
    document.querySelectorAll('.topbar nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${name}`));
    document.body.dataset.screen = name;
    current = { name, mod: registry[name] };
    window.scrollTo(0, 0);
    try { await registry[name]?.enter?.(params); } catch (e) { console.error(e); toast(String(e.message || e), 'error'); }
  });
  return switching;
}

/** Hash routes: #menu #library #editor #editor/<id> #play/<id> #settings #about */
export function route() {
  const [name, arg] = location.hash.replace(/^#/, '').split('/');
  const id = arg ? decodeURIComponent(arg) : undefined;
  switch (name) {
    case 'library': case 'settings': case 'about': return showScreen(name);
    case 'editor': return showScreen('editor', { id });
    case 'play': return id ? showScreen('play', { id }) : showScreen('library');
    case 'results': return showScreen('library');
    default: return showScreen('menu');
  }
}

export function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

/** Shows a screen without routing through the hash (results). */
export function replaceHash(hash) { history.replaceState(null, '', hash); }

let toastTimer = 0;
export function toast(message, kind = 'info', ms = 3500) {
  const el = $('#toast');
  el.textContent = message;
  el.dataset.kind = kind;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** Matches a canvas backing store to its CSS size (crisp on HiDPI). Returns true if resized. */
export function fitCanvas(canvas, w = canvas.clientWidth, h = canvas.clientHeight) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; return true; }
  return false;
}

/**
 * Rectangle that a video with `aspect` occupies inside a box (object-fit: contain), in CSS px.
 */
export function containRect(boxW, boxH, aspect) {
  let w = boxW, h = boxW / aspect;
  if (h > boxH) { h = boxH; w = boxH * aspect; }
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

export function confirmDialog(message) {
  return Promise.resolve(window.confirm(message));
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
