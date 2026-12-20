/* Engzone Coins v2 — клиент Telegram Mini App (без фреймворков) */
(() => {
const tg = window.Telegram && window.Telegram.WebApp;
const params = new URLSearchParams(location.search);
const DEV = params.get('dev') ? (v => { const [id, ...n] = v.split(':'); return id + ':' + encodeURIComponent(n.join(':')); })(params.get('dev')) : '';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── язык ───────── */
let LANG = (() => { try { return localStorage.getItem('lang') || ''; } catch (e) { return ''; } })() || (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && String(tg.initDataUnsafe.user.language_code || '').startsWith('uz') ? 'uz' : 'ru');
if (params.get('lang')) LANG = params.get('lang');
const ruForm = n => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? 2 : m === 1 ? 0 : m > 1 && m < 5 ? 1 : 2; };
const t = (k, p = {}) => { let v = (window.I18N[LANG] || {})[k]; if (v === undefined) v = window.I18N.ru[k]; if (v === undefined) return k; if (Array.isArray(v)) v = v[ruForm(p.n)]; return String(v).replace(/\{(\w+)\}/g, (_, x) => p[x] ?? ''); };
const fmt = n => Number(n).toLocaleString('ru-RU');
const coinsTxt = n => `${fmt(n)} ${t('w.coin', { n })}`;
const MONTHS = { ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], uz: ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'] };
const fmtDate = ts => { const d = new Date(ts * 1000); return `${d.getDate()} ${MONTHS[LANG][d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const hms = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return [h, m, s].map(x => String(x).padStart(2, '0')).join(':'); };

/* ───────── иконки ───────── */
const I = (d, w = 24) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  shop: I('<path d="M5 8h14l-1.2 12H6.2L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
  wallet: I('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>'),
  trophy: I('<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>'),
  history: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c.7-4.2 4-6 8-6s7.3 1.8 8 6"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18.5 14.8c1.7.7 2.7 2.3 3 4.7"/>'),
  orders: I('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  more: I('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'), minus: I('<path d="M5 12h14"/>'),
  trash: I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', 16),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 20),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 20),
  lock: I('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 12),
  gift: I('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2.5 0-4-1-4-2.5S9 3 10.5 4 12 8 12 8zm0 0c2.5 0 4-1 4-2.5S15 3 13.5 4 12 8 12 8z"/>'),
  bell: I('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z"/><path d="M10 21h4"/>', 22),
  heart: I('<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z"/>', 18),
  pencil: I('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z"/>', 18),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', 18),
  send: I('<path d="M21 3L3 10.5l6 2.5 2.5 6L21 3z"/><path d="M9 13l5-4"/>', 18),
  camera: I('<path d="M4 8h3l1.5-2h7L17 8h3v11H4V8z"/><circle cx="12" cy="13" r="3.5"/>', 20),
  undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', 18),
  megaphone: I('<path d="M3 11v3a1 1 0 0 0 1 1h3l8 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M19 9a4 4 0 0 1 0 6"/>', 20),
  download: I('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', 20),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 18),
  star: I('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8L12 3z"/>', 26),
  bolt: I('<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/>', 26),
  crown: I('<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/>', 26),
};
const coin = (s = 22) => `<svg viewBox="0 0 100 100" width="${s}" height="${s}"><circle cx="50" cy="50" r="47" fill="url(#gRim)"/><circle cx="50" cy="50" r="40" fill="url(#gCoin)"/><circle cx="50" cy="50" r="34" fill="none" stroke="#B97708" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="3 4"/><path d="M36 30h30v8H44.5v7H62v8H44.5v7H66v8H36z" fill="#8A5600" opacity=".92"/><path d="M36 30h30v3H39z" fill="#FFF2B8" opacity=".6"/></svg>`;

/* ───────── состояние ───────── */
const S = { me: null, items: [], wallet: null, history: null, lbData: null, lbPeriod: 'week', students: null, totalCoins: 0, orders: null, ordFilter: 'todo', stats: null, tab: 'shop', histTab: 'buys', q: '', shopFilter: 'all', flashId: null, offset: 0, animRows: false };
const nowS = () => (Date.now() + S.offset) / 1000;
const TABS = {
  student: [['shop', 'tab.shop', ICON.shop], ['wallet', 'tab.wallet', ICON.wallet], ['rank', 'tab.rank', ICON.trophy], ['history', 'tab.history', ICON.history], ['profile', 'tab.profile', ICON.user]],
  teacher: [['shop', 'tab.shop', ICON.shop], ['students', 'tab.students', ICON.users], ['orders', 'tab.orders', ICON.orders], ['stats', 'tab.stats', ICON.chart], ['more', 'tab.more', ICON.more]],
};
const tabsFor = () => TABS[S.me.is_teacher ? 'teacher' : 'student'];
const DATA = { shop: ['items'], wallet: ['wallet', 'items'], rank: ['lbData'], history: ['history', 'items'], profile: ['wallet'], students: ['students'], orders: ['orders'], stats: ['stats'], more: [] };

/* ───────── утилиты ───────── */
function haptic(x = 'light') { try { if (!tg || !tg.HapticFeedback) return; if (['success', 'error', 'warning'].includes(x)) tg.HapticFeedback.notificationOccurred(x); else if (x === 'select') tg.HapticFeedback.selectionChanged(); else tg.HapticFeedback.impactOccurred(x); } catch (e) {} }
let toastT;
function toast(msg, err = false) {
  const el = $('#toast'); el.textContent = msg; el.className = 'toast' + (err ? ' err' : '');
  requestAnimationFrame(() => el.classList.add('show')); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3000); haptic(err ? 'error' : 'success');
}
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (tg && tg.initData) headers['X-Init-Data'] = tg.initData; else if (DEV) headers['X-Dev-User'] = DEV;
  const r = await fetch('/api' + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let data = {}; try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const d = data.detail || {}; const key = 'err.' + (d.code || 'generic'); const e = new Error(window.I18N.ru[key] ? t(key, d.p || {}) : t('err.generic')); e.code = d.code; throw e; }
  return data;
}
function countTo(el, to, from = 0, dur = 900) {
  if (!el) return; if (reduced || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  (function f(x) { const p = Math.min(1, (x - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(f); })(t0);
}
const hash = s => { let h = 2166136261; for (const c of String(s).toLowerCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle('loading', on); };
const initials = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

/* ───────── аватары: мальчик / девочка ───────── */
const AVA = {
  m: `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#CFEFD6"/><path d="M10 100c2-21 19-31 40-31s38 10 40 31z" fill="#178A31"/><path d="M40 76l10 9 10-9" fill="#fff" opacity=".9"/><rect x="43" y="58" width="14" height="17" rx="6" fill="#E3B089"/><circle cx="50" cy="44" r="21" fill="#F4CBA9"/><path d="M28.5 43c-3-19 12-27 24-25 12 2 20 11 18 25-4-9-10-13-20-13-9 0-16 4-22 13z" fill="#3A2415"/><circle cx="42" cy="47" r="2.3" fill="#2A1A10"/><circle cx="58" cy="47" r="2.3" fill="#2A1A10"/><path d="M43.5 55c4 4 9 4 13 0" stroke="#B5694A" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="36.5" cy="52" r="3.2" fill="#F29C86" opacity=".4"/><circle cx="63.5" cy="52" r="3.2" fill="#F29C86" opacity=".4"/></svg>`,
  f: `<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#FFE7A3"/><path d="M24 52c-4-27 8-38 26-38s30 11 26 38c-1 14 2 22 7 28-11 2-19-3-23-11H40c-4 8-12 13-23 11 5-6 8-14 7-28z" fill="#5A3417"/><path d="M10 100c2-21 19-31 40-31s38 10 40 31z" fill="#1FA13A"/><rect x="43" y="58" width="14" height="17" rx="6" fill="#E3B089"/><circle cx="50" cy="45" r="21" fill="#F4CBA9"/><path d="M29 43c3-15 14-19 25-17 11 2 17 9 17 17-9-7-15-9-23-7-8 1-14 4-19 7z" fill="#5A3417"/><circle cx="42" cy="48" r="2.3" fill="#2A1A10"/><circle cx="58" cy="48" r="2.3" fill="#2A1A10"/><path d="M43.5 56c4 4 9 4 13 0" stroke="#B5694A" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="36.5" cy="53" r="3.2" fill="#F29C86" opacity=".4"/><circle cx="63.5" cy="53" r="3.2" fill="#F29C86" opacity=".4"/><path d="M62 24l6-5 2 8zM62 24l-1 8 8-3z" fill="#F5B82E"/><circle cx="64" cy="26" r="2.6" fill="#B97708"/></svg>`,
};
const AVC = ['#12742A', '#B97708', '#0E4A1F', '#178A31', '#7A5A12', '#1B6B4A'];
function avatar(u, size = 38) {
  const base = `width:${size}px;height:${size}px`;
  if (u.gender === 'm' || u.gender === 'f') return `<div class="avatar svg" style="${base}">${AVA[u.gender]}</div>`;
  if (u.photo_url) return `<div class="avatar" style="${base}"><img src="${esc(u.photo_url)}" alt="" onerror="this.parentNode.innerHTML=''"></div>`;
  return `<div class="avatar" style="${base};background:${AVC[hash(u.name || '') % AVC.length]};font-size:${Math.round(size * .38)}px">${esc(initials(u.name || ''))}</div>`;
}

/* ───────── генеративная графика вещей ───────── */
const PAL = [['#0E4A1F', '#1FA13A', '#F5B82E', '#fff'], ['#F5B82E', '#FFD968', '#0E4A1F', '#0A3416'], ['#178A31', '#8FD69E', '#0A3416', '#fff'], ['#0A3416', '#F5B82E', '#1FA13A', '#fff'], ['#DDF2E0', '#1FA13A', '#0E4A1F', '#0A3416'], ['#12742A', '#FFD968', '#06240F', '#fff']];
function art(name) {
  const h = hash(name), [bg, a, b, ink] = PAL[h % PAL.length], k = (h >>> 5) % 4, j = (h >>> 9) % 14;
  let g = '';
  if (k === 0) g = `<circle cx="${70 + j}" cy="20" r="40" fill="${a}"/><circle cx="96" cy="72" r="26" fill="${b}"/><circle cx="14" cy="-2" r="22" fill="${b}" opacity=".45"/>`;
  else if (k === 1) g = `<g transform="rotate(-28 50 40)">` + Array.from({ length: 8 }, (_, i) => `<rect x="-30" y="${i * 15 - 14}" width="170" height="${i % 3 ? 6 : 9}" fill="${i % 3 ? a : b}" opacity="${i % 3 ? .75 : 1}"/>`).join('') + `</g>`;
  else if (k === 2) g = `<g fill="none"><circle cx="100" cy="80" r="26" stroke="${a}" stroke-width="10"/><circle cx="100" cy="80" r="48" stroke="${b}" stroke-width="6"/><circle cx="100" cy="80" r="70" stroke="${a}" stroke-width="10" opacity=".55"/></g>`;
  else g = Array.from({ length: 20 }, (_, i) => `<circle cx="${12 + (i % 5) * 18}" cy="${14 + Math.floor(i / 5) * 18}" r="3.2" fill="${a}" opacity=".8"/>`).join('') + `<circle cx="${78 + j / 2}" cy="26" r="20" fill="${b}"/>`;
  return { svg: `<svg viewBox="0 0 100 80" preserveAspectRatio="xMidYMid slice"><rect width="100" height="80" fill="${bg}"/>${g}</svg>`, ink, bg };
}
const letter = n => esc((String(n).trim()[0] || '?').toUpperCase());
const photoUrl = it => `/photo/${it.id}?v=${it.photo_v}`;
function tile(it) {
  if (it.has_photo) return `<div class="tile"><img src="${photoUrl(it)}" alt="" loading="lazy"></div>`;
  const a = art(it.name); return `<div class="tile">${a.svg}<span class="ltr" style="color:${a.ink};background:${a.bg}">${letter(it.name)}</span></div>`;
}
function thumb(name, itemId) {
  const it = itemId && S.items.find(i => i.id === itemId && i.has_photo);
  if (it) return `<div class="thumb"><img src="${photoUrl(it)}" alt=""></div>`;
  const a = art(name); return `<div class="thumb">${a.svg}<b style="color:${a.ink};background:${a.bg}">${letter(name)}</b></div>`;
}

/* ───────── 3D-монета ───────── */
function coin3d(size, { drag = false, step = 1.1 } = {}) {
  const T = Math.round(size * .27), layers = Math.max(6, Math.ceil(T / step) + 1); let edges = '';
  for (let i = 0; i < layers; i++) edges += `<i class="edge" style="transform:translateZ(${(-T / 2 + T * i / (layers - 1)).toFixed(2)}px)"></i>`;
  return `<div class="c3d" data-drag="${drag ? 1 : 0}" style="width:${size}px;height:${size}px"><div class="c3d-in">${edges}<div class="face" style="transform:translateZ(${T / 2 + .6}px)">${coin(size)}</div><div class="face" style="transform:rotateY(180deg) translateZ(${T / 2 + .6}px)">${coin(size)}</div></div></div>`;
}
const C3 = new WeakMap(); let loopOn = false;
function initCoins() {
  $$('.c3d').forEach(box => {
    if (box.closest('.rain')) return; const el = $('.c3d-in', box); if (C3.has(el)) return;
    const s = { ry: Math.random() * 90, rx: -20, vy: reduced ? 0 : .9, down: false, lx: 0, ly: 0 }; C3.set(el, s);
    if (box.dataset.drag === '1') {
      box.style.touchAction = 'pan-y'; box.style.cursor = 'grab';
      box.addEventListener('pointerdown', e => { s.down = true; s.lx = e.clientX; s.ly = e.clientY; box.setPointerCapture(e.pointerId); haptic('light'); });
      box.addEventListener('pointermove', e => { if (!s.down) return; const dx = e.clientX - s.lx, dy = e.clientY - s.ly; s.lx = e.clientX; s.ly = e.clientY; s.ry += dx * .8; s.vy = dx * .8; s.rx = Math.max(-60, Math.min(60, s.rx - dy * .5)); });
      const up = () => { s.down = false; }; box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
      box.addEventListener('click', () => { if (Math.abs(s.vy) < 3) { s.vy = 26; haptic('medium'); } });
    }
  });
  if (!loopOn) { loopOn = true; requestAnimationFrame(function loop() { const idle = reduced ? 0 : .9, tm = performance.now(); $$('.c3d-in').forEach(el => { const s = C3.get(el); if (!s) return; if (!s.down) { s.vy += (idle - s.vy) * .025; s.ry += s.vy; s.rx += (-20 + 10 * Math.sin(tm / 900) - s.rx) * .05; } el.style.transform = `rotateX(${s.rx.toFixed(1)}deg) rotateY(${s.ry.toFixed(1)}deg)`; }); requestAnimationFrame(loop); }); }
}
function coinRain(n = 12) {
  if (reduced) return;
  const w = document.createElement('div'); w.className = 'rain-wrap';
  w.innerHTML = Array.from({ length: n }, () => { const sz = 26 + Math.random() * 22; return `<span class="rain" style="left:${Math.random() * 100}%;--d:${(1.8 + Math.random() * 1.6).toFixed(2)}s;--dl:${(Math.random() * .9).toFixed(2)}s;--dx:${(Math.random() * 120 - 60).toFixed(0)}px;--r:${(540 + Math.random() * 900).toFixed(0)}deg">${coin3d(sz, { step: 2.2 })}</span>`; }).join('');
  document.body.append(w); setTimeout(() => w.remove(), 4200);
}
function confetti(n = 150) {
  if (reduced) return;
  const c = $('#confetti'), x = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.scale(dpr, dpr);
  const cols = ['#1FA13A', '#8FD69E', '#F5B82E', '#FFD968', '#ffffff'];
  const ps = Array.from({ length: n }, () => { const a = -Math.PI / 2 + (Math.random() - .5) * 1.9, v = 7 + Math.random() * 9; return { x: innerWidth / 2, y: innerHeight * .42, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - .5) * .35, w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[Math.floor(Math.random() * cols.length)] }; });
  const t0 = performance.now();
  (function f(tm) { x.clearRect(0, 0, innerWidth, innerHeight); const life = (tm - t0) / 2600; ps.forEach(p => { p.vy += .32; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.globalAlpha = Math.max(0, 1 - life * life); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }); if (life < 1) requestAnimationFrame(f); else x.clearRect(0, 0, innerWidth, innerHeight); })(t0);
}
/* наклон карточек за пальцем */
document.addEventListener('pointermove', e => { const el = e.target.closest && e.target.closest('.tilt'); if (!el || reduced) return; const r = el.getBoundingClientRect(); el.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 10 + 'deg'); el.style.setProperty('--rx', -((e.clientY - r.top) / r.height - .5) * 10 + 'deg'); });
['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => document.addEventListener(ev, e => { const el = e.target.closest && e.target.closest('.tilt'); if (el) { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); } }, true));

/* ───────── шторки ───────── */
function openSheet(html) {
  closeSheet(true);
  const root = $('#sheet-root'), bd = document.createElement('div'), sh = document.createElement('div');
  bd.className = 'backdrop'; sh.className = 'sheet'; sh.innerHTML = '<div class="grab"></div>' + html; root.append(bd, sh); bd.onclick = () => closeSheet();
  const g = $('.grab', sh); let y0 = null, dy = 0;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); sh.style.animation = 'none'; });
  g.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translate(-50%,${dy}px)`; });
  const end = () => { if (y0 === null) return; y0 = null; if (dy > 110) closeSheet(); else { sh.style.transition = 'transform .35s cubic-bezier(.34,1.4,.5,1)'; sh.style.transform = 'translate(-50%,0)'; } dy = 0; };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end); haptic('light'); initCoins(); return sh;
}
function closeSheet(instant) {
  const root = $('#sheet-root'); if (!root.children.length) return;
  if (instant) { root.innerHTML = ''; return; }
  const [bd, sh] = root.children; bd.classList.add('out'); sh.classList.add('out'); sh.style.animation = ''; sh.style.transform = '';
  setTimeout(() => { if (root.contains(sh)) root.innerHTML = ''; }, 300);
}
function confirmSheet({ title, sub, ok, danger = false, cancel = t('btn.cancel') }) {
  return new Promise(res => {
    const sh = openSheet(`<h3>${title}</h3><div class="sub">${sub}</div><div class="actions"><button class="btn btn-ghost" data-x>${cancel}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${ok}</button></div>`);
    $('[data-x]', sh).onclick = () => { closeSheet(); res(false); }; $('[data-ok]', sh).onclick = () => { closeSheet(); res(true); };
  });
}

/* ───────── каркас ───────── */
function render(animate = true) {
  const app = $('#app'); app.classList.toggle('noanim', !animate); $('#dock').classList.toggle('noanim', !animate);
  const me = S.me, unread = me.unread || 0;
  document.documentElement.lang = LANG;
  $('#top').innerHTML = `<img class="logo" src="/static/logo.png" alt=""><div class="brand"><b>Engzone Coins</b><span>${me.is_teacher ? t('top.teacher') : t('top.student')}</span></div><button class="icon-btn bell ${unread ? 'ring' : ''}" id="bell" aria-label="${t('notif.title')}">${ICON.bell}${unread ? `<i class="badge">${unread > 9 ? '9+' : unread}</i>` : ''}</button>${me.is_teacher ? `<span class="role-chip">${t('role.teacher')}</span>` : avatar(me, 40)}`;
  $('#bell').onclick = openNotifs;
  const fn = { shop: vShop, wallet: vWallet, rank: vRank, history: vHistory, profile: vProfile, students: vStudents, orders: vOrders, stats: vStats, more: vMore }[S.tab];
  $('#view').innerHTML = `<section>${fn(animate)}</section>`;
  bindView(animate); renderDock(); app.classList.toggle('rows', !!S.animRows); initCoins();
  if (animate) requestAnimationFrame(() => requestAnimationFrame(() => $$('[data-w]').forEach(e => e.style.width = e.dataset.w + '%')));
}
function renderDock() {
  const tabs = tabsFor(), i = Math.max(0, tabs.findIndex(x => x[0] === S.tab)), d = $('#dock');
  d.style.setProperty('--n', tabs.length); d.style.setProperty('--i', i);
  d.innerHTML = `<span class="pill"></span>` + tabs.map(x => `<button data-tab="${x[0]}" class="${x[0] === S.tab ? 'on' : ''}">${x[2]}<span>${t(x[1])}</span></button>`).join('');
  $$('button', d).forEach(b => b.onclick = () => gotoTab(b.dataset.tab));
}
function gotoTab(tab) { if (S.tab === tab) return; haptic('select'); S.tab = tab; if (tab === 'rank') S.lbData = null; render(true); loadTab(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
const barAttr = (w, a) => a ? `style="width:0" data-w="${w}"` : `style="width:${w}%"`;
const secH = (title, hint = '', i = 1) => `<div class="sec-h rise" style="--i:${i}"><h2>${title}</h2>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
const emptyBox = (icon, title, sub) => `<div class="empty rise"><div class="ei">${icon}</div><b>${title}</b>${sub}</div>`;

/* ───────── главная / магазин ───────── */
function heroArt() { return `<svg class="hero-art" viewBox="0 0 200 200" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"><path d="M20 170C40 90 90 50 170 40"/><path d="M50 185c20-60 60-95 130-105" opacity=".6"/><path d="M140 28l32 10-14 30"/></svg>`; }
function vHero(animate) {
  const me = S.me;
  if (me.is_teacher) {
    const n = S.students ? S.students.length : 0;
    return `<div class="hero tilt rise" style="--i:0">${heroArt()}<div class="label">${t('hero.circ')}</div><div class="bal"><span class="num" id="bal" data-to="${S.totalCoins}">${animate ? 0 : fmt(S.totalCoins)}</span><small>${t('hero.total')}</small></div><div class="coin-wrap">${coin3d(84)}</div><div class="stats"><div class="stat"><div class="num">${n}</div><span>${t('w.student', { n })}</span></div><div class="stat"><div class="num">${S.items.length}</div><span>${t('hero.items', { n: S.items.length })}</span></div></div></div>`;
  }
  const goal = S.items.filter(i => i.price > me.balance && i.stock !== 0).sort((a, b) => a.price - b.price)[0];
  const g = goal ? `<div class="goal"><div class="row"><span>${t('hero.goal', { name: esc(goal.name) })}</span><b>${t('hero.more', { n: fmt(goal.price - me.balance) })}</b></div><div class="bar"><i ${barAttr(Math.min(100, Math.round(me.balance / goal.price * 100)), animate)}></i></div></div>` : (S.items.length ? `<div class="goal"><div class="row"><span>${t('hero.all')}</span></div></div>` : '');
  return `<div class="hero tilt rise" style="--i:0">${heroArt()}<div class="label">${t('hero.balance')}</div><div class="bal"><span class="num" id="bal" data-to="${me.balance}">${animate ? 0 : fmt(me.balance)}</span><small>${t('w.coin', { n: me.balance })}</small></div><div class="coin-wrap" id="coinw">${coin3d(84)}</div>${g}</div>`;
}
function vShop(animate) {
  const me = S.me, tch = me.is_teacher;
  let list = S.items;
  if (!tch && S.shopFilter === 'can') list = list.filter(i => me.balance >= i.price && i.stock !== 0);
  if (!tch && S.shopFilter === 'wish') list = list.filter(i => i.wished);
  const cards = list.map((it, n) => {
    const can = me.balance >= it.price, out = it.stock === 0, need = Math.min(100, Math.round(me.balance / it.price * 100));
    const rise = animate || S.flashId === it.id ? `rise" style="--i:${Math.min(n, 10) + 1}` : '';
    const stock = it.stock !== null && it.stock !== undefined ? (out ? `<span class="stock out">${t('shop.soldout')}</span>` : it.stock <= 5 ? `<span class="stock">${t('shop.left', { n: it.stock })}</span>` : '') : '';
    return `<div class="card ${out ? 'soldout' : ''} ${rise}" data-item="${it.id}" role="button" tabindex="0">
      ${tch ? `<button class="del" data-del="${it.id}" aria-label="${t('btn.delete')}">${ICON.trash}</button>` : `<button class="heart ${it.wished ? 'on' : ''}" data-wish="${it.id}" aria-label="wish">${ICON.heart}</button>`}
      ${tile(it)}
      <div class="body"><div class="name">${esc(it.name)}</div>${stock}${!tch && !can && !out ? `<div class="need"><i ${barAttr(need, animate)}></i></div>` : ''}
        <div class="foot"><span class="price">${coin(20)}${fmt(it.price)}</span>${tch ? `<span class="buy off">${ICON.pencil}</span>` : out ? `<span class="buy off">${t('shop.soldout')}</span>` : can ? `<span class="buy">${t('btn.buy')}</span>` : `<span class="buy off">${t('hero.more', { n: fmt(it.price - me.balance) })}</span>`}</div></div></div>`;
  }).join('');
  const add = tch ? `<button class="card add-card rise" style="--i:1" id="addItem"><span class="plus">${ICON.plus}</span>${t('shop.add')}</button>` : '';
  const filt = !tch ? `<div class="chips-row rise" style="--i:2">${[['all', t('f.all')], ['can', t('f.can')], ['wish', t('f.wish')]].map(([k, l]) => `<button class="fchip ${S.shopFilter === k ? 'on' : ''}" data-sf="${k}">${l}</button>`).join('')}</div>` : '';
  const empty = !list.length && !tch ? emptyBox(S.shopFilter === 'wish' ? ICON.heart.replace('width="18" height="18"', 'width="64" height="64"') : ICON.gift.replace('width="24" height="24"', 'width="64" height="64"'), S.shopFilter === 'all' ? t('shop.empty') : S.shopFilter === 'wish' ? t('shop.nowish') : t('shop.nocan'), S.shopFilter === 'all' ? t('shop.empty2') : '') : '';
  return `${vHero(animate)}${secH(t('shop.title'), t('w.item', { n: S.items.length }) )}${filt}<div class="grid">${add}${cards}</div>${empty}`;
}

/* ───────── кошелёк ───────── */
function vWallet(animate) {
  const w = S.wallet, me = S.me;
  if (!w) return `<div class="skel" style="height:360px"></div><div class="skel" style="height:120px;margin-top:14px"></div>`;
  const wish = S.items.filter(i => i.wished);
  const wl = wish.length ? wish.map((it, n) => { const p = Math.min(100, Math.round(me.balance / it.price * 100)), can = me.balance >= it.price && it.stock !== 0; return `<div class="row-card rise" style="--i:${n + 4}" data-wishrow="${it.id}">${thumb(it.name, it.id)}<div class="mid"><div class="t">${esc(it.name)}</div><div class="bar sm"><i ${barAttr(p, animate)}></i></div><div class="s">${can ? t('wal.canbuy') : t('hero.more', { n: fmt(it.price - me.balance) })}</div></div><span class="price">${coin(18)}${fmt(it.price)}</span></div>`; }).join('') : `<div class="empty small rise" style="--i:4">${t('wal.nowish')}</div>`;
  const rec = w.recent.length ? w.recent.map((x, n) => txRow(x, n + 6)).join('') : '';
  return `<div class="wallet-hero tilt rise" style="--i:0">${heroArt()}<div class="label">${t('hero.balance')}</div>${coin3d(190, { drag: true })}<div class="c3d-shadow"></div><div class="bal center"><span class="num" id="bal" data-to="${me.balance}">${animate ? 0 : fmt(me.balance)}</span><small>${t('w.coin', { n: me.balance })}</small></div><div class="hint-spin">${t('wal.spin')}</div></div>
    <div class="tiles">${[[t('wal.earned'), fmt(w.earned), 'up'], [t('wal.spent'), fmt(w.spent), 'down'], [t('wal.week'), '+' + fmt(w.week), 'up'], [t('wal.rank'), w.rank ? '#' + w.rank : '—', 'rank', t('wal.of', { n: w.total })]].map(([l, v, k, sub], n) => `<div class="tile-stat rise" style="--i:${n + 1}"><span>${l}</span><b class="num">${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`).join('')}</div>
    ${secH(t('wal.wishes'), '', 3)}<div class="list">${wl}</div>
    ${rec ? secH(t('wal.recent'), `<button class="link" data-gohist>${t('wal.all')}</button>`, 5) + `<div class="list">${rec}</div>` : ''}`;
}
function txRow(x, i) {
  const label = t('tx.' + x.kind), sub = [x.note, fmtDate(x.created_at)].filter(Boolean).join(' · '), pos = x.amount > 0;
  return `<div class="row-card rise" style="--i:${Math.min(i, 9)}"><div class="thumb mark ${pos ? 'pos' : 'neg'}">${pos ? ICON.plus : ICON.minus}</div><div class="mid"><div class="t">${label}</div><div class="s">${esc(sub)}</div></div><span class="amt ${pos ? 'pos' : 'neg'}">${pos ? '+' : '−'}${fmt(Math.abs(x.amount))}</span></div>`;
}

/* ───────── рейтинг ───────── */
function vRank(animate) {
  const d = S.lbData, seg = `<div class="seg pos-on rise" style="--n:3;--i:${['week', 'month', 'all'].indexOf(S.lbPeriod)};--i0:0"><span class="thumb-bg"></span>${['week', 'month', 'all'].map(k => `<button data-lp="${k}" class="${S.lbPeriod === k ? 'on' : ''}">${t('rank.' + k)}</button>`).join('')}</div>`;
  if (!d) return `${secH(t('rank.title'), '', 0)}${seg}<div class="skel" style="height:240px;margin-top:16px"></div>`;
  const rows = d.rows, top = rows.slice(0, 3), rest = rows.slice(3);
  const order = [1, 0, 2], H = [128, 98, 76];
  const pod = top.length ? `<div class="podium rise" style="--i:2">${order.map(i => { const u = top[i]; if (!u) return '<div class="pod empty"></div>'; return `<div class="pod p${i + 1} ${u.id === S.me.id ? 'me' : ''}">${i === 0 ? `<span class="crown">${ICON.crown}</span>` : ''}${avatar(u, i === 0 ? 64 : 52)}<b>${esc(u.short || u.name)}</b><span class="sc">${coin(14)}${fmt(u.score)}</span><div class="bar3d" style="--h:${H[i]}px"><span>${i + 1}</span></div></div>`; }).join('')}</div>` : '';
  const list = rest.map((u, n) => `<div class="row-card rise ${u.id === S.me.id ? 'mine' : ''}" style="--i:${Math.min(n, 8) + 3}"><span class="place">${n + 4}</span>${avatar(u, 42)}<div class="mid"><div class="t">${esc(S.me.is_teacher ? u.name : u.short)}</div></div><span class="price">${coin(18)}${fmt(u.score)}</span></div>`).join('');
  const mine = !S.me.is_teacher && d.me ? `<div class="mycard rise" style="--i:3"><span>${t('rank.you')}</span><b class="num">#${d.me}</b><small>${t('wal.of', { n: d.total })} · ${coinsTxt(d.my_score)}</small></div>` : '';
  return `${secH(t('rank.title'), t('rank.sub'), 0)}${seg}${rows.length ? pod : emptyBox(ICON.trophy.replace('width="24" height="24"', 'width="64" height="64"'), t('rank.empty'), t('rank.empty2'))}${mine}<div class="list" style="margin-top:12px">${list}</div>`;
}

/* ───────── история ───────── */
function vHistory(animate) {
  const h = S.history;
  const sw = `<div class="seg pos-on rise" style="--n:2;--i:${S.histTab === 'buys' ? 0 : 1}"><span class="thumb-bg"></span><button data-ht="buys" class="${S.histTab === 'buys' ? 'on' : ''}">${t('hist.buys')}</button><button data-ht="coins" class="${S.histTab === 'coins' ? 'on' : ''}">${t('hist.coins')}</button></div>`;
  if (!h) return `${secH(t('hist.title'), '', 0)}${sw}<div class="list" style="margin-top:14px">${'<div class="skel" style="height:96px"></div>'.repeat(3)}</div>`;
  let body = '';
  if (S.histTab === 'buys') {
    body = h.purchases.length ? h.purchases.map((p, n) => {
      const left = p.refund_until - nowS(), open = !p.refunded_at && left > 0;
      const chip = p.refunded_at ? `<span class="chip muted">${t('st.refunded')}</span>` : p.delivered_at ? `<span class="chip">${ICON.check}${t('st.delivered')}</span>` : open ? `<span class="chip gold">${t('st.canrefund')}</span>` : `<span class="chip muted">${t('st.waiting')}</span>`;
      const closed = !p.refunded_at && !open ? ` · ${ICON.lock} ${t('st.closed')}` : '';
      const extra = open ? `<div class="refund"><div class="ring"><svg viewBox="0 0 44 44"><circle class="bg" cx="22" cy="22" r="18"/><circle class="fg" cx="22" cy="22" r="18" stroke-dasharray="113.1" stroke-dashoffset="${(113.1 * (1 - left / 86400)).toFixed(1)}"/></svg><span data-hh>${Math.ceil(left / 3600)}${t('u.h')}</span></div><div class="info">${t('hist.left')}<b class="num" data-cd>${hms(left)}</b></div><button class="btn btn-ghost btn-sm" data-refund="${p.id}">${t('btn.refund')}</button></div>` : '';
      return `<div class="row-card hp rise" style="--i:${Math.min(n, 8) + 1}" ${open ? `data-until="${p.refund_until}"` : ''}><div class="top-row">${thumb(p.item_name, p.item_id)}<div class="mid"><div class="t">${esc(p.item_name)}</div><div class="s">${fmtDate(p.created_at)}${closed}</div></div><div class="col-end"><span class="amt ${p.refunded_at ? 'struck' : 'neg'}">−${fmt(p.price)}</span>${chip}</div></div>${extra}</div>`;
    }).join('') : emptyBox(ICON.history.replace('width="24" height="24"', 'width="64" height="64"'), t('hist.nobuys'), t('hist.nobuys2'));
  } else body = h.transactions.length ? h.transactions.map((x, n) => txRow(x, n + 1)).join('') : emptyBox(ICON.history.replace('width="24" height="24"', 'width="64" height="64"'), t('hist.notx'), t('hist.notx2'));
  return `${secH(t('hist.title'), '', 0)}${sw}<div class="list" style="margin-top:14px">${body}</div>`;
}

/* ───────── профиль / настройки ───────── */
function settingsCards() {
  const me = S.me;
  return `<div class="panel rise" style="--i:2"><div class="p-title">${t('set.lang')}</div><div class="seg pos-on" id="langSeg" style="--n:2;--i:${LANG === 'ru' ? 0 : 1}"><span class="thumb-bg"></span><button data-lang="ru" class="${LANG === 'ru' ? 'on' : ''}">Русский</button><button data-lang="uz" class="${LANG === 'uz' ? 'on' : ''}">O‘zbekcha</button></div></div>
  <div class="panel rise row-between" style="--i:3"><div><div class="p-title">${t('set.notify')}</div><div class="p-sub">${t('set.notify2')}</div></div><button class="switch ${me.notify_bot ? 'on' : ''}" id="swNotify" role="switch" aria-checked="${me.notify_bot}"><i></i></button></div>`;
}
const ACH = [['first', ICON.gift, w => w.purchases >= 1], ['saver', ICON.bolt, w => w.balance >= 100], ['collector', ICON.star, w => w.earned >= 200], ['shopper', ICON.shop.replace('width="24" height="24"', 'width="26" height="26"'), w => w.purchases >= 5], ['top3', ICON.trophy.replace('width="24" height="24"', 'width="26" height="26"'), w => w.rank && w.rank <= 3], ['dreamer', ICON.heart.replace('width="18" height="18"', 'width="26" height="26"'), w => w.wishlist >= 3]];
function vProfile(animate) {
  const me = S.me, w = S.wallet;
  const pick = `<div class="gender-pick small rise" style="--i:1">${['m', 'f'].map(g => `<button data-gender="${g}" class="${me.gender === g ? 'on' : ''}"><span>${AVA[g]}</span><b>${t('g.' + g)}</b></button>`).join('')}</div><div class="panel rise" style="--i:2"><div class="p-title">${t('prof.name')}</div><div class="row-flex"><input class="input" id="pname" maxlength="60" value="${esc(me.name)}"><button class="btn btn-primary" id="pnameSave">${t('btn.save')}</button></div></div>`;
  const ach = w ? ACH.map(([id, ic, test], n) => { const ok = test({ ...w, balance: me.balance }); return `<div class="badge3d ${ok ? 'on' : ''} rise" style="--i:${n + 4}"><div class="bd"><span>${ic}</span></div><b>${t('ach.' + id)}</b><small>${t('ach.' + id + '.d')}</small></div>`; }).join('') : '';
  return `<div class="profile-head rise" style="--i:0">${avatar(me, 92)}<h2>${esc(me.name)}</h2><div class="chips-row center"><span class="chip">ID ${me.id}</span><span class="chip gold">${coinsTxt(me.balance)}</span></div></div>${pick}${settingsCards()}
  ${secH(t('ach.title'), w ? `${ACH.filter(a => a[2]({ ...w, balance: me.balance })).length}/${ACH.length}` : '', 4)}<div class="badges">${ach}</div>
  ${secH(t('how.title'), '', 5)}<div class="panel rise" style="--i:6"><ol class="how"><li>${t('how.1')}</li><li>${t('how.2')}</li><li>${t('how.3')}</li><li>${t('how.4')}</li></ol></div>`;
}

/* ───────── учитель: ученики ───────── */
function studentRows() {
  const list = (S.students || []).filter(s => !S.q || (s.name + ' ' + s.username).toLowerCase().includes(S.q.toLowerCase()));
  if (S.students && !S.students.length) return emptyBox(ICON.users.replace('width="24" height="24"', 'width="64" height="64"'), t('stu.none'), t('stu.none2'));
  if (!list.length) return `<div class="empty"><b>${t('stu.notfound')}</b></div>`;
  return list.map((s, n) => `<button class="row-card rise" style="--i:${Math.min(n, 10) + 1}" data-stu="${s.id}">${avatar(s, 46)}<div class="mid"><div class="t">${esc(s.name)}</div><div class="s">${s.claimed ? (s.username ? '@' + esc(s.username) : 'ID ' + s.id) : `<span class="chip gold sm">${t('stu.waiting')}</span>`}</div></div><span class="price">${coin(20)}${fmt(s.balance)}</span></button>`).join('');
}
function vStudents(animate) {
  return `${vHero(animate)}${secH(t('tab.students'), t('stu.hint'))}<div class="row-flex rise" style="--i:2;margin-bottom:14px"><label class="search">${ICON.search}<input class="input" id="q" placeholder="${t('stu.search')}" value="${esc(S.q)}" autocomplete="off"></label><button class="btn btn-ghost btn-sm sq" id="grantAll" title="${t('stu.all')}">${ICON.gift}</button><button class="btn btn-primary btn-sm sq" id="addStu" title="${t('stu.add')}">${ICON.plus}</button></div><div class="list" id="stuList">${studentRows()}</div>`;
}

/* ───────── учитель: заказы ───────── */
function vOrders(animate) {
  const o = S.orders, f = S.ordFilter;
  const cnt = o ? { todo: o.orders.filter(p => !p.refunded_at && !p.delivered_at).length, done: o.orders.filter(p => p.delivered_at && !p.refunded_at).length, ref: o.orders.filter(p => p.refunded_at).length, all: o.orders.length } : {};
  const chips = `<div class="chips-row rise" style="--i:1">${[['todo', 'ord.todo'], ['done', 'ord.done'], ['ref', 'ord.ref'], ['all', 'f.all']].map(([k, l]) => `<button class="fchip ${f === k ? 'on' : ''}" data-of="${k}">${t(l)}${o ? `<i>${cnt[k]}</i>` : ''}</button>`).join('')}</div>`;
  let body;
  if (!o) body = '<div class="skel" style="height:90px"></div>'.repeat(3);
  else {
    const list = o.orders.filter(p => f === 'all' || (f === 'todo' && !p.refunded_at && !p.delivered_at) || (f === 'done' && p.delivered_at && !p.refunded_at) || (f === 'ref' && p.refunded_at));
    body = list.length ? list.map((p, n) => {
      const st = p.refunded_at ? `<span class="chip muted">${t('st.refunded')}</span>` : p.delivered_at ? `<span class="chip">${ICON.check}${t('st.delivered')}</span>` : p.refundable ? `<span class="chip gold">${t('st.canrefund')}</span>` : `<span class="chip">${t('ord.final')}</span>`;
      const act = p.refunded_at ? '' : p.delivered_at ? `<button class="link" data-undeliver="${p.id}">${t('ord.undo')}</button>` : `<button class="btn btn-primary btn-sm" data-deliver="${p.id}">${t('ord.give')}</button>`;
      return `<div class="row-card hp rise" style="--i:${Math.min(n, 9) + 1}"><div class="top-row">${thumb(p.item_name)}<div class="mid"><div class="t">${esc(p.item_name)}</div><div class="s">${esc(p.student)}<br>${fmtDate(p.created_at)}</div></div><div class="col-end"><span class="price">${coin(18)}${fmt(p.price)}</span>${st}</div></div>${act ? `<div class="refund end">${act}</div>` : ''}</div>`;
    }).join('') : emptyBox(ICON.orders.replace('width="24" height="24"', 'width="64" height="64"'), t('ord.none'), t('ord.none2'));
  }
  return `${secH(t('tab.orders'), t('ord.hint'), 0)}${chips}<div class="list" style="margin-top:12px">${body}</div>`;
}

/* ───────── учитель: статистика ───────── */
function vStats(animate) {
  const s = S.stats; if (!s) return `${secH(t('tab.stats'), '', 0)}<div class="skel" style="height:220px"></div>`;
  const mx = Math.max(10, ...s.series.map(x => Math.max(x.granted, x.spent))), W = 340, Hh = 130;
  const bars = s.series.map((x, i) => { const gx = 8 + i * 23.5, gh = x.granted / mx * Hh, sh = x.spent / mx * Hh, dn = new Date(x.day * 86400000).getUTCDate(); return `<g><rect class="gb" x="${gx}" y="${Hh - gh + 4}" width="8" height="${gh}" rx="3" style="animation-delay:${i * 45}ms"/><rect class="sb" x="${gx + 9}" y="${Hh - sh + 4}" width="8" height="${sh}" rx="3" style="animation-delay:${i * 45 + 25}ms"/><text x="${gx + 8.5}" y="${Hh + 20}" text-anchor="middle">${dn}</text></g>`; }).join('');
  const topMax = Math.max(1, ...s.top_items.map(x => x.c));
  return `${secH(t('tab.stats'), t('st.days'), 0)}<div class="tiles">${[[t('st.circ'), fmt(s.circulation)], [t('st.granted'), '+' + fmt(s.granted7)], [t('st.spent'), fmt(s.spent7)], [t('st.buys'), fmt(s.purchases7)]].map(([l, v], n) => `<div class="tile-stat rise" style="--i:${n + 1}"><span>${l}</span><b class="num">${v}</b></div>`).join('')}</div>
  <div class="panel rise" style="--i:5"><div class="p-title row-between"><span>${t('st.chart')}</span><span class="legend"><i class="g"></i>${t('st.granted2')}<i class="s"></i>${t('st.spent2')}</span></div><svg class="chart" viewBox="0 0 ${W} ${Hh + 26}"><line x1="0" x2="${W}" y1="${Hh + 4}" y2="${Hh + 4}" stroke="var(--line)"/>${bars}</svg></div>
  ${secH(t('st.top'), '', 6)}<div class="panel rise" style="--i:7">${s.top_items.length ? s.top_items.map(x => `<div class="toprow"><span>${esc(x.name)}</span><div class="bar sm"><i ${barAttr(Math.round(x.c / topMax * 100), animate)}></i></div><b class="num">${x.c}</b></div>`).join('') : `<div class="p-sub">${t('st.notop')}</div>`}</div>
  ${s.pending ? `<button class="panel rise link-panel" style="--i:8" data-gotab="orders"><b>${t('st.pending', { n: s.pending })}</b><span>${t('st.open')}</span></button>` : ''}`;
}

/* ───────── учитель: ещё ───────── */
function vMore() {
  const me = S.me;
  return `${secH(t('tab.more'), '', 0)}${settingsCards()}
  <div class="panel rise" style="--i:4"><div class="p-title">${ICON.megaphone} ${t('ann.title')}</div><div class="p-sub">${t('ann.sub')}</div><textarea class="input area" id="annText" maxlength="500" placeholder="${t('ann.ph')}"></textarea><button class="btn btn-primary btn-block" id="annSend">${t('ann.send')}</button></div>
  <div class="panel rise" style="--i:5"><div class="p-title">${ICON.download} ${t('exp.title')}</div><div class="p-sub">${t('exp.sub')}</div><div class="actions"><button class="btn btn-ghost" data-export="ops">${t('exp.ops')}</button><button class="btn btn-ghost" data-export="orders">${t('exp.orders')}</button></div></div>
  <div class="panel rise" style="--i:6"><div class="p-title">${ICON.send} ${t('bot.title')}</div><div class="p-sub">${t('bot.sub')}</div>${me.bot_link ? `<div class="linkbox"><span>${esc(me.bot_link)}</span><button class="icon-btn" data-copy="${esc(me.bot_link)}">${ICON.copy}</button></div><button class="btn btn-primary btn-block" data-share="${esc(me.bot_link)}">${t('btn.share')}</button>` : `<div class="p-sub warn">${t('bot.nolink')}</div>`}</div>`;
}

/* ───────── привязка событий ───────── */
function bindView(animate) {
  const v = $('#view');
  const hero = $('#bal'); if (hero && animate) countTo(hero, +hero.dataset.to, 0, 1000);
  $$('[data-item]', v).forEach(c => c.onclick = () => { const it = S.items.find(i => i.id == c.dataset.item); S.me.is_teacher ? openItemSheet(it) : openBuy(it, c); });
  $$('[data-del]', v).forEach(b => b.onclick = e => { e.stopPropagation(); openDelete(S.items.find(i => i.id == b.dataset.del)); });
  $$('[data-wish]', v).forEach(b => b.onclick = async e => { e.stopPropagation(); const it = S.items.find(i => i.id == b.dataset.wish); try { const r = await api('/wish', { method: 'POST', body: { item_id: it.id } }); it.wished = r.wished; b.classList.toggle('on', r.wished); haptic('medium'); if (S.shopFilter === 'wish') render(false); } catch (er) { toast(er.message, true); } });
  $$('[data-sf]', v).forEach(b => b.onclick = () => { S.shopFilter = b.dataset.sf; haptic('select'); render(false); });
  const add = $('#addItem'); if (add) add.onclick = () => openItemSheet(null);
  $$('[data-ht]', v).forEach(b => b.onclick = () => { S.histTab = b.dataset.ht; haptic('select'); $('.seg').style.setProperty('--i', S.histTab === 'buys' ? 0 : 1); setTimeout(() => { S.animRows = true; render(false); S.animRows = false; }, 240); });
  $$('[data-lp]', v).forEach(b => b.onclick = () => { S.lbPeriod = b.dataset.lp; S.lbData = null; haptic('select'); $('.seg').style.setProperty('--i', ['week', 'month', 'all'].indexOf(S.lbPeriod)); setTimeout(() => { render(false); loadTab(); }, 220); });
  $$('[data-refund]', v).forEach(b => b.onclick = () => openRefund(S.history.purchases.find(p => p.id == b.dataset.refund)));
  $$('[data-wishrow]', v).forEach(b => b.onclick = () => { const it = S.items.find(i => i.id == b.dataset.wishrow); if (it) openBuy(it, b); });
  const gh = $('[data-gohist]', v); if (gh) gh.onclick = () => { S.histTab = 'coins'; gotoTab('history'); };
  $$('[data-gotab]', v).forEach(b => b.onclick = () => gotoTab(b.dataset.gotab));
  $$('[data-of]', v).forEach(b => b.onclick = () => { S.ordFilter = b.dataset.of; haptic('select'); S.animRows = true; render(false); S.animRows = false; });
  $$('[data-deliver]', v).forEach(b => b.onclick = () => deliver(b, b.dataset.deliver, true));
  $$('[data-undeliver]', v).forEach(b => b.onclick = () => deliver(b, b.dataset.undeliver, false));
  const q = $('#q'); if (q) q.oninput = () => { S.q = q.value; $('#stuList').innerHTML = studentRows(); bindStu(); }; bindStu();
  const ga = $('#grantAll'); if (ga) ga.onclick = openGrantAll;
  const as = $('#addStu'); if (as) as.onclick = openAddStudent;
  $$('[data-lang]', v).forEach(b => b.onclick = () => setLang(b.dataset.lang));
  const sw = $('#swNotify'); if (sw) sw.onclick = async () => { const on = !S.me.notify_bot; S.me.notify_bot = on; sw.classList.toggle('on', on); sw.setAttribute('aria-checked', on); haptic('select'); try { await api('/profile', { method: 'POST', body: { notify_bot: on } }); } catch (e) { toast(e.message, true); } };
  const pns = $('#pnameSave', v); if (pns) pns.onclick = async () => { const nm = $('#pname', v).value.trim(); if (nm.length < 2) return toast(t('onb.errname'), true); try { await api('/profile', { method: 'POST', body: { name: nm } }); S.me.name = nm; haptic('medium'); toast(t('item.saved')); render(false); } catch (e) { toast(e.message, true); } };
  $$('[data-gender]', v).forEach(b => b.onclick = async () => { S.me.gender = b.dataset.gender; haptic('medium'); try { await api('/profile', { method: 'POST', body: { gender: S.me.gender } }); } catch (e) {} render(false); });
  $$('[data-copy]', v).forEach(b => b.onclick = () => copyText(b.dataset.copy));
  $$('[data-share]', v).forEach(b => b.onclick = () => shareLink(b.dataset.share, ''));
  $$('[data-export]', v).forEach(b => b.onclick = () => doExport(b, b.dataset.export));
  const an = $('#annSend'); if (an) an.onclick = async () => { const text = $('#annText').value.trim(); if (!text) { toast(t('ann.empty'), true); return; } if (!await confirmSheet({ title: t('ann.confirm'), sub: `«${esc(text.slice(0, 120))}»`, ok: t('ann.send') })) return; busy(an, true); try { const r = await api('/announce', { method: 'POST', body: { text } }); $('#annText').value = ''; toast(t('ann.sent', { n: r.count })); } catch (e) { toast(e.message, true); } busy(an, false); };
}
function bindStu() { $$('[data-stu]').forEach(b => b.onclick = () => openCoins(S.students.find(s => s.id == b.dataset.stu))); }
async function setLang(l) { if (l === LANG) return; LANG = l; try { localStorage.setItem('lang', l); } catch (e) {} haptic('select'); try { await api('/profile', { method: 'POST', body: { lang: l } }); } catch (e) {} render(false); }
function copyText(s) { const ok = () => toast(t('toast.copied')); try { navigator.clipboard.writeText(s).then(ok, fb); } catch (e) { fb(); } function fb() { const a = document.createElement('textarea'); a.value = s; document.body.append(a); a.select(); try { document.execCommand('copy'); ok(); } catch (e) {} a.remove(); } }
function shareLink(link, name) { const url = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(t('invite.text', { name })); if (tg && tg.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank'); }
async function doExport(btn, kind) { busy(btn, true); try { const r = await api('/export?kind=' + kind, { method: 'POST' }); if (r.sent) toast(t('exp.sent')); else if (r.link) { toast(t('exp.link')); tg && tg.openLink ? tg.openLink(r.link) : window.open(r.link, '_blank'); } else toast(t('exp.fail'), true); } catch (e) { toast(e.message, true); } busy(btn, false); }
async function deliver(btn, id, on) { busy(btn, true); try { await api(`/orders/${id}/deliver`, { method: 'POST', body: { delivered: on } }); const p = S.orders.orders.find(x => x.id == id); p.delivered_at = on ? Math.floor(nowS()) : null; haptic('success'); render(false); toast(on ? t('ord.given') : t('ord.unmarked')); } catch (e) { busy(btn, false); toast(e.message, true); } }

/* ───────── уведомления ───────── */
const NIC = { coins: ICON.wallet, delivered: ICON.gift, teacher: ICON.orders, announce: ICON.megaphone, info: ICON.bell };
async function openNotifs() {
  const sh = openSheet(`<h3>${t('notif.title')}</h3><div class="sub">${t('notif.sub')}</div><div id="nl"><div class="skel" style="height:64px"></div></div>`);
  try {
    const rows = await api('/notifications'), el = $('#nl', sh); if (!el) return;
    el.innerHTML = rows.length ? rows.map((n, i) => `<div class="notif rise ${n.read_at ? '' : 'unread'}" style="--i:${Math.min(i, 8)}"><div class="ni">${NIC[n.kind] || NIC.info}</div><div class="nb"><b>${esc(n.title)}</b><span>${esc(n.body)}</span><small>${fmtDate(n.created_at)}</small></div></div>`).join('') : `<div class="empty small">${t('notif.none')}</div>`;
    if (S.me.unread) { S.me.unread = 0; await api('/notifications/read', { method: 'POST' }); const b = $('#bell'); if (b) { b.classList.remove('ring'); const bd = $('.badge', b); if (bd) bd.remove(); } }
  } catch (e) { toast(e.message, true); }
}

/* ───────── покупка и возврат ───────── */
function openBuy(item, cardEl) {
  if (!item) return; const me = S.me;
  if (item.stock === 0) { toast(t('err.sold_out'), true); return; }
  if (me.balance < item.price) { const n = item.price - me.balance; toast(t('toast.need', { n: fmt(n), w: t('w.coin2', { n }) }), true); if (cardEl) { cardEl.classList.remove('shake'); void cardEl.offsetWidth; cardEl.classList.add('shake'); } return; }
  const sh = openSheet(`<h3>${t('buy.title')}</h3><div class="sub">${t('buy.sub')}</div>
    <div class="preview">${thumb(item.name, item.id)}<div class="mid" style="flex:1;min-width:0"><div class="t" style="font-weight:800;font-size:16px;margin-bottom:6px">${esc(item.name)}</div><span class="price">${coin(22)}${fmt(item.price)}</span></div></div>
    <div class="kv"><span>${t('buy.now')}</span><b class="num">${fmt(me.balance)}</b></div><div class="kv"><span>${t('buy.after')}</span><b class="num">${fmt(me.balance - item.price)}</b></div>
    <div class="notice">${ICON.clock}<div>${t('buy.notice')}</div></div>
    <div class="actions"><button class="btn btn-ghost" data-x>${t('buy.no')}</button><button class="btn btn-primary" data-ok>${t('buy.yes')}</button></div>`);
  $('[data-x]', sh).onclick = () => closeSheet();
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => { busy(ok, true); try { const r = await api('/purchase', { method: 'POST', body: { item_id: item.id } }); S.me.balance = r.balance; S.history = null; S.wallet = null; closeSheet(); showSuccess(item); S.items = await api('/items'); } catch (e) { busy(ok, false); toast(e.message, true); if (['not_enough', 'item_gone', 'sold_out'].includes(e.code)) { closeSheet(); await refreshAll(); } } };
}
function showSuccess(item) {
  const d = document.createElement('div'); d.className = 'success';
  d.innerHTML = `<div><svg class="big" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54"/><path d="M38 61l15 15 30-32"/></svg><h2>${t('ok.title')}</h2><p>${t('ok.text', { name: esc(item.name) })}<br><br>${t('ok.refund')}</p><button class="btn btn-block">${t('ok.btn')}</button></div>`;
  document.body.append(d); haptic('success'); setTimeout(() => { confetti(); coinRain(18); }, 350);
  $('.btn', d).onclick = () => { d.classList.add('out'); setTimeout(() => { d.remove(); S.tab = 'history'; S.histTab = 'buys'; render(true); loadTab(); }, 330); };
}
function openRefund(p) {
  if (!p) return; const left = p.refund_until - nowS();
  if (left <= 0) { toast(t('err.refund_expired'), true); loadTab(true); return; }
  const sh = openSheet(`<h3>${t('ref.title')}</h3><div class="sub">${t('ref.sub', { name: esc(p.item_name), n: fmt(p.price), w: t('w.coin', { n: p.price }) })}</div>
    <div class="notice warn">${ICON.clock}<div>${t('ref.left')} <b class="num" data-cd2 data-until2="${p.refund_until}">${hms(left)}</b>. ${t('ref.warn')}</div></div>
    <div class="actions"><button class="btn btn-ghost" data-x>${t('ref.keep')}</button><button class="btn btn-danger" data-ok>${t('ref.yes')}</button></div>`);
  $('[data-x]', sh).onclick = () => closeSheet();
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => { busy(ok, true); try { const r = await api('/refund', { method: 'POST', body: { purchase_id: p.id } }); const old = S.me.balance; S.me.balance = r.balance; S.wallet = null; closeSheet(); toast(t('ref.done', { n: fmt(p.price) })); await loadTab(true); S.items = await api('/items'); flashBalance(old, r.balance); } catch (e) { busy(ok, false); toast(e.message, true); await loadTab(true); closeSheet(); } };
}

/* ───────── учитель: вещи ───────── */
async function resizeImage(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const W = 640, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const k = Math.max(W / img.width, H / img.height), w = img.width * k, h = img.height * k; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  let q = .85, out = c.toDataURL('image/jpeg', q); while (out.length > 380000 && q > .4) { q -= .1; out = c.toDataURL('image/jpeg', q); } return out;
}
function openItemSheet(item) {
  const st = { photo: null, remove: false };
  const sh = openSheet(`<h3>${item ? t('item.edit') : t('item.new')}</h3><div class="sub">${t('item.sub')}</div>
    <div class="photo-pick" id="pp"><div class="pv" id="pv">${item && item.has_photo ? `<img src="${photoUrl(item)}" alt="">` : `<span>${ICON.camera}</span>`}</div><div class="pa"><button class="btn btn-ghost btn-sm" id="pbtn">${ICON.camera} ${t('item.photo')}</button><button class="link ${item && item.has_photo ? '' : 'hidden'}" id="prm">${t('item.rmphoto')}</button></div><input type="file" id="pf" accept="image/*" hidden></div>
    <label class="field"><span>${t('item.name')}</span><input class="input" id="in-name" maxlength="60" placeholder="${t('item.name.ph')}" value="${item ? esc(item.name) : ''}" autocomplete="off"></label>
    <div class="two"><label class="field"><span>${t('item.price')}</span><input class="input" id="in-price" inputmode="numeric" placeholder="50" value="${item ? item.price : ''}" autocomplete="off"></label><label class="field"><span>${t('item.stock')}</span><input class="input" id="in-stock" inputmode="numeric" placeholder="∞" value="${item && item.stock != null ? item.stock : ''}" autocomplete="off"></label></div>
    <div class="actions one"><button class="btn btn-primary" data-ok>${item ? t('btn.save') : t('item.add')}</button></div>${item ? `<button class="link danger center" id="idel">${ICON.trash} ${t('item.remove')}</button>` : ''}`);
  const ok = $('[data-ok]', sh), nm = $('#in-name', sh), pr = $('#in-price', sh), sk = $('#in-stock', sh), pf = $('#pf', sh), pv = $('#pv', sh), prm = $('#prm', sh);
  [pr, sk].forEach(i => i.oninput = () => i.value = i.value.replace(/\D/g, '').slice(0, 6));
  $('#pbtn', sh).onclick = () => pf.click(); pv.onclick = () => pf.click();
  pf.onchange = async () => { if (!pf.files[0]) return; try { st.photo = await resizeImage(pf.files[0]); st.remove = false; pv.innerHTML = `<img src="${st.photo}" alt="">`; prm.classList.remove('hidden'); haptic('light'); } catch (e) { toast(t('err.bad_photo'), true); } };
  prm.onclick = () => { st.photo = null; st.remove = true; pv.innerHTML = `<span>${ICON.camera}</span>`; prm.classList.add('hidden'); };
  const del = $('#idel', sh); if (del) del.onclick = () => openDelete(item);
  ok.onclick = async () => {
    const name = nm.value.trim(), price = parseInt(pr.value, 10), stock = sk.value === '' ? null : parseInt(sk.value, 10);
    if (!name) { toast(t('item.errname'), true); nm.focus(); return; } if (!price) { toast(t('item.errprice'), true); pr.focus(); return; }
    busy(ok, true);
    try { const body = { name, price, stock, photo: st.photo, remove_photo: st.remove }; if (item) await api('/items/' + item.id, { method: 'PUT', body }); else { const r = await api('/items', { method: 'POST', body }); S.flashId = r.id; } closeSheet(); S.items = await api('/items'); render(false); toast(item ? t('item.saved') : t('item.added')); setTimeout(() => S.flashId = null, 1000); } catch (e) { busy(ok, false); toast(e.message, true); }
  };
}
async function openDelete(item) {
  if (!item) return;
  if (!await confirmSheet({ title: t('del.title'), sub: t('del.sub', { name: esc(item.name) }), ok: t('del.yes'), danger: true })) return;
  try { await api('/items/' + item.id, { method: 'DELETE' }); S.items = await api('/items'); render(false); toast(t('del.done')); } catch (e) { toast(e.message, true); }
}

/* ───────── учитель: ученики ───────── */
const genderPick = sel => `<div class="gender-pick">${['m', 'f'].map(g => `<button type="button" data-g="${g}" class="${sel === g ? 'on' : ''}"><span>${AVA[g]}</span><b>${t('g.' + g)}</b></button>`).join('')}</div>`;
function wireGender(sh, st) { $$('[data-g]', sh).forEach(b => b.onclick = () => { st.gender = b.dataset.g; haptic('medium'); $$('[data-g]', sh).forEach(x => x.classList.toggle('on', x === b)); }); }
function openAddStudent() {
  const st = { gender: '' };
  const sh = openSheet(`<h3>${t('add.title')}</h3><div class="sub">${t('add.sub')}</div>
    <label class="field"><span>${t('add.name')}</span><input class="input" id="s-name" maxlength="60" placeholder="${t('add.name.ph')}" autocomplete="off"></label>
    <div class="field"><span>${t('add.gender')}</span>${genderPick('')}</div>
    <label class="field"><span>${t('add.tg')}</span><input class="input" id="s-tg" placeholder="@username  /  123456789" autocomplete="off" autocapitalize="off"></label>
    <div class="p-sub" style="margin:-6px 2px 14px">${t('add.tg2')}</div>
    <div class="actions one"><button class="btn btn-primary" data-ok>${t('add.btn')}</button></div>`);
  wireGender(sh, st);
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => {
    const name = $('#s-name', sh).value.trim(), raw = $('#s-tg', sh).value.trim().replace(/^https?:\/\/t\.me\//, '');
    if (!name) { toast(t('add.errname'), true); return; }
    const body = { name, gender: st.gender }; if (/^\d{5,}$/.test(raw)) body.telegram_id = +raw; else if (raw) body.username = raw.replace(/^@/, '');
    busy(ok, true);
    try { const r = await api('/students', { method: 'POST', body }); S.students.push(r.student); S.students.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())); render(false); showInvite(r.student, r.sent, true); } catch (e) { busy(ok, false); toast(e.message, true); }
  };
}
function showInvite(stu, sent, fresh) {
  const sh = openSheet(`<div class="invite"><div class="inv-av">${avatar(stu, 84)}</div><h3>${fresh ? t('inv.added', { name: esc(stu.name) }) : esc(stu.name)}</h3>
    <div class="notice ${sent ? '' : 'warn'}">${ICON.send}<div>${sent ? t('inv.sent') : stu.claimed ? t('inv.manual2') : t('inv.manual')}</div></div>
    ${stu.invite_link ? `<div class="linkbox"><span>${esc(stu.invite_link)}</span><button class="icon-btn" data-c>${ICON.copy}</button></div><div class="actions"><button class="btn btn-ghost" data-done>${t('btn.done')}</button><button class="btn btn-primary" data-sh>${ICON.send} ${t('btn.share')}</button></div>` : `<div class="p-sub warn">${t('bot.nolink')}</div><div class="actions one"><button class="btn btn-ghost" data-done>${t('btn.done')}</button></div>`}</div>`);
  const c = $('[data-c]', sh); if (c) c.onclick = () => copyText(stu.invite_link);
  const s = $('[data-sh]', sh); if (s) s.onclick = () => shareLink(stu.invite_link, stu.name);
  $('[data-done]', sh).onclick = () => closeSheet();
}
function openEditStudent(stu) {
  const st = { gender: stu.gender };
  const sh = openSheet(`<h3>${t('edit.title')}</h3><label class="field"><span>${t('add.name')}</span><input class="input" id="s-name" maxlength="60" value="${esc(stu.name)}" autocomplete="off"></label><div class="field"><span>${t('add.gender')}</span>${genderPick(stu.gender)}</div>
    <div class="actions one"><button class="btn btn-primary" data-ok>${t('btn.save')}</button></div>
    <div class="row-flex center-row">${!stu.claimed ? `<button class="link" data-inv>${t('edit.invite')}</button>` : ''}<button class="link danger" data-arch>${ICON.trash} ${t('edit.archive')}</button></div>`);
  wireGender(sh, st); const ok = $('[data-ok]', sh);
  ok.onclick = async () => { const name = $('#s-name', sh).value.trim(); if (!name) { toast(t('add.errname'), true); return; } busy(ok, true); try { await api('/students/' + stu.id, { method: 'PUT', body: { name, gender: st.gender } }); stu.name = name; stu.gender = st.gender; closeSheet(); render(false); toast(t('item.saved')); } catch (e) { busy(ok, false); toast(e.message, true); } };
  const inv = $('[data-inv]', sh); if (inv) inv.onclick = async () => { try { const r = await api(`/students/${stu.id}/invite`, { method: 'POST' }); showInvite({ ...stu, invite_link: r.link || stu.invite_link }, r.sent, false); } catch (e) { toast(e.message, true); } };
  $('[data-arch]', sh).onclick = async () => { if (!await confirmSheet({ title: t('arch.title'), sub: t('arch.sub', { name: esc(stu.name) }), ok: t('arch.yes'), danger: true })) return; try { await api('/students/' + stu.id, { method: 'DELETE' }); S.students = S.students.filter(s => s.id !== stu.id); S.totalCoins -= stu.balance; render(false); toast(t('arch.done')); } catch (e) { toast(e.message, true); } };
}

/* ───────── учитель: коины ───────── */
function wireCoins(sh, st, update) {
  const amt = $('#amt', sh), mode = $('#mode', sh);
  const set = v => { st.amount = Math.max(0, Math.min(100000, v | 0)); amt.value = st.amount; update(); };
  amt.oninput = () => { amt.value = amt.value.replace(/\D/g, '').slice(0, 6); st.amount = +amt.value || 0; update(); };
  $$('[data-d]', sh).forEach(b => b.onclick = () => { haptic('light'); set(st.amount + (+b.dataset.d)); });
  $$('[data-add]', sh).forEach(b => b.onclick = () => { haptic('light'); set(st.amount + (+b.dataset.add)); });
  if (mode) $$('[data-m]', sh).forEach(b => b.onclick = () => { haptic('select'); st.mode = b.dataset.m; mode.style.setProperty('--i', st.mode === 'grant' ? 0 : 1); mode.className = 'seg ' + (st.mode === 'grant' ? 'pos-on' : 'neg-on'); $$('[data-m]', sh).forEach(x => x.classList.toggle('on', x === b)); update(); });
}
const stepper = st => `<div class="stepper"><button class="step" data-d="-1" aria-label="−">−</button><input class="input num" id="amt" inputmode="numeric" value="${st.amount}"><button class="step" data-d="1" aria-label="+">+</button></div>`;
async function openCoins(stu) {
  if (!stu) return; const st = { mode: 'grant', amount: 10 };
  const sh = openSheet(`<div class="row-flex" style="margin-bottom:16px">${avatar(stu, 52)}<div style="flex:1;min-width:0"><h3 style="margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(stu.name)}</h3><div class="sub" style="margin:2px 0 0">${t('coins.now')} <b class="num" id="cur">${fmt(stu.balance)}</b> ${t('w.coin', { n: stu.balance })}</div></div><button class="icon-btn" id="editStu" aria-label="edit">${ICON.pencil}</button></div>
    <div class="seg pos-on" id="mode" style="--n:2;--i:0"><span class="thumb-bg"></span><button data-m="grant" class="on">${t('coins.grant')}</button><button data-m="remove">${t('coins.remove')}</button></div>
    <div style="margin-top:14px">${stepper(st)}</div><div class="chips">${[1, 5, 10, 20, 50, 100].map(v => `<button data-add="${v}">+${v}</button>`).join('')}</div>
    <label class="field"><span>${t('coins.note')}</span><input class="input" id="note" maxlength="80" placeholder="${t('coins.note.ph')}" autocomplete="off"></label>
    <div class="after"><span>${t('coins.after')}</span><b class="num" id="after"></b></div><div class="actions one"><button class="btn btn-primary" id="go"></button></div>
    <div class="row-between" style="margin-top:20px"><div style="font-family:var(--f-display);font-weight:700;font-size:14px">${t('coins.recent')}</div><button class="link hidden" id="undo">${ICON.undo} ${t('coins.undo')}</button></div><div id="tx"><div class="skel" style="height:44px;margin-top:10px"></div></div>`);
  const go = $('#go', sh), after = $('#after', sh), cur = $('#cur', sh);
  const update = () => { const sign = st.mode === 'grant' ? 1 : -1, next = stu.balance + sign * st.amount, bad = next < 0; after.textContent = fmt(next); after.classList.toggle('bad', bad); go.textContent = (st.mode === 'grant' ? t('coins.btn.grant') : t('coins.btn.remove')) + ' ' + (st.amount ? fmt(st.amount) : ''); go.className = 'btn btn-block ' + (st.mode === 'grant' ? 'btn-primary' : 'btn-danger'); go.disabled = !st.amount || bad; };
  wireCoins(sh, st, update); update();
  $('#editStu', sh).onclick = () => openEditStudent(stu);
  go.onclick = async () => {
    busy(go, true); const old = stu.balance;
    try {
      const r = await api('/coins', { method: 'POST', body: { user_id: stu.id, amount: (st.mode === 'grant' ? 1 : -1) * st.amount, note: $('#note', sh).value } });
      stu.balance = r.balance; S.totalCoins += r.balance - old; busy(go, false); haptic('success'); countTo(cur, r.balance, old, 700);
      const dl = document.createElement('div'); dl.className = 'delta'; dl.style.cssText = 'position:absolute;right:76px;top:58px;color:' + (r.balance < old ? 'var(--danger)' : 'var(--green-600)'); dl.textContent = (r.balance < old ? '−' : '+') + fmt(Math.abs(r.balance - old)); sh.append(dl);
      if (r.balance > old) { confetti(50); coinRain(10); }
      setTimeout(() => { closeSheet(); render(false); toast(`${r.balance > old ? t('coins.done.in') : t('coins.done.out')} ${fmt(Math.abs(r.balance - old))} · ${stu.name}`); }, 1000);
    } catch (e) { busy(go, false); toast(e.message, true); }
  };
  try {
    const tx = await api(`/students/${stu.id}/transactions`), el = $('#tx', sh); if (!el) return;
    el.innerHTML = tx.length ? tx.slice(0, 6).map(x => `<div class="tx ${x.reversed ? 'rev' : ''}"><div>${t('tx.' + x.kind)}${x.note ? ': ' + esc(x.note) : ''}<small>${fmtDate(x.created_at)}</small></div><span class="amt ${x.amount > 0 ? 'pos' : 'neg'}">${x.amount > 0 ? '+' : '−'}${fmt(Math.abs(x.amount))}</span></div>`).join('') : `<div class="sub" style="margin-top:8px">${t('coins.nothing')}</div>`;
    const un = $('#undo', sh); if (un && tx.some(x => ['grant', 'remove'].includes(x.kind) && !x.reversed)) { un.classList.remove('hidden'); un.onclick = async () => { if (!await confirmSheet({ title: t('undo.title'), sub: t('undo.sub'), ok: t('undo.yes'), danger: true })) return; try { const r = await api('/coins/undo', { method: 'POST', body: { user_id: stu.id } }); S.totalCoins += r.delta; stu.balance = r.balance; render(false); toast(t('undo.done')); } catch (e) { toast(e.message, true); } }; }
  } catch (e) {}
}
function openGrantAll() {
  const n = (S.students || []).length; if (!n) { toast(t('stu.none'), true); return; }
  const st = { amount: 5 };
  const sh = openSheet(`<h3>${t('all.title')}</h3><div class="sub">${t('all.sub', { n, w: t('w.student', { n }) })}</div>${stepper(st)}<div class="chips">${[1, 5, 10, 20, 50].map(v => `<button data-add="${v}">+${v}</button>`).join('')}</div>
    <label class="field"><span>${t('coins.note')}</span><input class="input" id="note" maxlength="80" placeholder="${t('all.note.ph')}" autocomplete="off"></label><div class="actions one"><button class="btn btn-primary" id="go"></button></div>`);
  const go = $('#go', sh), update = () => { go.textContent = t('all.btn', { n: fmt(st.amount) }); go.disabled = !st.amount; }; wireCoins(sh, st, update); update();
  go.onclick = async () => { busy(go, true); try { await api('/coins/all', { method: 'POST', body: { amount: st.amount, note: $('#note', sh).value } }); haptic('success'); confetti(90); coinRain(14); S.students.forEach(s => s.balance += st.amount); S.totalCoins += st.amount * n; closeSheet(); render(false); toast(t('all.done', { n: fmt(st.amount) })); } catch (e) { busy(go, false); toast(e.message, true); } };
}

/* ───────── загрузка данных ───────── */
async function fetchTab(tab) {
  if (tab === 'history') { const h = await api('/history'); S.offset = h.now * 1000 - Date.now(); S.history = h; S.items = await api('/items'); }
  if (tab === 'orders') { const o = await api('/orders'); S.offset = o.now * 1000 - Date.now(); S.orders = o; }
  if (tab === 'students') { const r = await api('/students'); S.students = r.students; S.totalCoins = r.total_coins; }
  if (tab === 'shop') S.items = await api('/items');
  if (tab === 'wallet') { S.wallet = await api('/wallet'); S.items = await api('/items'); }
  if (tab === 'profile') S.wallet = await api('/wallet');
  if (tab === 'rank') S.lbData = await api('/leaderboard?period=' + S.lbPeriod);
  if (tab === 'stats') S.stats = await api('/stats');
}
async function loadTab(silent) {
  const tab = S.tab, keys = DATA[tab] || [], first = keys.some(k => S[k] == null), snap = () => JSON.stringify(keys.map(k => S[k]));
  const before = snap();
  try { await fetchTab(tab); if (S.tab !== tab) return; if (first || silent || snap() !== before) { S.animRows = first; render(false); S.animRows = false; } } catch (e) { toast(e.message, true); }
}
function flashBalance(from, to) {
  const el = $('#bal'); if (!el || from === to) return; countTo(el, to, from, 900); el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 350);
  const host = $('.hero') || $('.wallet-hero'); if (!host) return;
  const d = document.createElement('div'); d.className = 'delta' + (to < from ? ' neg' : ''); d.textContent = (to > from ? '+' : '−') + fmt(Math.abs(to - from)); host.append(d); setTimeout(() => d.remove(), 1700);
}
async function refreshAll() { const [me, items] = await Promise.all([api('/me'), api('/items')]); S.me = me; S.items = items; render(false); }
async function poll() {
  if (document.hidden || $('#sheet-root').children.length || $('.success')) return;
  try {
    const me = await api('/me'), oldBal = S.me.balance, oldUn = S.me.unread || 0; S.offset = me.now * 1000 - Date.now(); S.me = { ...S.me, ...me };
    const items = await api('/items'), changed = JSON.stringify(items) !== JSON.stringify(S.items); S.items = items;
    if (me.unread > oldUn) { const ns = await api('/notifications'), n = ns[0]; if (n) toast(n.title + ' · ' + n.body); }
    if (!me.is_teacher && me.balance !== oldBal) { S.wallet = null; S.history = null; render(false); flashBalance(oldBal, me.balance); if (me.balance > oldBal) { confetti(70); coinRain(14); } if (['wallet', 'history', 'profile'].includes(S.tab)) loadTab(true); }
    else if (me.unread !== oldUn || (S.tab === 'shop' && changed)) render(false);
  } catch (e) {}
}
setInterval(() => {
  let expired = false;
  $$('[data-until]').forEach(r => { const left = +r.dataset.until - nowS(); if (left <= 0) { expired = true; return; } const cd = $('[data-cd]', r), fg = $('.fg', r), hh = $('[data-hh]', r); if (cd) cd.textContent = hms(left); if (hh) hh.textContent = Math.ceil(left / 3600) + t('u.h'); if (fg) { fg.setAttribute('stroke-dashoffset', (113.1 * (1 - left / 86400)).toFixed(1)); fg.classList.toggle('low', left < 3600); } });
  const c2 = $('[data-cd2]'); if (c2) { const l = +c2.dataset.until2 - nowS(); if (l <= 0) { closeSheet(); toast(t('err.refund_expired'), true); } else c2.textContent = hms(l); }
  if (expired && S.tab === 'history' && !$('#sheet-root').children.length) { S.history && S.history.purchases.forEach(p => { if (p.refund_until <= nowS()) p.refundable = false; }); loadTab(true); }
}, 1000);

/* ───────── старт ───────── */
function applyTheme() {
  const dark = tg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const bg = dark ? '#0B1510' : '#F3F0E6'; try { if (tg) { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); tg.setBottomBarColor && tg.setBottomBarColor(bg); } } catch (e) {}
}
function safeArea() { try { const a = tg.safeAreaInset || {}, c = tg.contentSafeAreaInset || {}, r = document.documentElement.style; r.setProperty('--tg-safe-t', ((a.top || 0) + (c.top || 0)) + 'px'); r.setProperty('--tg-safe-b', (a.bottom || 0) + 'px'); } catch (e) {} }
function fullscreenSetup() {
  if (!tg) return;
  try { tg.ready(); tg.expand(); } catch (e) {}
  try { if (tg.requestFullscreen && ['android', 'ios'].includes(tg.platform)) tg.requestFullscreen(); } catch (e) {}      // фуллсайз
  try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {}                                          // не закрывается свайпом вниз
  try { tg.enableClosingConfirmation && tg.enableClosingConfirmation(); } catch (e) {}                                  // подтверждение закрытия
  ['themeChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged'].forEach(ev => { try { tg.onEvent(ev, () => { applyTheme(); safeArea(); }); } catch (e) {} });
}
function onboard(me) {
  return new Promise(resolve => {
    const st = { gender: me.gender || '' }, root = document.createElement('div'); root.className = 'onb';
    const draw = () => { root.innerHTML = `<div class="onb-in"><div class="onb-lang"><button data-l="ru" class="${LANG === 'ru' ? 'on' : ''}">RU</button><button data-l="uz" class="${LANG === 'uz' ? 'on' : ''}">UZ</button></div><img class="onb-logo" src="/static/logo.png" alt=""><h1>${t('onb.title')}</h1><p>${t('onb.sub')}</p><label class="lab">${t('onb.name')}</label><input class="input" id="onbName" maxlength="60" autocomplete="name" placeholder="${t('onb.name.ph')}" value="${esc(me.name_raw || '')}"><label class="lab">${t('onb.gender')}</label>${genderPick(st.gender)}<button class="btn btn-primary" id="onbGo">${t('onb.btn')}</button></div>`; wireGender(root, st); $$('[data-l]', root).forEach(b => b.onclick = () => { const v = $('#onbName', root).value; me.name_raw = v; LANG = b.dataset.l; try { localStorage.setItem('lang', LANG); } catch (e) {} api('/profile', { method: 'POST', body: { lang: LANG } }).catch(() => {}); draw(); }); $('#onbGo', root).onclick = async () => { const nm = $('#onbName', root).value.trim().replace(/\s+/g, ' '); if (nm.length < 2) { toast(t('onb.errname'), true); $('#onbName', root).focus(); return; } if (!st.gender) { toast(t('onb.errgender'), true); return; } const b = $('#onbGo', root); busy(b, true); try { await api('/profile', { method: 'POST', body: { name: nm, gender: st.gender } }); me.name = nm; me.gender = st.gender; me.onboarded = true; haptic('success'); root.classList.add('out'); setTimeout(() => { root.remove(); resolve(); }, 450); } catch (e) { busy(b, false); toast(e.message, true); } }; };
    me.name_raw = (me.name && !/^ID \d+$/.test(me.name)) ? me.name : '';
    draw(); document.body.append(root);
  });
}
async function boot() {
  fullscreenSetup(); applyTheme(); safeArea(); if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme');
  const t0 = performance.now();
  try {
    const [me, items] = await Promise.all([api('/me'), api('/items')]);
    S.me = me; S.items = items; S.offset = me.now * 1000 - Date.now(); if (!params.get('lang') && me.lang) { LANG = me.lang; try { localStorage.setItem('lang', LANG); } catch (e) {} }
    if (!me.is_teacher && !me.onboarded) { $('#splash').classList.add('gone'); await onboard(me); }
    if (me.is_teacher) { const r = await api('/students'); S.students = r.students; S.totalCoins = r.total_coins; }
    if (params.get('tab')) S.tab = params.get('tab');
    await new Promise(r => setTimeout(r, Math.max(0, 1300 - (performance.now() - t0))));
    $('#app').classList.remove('hidden'); $('#dock').classList.remove('hidden'); render(true); if (S.tab !== 'shop') loadTab(); $('#splash').classList.add('gone');
    setInterval(poll, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  } catch (e) { $('#splash').innerHTML = `<div style="text-align:center;padding:30px;max-width:320px"><img src="/static/logo.png" style="width:96px;border-radius:50%;margin-bottom:18px"><h3 style="font-family:var(--f-display);margin:0 0 8px">${t('err.login')}</h3><p style="color:var(--ink-2);font-weight:600;margin:0">${esc(e.message)}</p></div>`; }
}
window.__S = S;
boot();
})();
