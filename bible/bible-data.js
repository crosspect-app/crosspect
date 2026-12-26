'use strict';

/* ========= Библия: данные (этап 20.7.1) =========
   Переводы — из data/config.json сайта (тот же список, что в форме). Тексты — маленькие JSON по книгам, их собирает
   tools/bible_data.py из data/bibles/ при выкладке: data/bible/<перевод>/index.json (книги и главы) и <книга>.json.
   Модель места: { t: перевод, b: книга (1–66, синодальная нумерация как в XML), c: глава, v: [стихи] } */
const BV_BUILD = (document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src || '') || [])[1] || 'dev';
const BV_DATA = new URL('../data/', (document.currentScript && document.currentScript.src) || document.baseURI).href;   // от самого файла: его подключает и форма
const TR = { list:[], groups:[], byId:{} };   // переводы: { id, label, abbr, group, books, note }

async function loadTranslations(){
  let cfg = null;
  try { const r = await fetch(BV_DATA + 'config.json?v=' + BV_BUILD); if (r.ok) cfg = await r.json(); } catch(e){}
  const src = cfg && Array.isArray(cfg.translations) ? cfg.translations
    : Object.keys(LANGS).map(id => Object.assign({ id }, LANGS[id]));   // запасной список — встроенный в refs.js
  TR.list = src.filter(t => t && t.id && t.label && (t.file || t.url)).map(t => ({
    id:t.id, label:t.label, abbr:t.abbr || '', group:t.group || 'ru', books:t.books || t.group || 'ru', note:t.note || '' }));
  TR.byId = {}; TR.list.forEach(t => { TR.byId[t.id] = t; });
  TR.groups = cfg && Array.isArray(cfg.groups) && cfg.groups.length ? cfg.groups : TR_GROUPS.slice();
  // названия книг (refs.js: bookName) берут язык книг перевода из LANGS — дополняем переводами, которых там нет
  TR.list.forEach(t => { if (!LANGS[t.id]) LANGS[t.id] = { group:t.group, label:t.label, tr:t.label, books:t.books }; });
}
const trLabel = id => (TR.byId[id] || {}).label || id;

/* Книги и главы перевода: { 43:[[1, 51], [2, 25], …] }. Кеш на страницу */
const BIDX = {}, BBOOK = {};
function trIndex(t){
  if (!BIDX[t]) BIDX[t] = fetch(BV_DATA + 'bible/' + t + '/index.json?v=' + BV_BUILD)
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => d.books || {})
    .catch(e => { delete BIDX[t]; throw e; });
  return BIDX[t];
}
/* Текст книги: { "1":[[1, "текст"], …], … } */
const BDONE = {};   // уже загруженные книги: глава меняется сразу, без пустого кадра
function bookText(t, b){
  const k = t + '/' + b;
  if (!BBOOK[k]) BBOOK[k] = fetch(BV_DATA + 'bible/' + k + '.json?v=' + BV_BUILD)
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { BDONE[k] = j; return j; })
    .catch(e => { delete BBOOK[k]; throw e; });
  return BBOOK[k];
}

/* Порядок книг — как в форме (синодальный: соборные послания сразу после Деяний) */
const BOOK_SEQ = BOOK_ORDER_OT.concat(BOOK_ORDER_NT);
const isNT = b => b >= 40;
const chaptersOf = (idx, b) => (idx[b] || []).map(x => x[0]);
/* Соседняя глава (dir = ±1), через границу книги — в соседнюю книгу этого перевода. null — дальше некуда */
function stepChapter(idx, b, c, dir){
  const chs = chaptersOf(idx, b), i = chs.indexOf(c);
  if (i >= 0 && chs[i + dir] != null) return { b, c:chs[i + dir] };
  const have = BOOK_SEQ.filter(n => idx[n]);
  let j = have.indexOf(b);
  if (j < 0) return null;
  j += dir;
  if (j < 0 || j >= have.length) return null;
  const nb = have[j], nc = chaptersOf(idx, nb);
  return { b:nb, c:dir > 0 ? nc[0] : nc[nc.length - 1] };
}

/* Ссылка на место: «Иоанна 1:5», «Псалом 22», «Иоанна 1:1–3, 5» */
function placeRef(t, b, c, v){
  const name = bookRefName(t, b);
  return name + ' ' + c + (v && v.length ? ':' + formatSel(v) : '');
}

/* Поиск книги по началу названия на языке перевода, по-русски и по синодальному сокращению: «ин», «Иоан», «1 кор», «Jn».
   «ин 3», «ин 3:16» и «мф 2 5» — ещё и глава со стихами. Возвращает [{ b, c, v }] — подходящие книги по порядку */
const bkNorm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[.\s]+/g, ' ').trim();
function findPlaces(t, query){
  const q = bkNorm(query);
  if (!q) return [];
  const m = /^(.+?)\s*(\d+)(?:\s*[:\s]\s*([\d,\s–—-]+))?$/.exec(q);   // «ин 3:16» и «мф 2 5»
  let name = q, c = 0, v = [];
  if (m && /[^\d\s]/.test(m[1])){ name = m[1].trim(); c = +m[2]; v = m[3] ? parseSel(m[3]) : []; }
  const out = [], byWord = [];
  BOOK_SEQ.forEach(b => {
    const names = [bookName(t, b), bookRefName(t, b), BOOKS.ru[b - 1], ABBR[b - 1]].map(bkNorm);
    if (names.some(n => n.startsWith(name) || n.replace(/ /g, '').startsWith(name.replace(/ /g, '')))) out.push({ b, c, v });
    /* «иоанн» — «От Иоанна», «1 Иоанна»…: начало любого слова названия (после совпадений с начала) */
    else if (!/^\d/.test(name) && names.some(n => n.split(' ').some(w => w.startsWith(name)))) byWord.push({ b, c, v });
  });
  return out.concat(byWord);
}

/* Адрес страницы: #t=ru&b=43&c=1&v=5-7 */
function readHash(){
  const p = new URLSearchParams(location.hash.slice(1));
  const b = +p.get('b'), c = +p.get('c');
  return { t:p.get('t') || '', b:b >= 1 && b <= 66 ? b : 0, c:c > 0 ? c : 0, v:parseSel(p.get('v') || ''), s:p.get('s') === '1', k:{ 1:'book', 2:'chron', 3:'syn' }[p.get('k')] || '' };   // k — страница «О книге», «Хронология» или «Синопсис» (телефон)
}
function hashOf(t, b, c, v){
  return '#t=' + encodeURIComponent(t) + '&b=' + b + '&c=' + c + (v && v.length ? '&v=' + formatSel(v).replace(/–/g, '-').replace(/\s/g, '') : '');
}
