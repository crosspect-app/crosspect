'use strict';

/* ========= Вкладка «Текст» (этап 11.6) =========
   Основная работа с проповедью: лист (ol-editor.js) поверх блоков этого конспекта, слева — свои конспекты
   (ol-panels.js), справа — «Слайды»: оглавление, под строкой раскрывается сам слайд. Документ один со «Слайдами»; как строки становятся блоками — textrows.js,
   устройство — docs/arch/text.md.
   Лист и оглавление прокручиваются отдельно. Слайд рисуется, когда он раскрыт, виден и поменялся (отпечаток thumbFp).
   Правят по тем же правилам, что «Слайды»: замок и автосохранение — lock.js, отмена — history.js. */
const TX = { id:'', mine:false, scr:null, toc:null, tl:null, all:null, items:new Map(), open:new Set(), eye:null, leave:null, car:null, mark:'', t:0, late:0 };
const txOn = () => screen === 'sermon' && view === 'text' && OL_EDITOR.on();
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
  const scr = txScreen(); txTocMake();
  mainEl.append(OL_PANELS.cols(scr));
  txOpen();
}
/* Экран уже стоит: обновить на месте. Другой конспект, правка началась или закончилась — новый лист, панели те же */
function txSync(){
  if (!TX.scr || !TX.scr.isConnected || !mainEl.contains(TX.scr)) return false;
  if (OL_EDITOR.on() && TX.id === state.id && TX.mine === !readOnly()){
    const c = TX.car, auto = r => c && r.id === TX_ROWS.auto && !r.text && state.blocks.length > 1, rows = txDerive(OL_EDITOR.doc().rows.filter(r => !auto(r))); TX.car = null;   // отмена вернула слайды — своя пустая строка больше не нужна
    TX_ROWS.rows = rows;
    let at = txCarAt(c, rows);
    if (at && at.miss && TX.mine && rows.some(r => r.id === at.id)){ const t = olRow('text'); rows.splice(rows.findIndex(r => r.id === at.id) + 1, 0, t); at = { id:t.id, off:0 }; }   // курсор стоял в пустой строке — вернуть и её: на телефоне клавиатура не закроется
    OL_EDITOR.update(txDoc(rows), at || undefined);
    OL_PANELS.paint();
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
  TX.host = h('div', { class:'paper' });
  TX.scr = h('div', { class:'scr' }, h('div', { class:'pg' }, TX.host));
  TX.scr.addEventListener('click', txRead);
  return TX.scr;
}
function txOpen(old){
  const mine = !readOnly(), L = TX.leave, back = L && L.id === state.id ? L : null;
  TX.leave = null; TX.id = state.id; TX.mine = mine; TX.open = txOpened(); TX_ROWS.fresh.clear();
  const rows = TX_ROWS.rows = txDerive(old);
  OL_EDITOR.open(TX.host, txDoc(rows), Object.assign({ id:state.id, mine }, TX_CTX));
  OL_PANELS.fit(); OL_PANELS.fresh();
  if (!unitById(selId)) selId = (units()[0] || {}).id || null;
  const car = TX.car || (back && back.sel === selId && back.car && (back.car.u === selId || back.car.u === 't') ? back.car : null); TX.car = null;   // курсор был в другом слайде — остаётся выбранный
  if (back && back.sel === selId) TX.scr.scrollTop = back.top; else if (back || (selId && units()[0] && selId !== units()[0].id)) txGo(selId, true);
  const at = mine && matchMedia('(pointer:fine)').matches && !settingsOverlay.classList.contains('open') && txCarAt(car, rows);
  if (at) OL_EDITOR.focus(at.id, at.f || at.y !== undefined ? at : at.off, true);
  txMark(selId, true); txSeen();
}
/* Уходим с листа: дописать незаконченное и запомнить место */
function txLeave(){
  if (!OL_EDITOR.on()) return;
  TX.leave = { id:TX.id, sel:selId, top:TX.scr.scrollTop, car:txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows) };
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
  OL_PANELS.touch();
  return rows;
}
const TX_CTX = {
  rich:true, wide:() => OL_PANELS.wide(), onChange:txChange, who:() => openMeta(),
  onCur:id => { TX_ROWS.fresh.forEach(x => { if (x !== id) TX_ROWS.fresh.delete(x); }); const r = id && OL_EDITOR.doc() && OL_EDITOR.doc().rows.find(x => x.id === id); if (r && r.type === 'scripture' && !blockById(id)) TX_ROWS.fresh.add(id); if (id) txCaret(id); },
  step:key => histStep(key, txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)), undo:() => undo(), redo:() => redo(),
  keep:id => !!blockById(id) && !TX_ROWS.fresh.has(id),
  pack:txPack, unpack:txUnpack,
  line:(r, i, a, k, off) => txParts(r, b => txLine(b, i, a, k, off)), unline:(r, k) => txParts(r, b => txUnline(b, k)),
  cut:(r, i, on) => txScrEdit(r, b => txCut(b, i, on)), reset:r => txScrEdit(r, txReset), fixed:r => txFixed(blockById(srcId(r.id))),
  plain:r => { const b = blockById(r.id); return !b ? '' : b.type === 'scripture' ? slideText(b) : plain(b.text); },
  async file(id, f){
    const b = blockById(id); if (!b) return;
    const pics = picLayers(b).filter(l => l.kind === 'pic');
    await picUpload(b, [f], pics.length === 1 ? pics[0].id : undefined);
    const c = blockById(id); if (!c || readOnly()) return;
    if (!cleanName(c.name) && picCount(c)){ c.name = cleanName(String(f.name || '').replace(/\.[a-z0-9]{2,5}$/i, '')).slice(0, slidesCfg().names.maxLength) || TYPES.image.label; histQuiet(); change(); }
    if (txOn()) txSync();
  },
  bible:{
    lastTr:() => OL_TR[curLang()] ? curLang() : 'ru', setTr:() => {},   // последний перевод — в самом конспекте: его ставит и выбор места в «Слайдах»
    load:r => bibleData(r.lang) ? Promise.resolve() : bookText(r.lang, r.book),
    fill:() => { state.blocks.forEach(b => { const it = txScr(b); if (it && it.sel.length && !it.verses.some(v => plain(v.text).trim())) syncVerses(it); }); passageTidyAll(); histQuiet(); if (editing() || !cloudSermon()) change(); txSync(); }
  }
};
/* Линия в тезисе: части блока меняются, курсор — в ту же часть. Один шаг отмены */
function txParts(r, f){
  const b = blockById(r.id); if (!b || b.type !== 'thesis' || readOnly()) return;
  histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows));
  const at = f(b); if (!at){ hist.step = undefined; return; }
  change(); TX.car = Object.assign({ u:b.id, k:-1, off:at.off }, txThesis(b) ? {} : { y:at.part }); txSync();
}
/* Деление и «Сбросить правки»: правка блока, а не строк */
function txScrEdit(r, f){
  const b = blockById(srcId(r.id)); if (!b) return;
  histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)); f(b); change(); txSync();
  if (srcId(selId) === b.id && !OL_EDITOR.node(selId)){ selId = b.id; histSel(selId); }   // части, которая была выбрана, больше нет
  TX.mark = ''; txMark(selId, true);
}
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
  OL_EDITOR.select(id);
  if (TX.mark !== id){ TX.mark = id; TX.items.forEach(txOnItem); }
  if (!quiet) txSeen();   // и для того же слайда: список могли прокрутить мимо него
}
/* Курсор двинулся внутри того же слайда: если список справа прокрутили мимо него — вернуть. */
const txBack = () => { if (txOn() && TX.mine && TX.mark && TX.host.contains(document.activeElement)) txSeen(); };
document.addEventListener('selectionchange', txBack);
document.addEventListener('focusin', txBack);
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
/* Карандаш и нажатие на превью: «Слайды» на этом слайде. В просмотре — и начать правку, если можно */
const txCanEdit = () => !readOnly() || (canEditCloud() && !authorWaits() && !otherLock());
function txEdit(id){
  if (!unitById(id) || !slidesOn()) return;
  selId = id; histSel(id);
  setView('slides');
  if (readOnly() && txCanEdit()) startEdit();
}
/* Просмотр: щелчок в текст выбирает его слайд и подсвечивает «Редактировать» */
function txRead(e){
  if (TX.mine || !e.target.closest('.paper') || !getSelection().isCollapsed || e.target.closest('a')) return;
  const n = e.target.closest('.ln'); if (n){ const s = txSlideOf(n.dataset.id); if (s){ selId = s; txMark(s); } }
  roHint();
}

/* ----- «Слайды» справа: оглавление ----- */
const txSlides = () => units().filter(u => TYPES[u.type].slide);
/* Что раскрыто — помнится в браузере для каждого конспекта: { id: [id слайдов] }, последние 50 */
const TX_OPEN = 'swp-text-open';
const txOpenAll = () => { try { return JSON.parse(LS.get(TX_OPEN)) || {}; } catch(e){ return {}; } };
const txOpened = () => new Set(txOpenAll()[state.id] || []);
function txKeepOpen(){
  const all = txOpenAll(), have = new Set(txSlides().map(u => u.id)), a = [...TX.open].filter(id => have.has(id));
  delete all[state.id]; if (a.length) all[state.id] = a;
  const k = Object.keys(all); k.slice(0, Math.max(0, k.length - 50)).forEach(x => delete all[x]);
  LS.set(TX_OPEN, JSON.stringify(all));
}
function txTocMake(){
  TX.items = new Map(); TX.mark = '';
  TX.all = h('button', { type:'button', class:'tb', onclick:() => {
    const ids = txSlides().map(u => u.id), all = ids.every(id => TX.open.has(id));
    ids.forEach(id => all ? TX.open.delete(id) : TX.open.add(id)); txKeepOpen(); txToc(); txSeen();
  } });
  TX.tl = h('div', { class:'tl' });
  TX.toc = h('nav', { class:'pan plan toc', 'aria-label':'Слайды' }, h('div', { class:'pnh' }, h('span', { text:'Слайды' }), TX.all), TX.tl);
  if (TX.eye) TX.eye.disconnect();
  TX.eye = new IntersectionObserver(es => { es.forEach(e => { e.target._vis = e.isIntersecting; }); txPaint(); }, { root:TX.toc, rootMargin:'400px 0px' });
  TX.tl.addEventListener('click', e => {
    const b = e.target.closest('button'), it = b && b.closest('.it'); if (!it) return;
    const id = it._u;
    if (b.classList.contains('go')) txGo(id);
    else if (b.classList.contains('pv')){
      TX.open.has(id) ? TX.open.delete(id) : TX.open.add(id); txKeepOpen(); txToc();
      if (TX.open.has(id)) txNear(it);
    } else txEdit(id);
  });
}
const TX_SVG = (p, a) => '<svg viewBox="0 0 24 24" ' + (a ? 'role="img" aria-label="' + a + '"' : 'aria-hidden="true"') + '>' + p + '</svg>';
const TX_PEN = TX_SVG('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>'), TX_DOWN = TX_SVG('<path d="m7 10 5 5 5-5"/>');
const TX_ALL = [TX_SVG('<path d="m7 9 5-5 5 5M7 15l5 5 5-5"/>'), TX_SVG('<path d="m7 4 5 5 5-5M7 20l5-5 5 5"/>')];
/* Строки оглавления по листу: { k, u — слайд, n — номер, name, type, kid — часть отрывка, head — отрывок целиком } */
function txTocList(){
  const nums = slideNums(), rows = new Map(OL_EDITOR.doc().rows.map(r => [r.id, r])), out = [];
  state.blocks.forEach(b => {
    if (!TYPES[b.type].slide) return;
    const us = unitsOf(b), kid = us.length > 1;
    if (kid) out.push({ k:'+' + b.id, u:us[0].id, n:'', name:olRef(rows.get(us[0].id) || {}) || OL_KINDS.scripture, type:b.type, head:true });
    us.forEach((u, i) => {
      const r = rows.get(u.id) || { type:b.type }, s = (r.type === 'quote' && String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 300)) || OL_PANELS.name(r);
      out.push({ k:u.id, u:u.id, n:String(nums[u.id]), name:kid ? s.replace(/^.*?(?=\d+:)/, '') : s, type:b.type, kid, end:i === us.length - 1, todo:!!todoOn(u) });
    });
  });
  return out;
}
/* Строки не пересоздаются, а правятся на месте: фокус, прокрутка и нарисованные слайды остаются */
function txToc(){
  if (!OL_EDITOR.on() || !TX.tl) return;
  const list = txTocList(), can = txCanEdit(), put = (n, a, v) => { if (n.getAttribute(a) !== v) n.setAttribute(a, v); }, say = (n, s) => { if (n.textContent !== s) n.textContent = s; };
  OL_PANELS.same(TX.tl, list, x => {
    const go = h('button', { type:'button', class:'go' }, h('i'), h('span', { class:'ti-c' }), h('span', { class:'lb' }));
    return h('div', { class:'it' }, h('div', { class:'ih' }, go, x.head ? null : [slidesOn() ? h('button', { type:'button', class:'tb pen', html:TX_PEN }) : null, h('button', { type:'button', class:'tb pv', html:TX_DOWN })]));
  }, (n, x) => {
    const [num, ico, lb] = n.firstChild.firstChild.children; n._u = x.u;
    n.classList.toggle('kid', !!x.kid); n.classList.toggle('end', !!x.end); n.classList.toggle('head', !!x.head); n.classList.toggle('todo', !!x.todo);   // «доработать» — номер цветом, как в ленте «Слайдов»
    say(num, x.n); say(lb, x.name);
    const t = x.kid ? '' : x.type; if (n._t !== t){ n._t = t; ico.innerHTML = t ? TX_SVG(OL_EDITOR.ICO[t], OL_KINDS[t]) : ''; }
    if (x.head) return;
    const pv = n.firstChild.lastChild, pen = n.querySelector('.pen'), on = TX.open.has(x.k);
    if (pen) put(pen, 'aria-label', (can ? 'Редактировать' : 'Открыть') + ' слайд ' + x.n); put(pv, 'aria-label', 'Превью слайда ' + x.n); put(pv, 'aria-expanded', String(on));
    let w = n.children[1];
    if (on && !w){ w = slidesOn() ? h('button', { type:'button', class:'pvw' }) : h('div', { class:'pvw', role:'img' });   // проповедник слайд видит, но не открывает
      n.append(w); TX.eye.observe(w); }
    else if (!on && w){ TX.eye.unobserve(w); w.remove(); w = null; }
    if (w) put(w, 'aria-label', (slidesOn() ? 'Открыть слайд ' : 'Слайд ') + x.n);
  });
  TX.items = new Map([...TX.tl.children].filter(n => !n.classList.contains('head')).map(n => [n.dataset.k, n])); TX.items.forEach(txOnItem);
  const all = TX.items.size > 0 && [...TX.items.keys()].every(id => TX.open.has(id));
  if (TX.all._on !== all){ TX.all._on = all; TX.all.innerHTML = TX_ALL[+all]; TX.all.setAttribute('aria-label', all ? 'Свернуть все превью' : 'Развернуть все превью'); }
  txSoon();
}
const txOnItem = (n, id) => { const on = id === TX.mark, go = n.firstChild.firstChild; n.classList.toggle('on', on); if (on) go.setAttribute('aria-current', 'true'); else go.removeAttribute('aria-current'); };
const txNear = n => OL_PANELS.near(TX.toc, n);
/* Выбранный слайд не виден целиком — список плавно встаёт так, чтобы строка была посередине */
function txCenter(n){
  const a = n.getBoundingClientRect(), b = TX.toc.getBoundingClientRect(); if (a.top >= b.top + 4 && a.bottom <= b.bottom - 4) return;
  const top = Math.max(0, Math.min(TX.toc.scrollHeight - TX.toc.clientHeight, TX.toc.scrollTop + a.top - b.top - (b.height - a.height) / 2));
  if (TX.to === top) return;   // уже едем туда
  TX.to = top; clearTimeout(TX.toT); TX.toT = setTimeout(() => { TX.to = null; }, 600);
  TX.toc.scrollTo({ top, behavior:matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
/* Выбранная строка всегда на виду */
const txSeen = () => { const n = TX.items.get(TX.mark); if (n && n.offsetParent) txCenter(n.firstChild); };
const txSoon = () => { if (!TX.t) TX.t = setTimeout(() => { TX.t = 0; if (txOn()) txPaint(); }, 60); };
/* Нарисовать раскрытые слайды рядом с экраном: новые и те, у которых поменялось содержимое */
function txPaint(){
  const wide = TX.tl.clientWidth;   // окно изменилось — у слайдов другой масштаб
  TX.items.forEach((n, id) => {
    const box = n.children[1]; if (!box || !box._vis) return;
    const u = unitById(id); if (!u) return;
    const fp = thumbFp(u) + '|' + SLIDES_AT + '|' + wide; if (box._fp === fp) return;
    const had = box._fp !== undefined, cur = box.firstElementChild; box._fp = fp;
    if (!slideDrawn(u)){ box.replaceChildren(thumbBody(u, 0)); return; }
    if (!cur || !cur.classList.contains('sl') || !had) box.replaceChildren(slideEl(u));
    clearTimeout(previewTimers[id]); runPreview(u);
  });
}
window.addEventListener('resize', () => { if (txOn()) txSoon(); });
let SLIDES_AT = 0;   // настройки слайдов поменялись (refreshSlides): все превью — заново
function txRestyle(){ SLIDES_AT++; if (txOn()) txSoon(); }

/* ----- Стол: свои конспекты и список слайдов (ol-panels.js) ----- */
const TX_DESK = {
  words:['Мои конспекты', 'Скрыть конспекты', 'Показать конспекты', 'Новый конспект'],
  add:() => newSermon(),
  rows:() => OL_EDITOR.on() ? OL_EDITOR.doc().rows.filter(r => !txPending(r)) : null,
  sig:() => [state.id, state.meta.title, state.meta.date, state.cloudStatus].join('\n'),
  list(){
    const me = myEmail(), a = cloudItems().filter(d => d.cloudOwner === me && d.id !== state.id);
    if (!state.cloudOwner || state.cloudOwner === me) a.push(state);   // открытая — с нынешним названием, даже если в облако оно ещё не ушло
    return a.sort(homeOrder).map(d => { const s = sermonStatus(d); return { k:d.id, href:sermonHash(d.id), title:d.meta.title || 'Без названия', day:rowDate(d.meta.date), st:s.key, stText:s.label, on:d.id === state.id }; });
  },
  mark:id => txMark(id),
  draw:() => txToc(),
  get aside(){ return TX.toc; }
};

/* Тема в меню «⋯» */
function themeItems(){
  const g = h('div', { class:'theme-g', role:'group', 'aria-label':'Тема' }, Object.keys(THEME.NAMES).map(k =>
    h('button', { type:'button', role:'menuitemradio', 'data-theme-k':k, 'aria-checked':String(THEME.pick === k), onclick:e => { e.stopPropagation(); THEME.set(k); g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeK === k))); } }, THEME.NAMES[k])));
  return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Тема' }), g);
}
