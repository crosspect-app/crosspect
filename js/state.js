'use strict';

/* ========= Состояние ========= */
let state, sheetAt = 0, draftTimer = null;
/* Экран: главная со списком проповедей или сама проповедь. view — вкладка, когда три колонки не помещаются: #s=<id> — «Текст», &v=slides — «Слайды» */
let screen = 'home', view = 'text';
let selId = null, speechOpen = false;   // выбранный слайд в ленте; «Текст к слайду» развёрнут во всю высоту

function readDraft(id){
  const key = id || LS.get('swp-sermon:last');
  if (!key) return null;
  try { const d = JSON.parse(LS.get('swp-sermon:' + key) || 'null'); return d && Array.isArray(d.blocks) ? d : null; } catch(e){ return null; }
}
/* Черновик в браузере. draftBy — чей: за одним компьютером входят разные люди */
const putDraft = s => LS.set('swp-sermon:' + s.id, JSON.stringify(Object.assign({}, s, { draftBy:myEmail() })));
const draftMine = d => !d.draftBy || d.draftBy === myEmail();
function persistDraft(){
  clearTimeout(draftTimer); draftTimer = null;
  if (readOnly()){ updateStatus(); return; }   // просмотр облачной проповеди: черновик не нужен, а чужой (из другой вкладки) не затираем
  putDraft(state);
  LS.set('swp-sermon:last', state.id);
  updateStatus();
}
function change(){
  if (roBlock()) return;   // только просмотр: правка отменяется, подсказка про «Редактировать»
  passageTidyAll();   // части отрывка: линии и «Текст к слайду» после правки стихов (passage.js)
  state.updatedAt = Math.max(Date.now(), state.updatedAt + 1);   // только вперёд: иначе при отстающих часах правка выглядела бы сохранённой
  histRecord();   // отмена и возврат (history.js): запомнить, как было до правки
  if (!draftTimer) draftTimer = setTimeout(persistDraft, 250);   // не «после паузы», а раз в 0,25 с: при наборе без остановки черновик тоже свежий
  updateStatus();
  txSoon();   // правка не с листа: лист обновится следом (texttab.js)
  onEdit();   // облако: автосохранение через несколько секунд
}
const isDirty = () => state.updatedAt > (state.savedAt || 0) && (state.blocks.length > 0 || !!state.meta.title);

/* Номера слайдов — по порядку, заставка — как любой слайд (решение 27 декабря 2026). _total — сколько всего номеров.
   one — нумерация для Holyrics: все заставки с номером первой, остальные дальше без пропусков ([1] Заставка, [2] Писание, [1] Заставка,
   [3] Цитата); только для архива JPEG, если так ответили на вопрос перед выгрузкой (exportMany) */
function slideNums(one){
  const m = {}; let n = 0, sp = 0;
  units().forEach(b => {   // части отрывка (этап 10.4) — отдельные слайды со своими номерами
    if (!TYPES[b.type].slide) return;
    if (one && b.type === 'splash'){ if (!sp) sp = ++n; m[b.id] = sp; } else m[b.id] = ++n;
  });
  m._total = n;
  return m;
}
function partChars(p){ return p.verses.reduce((s, v) => s + plain(v.text).trim().length, 0); }
function limitFor(b){   // лимиты символов — общие, в настройках слайдов
  const c = slidesCfg();
  return { scripture:c.kinds.scripture.min, thesis:c.limits.thesis, quote:c.limits.quote }[b.type] || 0;
}
function charCount(b){
  switch (b.type){
    case 'scripture':  return b.items.reduce((s, it) => s + (it.kind === 'text' ? plain(it.html).trim().length : it.kind === 'line' ? 0 : partChars(it)), 0);
    case 'thesis':     return plain(b.text).trim().length;
    case 'quote':      return plain(b.text).trim().length + quoteAuthor(b).length + (b.caption || '').trim().length;
  }
  return 0;
}
/* Одна строка о содержимом блока — видна, когда блок свёрнут */
function blockSummary(b){
  let t = '';
  switch (b.type){
    case 'scripture':
      t = b.items.map(it => it.kind === 'text' ? plain(it.html) : (it.ref || refString(it))).map(x => String(x || '').trim()).filter(Boolean).join(' · ');
      break;
    case 'thesis': t = plain(b.text); break;
    case 'splash': t = state.meta.title ? 'Заставка «' + state.meta.title + '»' : 'Заставка'; break;
    case 'quote':  t = plain(b.text).trim() ? '«' + plain(b.text).trim() + '»' + (quoteAuthor(b) ? ' — ' + quoteAuthor(b) : '') : ''; break;
    case 'image':  { const n = picCount(b); t = b.mode === 'upload' ? (n > 1 ? 'Картинок: ' + n : n ? 'Картинка загружена' : picOn(b) ? 'Текст на слайде' : '') : b.desc || ''; break; }
    case 'video':  t = (b.mode === 'link' && b.url) || b.desc || ''; break;
    case 'free':   t = b.desc; break;
    case 'note':   t = b.text; break;
  }
  t = String(t || '').replace(/\s+/g, ' ').trim();
  return t.length > 120 ? t.slice(0, 120) + '…' : t;
}


/* Статус — сигнал редактору, что проповедь можно обрабатывать (этап 11.6): «В работе» (в облаке `draft`) и «Готов» (`submitted`).
   Права и правку он не ограничивает, меняется и в просмотре. Переключатель — editor.js.
   До 11.6 статусов было четыре: ещё «У редактора» (`work`, старое `done`) и «Готова» (`ready`) — их ставил только редактор, и автор при них
   не правил. Эта логика выключена флагом STATUS_TWO; в старых документах такие статусы остаются как есть и видны как «Готов» */
const STATUS_TWO = true;
const STATUS_KEYS = STATUS_TWO ? ['draft', 'submitted'] : ['draft', 'submitted', 'work', 'ready'];
const STATUS_LABELS = STATUS_TWO ? { draft:'В работе', submitted:'Готов' } : { draft:'Черновик', submitted:'Готова к вёрстке', work:'У редактора', ready:'Готова' };
const statusKey = st => STATUS_TWO ? (!st || st === 'draft' ? 'draft' : 'submitted') : st === 'submitted' || st === 'ready' ? st : st === 'work' || st === 'done' ? 'work' : 'draft';
const EDITOR_ONLY = STATUS_TWO ? [] : ['work', 'ready'];   // ставит и снимает только редактор или админ; автор при них не правит
const atEditor = d => !!d && EDITOR_ONLY.includes(statusKey(d.cloudStatus));
function sermonStatus(d){ const k = statusKey(d.cloudStatus); return { key:k, label:STATUS_LABELS[k] }; }
