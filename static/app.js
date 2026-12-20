/* Engzone Coins — клиент Telegram Mini App (без фреймворков) */
(() => {
const tg = window.Telegram && window.Telegram.WebApp;
const params = new URLSearchParams(location.search);
const DEV = params.get('dev') ? decodeDev(params.get('dev')) : '';
function decodeDev(v) { // ?dev=5196079002:Имя  (работает только при DEV_MODE=1 на сервере)
  const [id, ...n] = v.split(':'); return id + ':' + encodeURIComponent(n.join(':'));
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('ru-RU');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── иконки ───────── */
const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  shop: I('<path d="M5 8h14l-1.2 12H6.2L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
  history: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18.5 14.8c1.7.7 2.7 2.3 3 4.7"/>'),
  orders: I('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  trash: I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  lock: I('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  gift: I('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2.5 0-4-1-4-2.5S9 3 10.5 4 12 8 12 8zm0 0c2.5 0 4-1 4-2.5S15 3 13.5 4 12 8 12 8z"/>'),
};
const coin = (s = 22) => `<svg viewBox="0 0 100 100" width="${s}" height="${s}"><circle cx="50" cy="50" r="47" fill="url(#gRim)"/><circle cx="50" cy="50" r="40" fill="url(#gCoin)"/><circle cx="50" cy="50" r="34" fill="none" stroke="#B97708" stroke-opacity=".55" stroke-width="2.5" stroke-dasharray="3 4"/><path d="M36 30h30v8H44.5v7H62v8H44.5v7H66v8H36z" fill="#8A5600" opacity=".92"/><path d="M36 30h30v3H39z" fill="#FFF2B8" opacity=".6"/></svg>`;

/* ───────── состояние ───────── */
const S = { me: null, items: [], history: null, students: null, totalCoins: 0, orders: null, tab: 'shop', histTab: 'buys', q: '', flashId: null, offset: 0 };
const nowS = () => (Date.now() + S.offset) / 1000;
const tabsFor = () => S.me.is_teacher
  ? [['shop', 'Магазин', ICON.shop], ['students', 'Ученики', ICON.users], ['orders', 'Заказы', ICON.orders]]
  : [['shop', 'Магазин', ICON.shop], ['history', 'История', ICON.history]];

/* ───────── утилиты ───────── */
function haptic(t = 'light') { try { if (!tg || !tg.HapticFeedback) return; if (['success', 'error', 'warning'].includes(t)) tg.HapticFeedback.notificationOccurred(t); else if (t === 'select') tg.HapticFeedback.selectionChanged(); else tg.HapticFeedback.impactOccurred(t); } catch (e) {} }
let toastT;
function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : '');
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
  haptic(err ? 'error' : 'success');
}
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (tg && tg.initData) headers['X-Init-Data'] = tg.initData; else if (DEV) headers['X-Dev-User'] = DEV;
  const r = await fetch('/api' + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let data = {}; try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const d = data.detail; throw new Error(typeof d === 'string' ? d : 'Что-то пошло не так. Попробуй ещё раз'); }
  return data;
}
function countTo(el, to, from = 0, dur = 900) {
  if (!el) return; if (reduced || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  (function f(t) { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(f); })(t0);
}
const hash = s => { let h = 2166136261; for (const c of String(s).toLowerCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const fmtDate = ts => new Date(ts * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hms = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return [h, m, s].map(x => String(x).padStart(2, '0')).join(':'); };
const plural = (n, a, b, c) => { n = Math.abs(n) % 100; const m = n % 10; return n > 10 && n < 20 ? c : m > 1 && m < 5 ? b : m === 1 ? a : c; };

/* ───────── генеративная графика вещей (в цветах бренда) ───────── */
const PAL = [['#0E4A1F', '#1FA13A', '#F5B82E', '#fff'], ['#F5B82E', '#FFD968', '#0E4A1F', '#0A3416'], ['#178A31', '#8FD69E', '#0A3416', '#fff'], ['#0A3416', '#F5B82E', '#1FA13A', '#fff'], ['#DDF2E0', '#1FA13A', '#0E4A1F', '#0A3416'], ['#12742A', '#FFD968', '#06240F', '#fff']];
function art(name) {
  const h = hash(name), [bg, a, b, ink] = PAL[h % PAL.length], k = (h >>> 5) % 4, j = (h >>> 9) % 14;
  let g = '';
  if (k === 0) g = `<circle cx="${70 + j}" cy="20" r="40" fill="${a}"/><circle cx="96" cy="72" r="26" fill="${b}"/><circle cx="14" cy="-2" r="22" fill="${b}" opacity=".45"/>`;
  else if (k === 1) { g = `<g transform="rotate(-28 50 40)">` + Array.from({ length: 8 }, (_, i) => `<rect x="-30" y="${i * 15 - 14}" width="170" height="${i % 3 ? 6 : 9}" fill="${i % 3 ? a : b}" opacity="${i % 3 ? .75 : 1}"/>`).join('') + `</g>`; }
  else if (k === 2) g = `<g fill="none"><circle cx="100" cy="80" r="26" stroke="${a}" stroke-width="10"/><circle cx="100" cy="80" r="48" stroke="${b}" stroke-width="6"/><circle cx="100" cy="80" r="70" stroke="${a}" stroke-width="10" opacity=".55"/></g>`;
  else g = Array.from({ length: 20 }, (_, i) => `<circle cx="${12 + (i % 5) * 18}" cy="${14 + Math.floor(i / 5) * 18}" r="3.2" fill="${a}" opacity=".8"/>`).join('') + `<circle cx="${78 + j / 2}" cy="26" r="20" fill="${b}"/>`;
  return { svg: `<svg viewBox="0 0 100 80" preserveAspectRatio="xMidYMid slice"><rect width="100" height="80" fill="${bg}"/>${g}</svg>`, ink, bg };
}
const letter = n => esc((String(n).trim()[0] || '?').toUpperCase());
const tile = n => { const a = art(n); return `<div class="tile">${a.svg}<span class="ltr" style="color:${a.ink};background:${a.bg}">${letter(n)}</span></div>`; };
const thumb = n => { const a = art(n); return `<div class="thumb">${a.svg}<b style="color:${a.ink};background:${a.bg}">${letter(n)}</b></div>`; };
const AV = ['#12742A', '#B97708', '#0E4A1F', '#178A31', '#7A5A12', '#1B6B4A'];
const avatar = (u, size = 38) => u.photo_url
  ? `<div class="avatar" style="width:${size}px;height:${size}px"><img src="${esc(u.photo_url)}" alt=""></div>`
  : `<div class="avatar" style="width:${size}px;height:${size}px;background:${AV[hash(u.name) % AV.length]};font-size:${Math.round(size * .38)}px">${esc(initials(u.name))}</div>`;
const initials = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

/* ───────── конфетти ───────── */
function confetti(n = 150) {
  if (reduced) return;
  const c = $('#confetti'), x = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.scale(dpr, dpr);
  const cols = ['#1FA13A', '#8FD69E', '#F5B82E', '#FFD968', '#ffffff'];
  const ps = Array.from({ length: n }, () => { const a = -Math.PI / 2 + (Math.random() - .5) * 1.9, v = 7 + Math.random() * 9; return { x: innerWidth / 2, y: innerHeight * .42, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6, vr: (Math.random() - .5) * .35, w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[Math.floor(Math.random() * cols.length)] }; });
  const t0 = performance.now();
  (function f(t) {
    x.clearRect(0, 0, innerWidth, innerHeight);
    const life = (t - t0) / 2600;
    ps.forEach(p => { p.vy += .32; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.globalAlpha = Math.max(0, 1 - life * life); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); });
    if (life < 1) requestAnimationFrame(f); else x.clearRect(0, 0, innerWidth, innerHeight);
  })(t0);
}

/* ───────── шторка ───────── */
function openSheet(html) {
  closeSheet(true);
  const root = $('#sheet-root');
  const bd = document.createElement('div'); bd.className = 'backdrop';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.innerHTML = '<div class="grab"></div>' + html;
  root.append(bd, sh); bd.onclick = () => closeSheet();
  const g = $('.grab', sh); let y0 = null, dy = 0;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); sh.style.animation = 'none'; });
  g.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translate(-50%,${dy}px)`; });
  const end = () => { if (y0 === null) return; y0 = null; if (dy > 110) closeSheet(); else { sh.style.transition = 'transform .35s cubic-bezier(.34,1.4,.5,1)'; sh.style.transform = 'translate(-50%,0)'; } dy = 0; };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  haptic('light');
  return sh;
}
function closeSheet(instant) {
  const root = $('#sheet-root'); if (!root.children.length) return;
  if (instant) { root.innerHTML = ''; return; }
  const [bd, sh] = root.children; bd.classList.add('out'); sh.classList.add('out'); sh.style.animation = ''; sh.style.transform = '';
  setTimeout(() => { if (root.contains(sh)) root.innerHTML = ''; }, 300);
}
function busy(btn, on) { btn.disabled = on; btn.classList.toggle('loading', on); }

/* ───────── отрисовка ───────── */
function render(animate = true) {
  const app = $('#app'); app.classList.toggle('noanim', !animate);
  $('#dock').classList.toggle('noanim', !animate);
  const me = S.me;
  $('#top').innerHTML = `<img class="logo" src="/static/logo.png" alt=""><div class="brand"><b>Engzone Coins</b><span>${me.is_teacher ? 'Панель учителя' : 'Academy · клубные коины'}</span></div>${me.is_teacher ? '<span class="role-chip">Учитель</span>' : avatar(me, 40)}`;
  const view = $('#view');
  const fn = { shop: vShop, history: vHistory, students: vStudents, orders: vOrders }[S.tab];
  view.innerHTML = `<section>${fn(animate)}</section>`;
  bindView(animate);
  renderDock(animate);
  app.classList.toggle('rows', !!S.animRows);
  if (animate) requestAnimationFrame(() => requestAnimationFrame(() => { $$('[data-w]').forEach(e => e.style.width = e.dataset.w + '%'); }));
}
function renderDock(animate) {
  const tabs = tabsFor(), i = Math.max(0, tabs.findIndex(t => t[0] === S.tab));
  const d = $('#dock'); d.style.setProperty('--n', tabs.length); d.style.setProperty('--i', i);
  d.innerHTML = `<span class="pill"></span>` + tabs.map(t => `<button data-tab="${t[0]}" class="${t[0] === S.tab ? 'on' : ''}">${t[2]}${t[1]}</button>`).join('');
  $$('button', d).forEach(b => b.onclick = () => { if (S.tab === b.dataset.tab) return; haptic('select'); S.tab = b.dataset.tab; render(true); loadTab(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
}
const barAttr = (w, animate) => animate ? `style="width:0" data-w="${w}"` : `style="width:${w}%"`;

function vHero(animate) {
  const me = S.me;
  if (me.is_teacher) {
    return `<div class="hero rise" style="--i:0"><svg class="hero-art" viewBox="0 0 200 200" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"><path d="M20 170C40 90 90 50 170 40"/><path d="M50 185c20-60 60-95 130-105" opacity=".6"/><path d="M140 28l32 10-14 30"/></svg>
      <div class="label">Коинов у учеников</div>
      <div class="bal"><span class="num" id="bal" data-to="${S.totalCoins}">${animate ? 0 : fmt(S.totalCoins)}</span><small>всего</small></div>
      <div class="coin-wrap"><div class="coin">${coin(84)}</div></div>
      <div class="stats"><div class="stat"><div class="num">${S.students ? S.students.length : 0}</div><span>${plural(S.students ? S.students.length : 0, 'ученик', 'ученика', 'учеников')}</span></div><div class="stat"><div class="num">${S.items.length}</div><span>${plural(S.items.length, 'вещь', 'вещи', 'вещей')} в магазине</span></div></div></div>`;
  }
  const goal = S.items.filter(i => i.price > me.balance).sort((a, b) => a.price - b.price)[0];
  const goalHtml = goal ? `<div class="goal"><div class="row"><span>Ближайшая цель: ${esc(goal.name)}</span><b>ещё ${fmt(goal.price - me.balance)}</b></div><div class="bar"><i ${barAttr(Math.min(100, Math.round(me.balance / goal.price * 100)), animate)}></i></div></div>`
    : (S.items.length ? `<div class="goal"><div class="row"><span>Тебе хватает на любую вещь в магазине</span></div></div>` : '');
  return `<div class="hero rise" style="--i:0"><svg class="hero-art" viewBox="0 0 200 200" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"><path d="M20 170C40 90 90 50 170 40"/><path d="M50 185c20-60 60-95 130-105" opacity=".6"/><path d="M140 28l32 10-14 30"/></svg>
    <div class="label">Твой баланс</div>
    <div class="bal"><span class="num" id="bal" data-to="${me.balance}">${animate ? 0 : fmt(me.balance)}</span><small>${plural(me.balance, 'коин', 'коина', 'коинов')}</small></div>
    <div class="coin-wrap" id="coinw"><div class="coin">${coin(84)}</div></div>${goalHtml}</div>`;
}

function vShop(animate) {
  const me = S.me, t = me.is_teacher;
  const cards = S.items.map((it, n) => {
    const can = me.balance >= it.price, need = Math.min(100, Math.round(me.balance / it.price * 100));
    const rise = animate || S.flashId === it.id ? `rise" style="--i:${Math.min(n, 10) + 1}` : '';
    return `<div class="card ${rise}" data-item="${it.id}" ${t ? '' : 'role="button" tabindex="0"'}>
      ${t ? `<button class="del" data-del="${it.id}" aria-label="Удалить">${ICON.trash.replace('<svg', '<svg width="16" height="16"')}</button>` : ''}
      ${tile(it.name)}
      <div class="body"><div class="name">${esc(it.name)}</div>
        ${!t && !can ? `<div class="need"><i ${barAttr(need, animate)}></i></div>` : ''}
        <div class="foot"><span class="price">${coin(20)}${fmt(it.price)}</span>${t ? '' : can ? '<span class="buy">Купить</span>' : `<span class="buy off">ещё ${fmt(it.price - me.balance)}</span>`}</div></div></div>`;
  }).join('');
  const add = t ? `<button class="card add-card rise" style="--i:1" id="addItem"><span class="plus">${ICON.plus.replace('<svg', '<svg width="24" height="24"')}</span>Добавить вещь</button>` : '';
  const empty = !S.items.length && !t ? `<div class="empty rise">${ICON.gift.replace('<svg', '<svg style="width:96px;margin:0 auto 14px;color:var(--green-600)"')}<b>Магазин скоро откроется</b>Учитель ещё не добавил вещи</div>` : '';
  return `${vHero(animate)}<div class="sec-h rise" style="--i:1"><h2>Магазин</h2><span class="hint">${S.items.length} ${plural(S.items.length, 'вещь', 'вещи', 'вещей')}</span></div><div class="grid">${add}${cards}</div>${empty}`;
}

function vHistory(animate) {
  const h = S.history;
  const sw = `<div class="seg pos-on rise" style="--n:2;--i:${S.histTab === 'buys' ? 0 : 1}"><span class="thumb-bg"></span><button data-ht="buys" class="${S.histTab === 'buys' ? 'on' : ''}">Покупки</button><button data-ht="coins" class="${S.histTab === 'coins' ? 'on' : ''}">Коины</button></div>`;
  if (!h) return `<div class="sec-h"><h2>История</h2></div>${sw}<div class="list" style="margin-top:14px">${'<div class="skel" style="height:96px"></div>'.repeat(3)}</div>`;
  let body = '';
  if (S.histTab === 'buys') {
    body = h.purchases.length ? h.purchases.map((p, n) => {
      const until = p.refund_until, left = until - nowS();
      let status, extra = '';
      if (p.refunded_at) status = `<span class="chip muted">Возвращено</span>`;
      else if (left > 0) {
        status = `<span class="chip gold">Можно вернуть</span>`;
        extra = `<div class="refund"><div class="ring"><svg viewBox="0 0 44 44"><circle class="bg" cx="22" cy="22" r="18"/><circle class="fg" cx="22" cy="22" r="18" stroke-dasharray="113.1" stroke-dashoffset="${(113.1 * (1 - left / 86400)).toFixed(1)}"/></svg><span data-hh>${Math.ceil(left / 3600)}ч</span></div>
          <div class="info">Возврат доступен ещё<b class="num" data-cd>${hms(left)}</b></div><button class="btn btn-ghost btn-sm" data-refund="${p.id}">Вернуть</button></div>`;
      } else { status = `<span class="chip muted">${ICON.lock.replace('<svg', '<svg width="12" height="12"')}Возврат закрыт</span>`; }
      return `<div class="row-card hp rise" style="--i:${Math.min(n, 8) + 1}" ${left > 0 && !p.refunded_at ? `data-until="${until}"` : ''}><div class="top-row">${thumb(p.item_name)}<div class="mid"><div class="t">${esc(p.item_name)}</div><div class="s">${fmtDate(p.created_at)}</div></div><div style="text-align:right;display:flex;flex-direction:column;gap:6px;align-items:flex-end"><span class="amt ${p.refunded_at ? '' : 'neg'}" ${p.refunded_at ? 'style="text-decoration:line-through;color:var(--ink-3)"' : ''}>−${fmt(p.price)}</span>${status}</div></div>${extra}</div>`;
    }).join('') : emptyBlock('Покупок пока нет', 'Загляни в магазин — там есть что выбрать');
  } else {
    body = h.transactions.length ? h.transactions.map((x, n) => {
      const label = { grant: 'Начислено учителем', remove: 'Списано учителем', purchase: 'Покупка', refund: 'Возврат' }[x.kind] || 'Операция';
      const sub = [x.kind === 'purchase' || x.kind === 'refund' ? x.note : x.note, fmtDate(x.created_at)].filter(Boolean).join(' · ');
      return `<div class="row-card rise" style="--i:${Math.min(n, 8) + 1}"><div class="thumb" style="background:${x.amount > 0 ? 'var(--green-100)' : 'var(--danger-bg)'};display:grid;place-items:center;color:${x.amount > 0 ? 'var(--green-600)' : 'var(--danger)'}">${x.amount > 0 ? ICON.plus : I('<path d="M5 12h14"/>')}</div><div class="mid"><div class="t">${label}</div><div class="s">${esc(sub)}</div></div><span class="amt ${x.amount > 0 ? 'pos' : 'neg'}">${x.amount > 0 ? '+' : '−'}${fmt(Math.abs(x.amount))}</span></div>`;
    }).join('') : emptyBlock('Операций нет', 'Здесь появятся начисления и покупки');
  }
  return `${vHero(animate)}<div class="sec-h rise" style="--i:1"><h2>История</h2></div>${sw}<div class="list" style="margin-top:14px">${body}</div>`;
}
const emptyBlock = (t, s) => `<div class="empty rise">${ICON.history.replace('<svg', '<svg style="width:84px;margin:0 auto 14px;color:var(--ink-3)"')}<b>${t}</b>${s}</div>`;

function bindStu() { $$('[data-stu]').forEach(b => b.onclick = () => openCoins(S.students.find(s => s.id == b.dataset.stu))); }
function studentRows() {
  const list = (S.students || []).filter(s => !S.q || (s.name + ' ' + s.username).toLowerCase().includes(S.q.toLowerCase()));
  if (S.students && !S.students.length) return `<div class="empty">${ICON.users.replace('<svg', '<svg style="width:84px;margin:0 auto 14px;color:var(--ink-3)"')}<b>Пока нет учеников</b>Ученик появится здесь, когда впервые откроет приложение</div>`;
  if (!list.length) return `<div class="empty"><b>Никого не нашли</b>Попробуй другое имя</div>`;
  return list.map((s, n) => `<button class="row-card rise" style="--i:${Math.min(n, 10) + 1}" data-stu="${s.id}">${avatar(s, 46)}<div class="mid"><div class="t">${esc(s.name)}</div><div class="s">${s.username ? '@' + esc(s.username) : 'ID ' + s.id}</div></div><span class="price">${coin(20)}${fmt(s.balance)}</span></button>`).join('');
}
function vStudents(animate) {
  return `${vHero(animate)}<div class="sec-h rise" style="--i:1"><h2>Ученики</h2><span class="hint">нажми, чтобы начислить</span></div>
    <div class="row-flex rise" style="--i:2;margin-bottom:14px"><label class="search">${ICON.search}<input class="input" id="q" placeholder="Поиск по имени" value="${esc(S.q)}" autocomplete="off"></label><button class="btn btn-primary btn-sm" style="height:50px" id="grantAll">Всем</button></div>
    <div class="list" id="stuList">${studentRows()}</div>`;
}

function vOrders(animate) {
  const o = S.orders;
  const body = !o ? '<div class="skel" style="height:80px"></div>'.repeat(3) : o.orders.length ? o.orders.map((p, n) => {
    const st = p.refunded_at ? '<span class="chip muted">Возвращено</span>' : p.refundable ? '<span class="chip gold">Можно вернуть</span>' : '<span class="chip">Окончательно</span>';
    return `<div class="row-card rise" style="--i:${Math.min(n, 10) + 1}">${thumb(p.item_name)}<div class="mid"><div class="t">${esc(p.item_name)}</div><div class="s">${esc(p.student)}<br>${fmtDate(p.created_at)}</div></div><div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end"><span class="price">${coin(18)}${fmt(p.price)}</span>${st}</div></div>`;
  }).join('') : emptyBlock('Заказов пока нет', 'Покупки учеников появятся здесь');
  return `${vHero(animate)}<div class="sec-h rise" style="--i:1"><h2>Заказы</h2><span class="hint">«Окончательно» — можно выдавать</span></div><div class="list">${body}</div>`;
}

/* ───────── обработчики экранов ───────── */
function bindView(animate) {
  const v = $('#view');
  const hero = $('#bal'); if (hero && animate) countTo(hero, +hero.dataset.to, 0, 1000);
  $$('[data-item]', v).forEach(c => { if (!S.me.is_teacher) c.onclick = () => openBuy(S.items.find(i => i.id == c.dataset.item), c); });
  $$('[data-del]', v).forEach(b => b.onclick = e => { e.stopPropagation(); openDelete(S.items.find(i => i.id == b.dataset.del)); });
  const add = $('#addItem'); if (add) add.onclick = openAddItem;
  $$('[data-ht]', v).forEach(b => b.onclick = () => { S.histTab = b.dataset.ht; haptic('select'); const seg = $('.seg'); seg.style.setProperty('--i', S.histTab === 'buys' ? 0 : 1); setTimeout(() => render(false), 260); });
  $$('[data-refund]', v).forEach(b => b.onclick = () => openRefund(S.history.purchases.find(p => p.id == b.dataset.refund)));
  const q = $('#q'); if (q) q.oninput = () => { S.q = q.value; $('#stuList').innerHTML = studentRows(); bindStu(); };
  bindStu();
  const ga = $('#grantAll'); if (ga) ga.onclick = openGrantAll;
}

/* ───────── покупка ───────── */
function openBuy(item, cardEl) {
  if (!item) return;
  const me = S.me;
  if (me.balance < item.price) { haptic('warning'); toast(`Не хватает ${fmt(item.price - me.balance)} ${plural(item.price - me.balance, 'коина', 'коинов', 'коинов')}`, true); if (cardEl) { cardEl.classList.remove('shake'); void cardEl.offsetWidth; cardEl.classList.add('shake'); } return; }
  const sh = openSheet(`<h3>Точно купить?</h3><div class="sub">Коины спишутся сразу после подтверждения.</div>
    <div class="preview">${thumb(item.name)}<div class="mid" style="flex:1;min-width:0"><div class="t" style="font-weight:800;font-size:16px;margin-bottom:6px">${esc(item.name)}</div><span class="price">${coin(22)}${fmt(item.price)}</span></div></div>
    <div class="kv"><span>Баланс сейчас</span><b class="num">${fmt(me.balance)}</b></div>
    <div class="kv"><span>После покупки</span><b class="num">${fmt(me.balance - item.price)}</b></div>
    <div class="notice">${ICON.clock}<div>Передумаешь — вернуть коины можно <u>только в течение 24 часов</u> после покупки. Потом возврат закроется.</div></div>
    <div class="actions"><button class="btn btn-ghost" data-x>Нет, отмена</button><button class="btn btn-primary" data-ok>Да, купить</button></div>`);
  $('[data-x]', sh).onclick = () => closeSheet();
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => {
    busy(ok, true);
    try {
      const r = await api('/purchase', { method: 'POST', body: { item_id: item.id } });
      S.me.balance = r.balance; S.history = null; closeSheet(); showSuccess(item);
    } catch (e) { busy(ok, false); toast(e.message, true); if (/Не хватает|нет в магазине/.test(e.message)) { closeSheet(); await refreshAll(); } }
  };
}
function showSuccess(item) {
  const d = document.createElement('div'); d.className = 'success';
  d.innerHTML = `<div><svg class="big" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54"/><path d="M38 61l15 15 30-32"/></svg><h2>Куплено!</h2><p>«${esc(item.name)}» твоя. Подойди к учителю, чтобы забрать вещь.<br><br>Вернуть коины можно в течение 24 часов в разделе «История».</p><button class="btn btn-block">Отлично</button></div>`;
  document.body.append(d); haptic('success'); setTimeout(() => confetti(), 350);
  $('.btn', d).onclick = () => { d.classList.add('out'); setTimeout(() => { d.remove(); S.tab = 'history'; S.histTab = 'buys'; render(true); loadTab(); }, 330); };
}

/* ───────── возврат ───────── */
function openRefund(p) {
  if (!p) return;
  const left = p.refund_until - nowS(); if (left <= 0) { toast('Прошло больше 24 часов — возврат невозможен', true); loadTab(true); return; }
  const sh = openSheet(`<h3>Вернуть коины?</h3><div class="sub">«${esc(p.item_name)}» вернётся в магазин, а <b>${fmt(p.price)}</b> ${plural(p.price, 'коин', 'коина', 'коинов')} — на твой баланс.</div>
    <div class="notice warn">${ICON.clock}<div>Осталось <b class="num" data-cd2 data-until2="${p.refund_until}">${hms(left)}</b>. Потом возврат закроется навсегда. Если уже забрал вещь — отдай её учителю.</div></div>
    <div class="actions"><button class="btn btn-ghost" data-x>Оставить</button><button class="btn btn-danger" data-ok>Да, вернуть</button></div>`);
  $('[data-x]', sh).onclick = () => closeSheet();
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => {
    busy(ok, true);
    try { const r = await api('/refund', { method: 'POST', body: { purchase_id: p.id } }); const old = S.me.balance; S.me.balance = r.balance; closeSheet(); toast(`Возвращено +${fmt(p.price)} ${plural(p.price, 'коин', 'коина', 'коинов')}`); await loadTab(true); flashBalance(old, r.balance); }
    catch (e) { busy(ok, false); toast(e.message, true); await loadTab(true); closeSheet(); }
  };
}

/* ───────── учитель: вещи ───────── */
function openAddItem() {
  const sh = openSheet(`<h3>Новая вещь</h3><div class="sub">Появится в магазине у всех учеников.</div>
    <label class="field"><span>Название</span><input class="input" id="in-name" maxlength="60" placeholder="Например, Блокнот Engzone" autocomplete="off"></label>
    <label class="field"><span>Цена в коинах</span><input class="input" id="in-price" inputmode="numeric" placeholder="50" autocomplete="off"></label>
    <div class="actions one"><button class="btn btn-primary" data-ok>Добавить в магазин</button></div>`);
  const ok = $('[data-ok]', sh), nm = $('#in-name', sh), pr = $('#in-price', sh);
  pr.oninput = () => pr.value = pr.value.replace(/\D/g, '').slice(0, 6);
  ok.onclick = async () => {
    const name = nm.value.trim(), price = parseInt(pr.value, 10);
    if (!name) { toast('Напиши название', true); nm.focus(); return; }
    if (!price || price < 1) { toast('Укажи цену — хотя бы 1 коин', true); pr.focus(); return; }
    busy(ok, true);
    try { const r = await api('/items', { method: 'POST', body: { name, price } }); S.flashId = r.id; closeSheet(); S.items = await api('/items'); render(false); toast('Вещь добавлена в магазин'); setTimeout(() => S.flashId = null, 1000); }
    catch (e) { busy(ok, false); toast(e.message, true); }
  };
}
function openDelete(item) {
  if (!item) return;
  const sh = openSheet(`<h3>Убрать из магазина?</h3><div class="sub">«${esc(item.name)}» исчезнет из магазина. Уже сделанные покупки останутся в истории.</div><div class="actions"><button class="btn btn-ghost" data-x>Отмена</button><button class="btn btn-danger" data-ok>Убрать</button></div>`);
  $('[data-x]', sh).onclick = () => closeSheet();
  const ok = $('[data-ok]', sh);
  ok.onclick = async () => { busy(ok, true); try { await api('/items/' + item.id, { method: 'DELETE' }); closeSheet(); S.items = await api('/items'); render(false); toast('Вещь убрана'); } catch (e) { busy(ok, false); toast(e.message, true); } };
}

/* ───────── учитель: коины ───────── */
function coinControls(state, onChange) {
  return `<div class="seg pos-on" id="mode" style="--n:2;--i:0"><span class="thumb-bg"></span><button data-m="grant" class="on">Начислить</button><button data-m="remove">Списать</button></div>
  <div class="stepper" style="margin-top:14px"><button class="step" data-d="-1" aria-label="Меньше">−</button><input class="input num" id="amt" inputmode="numeric" value="${state.amount}"><button class="step" data-d="1" aria-label="Больше">+</button></div>
  <div class="chips">${[1, 5, 10, 20, 50, 100].map(v => `<button data-add="${v}">+${v}</button>`).join('')}</div>`;
}
function wireCoins(sh, state, update) {
  const amt = $('#amt', sh), mode = $('#mode', sh);
  const set = v => { state.amount = Math.max(0, Math.min(100000, v | 0)); amt.value = state.amount; update(); };
  amt.oninput = () => { amt.value = amt.value.replace(/\D/g, '').slice(0, 6); state.amount = +amt.value || 0; update(); };
  $$('[data-d]', sh).forEach(b => b.onclick = () => { haptic('light'); set(state.amount + (+b.dataset.d)); });
  $$('[data-add]', sh).forEach(b => b.onclick = () => { haptic('light'); set(state.amount + (+b.dataset.add)); });
  $$('[data-m]', sh).forEach(b => b.onclick = () => { haptic('select'); state.mode = b.dataset.m; mode.style.setProperty('--i', state.mode === 'grant' ? 0 : 1); mode.className = 'seg ' + (state.mode === 'grant' ? 'pos-on' : 'neg-on'); $$('[data-m]', sh).forEach(x => x.classList.toggle('on', x === b)); update(); });
}
async function openCoins(stu) {
  if (!stu) return;
  const st = { mode: 'grant', amount: 10 };
  const sh = openSheet(`<div class="row-flex" style="margin-bottom:16px">${avatar(stu, 52)}<div style="flex:1;min-width:0"><h3 style="margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(stu.name)}</h3><div class="sub" style="margin:2px 0 0">Сейчас: <b class="num" id="cur">${fmt(stu.balance)}</b> ${plural(stu.balance, 'коин', 'коина', 'коинов')}</div></div></div>
    ${coinControls(st)}
    <label class="field"><span>За что (необязательно)</span><input class="input" id="note" maxlength="80" placeholder="Например, домашка или актив на уроке" autocomplete="off"></label>
    <div class="after"><span>Станет</span><b class="num" id="after"></b></div>
    <div class="actions one"><button class="btn btn-primary" id="go"></button></div>
    <div style="margin-top:20px;font-family:var(--f-display);font-weight:700;font-size:14px">Последние операции</div><div id="tx"><div class="skel" style="height:44px;margin-top:10px"></div></div>`);
  const go = $('#go', sh), after = $('#after', sh), cur = $('#cur', sh);
  const update = () => {
    const sign = st.mode === 'grant' ? 1 : -1, next = stu.balance + sign * st.amount, bad = next < 0;
    after.textContent = fmt(next); after.classList.toggle('bad', bad);
    go.textContent = (st.mode === 'grant' ? 'Начислить ' : 'Списать ') + (st.amount ? fmt(st.amount) : ''); go.className = 'btn btn-block ' + (st.mode === 'grant' ? 'btn-primary' : 'btn-danger'); go.disabled = !st.amount || bad;
  };
  wireCoins(sh, st, update); update();
  go.onclick = async () => {
    busy(go, true); const old = stu.balance;
    try {
      const r = await api('/coins', { method: 'POST', body: { user_id: stu.id, amount: (st.mode === 'grant' ? 1 : -1) * st.amount, note: $('#note', sh).value } });
      stu.balance = r.balance; S.totalCoins += r.balance - old; busy(go, false); haptic('success');
      countTo(cur, r.balance, old, 700);
      const dl = document.createElement('div'); dl.className = 'delta' + (r.balance < old ? ' neg' : ''); dl.style.cssText = 'position:absolute;right:28px;top:60px;color:' + (r.balance < old ? 'var(--danger)' : 'var(--green-600)'); dl.textContent = (r.balance < old ? '−' : '+') + fmt(Math.abs(r.balance - old)); sh.append(dl);
      if (r.balance > old) confetti(60);
      setTimeout(() => { closeSheet(); render(false); toast(`${r.balance > old ? 'Начислено' : 'Списано'} ${fmt(Math.abs(r.balance - old))} · ${stu.name}`); }, 950);
    } catch (e) { busy(go, false); toast(e.message, true); }
  };
  try { const tx = await api(`/students/${stu.id}/transactions`); const el = $('#tx', sh); if (!el) return;
    el.innerHTML = tx.length ? tx.slice(0, 6).map(x => `<div class="tx"><div>${{ grant: 'Начислено', remove: 'Списано', purchase: 'Покупка', refund: 'Возврат' }[x.kind]}${x.note ? ': ' + esc(x.note) : ''}<small>${fmtDate(x.created_at)}</small></div><span class="amt ${x.amount > 0 ? 'pos' : 'neg'}">${x.amount > 0 ? '+' : '−'}${fmt(Math.abs(x.amount))}</span></div>`).join('') : '<div class="sub" style="margin-top:8px">Пока ничего нет</div>'; } catch (e) {}
}
function openGrantAll() {
  const n = (S.students || []).length; if (!n) { toast('Пока нет учеников', true); return; }
  const st = { mode: 'grant', amount: 5 };
  const sh = openSheet(`<h3>Начислить всем</h3><div class="sub">Каждому из ${n} ${plural(n, 'ученика', 'учеников', 'учеников')} — например, за общий актив.</div>
    <div class="stepper"><button class="step" data-d="-1">−</button><input class="input num" id="amt" inputmode="numeric" value="${st.amount}"><button class="step" data-d="1">+</button></div>
    <div class="chips">${[1, 5, 10, 20, 50].map(v => `<button data-add="${v}">+${v}</button>`).join('')}</div>
    <label class="field"><span>За что (необязательно)</span><input class="input" id="note" maxlength="80" placeholder="Например, открытый урок" autocomplete="off"></label>
    <div class="actions one"><button class="btn btn-primary" id="go"></button></div>`);
  const go = $('#go', sh);
  const update = () => { go.textContent = `Начислить всем по ${fmt(st.amount)}`; go.disabled = !st.amount; };
  wireCoins(sh, st, update); update();
  go.onclick = async () => {
    busy(go, true);
    try { await api('/coins/all', { method: 'POST', body: { amount: st.amount, note: $('#note', sh).value } }); haptic('success'); confetti(90); S.students.forEach(s => s.balance += st.amount); S.totalCoins += st.amount * n; closeSheet(); render(false); toast(`Начислено всем: +${fmt(st.amount)}`); }
    catch (e) { busy(go, false); toast(e.message, true); }
  };
}

/* ───────── загрузка данных ───────── */
async function loadTab(silent) {
  const key = { history: 'history', orders: 'orders', students: 'students', shop: 'items' }[S.tab];
  const first = !S[key] && key !== 'items', before = JSON.stringify(S[key]);
  try {
    if (S.tab === 'history') { const h = await api('/history'); S.offset = h.now * 1000 - Date.now(); S.history = h; }
    if (S.tab === 'orders') { const o = await api('/orders'); S.offset = o.now * 1000 - Date.now(); S.orders = o; }
    if (S.tab === 'students') { const r = await api('/students'); S.students = r.students; S.totalCoins = r.total_coins; }
    if (S.tab === 'shop') S.items = await api('/items');
    if (first || silent || JSON.stringify(S[key]) !== before) { S.animRows = first; render(false); S.animRows = false; }
  } catch (e) { toast(e.message, true); }
}
function flashBalance(from, to) {
  const el = $('#bal'); if (!el || from === to) return; countTo(el, to, from, 900);
  el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 350);
  const cw = $('#coinw'); if (cw) { cw.classList.add('bounce'); setTimeout(() => cw.classList.remove('bounce'), 900);
    const d = document.createElement('div'); d.className = 'delta' + (to < from ? ' neg' : ''); d.textContent = (to > from ? '+' : '−') + fmt(Math.abs(to - from)); $('.hero').append(d); setTimeout(() => d.remove(), 1700); }
}
async function refreshAll() { const [me, items] = await Promise.all([api('/me'), api('/items')]); S.me = me; S.items = items; render(false); }
async function poll() {
  if (document.hidden || $('#sheet-root').children.length || $('.success')) return;
  try {
    const me = await api('/me'); const old = S.me.balance; S.me.balance = me.balance; S.offset = me.now * 1000 - Date.now();
    const items = await api('/items'), itemsChanged = JSON.stringify(items) !== JSON.stringify(S.items); S.items = items;
    if (!S.me.is_teacher && me.balance !== old) { if (S.tab === 'history') S.history = await api('/history'); render(false); flashBalance(old, me.balance); if (me.balance > old) { toast(`Учитель начислил +${fmt(me.balance - old)} ${plural(me.balance - old, 'коин', 'коина', 'коинов')}`); confetti(70); } }
    else if (S.tab === 'shop' && itemsChanged) render(false);
  } catch (e) {}
}
/* живые таймеры возврата */
setInterval(() => {
  const rows = $$('[data-until]'); let expired = false;
  rows.forEach(r => {
    const left = +r.dataset.until - nowS(); if (left <= 0) { expired = true; return; }
    const cd = $('[data-cd]', r), fg = $('.fg', r), hh = $('[data-hh]', r);
    if (cd) cd.textContent = hms(left); if (hh) hh.textContent = Math.ceil(left / 3600) + 'ч';
    if (fg) { fg.setAttribute('stroke-dashoffset', (113.1 * (1 - left / 86400)).toFixed(1)); fg.classList.toggle('low', left < 3600); }
  });
  const c2 = $('[data-cd2]'); if (c2) { const l = +c2.dataset.until2 - nowS(); if (l <= 0) { closeSheet(); toast('Время на возврат вышло', true); } else c2.textContent = hms(l); }
  if (expired && S.tab === 'history' && !$('#sheet-root').children.length) { S.history && S.history.purchases.forEach(p => { if (p.refund_until <= nowS()) p.refundable = false; }); loadTab(true); }
}, 1000);

/* ───────── старт ───────── */
function applyTheme() {
  const dark = tg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const bg = dark ? '#0B1510' : '#F3F0E6';
  try { if (tg) { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); tg.setBottomBarColor && tg.setBottomBarColor(bg); } } catch (e) {}
}
function safeArea() { try { const a = tg.safeAreaInset || {}, c = tg.contentSafeAreaInset || {}; document.documentElement.style.setProperty('--tg-safe-t', ((a.top || 0) + (c.top || 0)) + 'px'); document.documentElement.style.setProperty('--tg-safe-b', (a.bottom || 0) + 'px'); } catch (e) {} }
async function boot() {
  if (tg) { tg.ready(); tg.expand(); try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) {} tg.onEvent && (tg.onEvent('themeChanged', applyTheme), tg.onEvent('safeAreaChanged', safeArea), tg.onEvent('contentSafeAreaChanged', safeArea)); }
  applyTheme(); safeArea();
  if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme');
  const t0 = performance.now();
  try {
    const [me, items] = await Promise.all([api('/me'), api('/items')]);
    S.me = me; S.items = items; S.offset = me.now * 1000 - Date.now();
    if (me.is_teacher) { const r = await api('/students'); S.students = r.students; S.totalCoins = r.total_coins; }
    if (params.get('tab')) S.tab = params.get('tab');
    const wait = Math.max(0, 1300 - (performance.now() - t0)); await new Promise(r => setTimeout(r, wait));
    $('#app').classList.remove('hidden'); $('#dock').classList.remove('hidden'); render(true);
    if (S.tab !== 'shop') loadTab();
    $('#splash').classList.add('gone');
    setInterval(poll, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  } catch (e) {
    $('#splash').innerHTML = `<div style="text-align:center;padding:30px;max-width:320px"><img src="/static/logo.png" style="width:96px;border-radius:50%;margin-bottom:18px"><h3 style="font-family:var(--f-display);margin:0 0 8px">Не получилось войти</h3><p style="color:var(--ink-2);font-weight:600;margin:0">${esc(e.message)}</p></div>`;
  }
}
window.__S = S; window.__api = api; // для отладки
boot();
})();
