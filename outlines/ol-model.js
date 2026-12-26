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
     video      text                         ссылка или описание
     free       text                         «Другое»
     note       text                         заметка оператору, не слайд
   Незнакомый тип и лишние поля сохраняются как есть: старая вкладка не испортит конспект, набранный в новой версии. */
const OL_V = 1;
const OL_KINDS = {
  splash:'Заставка', scripture:'Писание', thesis:'Тезис', quote:'Цитата', image:'Картинка', video:'Видео', free:'Другое', note:'Оператору', text:'Текст'
};
const OL_FIELDS = {
  splash:{}, text:{ text:'' }, thesis:{ text:'' }, video:{ text:'' }, free:{ text:'' }, note:{ text:'' }, quote:{ text:'', first:'', last:'' },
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
/* «Марка 4:3–4» */
function olRef(r){
  if (!r.book) return '';
  return bookRefName(r.lang, r.book) + (r.chapter ? ' ' + r.chapter + (r.sel.length ? ':' + formatSel(r.sel) : '') : '');
}
