'use strict';

/* ========= Библия: удобства (этап 20.7.4) =========
   Хранение окон и списков в аккаунте, выделение протяжкой и ⧉, поиск Ctrl+K и набором с клавиатуры, полоса прочитанного,
   выравнивание и синхронная прокрутка «Переводы → Глава», подсветка стиха в обоих окнах, телефон: свайп глав,
   долгое нажатие → меню, вибрация. */

/* ----- хранение: сразу в браузере, через секунду — в аккаунте (people/{почта}/prefs/bible) ----- */
const PREFS = { loaded:false, dirty:false, timer:0 };
const PENDING_KEY = 'swp-bible-side-unsent';   // правки, которые ещё не дошли до аккаунта (закрыли вкладку, нет связи)
function savePrefs(){
  LS.set('swp-bible-side', JSON.stringify(sideData()));
  LS.set(PENDING_KEY, '1');
  PREFS.dirty = true;
  clearTimeout(PREFS.timer);
  PREFS.timer = setTimeout(pushPrefs, 1000);
}
async function pushPrefs(){
  clearTimeout(PREFS.timer);
  if (!PREFS.loaded || !AUTH.api || !AUTH.api.setBible || !AUTH.user) return;   // до чтения из аккаунта не затираем его
  PREFS.dirty = false;
  try { await AUTH.api.setBible(AUTH.user, sideData()); if (!PREFS.dirty) LS.set(PENDING_KEY, ''); }
  catch(e){ /* нет связи — останется в браузере, запишется при следующей правке или открытии */ }
}
/* После входа: настройки из аккаунта главнее браузерных, кроме неотправленных правок этого браузера */
async function pullPrefs(){
  if (!AUTH.api || !AUTH.api.getBible) return;
  let got = null;
  try { got = await AUTH.api.getBible(AUTH.user); } catch(e){ return; }
  PREFS.loaded = true;
  if (got && !PREFS.dirty && !LS.get(PENDING_KEY)){
    Object.assign(SIDE, normSide(got));
    LS.set('swp-bible-side', JSON.stringify(sideData()));
    if (AUTH.mode === 'in') render();
  } else pushPrefs();
}
window.addEventListener('pagehide', () => { if (PREFS.dirty) pushPrefs(); });

/* ----- мелочи ----- */
const buzz = ms => { try { if (navigator.vibrate && window.matchMedia('(hover:none)').matches) navigator.vibrate(ms); } catch(e){} };
const reduced = () => window.matchMedia('(prefers-reduced-motion:reduce)').matches;
/* Короткая ссылка для сообщений: «Мф 1:3–6» (по-русски — синодальные сокращения), иначе как в шапке */
function shortRef(t, b, c, v){
  const name = bkLang(t) === 'ru' ? ABBR[b - 1].replace(/\.$/, '') : bookRefName(t, b);
  return name + ' ' + c + (v && v.length ? ':' + formatSel(v) : '');
}
function remember(b, c, v){
  SIDE.recent = [{ b, c, v:(v || []).slice(0, 50) }].concat(SIDE.recent.filter(r => !(r.b === b && r.c === c))).slice(0, 6);
  savePrefs();
}

/* ----- выделение: один стих, протянуть мышью или Shift+щелчок — отрывок одним блоком ----- */
function setSel(a, b){
  const lo = Math.min(a, b), hi = Math.max(a, b);
  BV.v = (BV.chap || []).map(x => x[0]).filter(n => n >= lo && n <= hi);
}
function selectVerse(n){
  BV.v = BV.v.length === 1 && BV.v[0] === n ? [] : [n]; BV.anchor = n;
  setHash(true); paintSel();
}
function mouseSelect(e){
  const el = e.target.closest('.v');
  if (!el || e.button !== 0 || e.target.closest('.hcp')) return;
  e.preventDefault();   // протяжка выделяет стихи, а не буквы
  const n = +el.dataset.v, only = BV.v.length === 1 && BV.v[0] === n;
  const anchor = e.shiftKey && BV.anchor ? BV.anchor : n;
  let moved = false;
  if (!e.shiftKey) BV.anchor = n;
  setSel(anchor, n); paintSel(true);
  const move = ev => {
    const t = document.elementFromPoint(ev.clientX, ev.clientY), v = t && t.closest('.win.main .vt .v');
    if (!v) return;
    const m = +v.dataset.v;
    if (m !== n) moved = true;
    setSel(anchor, m); paintSel(true);
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    if (only && !moved && !e.shiftKey) BV.v = [];
    setHash(true); paintSel();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}
/* ⧉ при наведении на стих, слева от номера, в любом окне (Виталий, 30 ноября: кнопка в шапке — слишком крупно).
   Основное окно: стих внутри выделения — весь отрывок, иначе этот стих; «Глава» — стих этого перевода */
const hoverCopy = h('button', { type:'button', class:'hcp', title:'Копировать (Ctrl+C — выделенное)', 'aria-label':'Копировать стих',
  onpointerdown:e => e.stopPropagation(), onclick:e => { e.stopPropagation(); copyHovered(hoverCopy.parentNode); } }, '⧉');
function copyHovered(v){
  if (!v || !v.dataset.v) return;
  const n = +v.dataset.v;
  if (v.closest('.win.main')){
    if (BV.v.includes(n)) return copySel();
    const text = (new Map(BV.chap || [])).get(n) || '';
    return copyText(text + '\n' + placeRef(BV.t, BV.b, BV.c, [n]) + ' (' + trLabel(BV.t) + ')', shortRef(BV.t, BV.b, BV.c, [n]) + ' (' + trAbbr(BV.t) + ')');
  }
  if (v.dataset.ctext) copyText(v.dataset.ctext + '\n' + v.dataset.cref + ' (' + trLabel(v.dataset.ct) + ')', v.dataset.cshort + ' (' + trAbbr(v.dataset.ct) + ')');
}
function placeCopyBtn(){
  if (hoverCopy.isConnected && !hoverCopy.parentNode.isConnected) hoverCopy.remove();
}

/* ----- телефон: нажатие выделяет стих, долгое нажатие — меню, свайп — соседняя глава ----- */
let touchUsed = false;   // нажатие уже обработано (долгое или свайп) — click после него не нужен
function touchStart(e){
  const vt = e.currentTarget, el = e.target.closest('.v'), x0 = e.clientX, y0 = e.clientY;
  let mode = null;
  touchUsed = false;
  const lp = el ? setTimeout(() => {
    if (mode) return;
    mode = 'long'; touchUsed = true; buzz(25);
    const n = +el.dataset.v;
    if (!BV.v.includes(n)){ BV.v = [n]; BV.anchor = n; setHash(true); paintSel(); }
    openSheet('verse');
  }, 480) : 0;
  const swipeOk = narrow();
  const move = ev => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    if (!mode && (Math.abs(dx) > 10 || Math.abs(dy) > 10)){ clearTimeout(lp); mode = swipeOk && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'swipe' : 'scroll'; }
    if (mode === 'swipe'){ vt.style.transition = 'none'; vt.style.transform = 'translateX(' + dx + 'px)'; vt.style.opacity = String(1 - Math.min(.5, Math.abs(dx) / 600)); }
  };
  const up = ev => {
    clearTimeout(lp);
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    if (mode === 'scroll') touchUsed = true;
    if (mode !== 'swipe') return;
    touchUsed = true;
    const dx = ev.clientX - x0, dir = dx < 0 ? 1 : -1, nx = Math.abs(dx) > 80 && BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir);
    vt.style.transition = 'transform .18s, opacity .18s';
    if (nx){ vt.style.transform = 'translateX(' + (dx < 0 ? -420 : 420) + 'px)'; vt.style.opacity = '0'; buzz(10); setTimeout(() => step(dir), 160); }
    else { vt.style.transform = ''; vt.style.opacity = ''; }
  };
  window.addEventListener('pointermove', move, { passive:true }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
/* Нажатие пальцем: выделить стих; в режиме «Выделить несколько» — растянуть отрывок до этого стиха */
function touchTap(n){
  if (BV.multi){
    if (BV.v.length === 1 && BV.v[0] === n){ BV.v = []; BV.multi = false; }
    else setSel(BV.anchor || n, n);
  } else {
    BV.v = BV.v.length === 1 && BV.v[0] === n ? [] : [n]; BV.anchor = n;
    if (BV.v.length && !LS.get('swp-bible-lp')){ LS.set('swp-bible-lp', '1'); toast('Долгое нажатие на стих — копировать и другие действия'); }
  }
  setHash(true); paintSel();
}
function multiSelect(){ BV.sheet = null; BV.multi = true; BV.anchor = BV.v[0] || 0; render(); toast('Нажмите на последний стих отрывка'); }
function verseMenu(){
  const ref = placeRef(BV.t, BV.b, BV.c, BV.v);
  const item = (text, fn) => h('button', { type:'button', class:'mi', onclick:fn }, text);
  return h('div', { class:'sheet-wrap bottom', onclick:e => { if (e.target === e.currentTarget) closeSheet(); } },
    h('div', { class:'sheet low vmenu', role:'menu', 'aria-label':ref },
      h('div', { class:'sh-grab', 'aria-hidden':'true' }), h('div', { class:'mt', text:ref }),
      item('Копировать', () => { BV.sheet = null; copySel(); render(); }),
      item('Все переводы', () => { BV.vtab = 'tr'; openVPage(); }),
      item('Язык оригинала', () => { BV.vtab = 'orig'; openVPage(); }),
      item('Выделить несколько', multiSelect)));
}

/* ----- полоса прочитанного под шапкой окна (на телефоне — под шапкой страницы) ----- */
function progress(){
  const p = document.querySelector('.prog');
  if (!p) return;
  let f = 0;
  if (narrow()){ const hgt = document.documentElement.scrollHeight - window.innerHeight; f = hgt > 0 ? window.scrollY / hgt : 0; }
  else { const s = winBody(); if (s){ const hgt = s.scrollHeight - s.clientHeight; f = hgt > 0 ? s.scrollTop / hgt : 0; } }
  p.style.width = Math.min(100, Math.max(0, f * 100)) + '%';
}
window.addEventListener('scroll', () => { progress(); }, { passive:true });

/* ----- «Переводы → Глава»: строки выровнены по стихам основного и прокручиваются вместе с ним ----- */
let alignT = 0;
const alignSoon = () => { clearTimeout(alignT); alignT = setTimeout(align, 30); };
function align(){
  const main = document.querySelector('.win.main .vt'), sides = Array.from(document.querySelectorAll('.win.side .vt.al'));
  const all = [main].concat(sides).filter(Boolean);
  all.forEach(vt => vt.querySelectorAll('.v[data-v]').forEach(v => { v.style.minHeight = ''; }));
  if (!main || !sides.length || BV.flow || narrow()) return;
  const H = new Map();
  all.forEach(vt => vt.querySelectorAll('.v[data-v]').forEach(v => { const k = v.dataset.v; H.set(k, Math.max(H.get(k) || 0, v.getBoundingClientRect().height)); }));
  all.forEach(vt => vt.querySelectorAll('.v[data-v]').forEach(v => { v.style.minHeight = H.get(v.dataset.v) + 'px'; }));
  syncScroll();
}
new ResizeObserver(() => alignSoon()).observe(document.documentElement);
if (document.fonts) document.fonts.ready.then(() => alignSoon());
let syncLock = false;
function syncScroll(){
  const m = winBody();
  if (!m || syncLock || narrow()) return;   // «Глава» всегда прокручивается вместе с основным (Виталий, 30 ноября)
  const top = m.getBoundingClientRect().top + 8;
  const v = Array.from(m.querySelectorAll('.vt .v')).find(x => x.getBoundingClientRect().bottom > top);
  if (!v) return;
  const off = v.getBoundingClientRect().top - m.getBoundingClientRect().top;
  document.querySelectorAll('.win.side .vt.al').forEach(vt => {
    const wb = vt.closest('.wb'), t = vt.querySelector('.v[data-v="' + v.dataset.v + '"]');
    if (!t) return;
    syncLock = true;
    wb.scrollTop += t.getBoundingClientRect().top - wb.getBoundingClientRect().top - off;
    requestAnimationFrame(() => { syncLock = false; });
  });
}
/* Подсветка стиха в обоих окнах при наведении */
document.addEventListener('mouseover', e => {
  if (!document.querySelector('.win.main') || narrow()) return;
  const v = e.target.closest && e.target.closest('.vt .v[data-v]');
  const prev = document.querySelectorAll('.vt .v.hl');
  if (!v){ prev.forEach(x => x.classList.remove('hl')); if (!(e.target.closest && e.target.closest('.hcp'))) hoverCopy.remove(); return; }
  prev.forEach(x => { if (x.dataset.v !== v.dataset.v) x.classList.remove('hl'); });
  document.querySelectorAll('.vt .v[data-v="' + v.dataset.v + '"]').forEach(x => { if (x !== v && x.closest('.win') !== v.closest('.win')) x.classList.add('hl'); });
  if (v.closest('.win.main') || v.dataset.ctext){ if (hoverCopy.parentNode !== v) v.prepend(hoverCopy); }
  else hoverCopy.remove();
});

/* ----- поиск: Ctrl+K или просто начать печатать («мф 2 5», «ин 3:16»), пусто — недавние ----- */
function openFind(start){
  if (document.querySelector('.find-wrap')) return;
  BV.pop = null; BV.menu = false;
  let items = [], k = 0;
  const input = h('input', { type:'search', class:'bl-find find-q', placeholder:'Книга или место: мф 5 3, ин 3:16', 'aria-label':'Найти книгу или место', autocomplete:'off', value:start || '' });
  const list = h('div', { class:'find-res', role:'listbox' });
  const close = () => { wrap.remove(); };
  const pick = i => {
    const it = items[i];
    if (!it) return;
    close();
    remember(it.b, it.c, it.v);
    go(BV.t, it.b, it.c, it.v);
  };
  const snippet = it => {
    const book = BOOKR[BV.t + '/' + it.b];
    if (!book){ bookNow(BV.t, it.b); return ''; }
    const rows = book[it.c] || [], v = it.v.length ? it.v : [rows.length ? rows[0][0] : 1];
    return v.map(n => (rows.find(x => x[0] === n) || [0, ''])[1]).join(' ');
  };
  const draw = () => {
    const q = input.value.trim(), idx = BV.idx || {};
    if (q){
      items = findPlaces(BV.t, q).filter(x => idx[x.b]).slice(0, 8).map(x => {
        const chs = chaptersOf(idx, x.b), c = x.c ? (chs.includes(x.c) ? x.c : chs[chs.length - 1]) : chs[0];
        return { b:x.b, c, v:x.c ? x.v : [] };
      });
    } else items = SIDE.recent.filter(r => idx[r.b]);
    k = Math.min(k, Math.max(0, items.length - 1));
    list.replaceChildren(...[
      q ? null : h('div', { class:'find-h', text:items.length ? 'Недавние' : 'Наберите книгу или место' }),
      ...items.map((it, i) => h('button', { type:'button', class:'find-it' + (i === k ? ' on' : ''), role:'option', 'aria-selected':String(i === k), onclick:() => pick(i) },
        h('b', { text:placeRef(BV.t, it.b, it.c, it.v) }), h('span', { text:snippet(it) }))),
      q && !items.length ? h('div', { class:'find-h', text:'Ничего не нашлось' }) : null,
      h('div', { class:'find-h', text:'Enter — перейти · Esc — закрыть' })].filter(Boolean));
  };
  input.addEventListener('input', () => { k = 0; draw(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown'){ e.preventDefault(); k = Math.min(k + 1, items.length - 1); draw(); }
    else if (e.key === 'ArrowUp'){ e.preventDefault(); k = Math.max(k - 1, 0); draw(); }
    else if (e.key === 'Enter'){ e.preventDefault(); pick(k); }
  });
  const wrap = h('div', { class:'find-wrap', onclick:e => { if (e.target === e.currentTarget) close(); } },
    h('div', { class:'find', role:'dialog', 'aria-label':'Поиск места' }, input, list));
  document.body.append(wrap);
  draw();
  input.focus();
  const end = input.value.length; input.setSelectionRange(end, end);
  findRedraw = () => { if (wrap.isConnected) draw(); };
}
let findRedraw = null;
