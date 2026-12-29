'use strict';

/* ========= Экран конспекта: лист и слайды (этапы 11.6 и 11.9) =========
   Три колонки: слева лента слайдов (slides.js), посередине лист (ol-editor.js) поверх блоков конспекта, справа выбранный слайд и под ним его меню.
   Документ один; как строки становятся блоками — textrows.js, устройство — docs/arch/text.md. Колонки прокручиваются отдельно.
   Три колонки не помещаются (окно уже 1000 px, планшет в вертикали) — вкладки «Текст» и «Слайды»; на телефоне — только лист.
   Что сейчас на экране — shapeNow(): 'tri', 'text' или 'slides'; TX.shape — то, что построено.
   Правят по одним правилам: замок и автосохранение — lock.js, отмена — history.js. */
const TX = { id:'', mine:false, scr:null, shape:'', leave:null, car:null, mark:'', soon:0, busy:false, late:0 };
const shapeNow = () => !slidesOn() ? 'text' : OL_PANELS.tri() ? 'tri' : view;
const triOn = () => screen === 'sermon' && TX.shape === 'tri';
const txOn = () => screen === 'sermon' && OL_EDITOR.on();
const txCar = () => txOn() ? txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows) : null;

/* Страница под «Текст»: во всю высоту окна, цвет — по теме («Конспекты» → «Тема», тот же выбор) */
function txPage(on){
  const d = document.documentElement;
  d.classList.toggle('ed', on && shapeNow() !== 'slides');
  document.body.classList.toggle('light', on && d.dataset.theme !== 'dark');
  if (on) OL_PANELS.fit();
}
document.addEventListener('themechange', () => { if (screen === 'sermon' && state) document.body.classList.toggle('light', document.documentElement.dataset.theme !== 'dark'); });
/* Окно стало шире или уже: колонки ↔ вкладки */
window.addEventListener('resize', () => { if (screen === 'sermon' && state && TX.shape && TX.shape !== shapeNow() && mainEl.querySelector('.cols, .sv')) renderAll(); });

/* ----- Экран ----- */
function renderSermon(){
  TX.shape = shapeNow();
  if (TX.shape === 'slides'){ renderSlides(); return; }
  OL_PANELS.use(TX_DESK);
  filmEl = stageEl = sideEl = null; svFor = null;
  if (TX.shape === 'tri') slidesMake();
  mainEl.append(OL_PANELS.cols(txScreen()));
  if (TX.shape === 'tri') applyLayout();   // ширина колонок — до раскладки слайдов
  txOpen();
  if (TX.shape === 'tri') slidesFill();
}
/* Тот же конспект уже на экране — обновить точечно. false — строить заново */
function syncSermon(){
  if (TX.shape !== shapeNow()){ txLeave(); return false; }
  if (TX.shape === 'slides') return syncSlides();
  if (TX.shape === 'tri' && svFor !== state.id){ txLeave(); return false; }
  if (!txSync()) return false;
  if (TX.shape === 'tri') syncSlides();
  return true;
}
/* Слайд поправили справа или в ленте — лист догоняет, когда закончится нынешнее действие */
function txSoon(){
  if (TX.busy || !triOn()) return;
  clearTimeout(TX.soon); TX.soon = setTimeout(() => { if (!triOn() || !txOn() || TX.id !== state.id) return; const u = curBlock(); if (u && sideEl._b === u) sideEl._key = sideKey(u); txSync(); });   // меню правку сделало само — его не пересобираем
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
  TX.leave = null; TX.id = state.id; TX.mine = mine; TX.mark = ''; TX_ROWS.fresh.clear(); TX_ROWS.blank = null;
  const rows = TX_ROWS.rows = txDerive(old);
  OL_EDITOR.open(TX.host, txDoc(rows), Object.assign({ id:state.id, mine }, TX_CTX));
  OL_PANELS.fit(); OL_PANELS.fresh();
  if (!unitById(selId)) selId = (units()[0] || {}).id || null;
  const car = TX.car || (back && back.sel === selId && back.car && (back.car.u === selId || back.car.u === 't') ? back.car : null); TX.car = null;   // курсор был в другом слайде — остаётся выбранный
  if (back && back.sel === selId) TX.scr.scrollTop = back.top; else if (back || (selId && units()[0] && selId !== units()[0].id)) txGo(selId, true);
  const at = mine && matchMedia('(pointer:fine)').matches && !settingsOverlay.classList.contains('open') && txCarAt(car, rows);
  if (at) OL_EDITOR.focus(at.id, at.f || at.y !== undefined ? at : at.off, true);
  txMark(selId);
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
  TX.busy = true;
  try { return txTake(o); } finally { TX.busy = false; }
}
function txTake(o){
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
  rich:true, lang:l => (l && LANGS[l] && LANGS[l].group) || textLang(null), wide:() => OL_PANELS.wide(), onChange:txChange, who:() => openMeta(),
  onCur:id => { TX_ROWS.fresh.forEach(x => { if (x !== id) TX_ROWS.fresh.delete(x); }); const r = id && OL_EDITOR.doc() && OL_EDITOR.doc().rows.find(x => x.id === id); if (r && r.type === 'scripture' && !blockById(id)) TX_ROWS.fresh.add(id); if (id) txCaret(id); },
  step:key => histStep(key, txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)), undo:() => undo(), redo:() => redo(),
  keep:id => !!blockById(id) && !TX_ROWS.fresh.has(id),
  pack:txPack, unpack:txUnpack,
  line:(r, i, a, k, off) => txParts(r, b => txLine(b, i, a, k, off), b => txScrLine(b, i, a, k, off)), unline:(r, k) => txParts(r, b => txUnline(b, k), b => txScrUnline(b, k)),
  /* Слайд Писания из нескольких частей: пустая строка после части k (go — если дальше уже есть свой текст, курсор — в него), место, «Свой перевод» */
  more(id, k, go){
    const b = blockById(id); if (!b || readOnly()) return; const n = b.items[k + 1];
    TX.car = Object.assign({ u:b.id, k:-1 }, go && n && n.kind === 'text' ? { y:txFieldAt(b, k + 1), off:0 } : txBlank(b, k + 1)); txSync();
  },
  tidy(id){ const b = blockById(id); if (!b || b.type !== 'scripture') return; if (txTidyScr(b)){ histStep('tidy|' + id); TX.busy = true; change(); TX.busy = false; if (triOn()) syncSlides(); } txSync(); },
  addPlace:(id, n) => txPart(id, b => { const i = txItemOf(b, n), f = txFields(b)[n]; TX_ROWS.blank = null; b.items.splice(i, f && f.o ? 1 : 0, newScripture(curLang())); return () => OL_EDITOR.bar(id + '#' + i); }),
  dropPlace:(id, k, blank) => txPart(id, b => { b.items.splice(k, 1); k = txOneLine(b, k); if (!b.items.length) b.items.push(newScripture(curLang())); if (blank) return txBlank(b, k); const y = txFieldAt(b, Math.max(0, k - 1)); return { y:Math.max(0, y), off:'end' }; }),
  manual:(id, k, what, j, x, y) => txPart(id, b => txManual(b, k, what, j, x, y)),
  cut:(r, i, on) => txScrEdit(r, b => txCut(b, i, on)), reset:r => txScrEdit(r, txReset), fixed:r => txFixed(blockById(srcId(r.id))),
  plain:r => { const b = blockById(r.id); return !b ? '' : b.type === 'scripture' ? slideText(b) : plain(b.text); },
  clip:() => !triOn(),   // слайда рядом нет — картинку прикрепляют к строке
  /* Подсказки автора: ищем по обоим полям, не нашлось — по тому, в котором печатают (в другом ещё прежний автор) */
  async authors(id, typed){
    if (!photoBank.loaded) await loadPhotoBank();
    const b = blockById(id), cur = b && b.photo && bankEntry(b.photo.id); if (!b || !photoBank.loaded) return [];
    const look = q => q.trim() ? photoSearch(q, b).filter(p => !cur || p.id !== cur.person) : [], both = look(quoteAuthor(b));
    return (both.length ? both : look(typed)).slice(0, 6);
  },
  author(id, p){ const b = blockById(id); if (!b || readOnly()) return; histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)); TX.busy = true; pickAuthor(b, p); TX.busy = false; txSync(); if (triOn()) syncSlides(); },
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
    fill:() => { state.blocks.forEach(b => { if (b.type === 'scripture') b.items.forEach(it => { if (it.kind === 'scripture' && !it.manual && it.sel.length && !(it.verses || []).some(v => plain(v.text).trim())) syncVerses(it); }); }); passageTidyAll(); histQuiet(); if (editing() || !cloudSermon()) change(); txSync(); }
  }
};
/* Линия в тезисе: части блока меняются, курсор — в ту же часть. Один шаг отмены */
/* Части слайда Писания: f возвращает, куда поставить курсор, или что сделать, когда лист обновится */
function txPart(id, f){
  const b = blockById(id); if (!b || b.type !== 'scripture' || readOnly()) return;
  histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows));
  const at = f(b); TX.busy = true; change(); TX.busy = false;
  if (at && typeof at !== 'function') TX.car = Object.assign({ u:b.id, k:-1 }, at);
  txSync(); if (triOn()) syncSlides(); if (typeof at === 'function') at();
}
function txParts(r, f, g){
  if (r.type === 'scripture'){ txPart(r.id, g); return; }
  const b = blockById(r.id); if (!b || b.type !== 'thesis' || readOnly()) return;
  histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows));
  const at = f(b); if (!at){ hist.step = undefined; return; }
  TX.busy = true; change(); TX.busy = false; TX.car = Object.assign({ u:b.id, k:-1, off:at.off }, txThesis(b) ? {} : { y:at.part }); txSync(); if (triOn()) syncSlides();
}
/* Деление и «Сбросить правки»: правка блока, а не строк */
function txScrEdit(r, f){
  const b = blockById(srcId(r.id)); if (!b) return;
  histStep('', txCarOf(OL_EDITOR.car(), OL_EDITOR.doc().rows)); f(b); TX.busy = true; change(); TX.busy = false; txSync();
  if (srcId(selId) === b.id && !OL_EDITOR.node(selId)){ selId = b.id; histSel(selId); }   // части, которая была выбрана, больше нет
  txMark(selId); if (triOn()) syncSlides();
}
/* Стихи пришли из перевода (bible.js) — показать, когда дойдут все */
function txLate(){ clearTimeout(TX.late); TX.late = setTimeout(() => { if (txOn()){ histQuiet(); txSync(); if (triOn()) syncSlides(); } }); }

/* ----- Выбранный слайд: один на «Текст» и «Слайды» (selId) ----- */
const txSlideOf = id => { const a = OL_EDITOR.doc() ? OL_EDITOR.doc().rows : []; let i = a.findIndex(r => r.id === id); while (i > 0 && (txIsText(a[i]) || txIsMark(a[i]))) i--; return i >= 0 && !txIsText(a[i]) && !txIsMark(a[i]) ? a[i].id : ''; };
function txCaret(id){
  const r = OL_EDITOR.doc().rows.find(x => x.id === id), s = txSlideOf(id);
  const next = r && r.type === 'note' ? id : s; if (next && next !== selId && unitById(next)){ selId = next; histSel(next); slidesPick(); }
  txMark(s);
}
function txMark(id){
  id = id ? txSlideOf(id) : ''; TX.mark = id;
  OL_EDITOR.select(id);
}
/* Слайд выбрали в ленте или стрелками: лист — к его строке, если её не видно. Курсор был в листе — переходит туда же */
function txGo(id, still){
  if (!txOn() || !unitById(id) || !OL_EDITOR.node(id)) return;
  selId = id; histSel(id);
  if (still){ const n = OL_EDITOR.node(id); TX.scr.scrollTop += n.getBoundingClientRect().top - TX.scr.getBoundingClientRect().top - 90; }
  else {
    if (TX.mine && TX.host.contains(document.activeElement) && matchMedia('(pointer:fine)').matches) OL_EDITOR.focus(id, 0, true);
    OL_PANELS.go(id);
  }
  txMark(id);
}
/* Просмотр: щелчок в текст выбирает его слайд и подсвечивает «Редактировать» */
function txRead(e){
  if (TX.mine || !e.target.closest('.paper') || !getSelection().isCollapsed || e.target.closest('a')) return;
  const n = e.target.closest('.ln'); if (n){ const s = txSlideOf(n.dataset.id); if (s){ if (s !== selId){ selId = s; slidesPick(); } txMark(s); } }
  roHint();
}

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
  draw:() => { if (triOn()) syncSlides(); },
  sides:() => TX.shape === 'tri' ? { left:filmEl, right:h('div', { class:'sv' }, stageEl, sideEl) } : null
};

/* Тема в меню «⋯» */
function themeItems(){
  const g = h('div', { class:'theme-g', role:'group', 'aria-label':'Тема' }, Object.keys(THEME.NAMES).map(k =>
    h('button', { type:'button', role:'menuitemradio', 'data-theme-k':k, 'aria-checked':String(THEME.pick === k), onclick:e => { e.stopPropagation(); THEME.set(k); g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeK === k))); } }, THEME.NAMES[k])));
  return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Тема' }), g);
}
