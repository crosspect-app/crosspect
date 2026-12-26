'use strict';

/* ========= «Конспекты»: модель (этап 11.2) =========
   Конспект (так его отдаёт js/cloud-api.mjs: watchOutline, outline):
     { id, space, v, title, date:'2026-12-27', firstName, lastName, status:'work' | 'ready', rows:[…], owner, rev, createdAt, updatedAt, deletedAt }
   rows — строки листа по порядку. У каждой id и type; типы и поля — те же, что у блоков презентации (js/model.js): из строки
   собирается блок того же вида (этап 11.4). Первая строка — всегда заставка: её нет — normOutline добавит, база без неё не примет.
     splash                                  название, имя и дата — из самого конспекта
     text       text                         обычный текст: в презентации — «Текст к слайду» слайда выше
     scripture  lang, book, chapter, sel:[стихи], verses:[{ num, text }]     lang — перевод (LANGS в js/refs.js), book — 1–66
     thesis     text                         переносы строк — \n
     quote      text, first, last            автор: имя и фамилия отдельно
     image      text, imageId, w, h, file    описание и (или) файл; картинка — spaces/{s}/outlines/{id}/images/{imageId}, file — имя файла
     video      text, url                    описание и (или) ссылка (url — только адрес; подпись к ней — text)
     free       text                         «Другое»
     note       text                         заметка оператору, не слайд
   Незнакомый тип и лишние поля сохраняются как есть: старая вкладка не испортит конспект, набранный в новой версии. */
const OL_V = 1;
const OL_KINDS = {
  splash:'Заставка', scripture:'Писание', thesis:'Тезис', quote:'Цитата', image:'Картинка', video:'Видео', free:'Другое', note:'Оператору', text:'Текст'
};
const OL_FIELDS = {
  splash:{}, text:{ text:'' }, thesis:{ text:'' }, video:{ text:'', url:'' }, free:{ text:'' }, note:{ text:'' }, quote:{ text:'', first:'', last:'' },
  image:{ text:'', imageId:'', w:0, h:0, file:'' }, scripture:{ lang:'ru', book:0, chapter:0, sel:[], verses:[] }
};
const OL_STATUS = { work:'В работе', ready:'Готово' };

const olRow = (type, fields) => normRow(Object.assign({ id:uid(), type }, fields));
function normRow(r){
  r = r && typeof r === 'object' && !Array.isArray(r) ? r : {};
  const type = typeof r.type === 'string' && r.type ? r.type : 'text', base = OL_FIELDS[type] || {};
  const out = Object.assign({}, r, { id:typeof r.id === 'string' && r.id ? r.id : uid(), type });
  Object.keys(base).forEach(k => {
    const d = base[k], v = r[k];
    out[k] = Array.isArray(d) ? (Array.isArray(v) ? v.slice() : []) : typeof v === typeof d ? v : d;
  });
  if (type === 'scripture'){
    out.sel = out.sel.map(Number).filter(n => n > 0);
    out.verses = out.verses.filter(v => v && typeof v === 'object').map(v => ({ num:String(v.num == null ? '' : v.num), text:String(v.text == null ? '' : v.text) }));
  }
  return out;
}
/* Конспект из облака или черновика → с проверенными строками и заставкой в начале */
function normOutline(o){
  const rows = (Array.isArray(o.rows) ? o.rows : []).map(normRow);
  if (!rows.length || rows[0].type !== 'splash') rows.unshift(olRow('splash'));
  return Object.assign({}, o, { v:Math.max(OL_V, o.v || 1), rows });
}
/* Полоса Писания открыта, а книги ещё нет — это пустая строка: пустого Писания нет ни в облаке, ни в черновике, ни после перезагрузки */
const olNoPlace = r => r.type === 'scripture' && !r.book;
const olRows = rows => rows.some(olNoPlace) ? rows.map(r => olNoPlace(r) ? olRow('text', { id:r.id }) : r) : rows;
/* То, что правит человек: только это уходит в облако, сравнивается и лежит в черновике (ol-sync.js) */
const olContent = o => ({ v:Math.max(OL_V, o.v || 1), title:String(o.title || '').slice(0, 300), date:o.date || '', firstName:String(o.firstName || '').trim().slice(0, 100),
  lastName:String(o.lastName || '').trim().slice(0, 100), status:o.status === 'ready' ? 'ready' : 'work', rows:olRows(o.rows) });
/* Одинаковые конспекты — одинаковая строка: Firestore возвращает поля в другом порядке */
const olCanon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, q) => { a[q] = v[q]; return a; }, {}) : v);
/* Правки двух устройств в разных местах складываются. base — от чего оба начали; null — обе стороны меняли одно и то же */
function olMerge(base, mine, theirs){
  if (!base) return null;
  const out = Object.assign({}, theirs), same = (a, b) => olCanon(a) === olCanon(b);
  for (const k of ['title', 'date', 'firstName', 'lastName', 'status']){
    if (mine[k] === base[k] || mine[k] === theirs[k]) continue;
    if (theirs[k] !== base[k]) return null;
    out[k] = mine[k];
  }
  if (same(mine.rows, theirs.rows) || same(mine.rows, base.rows)) return out;
  if (same(theirs.rows, base.rows)) return Object.assign(out, { rows:mine.rows });
  const ids = rows => rows.map(r => r.id).join('|');
  if (ids(mine.rows) !== ids(base.rows) || ids(theirs.rows) !== ids(base.rows)) return null;   // строки добавляли, убирали или двигали
  const rows = [];
  for (let i = 0; i < base.rows.length; i++){
    const b = base.rows[i], m = mine.rows[i], t = theirs.rows[i];
    if (same(m, b)) rows.push(t); else if (same(t, b) || same(m, t)) rows.push(m); else return null;
  }
  return Object.assign(out, { rows });
}
/* Строки нового конспекта: заставка и пустая строка под ней */
const olNewRows = () => [olRow('splash'), olRow('text')];

const olName = o => [o.firstName, o.lastName].map(x => String(x || '').trim()).filter(Boolean).join(' ');
const olTitle = o => String(o.title || '').trim() || 'Без названия';
/* «Вс, 27 декабря»; другой год — с годом */
function olDay(s){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return '';
  const t = new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('ru-RU', Object.assign({ weekday:'short', day:'numeric', month:'long' },
    +m[1] === new Date().getFullYear() ? {} : { year:'numeric' }));
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/* «Марка», а не «От Марка»: в строке мало места (прототип); на слайде будет полное название — его даёт форма */
const olBook = (lang, b, chapter) => (chapter ? bookRefName(lang, b) : bookName(lang, b)).replace(/^(От|Від) /, '');
/* «Марка 4:3–4» */
function olRef(r){
  if (!r.book) return '';
  return olBook(r.lang, r.book, true) + (r.chapter ? ' ' + r.chapter + (r.sel.length ? ':' + formatSel(r.sel) : '') : '');
}
