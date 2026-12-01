'use strict';

/* ========= Библия: «Под рукой», плашка места, действия в шапках окон (этап 20.7.6) =========
   «Под рукой» — колонка слева (только компьютер): места, отложенные кнопкой с ладонью в шапке окна. Свёрнутая — шириной
   со знак Crosspect. Карточка: место, перевод, текст одной строкой или целиком; ✕ при наведении, порядок — перетаскиванием,
   справа при наведении — полоса «Открыть» (основное окно переходит на перевод, главу и стихи места). Точный повтор не кладётся.
   Плашка места (‹ книга ▾ глава ▾ › | перевод ▾) стоит в шапке страницы ровно над основным окном и тянется вместе с ним.
   В шапке каждого окна — «Под рукой», «Копировать» и размер текста (у каждого окна свой). Всё хранится в аккаунте (SIDE). */
const SIZE_LV = [0.85, 0.92, 1, 1.1, 1.22], SIZE_MID = 2, BASE_PX = 17;
const TRAY_MAX = 30, TRAY_W = 260;
const ICON = {
  point:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(-90 12 12)"><path d="M22 14a8 8 0 0 1-8 8"/><path d="M18 11v-1a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1"/><path d="M10 9.5V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v10"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.5 0-4-1-5.7-2.7L3.4 16.4a2 2 0 0 1 3-2.6L8 15"/></g></svg>',
  fist:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12V9.5a2 2 0 0 1 4 0V9a2 2 0 0 1 4 0V9a2 2 0 0 1 4 0v.5a2 2 0 0 1 2 2V14a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.7-2.3L3.6 15.4a2 2 0 0 1 3-2.6L6 12Z"/><path d="M10 11.5v2M14 11.5v2"/></svg>',
  hand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  lines:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  open:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
};

/* ----- размер текста в окне: 5 ступеней, середина — 100 % ----- */
const sizeOf = kind => { const n = SIDE.size && SIDE.size[kind]; return Number.isInteger(n) && n >= 0 && n < SIZE_LV.length ? n : SIZE_MID; };
const sizePx = kind => Math.round(BASE_PX * SIZE_LV[sizeOf(kind)] * 100) / 100;
const winVars = kind => '--k:' + SIZE_LV[sizeOf(kind)] + ';--vsize:' + sizePx(kind) + 'px';
let sizeOpen = '';   // окно, где раскрыт выбор размера
function setWinSize(kind, n){
  n = Math.max(0, Math.min(SIZE_LV.length - 1, n));
  SIDE.size = Object.assign({}, SIDE.size, { [kind]:n });
  if (kind === 'main') applyView();
  savePrefs(); render();
}
function sizeCtl(kind){
  const cur = sizeOf(kind);
  if (sizeOpen !== kind) return actBtn('a-size' + (cur !== SIZE_MID ? ' ch' : ''), 'Размер', h('span', { class:'ai aa-g', 'aria-hidden':'true' }, h('small', { text:'A' }), 'a'),
    () => { sizeOpen = kind; render(); }, { 'aria-expanded':'false' });
  return h('div', { class:'szc', role:'group', 'aria-label':'Размер текста' },
    h('button', { type:'button', class:'szc-aa', 'aria-label':'Свернуть', 'aria-expanded':'true', onclick:() => { sizeOpen = ''; render(); } }, h('small', { text:'A' }), 'a'),
    h('button', { type:'button', class:'szc-pm', 'aria-label':'Мельче', disabled:cur <= 0, onclick:() => setWinSize(kind, cur - 1) }, '−'),
    SIZE_LV.map((k, i) => h('button', { type:'button', class:'szc-d' + (i === cur ? ' on' : '') + (i === SIZE_MID ? ' mid' : ''), 'aria-label':'Размер ' + Math.round(k * 100) + ' %',
      'aria-pressed':String(i === cur), onclick:() => setWinSize(kind, i) }, h('i', { style:'width:' + (5 + i * 1.4) + 'px;height:' + (5 + i * 1.4) + 'px' }))),
    h('button', { type:'button', class:'szc-pm', 'aria-label':'Крупнее', disabled:cur >= SIZE_LV.length - 1, onclick:() => setWinSize(kind, cur + 1) }, '+'));
}
document.addEventListener('pointerdown', e => {
  if (sizeOpen && !(e.target.closest && e.target.closest('.szc'))){ sizeOpen = ''; setTimeout(() => { if (AUTH.mode === 'in') render(); }, 0); }
}, true);

/* ----- кнопки-пилюли в шапке окна: круглые, при наведении — жёлтые, выезжает подпись ----- */
function actBtn(cls, label, icon, onclick, extra){
  return h('button', Object.assign({ type:'button', class:'act ' + cls, 'aria-label':label, onclick },
    extra || {}), typeof icon === 'string' ? h('span', { class:'ai', html:icon }) : icon, h('span', { class:'al', text:label }));
}
/* «Под рукой» (только основное окно, 20.7.6.1) → «Копировать» → размер; без места первые две бледные */
let handQuiet = false;   // место только что отложено: кнопка не раскрывает подпись, пока курсор её не покинет
function winActs(kind, place, copy){
  const has = !!place && trayHas(place);
  const hand = kind === 'main' ? actBtn('a-hand' + (has ? ' on' : '') + (handQuiet ? ' quiet' : ''), has ? 'Под рукой' : 'Под руку', has ? ICON.fist : ICON.point,
    e => trayAdd(place, e.currentTarget), { disabled:!place, onpointerleave:() => { if (handQuiet){ handQuiet = false; document.querySelectorAll('.act.a-hand.quiet').forEach(b => b.classList.remove('quiet')); } } }) : null;
  return h('div', { class:'acts' }, hand,
    actBtn('a-copy', 'Копировать', ICON.copy, () => copy(), { disabled:!place }),
    sizeCtl(kind));
}

/* Выделение в основном окне изменилось — обновить его кнопки (без перерисовки текста) */
function repaintActs(){
  const old = document.querySelector('.win.main .wh > .acts');
  if (old) old.replaceWith(winActs('main', mainPlace(), copySel));
}

/* ----- «Под рукой» ----- */
const okTrayItem = p => { const x = okPlace(p); if (!x) return null; x.v = Array.from(new Set(x.v)).sort((a, b) => a - b).slice(0, 50); return x; };
const samePlace = (a, b) => a.t === b.t && a.b === b.b && a.c === b.c && a.v.join() === b.v.join();
const trayHas = p => SIDE.tray.some(x => samePlace(x, p));
function trayAdd(place, btn){
  const p = okTrayItem(place);
  if (!p) return;
  const at = SIDE.tray.findIndex(x => samePlace(x, p));
  if (at >= 0){ trayBlink(at); return; }
  if (SIDE.tray.length >= TRAY_MAX){ toast('Под рукой помещается ' + TRAY_MAX + ' мест. Уберите лишние.'); return; }
  const from = btn && btn.getBoundingClientRect();
  /* где карточки стояли до вставки — после перерисовки они плавно съедут вниз (FLIP) */
  const before = new Map(Array.from(document.querySelectorAll('.tc')).map(c => [+c.dataset.i + 1, c.getBoundingClientRect().top]));
  SIDE.tray.unshift(p); savePrefs();
  handQuiet = !!btn;
  render();
  const list = document.querySelector('.tray-list');
  if (list) list.scrollTop = 0;
  const card = document.querySelector('.tc[data-i="0"]');
  if (!from || reduced()) return;
  if (!card){   // колонка свёрнута: карточка улетает в значок и тает, значок мигает
    const rail = document.querySelector('.tray.rail .rail-b');
    if (rail) fly(from, rail.getBoundingClientRect(), shortRef(p.t, p.b, p.c, p.v), () => trayBlink(0), true);
    return;
  }
  trayShift(before);
  card.classList.add('arriving');
  flyCard(from, card, () => { card.classList.remove('arriving'); card.classList.add('landed'); });
}
/* Остальные карточки расступаются: из старого положения в новое */
function trayShift(before){
  document.querySelectorAll('.tc').forEach(c => {
    const y0 = before.get(+c.dataset.i);
    if (y0 == null) return;
    const d = y0 - c.getBoundingClientRect().top;
    if (!d) return;
    c.style.transition = 'none'; c.style.transform = 'translateY(' + d + 'px)';
    void c.offsetWidth;
    c.style.transition = 'transform .4s cubic-bezier(.3,.7,.2,1)'; c.style.transform = '';
    const clean = () => { c.style.transition = ''; c.removeEventListener('transitionend', clean); };
    c.addEventListener('transitionend', clean);
  });
}
/* Копия новой карточки вылетает от кнопки и садится ровно на её место в списке (не на шапку колонки) */
function flyCard(from, card, done){
  const to = card.getBoundingClientRect();
  const el = card.cloneNode(true);
  el.classList.remove('arriving'); el.classList.add('fly-card');
  el.removeAttribute('data-i'); el.removeAttribute('tabindex'); el.setAttribute('aria-hidden', 'true');
  el.style.width = to.width + 'px'; el.style.height = to.height + 'px';
  document.body.append(el);
  const sx = Math.min(1, Math.max(.35, from.width * 3 / to.width)), sy = Math.min(1, Math.max(.35, from.height * 1.4 / to.height));
  const x0 = from.left + from.width / 2 - to.width / 2, y0 = from.top + from.height / 2 - to.height / 2;
  el.style.transform = 'translate(' + x0 + 'px,' + y0 + 'px) scale(' + sx + ',' + sy + ')';
  el.style.opacity = '.4';
  void el.offsetWidth;
  el.classList.add('go');
  el.style.transform = 'translate(' + to.left + 'px,' + to.top + 'px) scale(1)';
  el.style.opacity = '1';
  let fin = false;
  const end = () => { if (fin) return; fin = true; el.remove(); if (done) done(); };
  el.addEventListener('transitionend', e => { if (e.propertyName === 'transform') end(); });
  setTimeout(end, 800);
}
function trayBlink(i){
  const card = document.querySelector('.tc[data-i="' + i + '"]') || document.querySelector('.tray.rail .rail-b');
  if (!card) return;
  card.classList.remove('blink'); void card.offsetWidth; card.classList.add('blink');
  if (card.scrollIntoView) card.scrollIntoView({ block:'nearest' });
}
function trayRemove(i){ SIDE.tray.splice(i, 1); savePrefs(); render(); }
function trayMove(from, to){
  if (to < 0 || to >= SIDE.tray.length || to === from) return;
  const [x] = SIDE.tray.splice(from, 1); SIDE.tray.splice(to, 0, x); savePrefs(); render();
}
/* Открыть место: карточка летит к основному окну, оно переходит на перевод, главу и стихи места */
function trayGo(i, card){
  const p = SIDE.tray[i];
  if (!p || !TR.byId[p.t]) return;
  const main = document.querySelector('.win.main .wh') || document.querySelector('.win.main');
  const go_ = () => go(p.t, p.b, p.c, p.v.slice());
  if (card && main && !reduced()) fly(card.getBoundingClientRect(), main.getBoundingClientRect(), shortRef(p.t, p.b, p.c, p.v), null);
  go_();
}
/* Полёт карточки: копия-пилюля от кнопки к месту назначения */
function fly(from, to, text, done, fade){
  const el = h('div', { class:'fly', 'aria-hidden':'true', text });
  document.body.append(el);
  const w = el.offsetWidth, hh = el.offsetHeight;
  const x0 = from.left + from.width / 2 - w / 2, y0 = from.top + from.height / 2 - hh / 2;
  const x1 = to.left + to.width / 2 - w / 2, y1 = to.top + Math.min(to.height, 60) / 2 - hh / 2;
  el.style.transform = 'translate(' + x0 + 'px,' + y0 + 'px) scale(.9)';
  void el.offsetWidth;
  el.classList.add('go');
  el.style.transform = 'translate(' + x1 + 'px,' + y1 + 'px) scale(' + (fade ? .5 : 1) + ')';
  if (fade) el.style.opacity = '0';
  let fin = false;
  const end = () => { if (fin) return; fin = true; el.remove(); if (done) done(); };
  el.addEventListener('transitionend', end);
  setTimeout(end, 700);
}
/* Текст места из уже загруженной книги (иначе загрузка начнётся, карточки перерисуются) */
function trayText(p, full){
  const book = bookNow(p.t, p.b);
  if (FAILED[p.t + '/' + p.b]) return 'Не удалось загрузить текст.';
  if (!book) return 'Загружаю…';
  const rows = book[p.c] || [], many = p.v.length > 1;
  const parts = p.v.map(n => [n, (rows.find(x => x[0] === n) || [0, ''])[1]]);
  if (!full) return parts.map(x => x[1]).join(' ');
  return parts.map(([n, t]) => [many ? h('sup', { class:'vn', text:String(n) }) : null, t, ' ']).flat();
}
function trayCard(p, i){
  const ref = shortRef(p.t, p.b, p.c, p.v), lang = (TR.byId[p.t] || {}).books || 'ru';
  return h('div', { class:'tc', 'data-i':String(i), tabindex:'0', 'aria-label':ref + ', ' + trLabel(p.t) + '. Alt и стрелки — поменять порядок',
    onpointerdown:e => trayDrag(e, i), onkeydown:e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')){ e.preventDefault(); trayMove(i, i + (e.key === 'ArrowUp' ? -1 : 1));
      const again = document.querySelector('.tc[data-i="' + (i + (e.key === 'ArrowUp' ? -1 : 1)) + '"]'); if (again) again.focus(); } } },
    h('div', { class:'tc-h' }, h('span', { class:'tc-ref', text:ref }), h('span', { class:'tc-tr', text:trAbbr(p.t) }),
      h('button', { type:'button', class:'tc-x', 'aria-label':'Убрать ' + ref, title:'Убрать', onclick:() => trayRemove(i) }, '✕')),
    h('p', { class:'tc-text', lang }, trayText(p, SIDE.trayFull)),
    h('button', { type:'button', class:'tc-open', 'aria-label':'Открыть ' + ref, title:'Открыть', html:ICON.open, onclick:e => trayGo(i, e.currentTarget.closest('.tc')) }));
}
function trayPanel(){
  if (narrow()) return null;
  const n = SIDE.tray.length;
  if (!SIDE.trayOpen) return h('aside', { class:'tray rail', 'aria-label':'Под рукой' },
    h('button', { type:'button', class:'rail-b', 'aria-label':'Развернуть «Под рукой»' + (n ? ': ' + n : ''), title:'Развернуть «Под рукой»', onclick:toggleTray },
      h('span', { class:'rail-ic', html:ICON.hand }), n ? h('span', { class:'rail-n', text:String(n) }) : null, h('span', { class:'rail-t', text:'Под рукой' })));
  return h('aside', { class:'tray', 'aria-label':'Под рукой' },
    h('div', { class:'tray-h' },
      h('span', { class:'tray-t', text:'Под рукой' }), n ? h('span', { class:'tray-n', text:String(n) }) : null, h('div', { class:'sp' }),
      h('button', { type:'button', class:'tray-b' + (SIDE.trayFull ? ' on' : ''), 'aria-pressed':String(SIDE.trayFull), html:ICON.lines,
        title:SIDE.trayFull ? 'Одной строкой' : 'Стихи целиком', 'aria-label':'Стихи целиком', onclick:() => { SIDE.trayFull = !SIDE.trayFull; savePrefs(); render(); } }),
      h('button', { type:'button', class:'tray-b', title:'Свернуть', 'aria-label':'Свернуть «Под рукой»', onclick:toggleTray }, '‹')),
    h('div', { class:'tray-list' + (SIDE.trayFull ? ' full' : '') }, n ? SIDE.tray.map(trayCard)
      : h('p', { class:'tray-empty', text:'Выделите стихи и нажмите в шапке основного окна кнопку «Под руку» — место останется здесь.' })));
}
/* Свернуть или развернуть: ширину отдаёт или забирает «Анализ» (если его нет — последнее боковое), основное не меняется */
function toggleTray(){
  const wins = Array.from(document.querySelectorAll('.bw > .win')), ws = wins.map(x => x.getBoundingClientRect().width);
  const tray = document.querySelector('.tray'), w0 = tray ? tray.getBoundingClientRect().width : 0;
  SIDE.trayOpen = !SIDE.trayOpen;
  if (ws.length > 1){
    const rail = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mark')) || 36;
    const d = (SIDE.trayOpen ? TRAY_W : rail) - w0;   // >0 — колонка шире: место отдают окна
    const ci = SIDE.wins.findIndex(w => w.kind === 'comm'), k = (ci >= 0 ? ci : SIDE.wins.length - 1) + 1;
    const take = d > 0 ? Math.min(d, Math.max(0, ws[k] - MIN_W)) : d;
    ws[k] -= take; ws[0] -= d - take;
    const sum = ws.reduce((s, x) => s + x, 0);
    SIDE.w = ws.map(x => Math.round(x / sum * ws.length * 1000) / 1000);
  }
  savePrefs(); render();   // сразу, без анимации ширины: буквы в окнах не пересобираются на каждом кадре
  placePlaque();
}
/* Перетаскивание карточки, как мини-слайды в ленте: приподнята и чуть больше, соседи расступаются */
let trayDragging = false;
function trayDrag(e, i){
  if (e.button > 0 || e.target.closest('button')) return;
  const card = e.currentTarget, box = card.parentNode, items = Array.from(box.children), y0 = e.clientY;
  const rects = items.map(x => x.getBoundingClientRect()), hgt = rects[i].height + 6;
  let to = i, on = false;
  const move = ev => {
    const dy = ev.clientY - y0;
    if (!on){ if (Math.abs(dy) < 5) return; on = true; trayDragging = true; card.classList.add('lift'); document.body.classList.add('swapping'); }
    card.style.transform = 'translateY(' + dy + 'px) scale(1.03)';
    to = i;
    items.forEach((x, j) => { if (j === i) return; const m = rects[j].top + rects[j].height / 2; if (j > i && ev.clientY > m) to = Math.max(to, j); if (j < i && ev.clientY < m) to = Math.min(to, j); });
    items.forEach((x, j) => { if (j === i) return; const s = i < to && j > i && j <= to ? -hgt : i > to && j < i && j >= to ? hgt : 0; x.style.transform = s ? 'translateY(' + s + 'px)' : ''; });
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    document.body.classList.remove('swapping');
    if (!on) return;
    const target = to > i ? rects[to].bottom - rects[i].height : rects[to].top;
    card.style.transform = 'translateY(' + (target - rects[i].top) + 'px) scale(1)';
    const done = () => { trayDragging = false; items.forEach(x => { x.style.transform = ''; }); card.classList.remove('lift'); if (to !== i) trayMove(i, to); else render(); };
    if (to === i || reduced()) done(); else setTimeout(done, 180);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
/* Карточки догрузили текст — перерисовать только колонку */
function repaintTray(){
  const old = document.querySelector('.tray');
  if (!old || trayDragging) return;
  const top = (old.querySelector('.tray-list') || {}).scrollTop || 0, nu = trayPanel();
  if (!nu) return;
  old.replaceWith(nu);
  const l = nu.querySelector('.tray-list'); if (l) l.scrollTop = top;
}

/* ----- место над основным окном (20.7.6.1, вариант Б3): без плашки, по центру основного окна —
   ‹ книга ▾ глава ▾ · перевод ▾ ›. При наведении на стрелку рядом с ней бледно — куда листаем; при листании стрелка мигает ----- */
let plqHover = 0, plqFlash = { dir:0, at:0 };
function plqHint(dir){
  const n = BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir);
  return n ? { text:bookName(BV.t, n.b) + ' ' + n.c, cross:n.b !== BV.b } : null;
}
function plqFlashNow(dir){
  plqFlash = { dir, at:Date.now() };
  const btn = document.querySelector('.plq-step.' + (dir < 0 ? 'prev' : 'next')), ch = document.querySelector('.plq-ch');
  [btn, ch].forEach(el => { if (el){ el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } });
}
function plaque(){
  if (narrow()) return null;
  const pk = BV.pop && BV.pop.kind, fresh = Date.now() - plqFlash.at < 450;
  const arrow = dir => {
    const n = BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir), label = dir < 0 ? 'Предыдущая глава' : 'Следующая глава';
    return h('button', { type:'button', class:'nav-btn plq-step ' + (dir < 0 ? 'prev' : 'next') + (fresh && plqFlash.dir === dir ? ' flash' : ''), 'aria-label':label, disabled:!n,
      title:n ? label + ': ' + (n.b === BV.b ? chapTitle(BV.t, n.b, n.c) : bookName(BV.t, n.b) + ' ' + n.c) + (dir < 0 ? ' (←)' : ' (→)') : label,
      onclick:() => { plqFlashNow(dir); step(dir); },
      onmouseenter:() => { plqHover = dir; const p = document.querySelector('.plq'); if (p) p.dataset.hv = String(dir); },
      onmouseleave:() => { plqHover = 0; const p = document.querySelector('.plq'); if (p) delete p.dataset.hv; } }, dir < 0 ? '‹' : '›');
  };
  const hint = dir => { const x = plqHint(dir); return h('span', { class:'plq-hint ' + (dir < 0 ? 'prev' : 'next') + (x && x.cross ? ' cross' : ''), 'aria-hidden':'true', text:x ? x.text : '' }); };
  const box = h('div', { class:'plq', role:'toolbar', 'aria-label':'Место в основном окне' }, h('div', { class:'plq-in' },
    hint(-1),
    arrow(-1),
    h('button', { type:'button', class:'plq-pick plq-book' + (pk === 'books' ? ' open' : ''), 'aria-haspopup':'dialog', 'aria-label':'Книга: ' + bookName(BV.t, BV.b), onclick:() => openPop('books') },
      h('span', { class:'plq-name', text:bookName(BV.t, BV.b) }), h('span', { class:'caret', text:'▾' })),
    h('button', { type:'button', class:'plq-pick plq-ch' + (pk === 'chapters' ? ' open' : '') + (fresh ? ' flash' : ''), 'aria-haspopup':'dialog', 'aria-label':chapTitle(BV.t, BV.b, BV.c), onclick:() => openPop('chapters') },
      String(BV.c), h('span', { class:'caret', text:'▾' })),
    h('span', { class:'plq-sep', 'aria-hidden':'true' }),
    h('button', { type:'button', class:'plq-pick plq-tr', 'aria-haspopup':'dialog', title:'Перевод', 'aria-label':'Перевод: ' + trLabel(BV.t), onclick:() => openSheet('tr') },
      h('span', { class:'plq-name', text:trLabel(BV.t) }), h('span', { class:'caret', text:'▾' })),
    arrow(1),
    hint(1)));
  if (plqHover) box.dataset.hv = String(plqHover);
  return box;
}
/* Плашка — от левого до правого края основного окна; наименьшая ширина основного — ширина содержимого плашки */
function placePlaque(){
  const p = document.querySelector('.plq'), m = document.querySelector('.win.main'), bar = document.querySelector('.bt'), bw = document.querySelector('.bw');
  if (!p || !m || !bar) return;
  const r = m.getBoundingClientRect(), rb = bar.getBoundingClientRect();
  /* справа в шапке — «Вид», «＋ Окно» и аккаунт: плашка до них не доходит */
  const first = bar.querySelector('.bt-view') || bar.querySelector('.bt-user'), stop = first ? first.getBoundingClientRect().left - 10 : r.right;
  p.style.left = (r.left - rb.left) + 'px'; p.style.width = Math.max(0, Math.min(r.right, stop) - r.left) + 'px';
  const inner = p.querySelector('.plq-in');
  if (inner && bw){   /* ширина без подсказок «куда листаем»: они сбоку и в наименьшую ширину не входят */
    const kids = Array.from(inner.children).filter(x => !x.classList.contains('plq-hint'));
    const w = kids.length ? kids.reduce((s, x) => s + x.scrollWidth, 0) + 2 * (kids.length - 1) + 12 : 0;
    bw.style.setProperty('--mainmin', Math.ceil(w + 16) + 'px');
  }
}
const mainMin = () => { const bw = document.querySelector('.bw'); return Math.max(MIN_W, bw ? parseFloat(bw.style.getPropertyValue('--mainmin')) || 0 : 0); };
const plaqueRO = new ResizeObserver(() => placePlaque());
let plaqueOn = null;
function watchMain(){
  const m = document.querySelector('.win.main');
  if (m === plaqueOn) return;
  if (plaqueOn) plaqueRO.unobserve(plaqueOn);
  plaqueOn = m;
  if (m) plaqueRO.observe(m);
  placePlaque();
}

/* ----- копировать из боковых окон ----- */
/* Текст места в его переводе (книга уже загружена): стихи, ниже место и перевод */
function placeText(p){
  const book = bookNow(p.t, p.b), rows = (book && book[p.c]) || [], many = p.v.length > 1;
  return p.v.map(n => (many ? n + ' ' : '') + ((rows.find(x => x[0] === n) || [0, ''])[1])).join('\n') + '\n' + placeRef(p.t, p.b, p.c, p.v) + ' (' + trLabel(p.t) + ')';
}
const copyPlace = p => { if (p && bookNow(p.t, p.b)) copyText(placeText(p), shortRef(p.t, p.b, p.c, p.v) + ' (' + trAbbr(p.t) + ')'); };
/* «Переводы → Стих»: место во всех переводах списка */
function copyTrList(place){
  const list = cmpShown().map(id => ({ id, e:entryFor(id, place) })).filter(x => x.e.state === 'ok' && x.e.parts.length);
  if (!list.length) return;
  const text = placeRef(place.t, place.b, place.c, place.v) + '\n\n' + list.map(({ id, e }) => trLabel(id) + (e.ref ? ' — ' + e.ref : '') + '\n' +
    e.parts.map(p => (e.parts.length > 1 ? p.n + ' ' : '') + p.text).join(' ')).join('\n\n');
  copyText(text, shortRef(place.t, place.b, place.c, place.v) + ', ' + list.length + ' ' + plural(list.length, 'перевод', 'перевода', 'переводов'));
}
/* «Переводы → Глава»: выделенное в основном — в переводе этого окна */
function chapPlace(id){
  if (!BV.v.length) return null;
  if (id === BV.t) return mainPlace();
  const to = idxNow(id);
  if (!BV.idx || !to || !to[BV.b]) return null;
  const refs = mapVerses(BV.idx, to, BV.b, BV.c, BV.v).refs;
  return refs.length ? { t:id, b:BV.b, c:refs[0][0], v:refs.filter(r => r[0] === refs[0][0]).map(r => r[1]) } : null;
}
/* «Анализ»: текст оригинала выделенных стихов */
function copyOrig(place){
  const op = origPlace(place);
  if (op.state !== 'ok' || !op.keys.length) return;
  const line = k => (op.book.v[k] || []).map(w => w[0] + (w[4] || '')).join(' ').replace(/־ /g, '־');
  const many = op.keys.length > 1;
  const src = op.lang === 'g' ? 'греческий текст, Nestle 1904' : 'еврейский текст, Ленинградский кодекс';
  copyText(op.keys.map(k => (many ? k + ' ' : '') + line(k)).join('\n') + '\n' + placeRef(place.t, place.b, place.c, place.v) + ' (' + src + ')',
    shortRef(place.t, place.b, place.c, place.v) + ' (' + (op.lang === 'g' ? 'греческий' : 'еврейский') + ')');
}
