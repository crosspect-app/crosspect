'use strict';

/* ========= Библия: «Анализ → Толкования» (этап 20.7.7) =========
   Источники: встроенные (data/comm/index.json; Лопухин — tools/comm_data.py) и свои — модули BibleQuote и файлы
   «своих толкований» (JSON). Свои лежат в IndexedDB этого браузера и видны только тому, кто их загрузил.
   Книга источника: { "<глава>": [ [с_стиха, по_стих, [абзацы], заголовок?, секунды_в_видео?], … ] }, глава 0 — введение в книгу,
   «с_стиха» = 0 — текст «к главе». Нумерация — Синодальная (как у Лопухина), основной перевод пересчитывается через synOf.
   Тексты абзацев — только теги i, b, u, br (commNodes рисует их без innerHTML). Устройство — docs/arch/bible.md */
const COMM = { cache:{}, off:new Set(), open:new Set(), db:null, busy:false, mineOpen:false };
const COMM_MAX_CHARS = 1500;      // длиннее — первые абзацы и «Показать полностью»
const COMM_MAX_VERSES = 30;       // сколько стихов выделения разбирается сразу
const COMM_OWN_FORMAT = 'crosspect-comm';
const COMM_MAX_FILE = 200e6;      // модуль, загружаемый пользователем, не больше 200 МБ

/* ----- разбор модуля BibleQuote: тот же, что tools/comm_data.py (tests/test_stage2077.py сверяет оба) ----- */
const BQ_SYMBOL = (() => {
  const m = {}, a = 'abgdezhqiklmnxoprstufcyw', g = 'αβγδεζηθικλμνξοπρστυφχψω';
  [...a].forEach((ch, i) => { m[ch] = g[i]; m[ch.toUpperCase()] = g[i].toUpperCase(); });
  m.V = 'ς'; m.j = 'ϑ'; m.J = 'ϑ';
  return m;
})();
const bqGreek = s => [...s].map(ch => BQ_SYMBOL[ch] || ch).join('');
const bqEsc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let bqDecoder = null;
function bqUnescape(s){
  if (s.indexOf('&') < 0) return s;
  bqDecoder = bqDecoder || document.createElement('textarea');
  bqDecoder.innerHTML = s;
  return bqDecoder.value;
}
function bqClean(raw){
  const s = raw.replace(/<font\s+face="?symbol"?[^>]*>([\s\S]*?)<\/font>/gi, (m, g) => bqGreek(g));
  const out = [];
  s.split(/(<[^>]*>)/).forEach(part => {
    if (part[0] === '<' && part[part.length - 1] === '>'){
      const m = /^<\s*(\/?)\s*(i|b|u|em|strong|br)\b/i.exec(part);
      if (m){ const n = { em:'i', strong:'b' }[m[2].toLowerCase()] || m[2].toLowerCase(); out.push(n === 'br' ? '<br>' : '<' + m[1] + n + '>'); }
    } else out.push(bqEsc(bqUnescape(part)));
  });
  return out.join('').replace(/ /g, ' ').replace(/[ \t\r\n]+/g, ' ').trim().replace(/<(i|b|u)>\s*<\/\1>/g, '');
}
const BQ_MARK = /^(\d{1,3})(?:\s*[–—-]\s*(\d{1,3}))?(?=\.?[\s<])/;
const BQ_OUTLINE = /\s(\d{1,3})(?:\s*[–—-]\s*\d{1,3})?\.\s+[А-ЯЁ]/g;   // план главы одним абзацем — текст «к главе»
const BQ_HEAD = /^<(b|u)>[^<]{1,160}<\/\1>$/;
/* zero — ChapterZero из ini: первая глава файла — введение (глава 0); без него главы идут с 1 */
function parseBQBook(text, zero = true){
  const chapters = {};
  text.split(/(?=<h2[ >])/i).filter(c => /^<h2[ >]/i.test(c)).forEach((chunk, i) => {
    const n = i + (zero ? 0 : 1);
    const paras = chunk.replace(/^<h2[^>]*>[\s\S]*?<\/h2>/i, '').split(/<p(?:\s[^>]*)?>/i);
    const entries = [];
    let cur = null, title = null, last = 0;
    for (const raw of paras){
      const p = bqClean(raw);
      if (!p) continue;
      const m = BQ_MARK.exec(p);
      if (m){
        const a = +m[1], b = m[2] ? +m[2] : a;
        const rest = p.slice(m[0].length).replace(/^\./, '').trim();
        const outline = [...rest.matchAll(BQ_OUTLINE)].some(x => +x[1] > b);
        if (a >= last && b >= a && !outline){
          cur = [a, b, [rest]];
          if (title){ cur.push(title); title = null; }
          entries.push(cur); last = a;
          continue;
        }
      }
      if (BQ_HEAD.test(p) && entries.length){ title = p.replace(/<\/?[bu]>/g, ''); continue; }
      if (!cur){ cur = [0, 0, []]; entries.push(cur); }
      cur[2].push(p);
    }
    if (entries.length) chapters[n] = entries;
  });
  return chapters;
}
function parseBQIni(text){
  const books = [], head = {};
  let cur = null;
  text.split(/\r?\n/).forEach(line => {
    const m = /^\s*(\w+)\s*=\s*(.*)$/.exec(line);
    if (!m) return;
    const k = m[1], v = m[2].trim();
    if (k === 'PathName'){ cur = { path:v }; books.push(cur); }
    else if (cur && (k === 'FullName' || k === 'ShortName')) cur[k] = v;
    else if (!cur) head[k] = v;
  });
  return { head, books };
}
function bqDecode(buf){
  try { return new TextDecoder('utf-8', { fatal:true }).decode(buf); } catch(e){ return new TextDecoder('windows-1251').decode(buf); }
}
/* Книга модуля → номер 1–66: по названию («Ин», «Иоанна»), иначе по месту в списке, если в модуле все книги подряд */
function bqBookNumber(bk, i, total){
  const names = [bk.FullName].concat((bk.ShortName || '').split(/\s+/)).map(normName).filter(Boolean);
  for (let b = 1; b <= 66; b++){
    const mine = [BOOKS.ru[b - 1], ABBR[b - 1]].map(normName);
    if (names.some(n => mine.includes(n))) return b;
  }
  return total >= 66 && i < 66 ? i + 1 : 0;
}

/* ----- свои толкования (файл JSON) → тот же вид книги ----- */
function ownToBooks(d){
  const err = m => { throw new Error(m); };
  if (!d || d.format !== COMM_OWN_FORMAT || d.version !== 1) err('Это не файл «своих толкований» (нужен format «' + COMM_OWN_FORMAT + '», version 1).');
  const name = String(d.name || '').trim().slice(0, 80), short = String(d.short || name).trim().slice(0, 24);
  if (!name) err('В файле нет названия (name).');
  let video = '';
  if (d.video){ try { const u = new URL(d.video); if (u.protocol === 'https:') video = u.href; } catch(e){} if (!video) err('video — ссылка на видео, начинается с https://.'); }
  if (!Array.isArray(d.items) || !d.items.length) err('В файле нет толкований (items).');
  const books = {};
  d.items.forEach((it, i) => {
    const at = 'Толкование ' + (i + 1) + ': ';
    const v = Array.isArray(it.v) ? it.v : [it.v];
    if (!Number.isInteger(it.b) || it.b < 1 || it.b > 66) err(at + 'книга b — число от 1 до 66.');
    if (!Number.isInteger(it.c) || it.c < 1) err(at + 'глава c — число от 1.');
    if (v.length < 1 || v.length > 2 || !v.every(n => Number.isInteger(n) && n >= 1) || (v[1] != null && v[1] < v[0])) err(at + 'стихи v — число или [от, до].');
    if (typeof it.text !== 'string' || !it.text.trim() || it.text.length > 20000) err(at + 'text — непустой текст не длиннее 20 000 знаков.');
    if (it.t != null && (!Number.isInteger(it.t) || it.t < 0 || it.t > 86400)) err(at + 't — секунды от начала видео.');
    const e = [v[0], v[1] == null ? v[0] : v[1], it.text.split(/\n+/).map(x => bqEsc(x.trim())).filter(Boolean), String(it.title || '').slice(0, 160)];
    if (it.t != null) e.push(it.t);
    const bk = books[it.b] = books[it.b] || {};
    (bk[it.c] = bk[it.c] || []).push(e);
  });
  Object.values(books).forEach(bk => Object.values(bk).forEach(list => list.sort((a, b) => a[0] - b[0] || a[1] - b[1])));
  return { meta:{ name, short, own:true, video }, books };
}

/* ----- хранилище своих: IndexedDB этого браузера ----- */
function commDB(){
  if (!COMM.db) COMM.db = new Promise((ok, no) => {
    if (!window.indexedDB) return no(new Error('нет IndexedDB'));
    const r = indexedDB.open('crosspect-bible', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('comm');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return COMM.db;
}
const idb = (mode, f) => commDB().then(db => new Promise((ok, no) => {
  const tx = db.transaction('comm', mode), req = f(tx.objectStore('comm'));
  tx.oncomplete = () => ok(req && req.result);
  tx.onerror = tx.onabort = () => no(tx.error);
}));
const idbGet = k => idb('readonly', s => s.get(k));
const idbKeys = () => idb('readonly', s => s.getAllKeys());
async function idbPutAll(pairs){
  await idb('readwrite', s => { pairs.forEach(([k, v]) => s.put(v, k)); });
}
async function idbDeleteMine(id){
  const keys = (await idbKeys()).filter(k => k === 'm:' + id || String(k).startsWith('b:' + id + ':'));
  await idb('readwrite', s => { keys.forEach(k => s.delete(k)); });
}
async function loadMine(){
  let keys;
  try { keys = await idbKeys(); } catch(e){ return []; }   // нет хранилища (приватное окно) — своих нет
  const metas = await Promise.all(keys.filter(k => String(k).startsWith('m:')).map(k => idbGet(k)));
  return metas.filter(Boolean).sort((a, b) => a.added - b.added);
}

/* ----- источники и книги ----- */
const commFile = path => fetch(BV_DATA + 'comm/' + path + '?v=' + BV_BUILD).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
const commIndexNow = () => ready(COMM.cache, 'index', () => commFile('index.json').then(d => d.sources || []));
const commMineNow = () => ready(COMM.cache, 'mine', loadMine);
/* Все источники: встроенные, потом свои. null — ещё грузятся */
function commSources(){
  const built = commIndexNow(), mine = commMineNow();
  if (!built || !mine) return null;
  return built.map(s => Object.assign({}, s, { mine:false })).concat(mine.map(m => Object.assign({ id:m.id, books:m.books, mine:true }, m)));
}
/* Книга источника или undefined, пока грузится; {} — в источнике этой книги нет */
function commBookNow(src, b){
  if (!src.books.includes(b)) return {};
  return ready(COMM.cache, src.id + '/' + b, () => src.mine ? idbGet('b:' + src.id + ':' + b).then(d => d || {}) : commFile(src.id + '/b' + b + '.json'));
}
const commFailed = (src, b) => !!FAILED[src.id + '/' + b];

/* ----- показ ----- */
const commUnesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function commNodes(s){
  const root = document.createDocumentFragment(), stack = [root];
  s.split(/(<\/?[ibu]>|<br>)/).forEach(tok => {
    if (!tok) return;
    const m = /^<(\/?)([ibu]|br)>$/.exec(tok);
    if (!m) stack[stack.length - 1].appendChild(document.createTextNode(commUnesc(tok)));
    else if (m[2] === 'br') stack[stack.length - 1].appendChild(document.createElement('br'));
    else if (m[1]){ if (stack.length > 1) stack.pop(); }
    else { const el = document.createElement(m[2]); stack[stack.length - 1].appendChild(el); stack.push(el); }
  });
  return root;
}
const commPlain = s => commUnesc(s.replace(/<br>/g, '\n').replace(/<\/?[ibu]>/g, ''));
const stamp = t => { const h2 = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h2 ? h2 + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
function videoAt(url, t){
  try { const u = new URL(url); u.searchParams.set('t', t + 's'); return u.href; } catch(e){ return url; }
}
const commRange = (b, c, e, place) => {
  const t = TR.byId[SYN] ? SYN : place.t, n = Math.min(e[1] - e[0], 200);
  if (!c) return 'Введение · ' + bookRefName(t, b);
  return placeRef(t, b, c, e[0] ? Array.from({ length:n + 1 }, (_, i) => e[0] + i) : []);
};
function commCard(src, place, c, e){
  const id = src.id + ':' + c + ':' + e[0] + '-' + e[1], paras = e[2];
  const long = !COMM.open.has(id) && paras.join('').length > COMM_MAX_CHARS && paras.length > 1;
  let shown = paras;
  if (long){ let n = 0; shown = paras.filter((p, i) => i === 0 || (n += paras[i - 1].length) < COMM_MAX_CHARS * 0.6); }
  return h('article', { class:'cm-card' + (src.own ? ' own' : ''), 'data-src':src.id },
    h('div', { class:'cm-h' },
      h('span', { class:'cm-ref', text:commRange(place.b, c, e, place) }),
      h('span', { class:'cm-src', text:src.short || src.name }),
      e[4] != null && src.video ? h('a', { class:'cm-time', href:videoAt(src.video, e[4]), target:'_blank', rel:'noopener', title:'Открыть видео на этом месте' }, '▶ ' + stamp(e[4])) : null),
    e[3] ? h('div', { class:'cm-title', text:e[3] }) : null,
    shown.map(p => { const el = h('p', { class:'cm-p' }); el.appendChild(commNodes(p)); return el; }),
    long ? h('button', { type:'button', class:'link cm-more', onclick:() => { COMM.open.add(id); repaintSides(); } },
      'Показать полностью (ещё ' + (paras.length - shown.length) + ' ' + (paras.length - shown.length === 1 ? 'абзац' : 'абзацев') + ')') : null);
}
/* Стихи выделения (Синодальный) → { cards:[{src,c,e}], loading, failed, extra:{intro,chap} } */
function commCollect(srcs, place, refs){
  const cards = [], seen = new Set(), extra = [];
  let loading = false, failed = false;
  const c0 = refs.length ? +refs[0].split(':')[0] : place.c;
  srcs.forEach((src, si) => {
    const book = commBookNow(src, place.b);
    if (commFailed(src, place.b)){ failed = true; return; }
    if (!book){ loading = true; return; }
    refs.forEach(r => {
      const [c, v] = r.split(':').map(Number);
      (book[c] || []).filter(e => e[0] > 0 && e[0] <= v && v <= e[1]).forEach(e => {
        const k = src.id + ':' + c + ':' + e[0] + '-' + e[1];
        if (!seen.has(k)){ seen.add(k); cards.push({ src, si, c, e }); }
      });
    });
    const intro = (book[0] || []).filter(e => e[2].length), chap = (book[c0] || []).filter(e => e[0] === 0 && e[2].length);
    if (intro.length) extra.push({ key:'intro:' + src.id + ':' + place.b, label:'Введение к книге', src, c:0, list:intro });
    if (chap.length) extra.push({ key:'chap:' + src.id + ':' + place.b + ':' + c0, label:'К главе ' + c0, src, c:c0, list:chap });
  });
  cards.sort((a, b) => a.c - b.c || a.e[0] - b.e[0] || a.si - b.si);
  return { cards, loading, failed, extra };
}
function commBody(place){
  const srcs = commSources();
  if (!srcs){
    const bad = FAILED.index;
    return h('p', { class:'cmp-msg' }, bad ? ['Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить')] : 'Загружаю…');
  }
  const on = srcs.filter(s => !COMM.off.has(s.id));
  const chips = h('div', { class:'cm-chips', role:'group', 'aria-label':'Источники' }, srcs.map(s =>
    h('button', { type:'button', class:'cm-chip' + (COMM.off.has(s.id) ? '' : ' on') + (s.own ? ' own' : ''), 'aria-pressed':String(!COMM.off.has(s.id)),
      title:s.own ? 'Ваши толкования — видны только вам' : s.name + (s.years ? ', ' + s.years : ''),
      onclick:() => { if (COMM.off.has(s.id)) COMM.off.delete(s.id); else if (on.length > 1) COMM.off.add(s.id); repaintSides(); } }, s.short || s.name)));
  let body;
  if (!place) body = h('p', { class:'cmp-msg cmp-empty', text:'Нажмите на стих в тексте или протяните по нескольким.' });
  else {
    const so = synOf(place);
    if (so.state === 'error') body = h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
    else if (so.state === 'wait') body = h('p', { class:'cmp-msg', text:'Загружаю…' });
    else {
      const refs = so.syn.slice(0, COMM_MAX_VERSES), got = commCollect(on, place, refs);
      const extras = got.extra.map(x => {
        const open = COMM.open.has(x.key);
        return h('div', { class:'cm-extra' },
          h('button', { type:'button', class:'cm-xb' + (open ? ' on' : ''), 'aria-expanded':String(open), onclick:() => { if (open) COMM.open.delete(x.key); else COMM.open.add(x.key); repaintSides(); } },
            x.label + (on.length > 1 ? ' · ' + (x.src.short || x.src.name) : ''), h('span', { class:'caret', text:open ? '▴' : '▾' })),
          open ? x.list.map(e => commCard(x.src, place, x.c, e)) : null);
      });
      body = h('div', { class:'cm-list' },
        got.failed ? h('p', { class:'cmp-warn' }, 'Часть толкований не загрузилась. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить')) : null,
        got.cards.map(x => commCard(x.src, place, x.c, x.e)),
        !got.cards.length && !got.loading ? h('p', { class:'cmp-msg', text:'К этому месту в выбранных источниках толкований нет.' }) : null,
        got.loading ? h('p', { class:'cmp-msg', text:'Загружаю…' }) : null,
        so.syn.length > refs.length ? h('p', { class:'cmp-msg', text:'Показаны толкования к первым ' + COMM_MAX_VERSES + ' стихам. Выделите отрывок короче.' }) : null,
        extras);
    }
  }
  return h('div', { class:'comm' }, chips, body, commManage(srcs), h('p', { class:'o-src', text:'Лопухин: «Толковая Библия, или Комментарий на все книги Священного Писания» под ред. А. П. Лопухина и его преемников, 1904–1913. Нумерация стихов — по Синодальному переводу.' }));
}

/* ----- свои модули: загрузка и удаление ----- */
function commManage(srcs){
  const mine = srcs.filter(s => s.mine);
  return h('details', { class:'cm-mine', open:COMM.mineOpen || mine.length ? '' : null, ontoggle:e => { COMM.mineOpen = e.currentTarget.open; } },
    h('summary', { text:'Мои модули и толкования' + (mine.length ? ' · ' + mine.length : '') }),
    h('p', { class:'cm-note', text:'Загруженное хранится только в этом браузере и видно только вам.' }),
    mine.map(s => h('div', { class:'cm-row' },
      h('span', { class:'cm-rn', text:s.name + (s.own ? ' (свои)' : '') }),
      h('button', { type:'button', class:'link', onclick:() => commRemove(s) }, 'Убрать'))),
    h('div', { class:'cm-btns' },
      h('button', { type:'button', class:'btn', disabled:COMM.busy, onclick:() => pickFiles({ webkitdirectory:true }) }, 'Папка модуля BibleQuote'),
      h('button', { type:'button', class:'btn', disabled:COMM.busy, onclick:() => pickFiles({ accept:'.json,.ini,.htm,.html,.sqlite3' }) }, 'Файл «своих толкований»')));
}
function pickFiles(opts){
  const i = document.createElement('input');
  i.type = 'file'; i.multiple = true; i.hidden = true;
  Object.keys(opts).forEach(k => { i[k] = opts[k]; });
  i.onchange = () => { const fs = [...i.files]; i.remove(); if (fs.length) commImport(fs); };
  document.body.appendChild(i);
  i.click();
}
const baseName = f => String(f.name || '').toLowerCase();
async function commImport(files){
  if (COMM.busy) return;
  COMM.busy = true; repaintSides();
  try {
    if (files.reduce((n, f) => n + f.size, 0) > COMM_MAX_FILE) throw new Error('Модуль больше 200 МБ — не загружаю.');
    const ini = files.find(f => baseName(f) === 'bibleqt.ini'), json = files.find(f => /\.json$/i.test(f.name));
    let made;
    if (ini) made = await importBQ(ini, files);
    else if (json) made = await importOwn(json);
    else if (files.some(f => /\.sqlite3?$/i.test(f.name))) throw new Error('Модули MyBible (.SQLite3) пока не поддерживаются. Нужна папка модуля BibleQuote (в ней bibleqt.ini) или файл «своих толкований».');
    else throw new Error('Не нашёл ни bibleqt.ini, ни файла .json. Выберите папку модуля BibleQuote целиком.');
    await idbPutAll(made.pairs);
    delete COMM.cache.mine;
    toast('Загружено: ' + made.meta.name + '.');
  } catch(e){
    toast(e && e.message ? e.message : 'Не удалось загрузить.');
  } finally {
    COMM.busy = false; repaintSides();
  }
}
const newId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
async function importOwn(file){
  if (file.size > 5e6) throw new Error('Файл больше 5 МБ.');
  let d;
  try { d = JSON.parse(await file.text()); } catch(e){ throw new Error('Файл не читается как JSON.'); }
  const r = ownToBooks(d), id = newId();
  const meta = Object.assign({ id, books:Object.keys(r.books).map(Number).sort((a, b) => a - b), added:Date.now() }, r.meta);
  return { meta, pairs:[['m:' + id, meta]].concat(Object.keys(r.books).map(b => ['b:' + id + ':' + b, r.books[b]])) };
}
async function importBQ(iniFile, files){
  const ini = parseBQIni(bqDecode(await iniFile.arrayBuffer()));
  if (!ini.books.length) throw new Error('В bibleqt.ini нет ни одной книги.');
  const byName = {};
  files.forEach(f => { byName[baseName(f)] = f; });
  const id = newId(), pairs = [], have = [];
  for (let i = 0; i < ini.books.length; i++){
    const bk = ini.books[i], b = bqBookNumber(bk, i, ini.books.length), f = byName[String(bk.path || '').toLowerCase()];
    if (!b || !f || have.includes(b)) continue;
    const data = parseBQBook(bqDecode(await f.arrayBuffer()), !/^n/i.test(ini.head.ChapterZero || 'Y'));
    if (!Object.keys(data).length) continue;
    pairs.push(['b:' + id + ':' + b, data]); have.push(b);
  }
  if (!have.length) throw new Error('Не нашёл в папке файлов книг модуля. Выберите папку целиком, вместе с .htm.');
  const name = (ini.head.BibleName || iniFile.name).slice(0, 80), short = (ini.head.BibleShortName || name).slice(0, 24);
  const meta = { id, name, short, own:false, books:have.sort((a, b) => a - b), added:Date.now() };
  return { meta, pairs:[['m:' + id, meta]].concat(pairs) };
}
async function commRemove(s){
  try { await idbDeleteMine(s.id); } catch(e){ toast('Не удалось убрать.'); return; }
  COMM.off.delete(s.id);
  Object.keys(COMM.cache).forEach(k => { if (k === 'mine' || k.startsWith(s.id + '/')) delete COMM.cache[k]; });
  repaintSides();
  toast('Убрано: ' + s.name + '.');
}

/* ----- «Копировать» в окне толкований: тексты показанных карточек со ссылкой ----- */
function copyComm(place){
  const srcs = commSources();
  if (!srcs || !place) return;
  const so = synOf(place);
  if (so.state !== 'ok') return;
  const got = commCollect(srcs.filter(s => !COMM.off.has(s.id)), place, so.syn.slice(0, COMM_MAX_VERSES));
  if (!got.cards.length) return;
  const text = got.cards.map(x => commRange(place.b, x.c, x.e, place) + ' — ' + (x.src.short || x.src.name) + '\n' + (x.e[3] ? x.e[3] + '\n' : '') + x.e[2].map(commPlain).join('\n')).join('\n\n');
  copyText(text, 'Толкования к ' + shortRef(place.t, place.b, place.c, place.v));
}
