'use strict';

/* ========= Работа редактора (этапы 7, 7.2, 7.3 и 9.7) =========
   1. Статус (state.js): «В работе» / «Готов» — сигнал редактору. Переключатель — на экране проповеди (statusSwitch): текущий статус
      и список; меняет тот, кто может править, в просмотре тоже (setStatusCloud — отдельной записью), в отмену не входит.
      В правке уходит вместе с содержимым. Прежние четыре статуса и их ограничения выключены флагом STATUS_TWO.
   2. Отметка «доработать»: ставят и снимают только редактор и админ, в любой момент (замок не нужен); с этапа 9.7 её видит
      и автор (флажок в ленте, счётчик, метка в «Тексте»), но кнопки у него нет. Лежит не в проповеди, а в документе
      `editor/state` (пишут только редактор и админ): { flags: { <id слайда>: { t: 1 | 0 } } }, t — отметка стоит.
      Сама отметка не ставится никогда (25 декабря 2026): ни у новых картинок, видео и свободных слайдов, ни после правок автора.
      В старых записях есть ещё s — подпись содержимого; она больше не читается.
      (До этапа 8 без входа отметка лежала в самой проповеди; ветки `!cloudOn()` ниже остались на этот случай.) */

/* ----- Статус ----- */
/* Можно ли этой роли ставить положение переключателя (облако проверит ещё раз) */
const canPickStatus = key => !EDITOR_ONLY.includes(key) || cloud.role !== 'preacher';
/* Выбрали статус: в правке — обычная правка (уйдёт в облако с автосохранением), в просмотре — сразу отдельной записью */
function setSermonStatus(key){
  if (!cloudSermon() || !STATUS_LABELS[key]) return;
  if (!statusOpt(key, statusKey(state.cloudStatus)).can || statusKey(state.cloudStatus) === key) return;
  if (!editing()){ setStatusCloud(key); return; }
  state.cloudStatus = key;
  state.updatedAt = Math.max(Date.now(), state.updatedAt + 1);   // как change(), но без истории отмены: статус в неё не входит
  persistDraft();
  onEdit();
  MOTION.ui.flare = key === 'submitted';   // «Готов»: клин знака один раз вспыхивает — только когда человек сам переключил (7.6)
  statusPaint();
}
function statusPaint(){
  renderTopbar();
  if (typeof inSlides === 'function' && inSlides() && filmEl) syncFilm();   // этап 9.6: значки проблем на миниатюрах видны со статуса «Готов»
  if (txOn()) OL_PANELS.touch();
}
async function setStatusCloud(key){
  const s = state, was = s.cloudStatus, l = otherLock();
  if (!canEditCloud()) return;
  if (l && l.email !== myEmail()){ toast('Сейчас правит ' + lockWho(l) + '. Статус можно сменить, когда правка закончится'); return; }
  s.cloudStatus = key; MOTION.ui.flare = key === 'submitted'; statusPaint();
  try {
    const r = await cloud.api.setStatus(cloud.space, s.id, cloud.user, key, { minutes:lockMins() });
    if (state === s && ed.id === s.id && ed.mode !== 'edit'){ ed.remote = r; Object.assign(s, cloudMarks(r)); s.updatedAt = s.savedAt = Math.max(s.updatedAt, s.savedAt || 0, r.updatedAt || 0); }
  } catch(e){
    if (state === s){ s.cloudStatus = was; statusPaint(); }
    toast(e && e.code === 'locked' ? 'Сейчас правит ' + lockWho(e.lock) + '. Статус можно сменить, когда правка закончится' : netErr(e) ? 'Нет связи с облаком: статус не изменён' : cloudExplain(e) || 'Статус не изменён');
  }
}
const STATUS_TIPS = { workAuthor:'Этот статус ставит и снимает редактор' };   // подсказка только там, где без неё не понять, почему положение недоступно
/* Статус в шапке: текущий и список. Чужая проповедь автору — просто метка */
function statusSwitch(){
  const cur = statusKey(state.cloudStatus);
  if (!canEditCloud() && !authorWaits()) return h('span', { class:'stchip st-' + cur }, h('i', { class:'st-dot' }), STATUS_LABELS[cur]);
  const drop = h('button', { type:'button', class:'stdrop st-' + cur, 'aria-haspopup':'listbox', 'aria-label':'Статус: ' + STATUS_LABELS[cur],
    onclick:() => dropdown(drop, STATUS_KEYS.map(k => { const o = statusOpt(k, statusKey(state.cloudStatus)); return { label:STATUS_LABELS[k], cls:'dd-st st-' + k, on:k === statusKey(state.cloudStatus), off:!o.can, tip:o.tip, pick:() => setSermonStatus(k) }; }), { fit:true }) },
    h('i', { class:'st-dot' }), h('span', { class:'dtext', text:STATUS_LABELS[cur] }), ic('down'));
  return h('span', { class:'stwrap' }, drop);
}
/* Можно ли выбрать статус и что написать во всплывающей подписи. Пока в конспекте нет ни одного слайда, дальше «Черновика»
   не уйти (этап 7.8): остальные положения неактивны */
const noSlides = () => !state.blocks.some(b => TYPES[b.type] && TYPES[b.type].slide);
function statusOpt(k, cur){
  if (STATUS_TWO) return { can:true, tip:null };
  if (!canPickStatus(k)) return { can:false, tip:STATUS_TIPS.workAuthor };
  if (k !== cur && k !== 'draft' && noSlides()) return { can:false, tip:'Сначала добавьте слайды' };
  return { can:true, tip:null };
}
/* ----- Доработать ----- */
/* Отметки ставит редактор (и админ); видят все (этап 9.7: и автор). Без входа — как раньше, все */
const canFlag = () => !cloudOn() || cloud.role !== 'preacher';
const todoOn = b => !!b.todo;
const fl = { id:'', map:{}, loaded:false, dirty:false, busy:false, timer:null };

/* Содержимое строкой: те же данные дают ту же строку, в каком бы порядке ни пришли ключи (versions.js) */
function canon(v){
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

/* Открыли проповедь: прочитать отметки редактора (с этапа 9.7 — и автору: он их видит, но не пишет) */
async function loadFlags(id){
  flushFlags();
  Object.assign(fl, { id, map:{}, loaded:false, dirty:false });
  if (!cloudOn()) return;
  try { fl.map = (await cloud.api.getFlags(cloud.space, id)) || {}; fl.loaded = true; }
  catch(e){ fl.map = {}; }   // нет связи: догрузим перед первой записью
}
/* Наложить отметки на проповедь, пришедшую из облака */
function applyFlags(s){
  if (!s || !cloudOn() || fl.id !== s.id) return s;
  allUnits(s.blocks).forEach(b => {   // части отрывка (этап 10.4) — со своими отметками, id «блок~k»
    const e = fl.map[b.id];
    if (!TYPES[b.type] || !TYPES[b.type].slide) return;
    if (!e){ if (fl.loaded && !b._src) b.todo = false; return; }   // записи нет — отметки нет (в черновиках браузера могла остаться поставленная формой)
    const v = !!e.t;
    if (b._src) setPartTodo(b._src, b._k, v); else b.todo = v;
  });
  return s;
}
/* Кнопка «Доработать»: в облаке — запись отметки, вне замка; без входа — правка проповеди */
function toggleTodo(b){
  b.todo = !b.todo;
  if (cloudOn()) setFlag(b); else change();
  if (filmOnlyTodo && inSlides()) syncFilm();
  rerender(b);
}
function setFlag(b){
  if (fl.id !== state.id) Object.assign(fl, { id:state.id, map:{}, loaded:true });   // проповедь новая: прежних отметок нет
  fl.map[b.id] = { t:b.todo ? 1 : 0 };
  scheduleFlags();
}
/* Проповедь сохранена: отметка стоит, а записи о ней ещё нет (поставили до первого сохранения, части отрывка сдвинулись) — записать */
function resyncFlags(s){
  if (!cloudOn() || !canFlag()) return;
  if (fl.id !== s.id) Object.assign(fl, { id:s.id, map:{}, loaded:true });
  let changed = false;
  allUnits(s.blocks).forEach(b => {
    if (!TYPES[b.type] || !TYPES[b.type].slide || !b.todo || fl.map[b.id]) return;
    fl.map[b.id] = { t:1 }; changed = true;
  });
  if (changed) scheduleFlags();
}
function scheduleFlags(){ fl.dirty = true; clearTimeout(fl.timer); fl.timer = setTimeout(flushFlags, 1500); }
async function flushFlags(){
  clearTimeout(fl.timer); fl.timer = null;
  if (!fl.dirty || fl.busy || !fl.id || !cloudOn() || !canFlag()) return;
  const id = fl.id;
  if (state && state.id === id && !state.cloudAt){ fl.timer = setTimeout(flushFlags, 5000); return; }   // самой проповеди в облаке ещё нет
  fl.busy = true; fl.dirty = false;
  try {
    if (!fl.loaded){ fl.map = Object.assign({}, await cloud.api.getFlags(cloud.space, id), fl.map); fl.loaded = true; }   // не затираем чужие отметки
    if (state && state.id === id) Object.keys(fl.map).forEach(k => { if (!state.blocks.some(b => b.id === k)) delete fl.map[k]; });
    await cloud.api.setFlags(cloud.space, id, cloud.user, fl.map);
  } catch(e){
    fl.dirty = true;
    if (!netErr(e)) toast(cloudExplain(e) || 'Не удалось сохранить отметки «доработать»');
    fl.timer = setTimeout(flushFlags, 15000);
  } finally {
    fl.busy = false;
    if (fl.dirty && !fl.timer) fl.timer = setTimeout(flushFlags, 1500);
  }
}
window.addEventListener('online', () => { if (fl.dirty) flushFlags(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushFlags(); });
