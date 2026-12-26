'use strict';

/* ========= Вкладка «Текст» (этап 11.6) =========
   Основная работа с проповедью: лист из «Конспектов» (outlines/ol-editor.js) поверх блоков этой презентации, слева — свои презентации
   (outlines/ol-panels.js), справа — слайды: превью или список. Документ один со «Слайдами»; как строки становятся блоками — textrows.js,
   устройство — docs/arch/text.md.
   Превью стоят плотной стопкой и едут вместе с листом: у линии чтения слайд — напротив своей строки (txLay, txPlace); текст под слайды
   не раздвигается. Слайд рисуется, когда он рядом с экраном и поменялся (отпечаток thumbFp).
   Правят по тем же правилам, что «Слайды»: замок и автосохранение — lock.js, отмена — history.js. */
const TX = { id:'', mine:false, scr:null, rail:null, stk:null, list:null, leave:null, car:null, mark:'', cards:new Map(), kn:[[0, 0]], bias:0, ro:null, raf:0, t:0, late:0 };
const txOn = () => screen === 'sermon' && view === 'text' && OL_EDITOR.on();
const txMode = () => LS.get('swp-text-slides') === 'list' ? 'list' : 'view';   // справа: список или превью — помнится в браузере
const txCar = () => txOn() ? txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows) : null;

/* Страница под «Текст»: во всю высоту окна, цвет — по теме («Конспекты» → «Тема», тот же выбор) */
function txPage(on){
  const d = document.documentElement;
  d.classList.toggle('ed', on);
  document.body.classList.toggle('light', on && d.dataset.theme !== 'dark');
  if (on) OL_PANELS.fit();
}
document.addEventListener('themechange', () => { if (document.documentElement.classList.contains('ed')) document.body.classList.toggle('light', document.documentElement.dataset.theme !== 'dark'); });

/* ----- Экран ----- */
function renderTextView(){
  OL_PANELS.use(TX_DESK);
  TX.list = h('div', { class:'lst tx-l' });
  mainEl.append(OL_PANELS.cols(txScreen()));
  txOpen();
}
/* Экран уже стоит: обновить на месте. Другая презентация, правка началась или закончилась — новый лист, панели те же */
function txSync(){
  if (!TX.scr || !TX.scr.isConnected || !mainEl.contains(TX.scr)) return false;
  if (OL_EDITOR.on() && TX.id === state.id && TX.mine === !readOnly()){
    const rows = txDerive(OL_EDITOR.doc().rows), c = TX.car; TX.car = null;
    TX_ROWS.rows = rows;
    const at = txCarAt(c, rows);
    OL_EDITOR.update(txDoc(rows), at || undefined);
    OL_PANELS.paint(); txLater();
    if (c && (!at || at.id !== 't')) txMark(selId);
    return true;
  }
  const same = TX.id === state.id; if (same) txLeave();   // тот же документ: место, курсор и пустые строки остаются
  const old = TX.scr, keep = same ? TX_ROWS.rows : null;
  old.replaceWith(txScreen());
  txOpen(keep);
  return true;
}
const txDoc = rows => ({ title:state.meta.title || '', date:state.meta.date || '', firstName:state.meta.firstName || '', lastName:state.meta.lastName || '', rows });
function txScreen(){
  const seg = (k, label, svg) => h('button', { type:'button', 'data-v':k, 'aria-label':label, 'aria-pressed':String(txMode() === k), html:'<svg viewBox="0 0 24 24" aria-hidden="true">' + svg + '</svg>', onclick:() => txSetMode(k) });
  TX.stk = h('div', { class:'stk' }); TX.cards = new Map(); TX.mark = '';
  TX.rail = h('div', { class:'rail ' + txMode(), role:'navigation', 'aria-label':'Слайды' }, TX.stk,
    h('div', { class:'rh' }, h('span', { text:'Слайды' }), seg('view', 'Превью', '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/>'), seg('list', 'Список', '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>')), TX.list);
  TX.host = h('div', { class:'paper' });
  TX.pg = h('div', { class:'pg' }, TX.host, TX.rail);
  TX.scr = h('div', { class:'scr' }, TX.pg);
  TX.rail.addEventListener('click', e => { const x = e.target.closest('[data-k]'); if (!x) return; if (e.target.closest('.edit')){ e.stopPropagation(); txEdit(x.dataset.k); } else if (e.detail === 2){ e.stopPropagation(); clearTimeout(TX.goT); txEdit(x.dataset.k); } else if (x.classList.contains('rs')) txPick(x.dataset.k); }, true);
  let y0 = 0;   // сдвиг к выбранному слайду (bias) сходит на нет за 400 px прокрутки; прокрутка сама остановилась после выбора — слайд снова на виду
  TX.scr.addEventListener('scroll', () => {
    const y = TX.scr.scrollTop, d = Math.abs(y - y0); y0 = y; TX.bias = Math.abs(TX.bias) < 2 ? 0 : TX.bias * Math.max(0, 1 - d / 400);
    txPlace(); txSoon();
    if (TX.want){ clearTimeout(TX.still); TX.still = setTimeout(() => { TX.want = false; txShow(); }, 90); }
  }, { passive:true });
  ['wheel', 'touchmove'].forEach(k => TX.scr.addEventListener(k, () => { TX.want = false; }, { passive:true }));
  TX.scr.addEventListener('click', txRead);
  return TX.scr;
}
function txOpen(old){
  const mine = !readOnly(), L = TX.leave, back = L && L.id === state.id ? L : null;
  TX.leave = null; TX.id = state.id; TX.mine = mine; TX.bias = 0; TX_ROWS.fresh.clear();
  const rows = TX_ROWS.rows = txDerive(old);
  OL_EDITOR.open(TX.host, txDoc(rows), Object.assign({ id:state.id, mine }, TX_CTX));
  if (TX.ro) TX.ro.disconnect();
  if (window.ResizeObserver){ TX.ro = new ResizeObserver(() => txLater()); TX.ro.observe(TX.scr); TX.ro.observe(TX.host.querySelector('.rows')); }
  OL_PANELS.fit(); OL_PANELS.fresh(); txLay();
  if (!unitById(selId)) selId = (units()[0] || {}).id || null;
  const car = TX.car || (back && back.sel === selId && back.car && (back.car.u === selId || back.car.u === 't') ? back.car : null); TX.car = null;   // курсор был в другом слайде — остаётся выбранный
  if (back && back.sel === selId) TX.scr.scrollTop = back.top; else if (back || (selId && units()[0] && selId !== units()[0].id)) txGo(selId, true);
  const at = mine && matchMedia('(pointer:fine)').matches && !settingsOverlay.classList.contains('open') && txCarAt(car, rows);
  if (at) OL_EDITOR.focus(at.id, at.f ? at : at.off, true);
  txMark(selId, true); txPlace(); txPaint();
}
/* Уходим с листа: дописать незаконченное и запомнить место */
function txLeave(){
  if (!OL_EDITOR.on()) return;
  TX.leave = { id:TX.id, sel:selId, top:TX.scr.scrollTop, car:txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows) };
  if (TX.ro) TX.ro.disconnect();
  OL_EDITOR.close();
  TX.host.inert = true;   // до следующего экрана лист только виден: набранное после этого никуда бы не попало
}

/* ----- Лист: данные и правка ----- */
function txChange(o){
  if (!state || state.id !== TX.id || !TX.mine || readOnly()) return;
  const m = state.meta; let dirty = false, rows;
  if (o.title !== (m.title || '')){ m.title = o.title; dirty = true; }
  if (o.date !== (m.date || '')){ m.date = o.date; dirty = true; }
  if (dirty){ const n = $('.hd-name'); if (n){ n.textContent = m.title || 'Без названия'; n.classList.toggle('empty', !m.title); } document.title = (m.title || 'Проповедь') + ' · Crosspect'; if (metaNew !== state.id) refreshSplash(); }
  if (o.rows !== TX_ROWS.rows){
    const r = txApply(o.rows); dirty = dirty || r.dirty;
    if (r.dirty) change();
    if (r.re){ const a = txDerive(o.rows); if (a.length !== o.rows.length || a.some((x, i) => x !== o.rows[i])) rows = a; TX_ROWS.rows = a; }
    if (!r.dirty && dirty) change();
  } else if (dirty) change();
  if (!dirty){ hist.step = undefined; hist.car = null; }
  OL_PANELS.touch(); txLater();
  return rows;
}
const TX_CTX = {
  rich:true, wide:() => OL_PANELS.wide(), onChange:txChange, who:() => openMeta(),
  onCur:id => { TX_ROWS.fresh.forEach(x => { if (x !== id) TX_ROWS.fresh.delete(x); }); const r = id && OL_EDITOR.doc() && OL_EDITOR.doc().rows.find(x => x.id === id); if (r && r.type === 'scripture' && !blockById(id)) TX_ROWS.fresh.add(id); if (id) txCaret(id); },
  step:key => histStep(key, txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)), undo:() => undo(), redo:() => redo(),
  keep:id => !!blockById(id) && !TX_ROWS.fresh.has(id),
  pack:txPack, unpack:txUnpack,
  uncut(r){ histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)); txUncut(r); change(); txSync(); },
  async file(id, f){
    const b = blockById(id); if (!b) return;
    const pics = picLayers(b).filter(l => l.kind === 'pic');
    await picUpload(b, [f], pics.length === 1 ? pics[0].id : undefined);
    const c = blockById(id); if (!c || readOnly()) return;
    if (!cleanName(c.name) && picCount(c)){ c.name = cleanName(String(f.name || '').replace(/\.[a-z0-9]{2,5}$/i, '')).slice(0, slidesCfg().names.maxLength) || TYPES.image.label; histQuiet(); change(); }
    if (txOn()) txSync();
  },
  bible:{
    lastTr:() => OL_TR[curLang()] ? curLang() : 'ru', setTr:() => {},   // последний перевод — в самой презентации: его ставит и выбор места в «Слайдах»
    load:r => bibleData(r.lang) ? Promise.resolve() : bookText(r.lang, r.book),
    fill:() => { state.blocks.forEach(b => { const it = txScr(b); if (it && it.sel.length && !it.verses.some(v => plain(v.text).trim())) syncVerses(it); }); passageTidyAll(); histQuiet(); if (editing() || !cloudSermon()) change(); txSync(); }
  }
};
/* Стихи пришли из перевода (bible.js) — показать, когда дойдут все */
function txLate(){ clearTimeout(TX.late); TX.late = setTimeout(() => { if (txOn()){ histQuiet(); txSync(); } }); }

/* ----- Выбранный слайд: один на «Текст» и «Слайды» (selId) ----- */
const txSlideOf = id => { const a = OL_EDITOR.doc() ? OL_EDITOR.doc().rows : []; let i = a.findIndex(r => r.id === id); while (i > 0 && (txIsText(a[i]) || a[i].type === 'note')) i--; return i >= 0 && !txIsText(a[i]) && a[i].type !== 'note' ? a[i].id : ''; };
function txCaret(id){
  const r = OL_EDITOR.doc().rows.find(x => x.id === id), s = txSlideOf(id);
  const next = r && r.type === 'note' ? id : s; if (next && next !== selId && unitById(next)){ selId = next; histSel(next); }
  txMark(s);
}
function txMark(id, quiet){
  id = id ? txSlideOf(id) : '';
  if (OL_PANELS.level() > 1 && TX.list) [...TX.list.children].forEach(b => { const on = b.dataset.k === id; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  OL_EDITOR.select(id);
  if (TX.mark === id) return;
  const a = TX.cards.get(TX.mark), b = TX.cards.get(id); TX.mark = id;
  if (a) a.classList.remove('on'); if (b) b.classList.add('on');
  if (!quiet){ TX.want = true; txShow(); }
}
/* Слайд выбрали справа: лист — к его строке. Курсор ставим туда же, если лист правят */
function txGo(id, still){
  if (!unitById(id) || !OL_EDITOR.node(id)) return;
  selId = id; histSel(id);
  if (still){ const n = OL_EDITOR.node(id); TX.scr.scrollTop += n.getBoundingClientRect().top - TX.scr.getBoundingClientRect().top - 90; }
  else {
    if (TX.mine && matchMedia('(pointer:fine)').matches) OL_EDITOR.focus(id, 0, true);
    OL_PANELS.go(id);
  }
  txMark(id);
}
/* Нажали слайд: выбран сразу, а лист едет чуть позже — вдруг это двойной щелчок: тогда слайд под мышью уехать не должен */
function txPick(id){
  if (!unitById(id)) return;
  selId = id; histSel(id); txMark(id, true);
  clearTimeout(TX.goT); TX.goT = setTimeout(() => { if (txOn()) txGo(id); }, 220);
}
/* «Редактировать» на слайде и двойной щелчок: «Слайды» на этом слайде. В просмотре — и начать правку, если можно */
function txEdit(id){
  if (!unitById(id)) return;
  selId = id; histSel(id);
  setView('slides');
  if (readOnly() && canEditCloud() && !authorWaits() && !otherLock()) startEdit();
}
/* Просмотр: щелчок в текст выбирает его слайд и подсвечивает «Редактировать» */
function txRead(e){
  if (TX.mine || !e.target.closest('.paper') || !getSelection().isCollapsed || e.target.closest('a')) return;
  const n = e.target.closest('.ln'); if (n){ const s = txSlideOf(n.dataset.id); if (s){ selId = s; txMark(s); } }
  roHint();
}

/* ----- Слайды справа ----- */
const txSlides = () => units().filter(u => TYPES[u.type].slide);
function txSetMode(k){
  LS.set('swp-text-slides', k);
  TX.rail.classList.toggle('list', k === 'list'); TX.rail.classList.toggle('view', k !== 'list');
  TX.rail.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === k)));
  txLay(); txPaint(); if (k !== 'list') txShow();
}
const txLater = () => { if (!TX.raf) TX.raf = requestAnimationFrame(() => { TX.raf = 0; if (txOn()){ txLay(); txSoon(); } }); };
const txSoon = () => { if (!TX.t) TX.t = setTimeout(() => { TX.t = 0; if (txOn()) txPaint(); }, 90); };
/* Где какой слайд стоит в стопке: не ближе высоты превью, а если текст длиннее — напротив своей строки. kn — «строка листа → место в стопке» */
function txLay(){
  TX.pg.style.minHeight = '';
  const on = txMode() === 'view' && OL_PANELS.level() > 1; if (!on){ TX.stk.replaceChildren(); TX.cards.clear(); return; }
  const us = txSlides(), nums = slideNums(), p = TX.pg.getBoundingClientRect().top, hh = TX.rail.clientWidth * 9 / 16 + 16, seen = new Set();
  const tops = us.map(u => { const n = OL_EDITOR.node(u.id), b = n && (n.querySelector('.box') || n); return b ? b.getBoundingClientRect().top - p : null; });
  let pt = 0, pr = 0, ref = TX.stk.firstChild; const kn = [[0, 0]];
  us.forEach((u, i) => {
    if (tops[i] == null) return;
    let c = TX.cards.get(u.id); if (!c){ c = txCard(u.id); TX.cards.set(u.id, c); }
    seen.add(u.id); if (c === ref) ref = ref.nextSibling; else TX.stk.insertBefore(c, ref);
    const y = kn.length > 1 ? pr + Math.max(hh, tops[i] - pt) : tops[i], n = String(nums[u.id]);
    c.classList.toggle('todo', !!todoOn(u));   // «доработать» — номер цветом, как в ленте «Слайдов»
    if (c._y !== y){ c._y = y; c.style.top = y + 'px'; }
    if (c.firstChild.textContent !== n){ c.firstChild.textContent = n; c.children[1].setAttribute('aria-label', 'Слайд ' + n); }
    kn.push([tops[i], y]); pt = tops[i]; pr = y;
  });
  TX.cards.forEach((c, id) => { if (!seen.has(id)){ c.remove(); TX.cards.delete(id); } });
  if (TX.mark && TX.cards.has(TX.mark)) TX.cards.get(TX.mark).classList.add('on');
  const H = TX.scr.clientHeight, end = pr + hh + 24; let h2 = TX.pg.scrollHeight;
  if (end > H && h2 < H + (end - H) * 0.35){ h2 = H + (end - H) * 0.35; TX.pg.style.minHeight = h2 + 'px'; }   // короткий лист, а слайдов много: до последнего надо дойти прокруткой
  kn.push([Math.max(h2, pt + 1), Math.max(end, pr + h2 - pt)]);
  TX.kn = kn; txPlace();
}
const txRailAt = y => { const a = TX.kn; let i = 1; while (i < a.length - 1 && a[i][0] < y) i++; const p = a[i - 1], q = a[i] || p; return q[0] === p[0] ? q[1] : p[1] + (y - p[0]) * (q[1] - p[1]) / (q[0] - p[0]); };
/* Линия чтения: вверху листа — верх окна, внизу — низ */
function txPlace(){
  const s = TX.scr, m = Math.max(1, s.scrollHeight - s.clientHeight), y = s.scrollTop + s.scrollTop / m * s.clientHeight;
  TX.dy = y - txRailAt(y) + TX.bias; TX.stk.style.transform = 'translateY(' + TX.dy.toFixed(1) + 'px)';
}
/* Выбранный слайд — всегда на виду */
function txShow(){
  const c = TX.cards.get(TX.mark); if (!c || !c.isConnected || txMode() !== 'view') return;
  const w = TX.scr.getBoundingClientRect(), q = c.getBoundingClientRect(), d = q.top < w.top + 58 ? w.top + 58 - q.top : q.bottom > w.bottom - 16 ? w.bottom - 16 - q.bottom : 0;
  if (!d) return;
  TX.bias += d; TX.stk.classList.add('mv'); txPlace(); txSoon();
  clearTimeout(TX.mv); TX.mv = setTimeout(() => TX.stk.classList.remove('mv'), 260);
}
const txCard = id => h('div', { class:'rs', 'data-k':id }, h('span', { class:'n' }), h('button', { type:'button', class:'rs-b' }), h('button', { type:'button', class:'edit', text:'Редактировать' }));
/* Нарисовать слайды рядом с экраном: новые и те, у которых поменялось содержимое */
function txPaint(){
  if (txMode() !== 'view' || !TX.cards.size) return;
  const a = TX.scr.scrollTop - 700 - TX.dy, z = a + TX.scr.clientHeight + 1400;
  txSlides().forEach(u => {
    const c = TX.cards.get(u.id); if (!c || c._y > z || c._y + 400 < a) return;
    const fp = thumbFp(u) + '|' + SLIDES_AT; if (c._fp === fp) return;
    const had = c._fp !== undefined; c._fp = fp;
    const box = c.children[1], cur = box.firstElementChild;
    if (!slideDrawn(u)){ box.replaceChildren(thumbBody(u, 0)); return; }
    if (!cur || !cur.classList.contains('sl') || !had) box.replaceChildren(slideEl(u));
    clearTimeout(previewTimers[u.id]); runPreview(u);
  });
}
let SLIDES_AT = 0;   // настройки слайдов поменялись (refreshSlides): все превью — заново
function txRestyle(){ SLIDES_AT++; if (txOn()) txSoon(); }

/* ----- Стол: свои презентации и список слайдов (outlines/ol-panels.js) ----- */
const TX_DESK = {
  words:['Мои презентации', 'Скрыть презентации', 'Показать презентации', 'Новая презентация'],
  add:() => newMenu($('.mine .add') || topbar),
  rows:() => OL_EDITOR.on() ? OL_EDITOR.doc().rows.filter(r => !txPending(r)) : null,
  sig:() => [state.id, state.meta.title, state.meta.date, state.cloudStatus].join('\n'),
  list(){
    const me = myEmail(), a = cloudItems().filter(d => d.cloudOwner === me && d.id !== state.id);
    if (!state.cloudOwner || state.cloudOwner === me) a.push(state);   // открытая — с нынешним названием, даже если в облако оно ещё не ушло
    return a.sort(homeOrder).map(d => { const s = sermonStatus(d); return { k:d.id, href:sermonHash(d.id), title:d.meta.title || 'Без названия', day:rowDate(d.meta.date), st:s.key, stText:s.label, on:d.id === state.id }; });
  },
  num:r => slideNums()[r.id],
  item(n, x){ if (!n.querySelector('.edit')) n.append(h('span', { class:'edit' }, h('b', { text:'Редактировать' }))); n.classList.toggle('on', x.k === TX.mark); const u = unitById(x.k); n.classList.toggle('todo', !!u && !!todoOn(u)); },
  mark:id => { if (id !== TX.mark) txMark(id); },
  go:txPick, spy:false,
  get slides(){ return TX.list; }
};

/* Тема в меню «⋯» */
function themeItems(){
  const g = h('div', { class:'theme-g', role:'group', 'aria-label':'Тема' }, Object.keys(THEME.NAMES).map(k =>
    h('button', { type:'button', role:'menuitemradio', 'data-theme-k':k, 'aria-checked':String(THEME.pick === k), onclick:e => { e.stopPropagation(); THEME.set(k); g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeK === k))); } }, THEME.NAMES[k])));
  return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Тема' }), g);
}
