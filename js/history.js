'use strict';

/* ========= Отмена и возврат (этап 7.2) =========
   История — снимки содержимого проповеди (meta, settings, blocks) до каждой правки. Отметка «доработать» и статус
   в историю не входят: это не правка содержимого (у восстановленных слайдов отметка берётся текущая).
   Набор текста в одном поле подряд (паузы меньше HIST_GROUP_MS) — один шаг.
   История живёт до конца правки: автосохранение её не стирает; «Готово», уход с проповеди и смена версии из облака — сбрасывают.
   Ctrl+Z внутри поля, где печатают, сначала отменяет набор в самом поле (как в браузере), потом — действия со слайдами.
   Оформление текста (маркер, «АА», «Убрать оформление», Ж / К / Ч) — всегда отдельный шаг: к набору рядом не склеивается (этап 10.9.4).
   Маркер, «АА» и «Убрать оформление» меняют текст в поле руками, а не командой браузера, поэтому в поле, где их применяли,
   Ctrl+Z идёт по нашей истории (histTaint): отмена браузера такой текст не знает и откатила бы набор, а не оформление. */
const HIST_MAX = 200, HIST_GROUP_MS = 1500;
const hist = { id:null, cur:null, undo:[], redo:[], at:0, key:null, applying:false, step:undefined, car:null };   // step, car — шаг и место курсора, которые перед правкой назвал лист «Текста» (textrows.js)
const histTaint = new WeakSet();   // поля, где текст менялся мимо отмены браузера
/* Оформление — отдельный шаг: ни с набором до него, ни с набором после него не склеивается. run вызывает правку (change());
   byHand — оформление сделано руками по тексту поля el, а не командой браузера */
function histFormat(el, run, byHand){
  hist.key = null; hist.at = 0;
  if (byHand && el) histTaint.add(el);
  try { run(); } finally { hist.key = null; hist.at = 0; }
}

/* Лист «Текста» вот-вот изменится: ключ шага ('' — отдельный шаг) и где был курсор */
function histStep(key, car){ hist.step = key || {}; hist.car = car; }
/* Форма дополнила документ сама (догрузился текст стихов): отдельного шага отмены нет */
function histQuiet(){ if (hist.cur && state && hist.id === state.id) hist.cur.snap = histSnap(); }
function histSnap(s){
  s = s || state;
  return JSON.stringify({ meta:s.meta, settings:s.settings, blocks:s.blocks.map(b => { const c = Object.assign({}, b); delete c.todo; delete c.done; return c; }) });
}
/* Начать историю заново: открыли проповедь, начали или закончили правку, пришла версия из облака */
function histReset(){
  Object.assign(hist, { id:state ? state.id : null, cur:state ? { snap:histSnap(), sel:selId } : null, undo:[], redo:[], at:0, key:null });
  histButtons();
}
const histOn = () => !!state && screen === 'sermon' && !readOnly();
/* Вызывается из change(): правка уже сделана — запомнить, как было до неё */
function histRecord(){
  const step = hist.step, car = hist.car; hist.step = undefined; hist.car = null;
  if (hist.applying || !state) return;
  if (hist.id !== state.id || !hist.cur){ histReset(); return; }
  const snap = histSnap();
  if (snap === hist.cur.snap) return;   // ничего в содержимом не поменялось (отметка, статус)
  const now = Date.now(), a = document.activeElement;   // набор на листе называет шаг сам (histStep); без имени — правка со стороны: лента, меню
  const typing = step !== undefined ? step : a && !a.closest('.paper') && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName)) ? a : null;
  const top = hist.undo[hist.undo.length - 1];
  if (top && top.snap === snap && step === undefined){   // вернулись к прежнему (например, отменой набора в самом поле)
    hist.cur = hist.undo.pop();
    hist.cur.sel = selId;
  } else if (typing && typing === hist.key && (now - hist.at < HIST_GROUP_MS || /^ref\|/.test(String(step))) && top){
    hist.cur = { snap, sel:selId };   // продолжение набора в том же поле — тот же шаг
  } else {
    if (car) hist.cur.car = car;
    hist.undo.push(hist.cur);
    if (hist.undo.length > HIST_MAX) hist.undo.shift();
    hist.cur = { snap, sel:selId };
  }
  hist.redo = [];
  hist.key = typing; hist.at = now;
  histButtons();
}
/* Выбрали другой слайд: отмена вернёт и выбор */
function histSel(id){ if (hist.cur && hist.id === state.id) hist.cur.sel = id; }

function histApply(e){
  const d = JSON.parse(e.snap), todo = {};
  state.blocks.forEach(b => { todo[b.id] = b.todo; });
  state.meta = d.meta; state.settings = d.settings;
  state.blocks = d.blocks.map(b => { if (TYPES[b.type] && TYPES[b.type].slide) b.todo = b.id in todo ? !!todo[b.id] : !cloudOn() && !!b.todo; return b; });
  if (cloudOn()) applyFlags(state);   // отметки редактора — поверх, как при открытии
  selId = state.blocks.some(b => b.id === srcId(e.sel)) ? e.sel : (state.blocks[0] ? state.blocks[0].id : null);
  hist.applying = true;
  try { change(); } finally { hist.applying = false; }
  hist.key = null;
  if (txOn()) TX.car = e.car || { u:e.sel || '', k:-1, off:0 };
  motionFilm(() => {   // отмена и возврат двигают миниатюры так же, как обычные правки (в просмотре и без ленты — просто перерисовка)
    const fs = filmEl && filmEl.isConnected ? filmEl.scrollTop : 0;
    renderAll();
    if (filmEl && filmEl.isConnected) filmEl.scrollTop = fs;
    if (inSlides()) flash(selId);
  });
}
function undo(){
  if (txOn()){ const w = OL_EDITOR.doc().rows.find(txPending); if (w){ OL_EDITOR.drop(w.id); return true; } }   // открыта полоса, место ещё не выбрано: отменяется она
  if (!histOn() || hist.id !== state.id || !hist.undo.length) return false;
  if (txOn()) hist.cur.car = txCar();
  hist.redo.push(hist.cur);
  hist.cur = hist.undo.pop();
  histApply(hist.cur);
  histButtons();
  return true;
}
function redo(){
  if (!histOn() || hist.id !== state.id || !hist.redo.length) return false;
  if (txOn()) hist.cur.car = txCar();
  hist.undo.push(hist.cur);
  hist.cur = hist.redo.pop();
  histApply(hist.cur);
  histButtons();
  return true;
}
const canUndo = () => histOn() && hist.id === state.id && hist.undo.length > 0;
const canRedo = () => histOn() && hist.id === state.id && hist.redo.length > 0;

/* Кнопки ↶ ↷ в шапке: только пока проповедь правится */
function histTools(){
  const on = histOn(), text = shapeNow() !== 'slides'; if (!on && !text) return null;
  return h('div', { class:'hist' + (on ? '' : ' off'), role:'group', 'aria-label':'Отмена и возврат', onmousedown:e => { if (text) e.preventDefault(); } },   // на «Тексте» место занято и в просмотре: шапка не сдвигается, курсор из листа не уходит
    iconBtn('undo', 'Отменить (Ctrl+Z)', () => undo(), 'hist-undo'),
    iconBtn('redo', 'Вернуть (Ctrl+Y)', () => redo(), 'hist-redo'));
}
function histButtons(){
  const u = document.querySelector('.hist-undo'), r = document.querySelector('.hist-redo');
  if (u) u.disabled = !canUndo();
  if (r) r.disabled = !canRedo();
}

/* Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z. В поле, где печатают, сначала работает отмена самого браузера */
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase(), isUndo = (k === 'z' || e.code === 'KeyZ') && !e.shiftKey, isRedo = k === 'y' || e.code === 'KeyY' || ((k === 'z' || e.code === 'KeyZ') && e.shiftKey);
  if (!isUndo && !isRedo) return;
  if (settingsOverlay.classList.contains('open') || sheetOverlay.classList.contains('open')) return;   // в окнах — как обычно в браузере
  const a = document.activeElement, field = a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName));
  if (field && !(txOn() && a.closest('.paper'))){   // на листе «Текста» история всегда наша
    let native = false;
    try { native = document.queryCommandEnabled(isUndo ? 'undo' : 'redo'); } catch(err){}
    if (native && !histTaint.has(a)) return;   // браузер отменит набор в поле сам
  }
  if (!histOn()) return;
  e.preventDefault();
  if (isUndo) undo(); else redo();
});
