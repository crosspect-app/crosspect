'use strict';

/* ========= Работа редактора (этапы 7, 7.2 и 7.3) =========
   Статус (state.js): «В работе» / «Готов» — сигнал редактору. Переключатель — на экране проповеди (statusSwitch): текущий статус
      и список; меняет тот, кто может править, в просмотре тоже (setStatusCloud — отдельной записью), в отмену не входит.
      В правке уходит вместе с содержимым. Прежние четыре статуса и их ограничения выключены флагом STATUS_TWO.
   Отметку «доработать» убрали (этап 11.12); прежние записи `editor/state` в базе остались, форма их не читает. */

/* ----- Статус ----- */
/* Можно ли этой роли ставить положение переключателя (облако проверит ещё раз) */
const canPickStatus = key => !EDITOR_ONLY.includes(key) || !isWriter();
/* Выбрали статус: в правке — обычная правка (уйдёт в облако с автосохранением), в просмотре — сразу отдельной записью */
function setSermonStatus(key){
  if (!cloudSermon() || !STATUS_LABELS[key]) return;
  if (!statusOpt(key, statusKey(state.cloudStatus)).can || statusKey(state.cloudStatus) === key) return;
  if (!editing()){ setStatusCloud(key); return; }
  state.cloudStatus = key;
  state.updatedAt = Math.max(Date.now(), state.updatedAt + 1);   // как change(), но без истории отмены: статус в неё не входит
  persistDraft();
  onEdit();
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
  s.cloudStatus = key; statusPaint();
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
/* Содержимое строкой: те же данные дают ту же строку, в каком бы порядке ни пришли ключи (versions.js) */
function canon(v){
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

