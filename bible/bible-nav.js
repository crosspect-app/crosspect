'use strict';

/* ========= Библия: вид текста, выбор книги и главы (этапы 20.7.3, 20.7.6) =========
   Книга и глава на компьютере — плашка над основным окном (bible-tray.js) и выпадающие списки, на телефоне — список
   на весь экран. «Вид» (строки, стихи) помнится в браузере; размер текста — у каждого окна свой (bible-tray.js). */
const LINES = { tight:['Плотно', 1.45], normal:['Обычно', 1.62], loose:['Свободно', 1.85] };
const VIEW = { lines:'normal' };

function loadView(){
  const lines = LS.get('swp-bible-lines');
  VIEW.lines = LINES[lines] ? lines : 'normal';
  BV.flow = LS.get('swp-bible-flow') === '1';
  applyView();
}
/* Размер основного окна — и для страницы стиха на телефоне */
function applyView(){
  const root = document.documentElement.style;
  root.setProperty('--vsize', sizePx('main') + 'px');
  root.setProperty('--vlh', String(LINES[VIEW.lines][1]));
}

/* ----- Названия ----- */
const CH_WORD = { ru:'Глава', uk:'Розділ', pl:'Rozdział', en:'Chapter' };
const chapWord = (t, b) => b === 19 ? bookRefName(t, 19) : CH_WORD[bkLang(t)] || CH_WORD.ru;
const chapTitle = (t, b, c) => chapWord(t, b) + ' ' + c;
/* Заголовок над главой: по-русски Евангелия — полным названием */
const headBook = (t, b) => bkLang(t) === 'ru' && b >= 40 && b <= 43 ? 'Евангелие о' + bookName(t, b).slice(1) : bookName(t, b);
const listName = b => bookName(BV.t, b).replace(/^(\d) /, '$1\u00a0');
const chapCount = (b, n) => n + ' ' + (b === 19 ? plural(n, 'псалом', 'псалма', 'псалмов') : plural(n, 'глава', 'главы', 'глав'));

const BOOK_GROUPS = [
  { nt:false, title:'Ветхий Завет', groups:[['Закон', BOOK_ORDER_OT.slice(0, 5)], ['История', BOOK_ORDER_OT.slice(5, 17)], ['Поэзия', BOOK_ORDER_OT.slice(17, 22)],
    ['Большие пророки', BOOK_ORDER_OT.slice(22, 27)], ['Малые пророки', BOOK_ORDER_OT.slice(27)]] },
  { nt:true, title:'Новый Завет', groups:[['Евангелия', BOOK_ORDER_NT.slice(0, 4)], ['Деяния', BOOK_ORDER_NT.slice(4, 5)],
    ['Послания', BOOK_ORDER_NT.slice(5, -1)], ['Откровение', BOOK_ORDER_NT.slice(-1)]] }
];

/* ----- Общее для списков книг ----- */
function openBooks(){
  BV.menu = false;
  BV.list.at = 0;   // список открывается на текущей книге
  openPop('books');
}
function openPop(kind, arg){
  const same = BV.pop && BV.pop.kind === kind && (kind === 'chapters' ? !arg : BV.pop.i === arg);
  BV.pop = same ? null : { kind, book:kind === 'chapters' && arg ? arg : BV.b, i:arg, q:'' };
  BV.menu = false;
  render();
  const f = document.querySelector('.pop .bl-find');
  if (f && !tapMode()) f.focus();
}
function closePop(){ BV.pop = null; render(); }
function pickChapter(b, c, v){
  BV.pop = null; BV.list.q = '';
  if (b === BV.b && c === BV.c && !(v && v.length)){ render(); return; }
  remember(b, c, v);
  go(BV.t, b, c, v || []);
}
const foundBooks = q => q.trim() ? new Set(findPlaces(BV.t, q).map(x => x.b)) : null;
/* Enter в поиске: место («ин 3:16») открывается сразу, книга без главы — через onBook */
function pickFound(q, onBook){
  const hit = findPlaces(BV.t, q).find(x => (BV.idx || {})[x.b]);
  if (!hit) return;
  const chs = chaptersOf(BV.idx, hit.b);
  if (hit.c) pickChapter(hit.b, chs.includes(hit.c) ? hit.c : chs[chs.length - 1], hit.v);
  else if (chs.length === 1) pickChapter(hit.b, chs[0]);
  else onBook(hit.b);
}
const findInput = (value, onInput, onEnter) => h('input', { type:'search', class:'bl-find', placeholder:'Книга или место: ин 3:16', 'aria-label':'Найти книгу или место',
  value, oninput:e => onInput(e.target.value), onkeydown:e => { if (e.key === 'Enter') onEnter(); } });
function bookButton(b, open, onclick){
  const has = !!(BV.idx || {})[b];
  return h('button', { type:'button', class:'bk' + (b === BV.b ? ' on' : '') + (b === open ? ' open' : '') + (has ? '' : ' off'),
    disabled:!has, title:has ? null : 'Нет в этом переводе', 'data-b':String(b), onclick }, listName(b));
}
const chapterGrid = b => h('div', { class:'ch-grid' }, chaptersOf(BV.idx || {}, b).map(c =>
  h('button', { type:'button', class:'ch' + (b === BV.b && c === BV.c ? ' on' : ''), onclick:() => pickChapter(b, c) }, String(c))));
const seg = (label, items, cur, pick) => h('div', { class:'seg', role:'group', 'aria-label':label }, items.map(([id, name]) =>
  h('button', { type:'button', class:'seg-b' + (id === cur ? ' on' : ''), 'aria-pressed':String(id === cur), onclick:() => pick(id) }, name)));

/* ----- Список книг столбцом: панель слева и телефон. У открытой книги — сетка глав ----- */
function listState(){
  if (BV.list.at !== BV.b) BV.list = { at:BV.b, open:BV.b, nt:isNT(BV.b), q:'', shown:false };
  return BV.list;
}
function bookList(){
  const s = listState();
  return h('div', { class:'bl' },
    findInput(s.q, q => {
      s.q = q;
      const f = foundBooks(q);
      s.open = !f ? BV.b : f.size === 1 ? f.values().next().value : 0;
      repaintList();
    }, () => pickFound(s.q, b => { Object.assign(s, { open:b, nt:isNT(b), q:'' }); const i = document.querySelector('.bl-find'); if (i) i.value = ''; repaintList(true); })),
    listBody());
}
function listBody(){
  const s = listState(), found = foundBooks(s.q);
  const parts = BOOK_GROUPS.filter(t => found || t.nt === s.nt);
  const items = parts.map(t => t.groups.map(([title, list]) => {
    const books = list.filter(b => !found || found.has(b));
    if (!books.length) return null;
    return h('section', { class:'bl-group' }, h('h3', { text:title }),
      books.map(b => [bookButton(b, s.open, () => toggleBook(b)), b === s.open && (BV.idx || {})[b] ? chapterGrid(b) : null]));
  }));
  return h('div', { class:'bl-body' },
    found ? null : seg('Завет', BOOK_GROUPS.map(t => [t.nt, t.title]), s.nt, nt => { s.nt = nt; repaintList(true); }),
    h('div', { class:'bl-scroll' }, found && !found.size ? h('p', { class:'vt-msg', text:'Такой книги нет' }) : items));
}
function toggleBook(b){
  const chs = chaptersOf(BV.idx || {}, b);
  if (chs.length === 1){ pickChapter(b, chs[0]); return; }
  const s = listState();
  s.open = s.open === b ? 0 : b;
  repaintList(true);
}
/* Перерисовать только список (поле поиска не теряет фокус); reveal — показать открытую книгу */
function repaintList(reveal){
  const old = document.querySelector('.bl-body');
  if (!old) return;
  const keep = old.querySelector('.bl-scroll').scrollTop;
  const nu = listBody();
  old.replaceWith(nu);
  const sc = nu.querySelector('.bl-scroll');
  sc.scrollTop = keep;
  if (reveal) revealBook(sc);
}
function revealBook(sc){
  const el = sc.querySelector('.bk.open') || sc.querySelector('.bk.on');
  if (!el){ sc.scrollTop = 0; return; }
  const top = el.offsetTop, bottom = (el.nextElementSibling && el.nextElementSibling.classList.contains('ch-grid') ? el.nextElementSibling : el);
  const end = bottom.offsetTop + bottom.offsetHeight;
  if (top < sc.scrollTop || end > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, top - 36);
}
/* После render(): прокрутка списка сохраняется, а при смене книги — показывает её */
function restoreList(keep){
  const sc = document.querySelector('.bl-scroll');
  if (!sc) return;
  const s = BV.list;
  if (s.shown && keep != null) sc.scrollTop = keep;
  else if (BV.idx){ revealBook(sc); s.shown = true; }
}

/* ----- «Сверху»: все книги двумя столбцами ----- */
function bookColumns(){
  const p = BV.pop, found = foundBooks(p.q);
  const pick = b => {
    const chs = chaptersOf(BV.idx || {}, b);
    if (chs.length === 1) pickChapter(b, chs[0]); else openPop('chapters', b);
  };
  const cols = BOOK_GROUPS.map(t => {
    const groups = t.groups.map(([title, list]) => {
      const books = list.filter(b => !found || found.has(b));
      return books.length ? h('div', { class:'bk-group' }, h('h4', { text:title }), h('div', { class:'bk-chips' }, books.map(b => bookButton(b, 0, () => pick(b))))) : null;
    }).filter(Boolean);
    return groups.length ? h('section', { class:'bk-col' }, h('h3', { text:t.title }), groups) : null;
  }).filter(Boolean);
  return h('div', { class:'pop-body' }, cols.length ? h('div', { class:'bk-cols' }, cols) : h('p', { class:'vt-msg', text:'Такой книги нет' }));
}
function booksPop(){
  const p = BV.pop;
  return [findInput(p.q, q => { p.q = q; const old = document.querySelector('.pop-body'); if (old) old.replaceWith(bookColumns()); },
    () => pickFound(p.q, b => openPop('chapters', b))), bookColumns()];
}
function chaptersPop(){
  const b = BV.pop.book, n = chaptersOf(BV.idx || {}, b).length;
  return [h('h3', { class:'pop-title' }, bookName(BV.t, b) + ' · ' + chapCount(b, n)), h('div', { class:'pop-body' }, chapterGrid(b))];
}

/* ----- «Вид»: строки и стихи; на телефоне («Aa») — и размер текста ----- */
function aaPanel(){
  const row = (label, control) => h('div', { class:'aa-row' }, h('span', { class:'aa-label', text:label }), control);
  const cur = sizeOf('main');
  return h('div', { class:'aa' },
    narrow() ? row('Размер текста', h('div', { class:'szc szc-ph', role:'group', 'aria-label':'Размер текста' },
      h('button', { type:'button', class:'szc-pm', 'aria-label':'Мельче', disabled:cur <= 0, onclick:() => setWinSize('main', cur - 1) }, '−'),
      SIZE_LV.map((k, i) => h('button', { type:'button', class:'szc-d' + (i === cur ? ' on' : '') + (i === SIZE_MID ? ' mid' : ''), 'aria-label':'Размер ' + Math.round(k * 100) + ' %',
        'aria-pressed':String(i === cur), onclick:() => setWinSize('main', i) }, h('i', { style:'width:' + (5 + i * 1.4) + 'px;height:' + (5 + i * 1.4) + 'px' }))),
      h('button', { type:'button', class:'szc-pm', 'aria-label':'Крупнее', disabled:cur >= SIZE_LV.length - 1, onclick:() => setWinSize('main', cur + 1) }, '+'))) : null,
    row('Строки', seg('Строки', Object.keys(LINES).map(id => [id, LINES[id][0]]), VIEW.lines,
      id => { VIEW.lines = id; LS.set('swp-bible-lines', id); applyView(); render(); })),
    row('Стихи', seg('Стихи', [[false, 'С новой строки'], [true, 'Сплошным текстом']], BV.flow,
      flow => { BV.flow = flow; LS.set('swp-bible-flow', flow ? '1' : '0'); render(); })));
}

/* ----- Выпадающие списки (компьютер) и окна на телефоне ----- */
const POP_ANCHOR = { books:'.plq-book', chapters:'.plq-ch', aa:'.bt-view', win:'.wh-add', addtr:'.win.side .cmp-add', ctr:'.wh-ctr' };
const POP_TITLE = { books:'Книга', chapters:'Глава', aa:'Вид текста', win:'Окно', addtr:'Добавить перевод', ctr:'Перевод' };
const POP_RIGHT = { aa:true, win:true };
/* Переводы по языкам: для «＋ Добавить перевод» и перевода «Главы» */
function trPop(isOn, pick, inList){
  return h('div', { class:'pop-body' }, TR.groups.map(([g, name]) => {
    const items = TR.list.filter(t => t.group === g && t.id !== BV.t);   // перевод основного окна здесь не предлагается
    return items.length ? h('section', { class:'tr-group' }, h('h3', { text:name }), items.map(t => {
      const on = isOn(t.id);
      return h('button', { type:'button', class:'tr-row' + (on ? ' on' : ''), 'aria-pressed':String(on), disabled:inList && on, onclick:() => pick(t.id) },
        h('span', { class:'tr-name', text:t.label }), inList && on ? h('span', { class:'tr-note', text:'в списке' }) : null);
    })) : null;
  }));
}
const WIN_NOTE = { tr:'стих или глава в других переводах', comm:'язык оригинала и толкования', book:'структура книги, введение, заметки', chron:'время событий и люди', syn:'Евангелия рядом, событие за событием' };
function popContent(p){
  if (p.kind === 'aa') return aaPanel();
  if (p.kind === 'books') return booksPop();
  if (p.kind === 'chapters') return chaptersPop();
  if (p.kind === 'win') return h('div', { class:'win-pick' }, freeKinds().map(k => h('button', { type:'button', class:'tr-row', onclick:() => addSide(k) },
    h('span', { class:'tr-name', text:KINDS[k] }), h('span', { class:'tr-note', text:WIN_NOTE[k] }))));
  if (p.kind === 'addtr') return trPop(id => SIDE.cmp.includes(id), id => { BV.pop = null; addTr(id); render(); }, true);
  const w = SIDE.wins[p.i];
  return w ? trPop(id => id === chapTr(w), id => setChapTr(p.i, id), false) : null;
}
function popEl(){
  const p = BV.pop;
  if (!p) return null;
  const outside = e => { if (e.target === e.currentTarget) closePop(); };
  if (narrow()){
    if (p.kind === 'aa') return h('div', { class:'sheet-wrap bottom', onclick:outside },
      h('div', { class:'sheet low', role:'dialog', 'aria-label':POP_TITLE.aa }, h('div', { class:'sh-grab', 'aria-hidden':'true' }), aaPanel()));
    return h('div', { class:'sheet-wrap' }, h('div', { class:'sheet books', role:'dialog', 'aria-label':'Книга и глава' },
      h('div', { class:'sh-head' }, h('button', { type:'button', class:'sh-x', 'aria-label':'Закрыть', onclick:closePop }, '✕'), h('h2', { text:'Книга и глава' })),
      bookList()));
  }
  return h('div', { class:'pop-wrap', onclick:outside },
    h('div', { class:'pop pop-' + p.kind, role:'dialog', 'aria-label':POP_TITLE[p.kind] },
      popContent(p)));
}
/* Поставить выпадающий список под его кнопкой, не выходя за край окна */
function placePop(){
  const pop = document.querySelector('.pop');
  if (!pop || !BV.pop) return;
  const anchor = document.querySelector(POP_ANCHOR[BV.pop.kind]);
  const r = anchor ? anchor.getBoundingClientRect() : { left:14, right:window.innerWidth - 14, bottom:110 };
  const w = pop.offsetWidth, left = POP_RIGHT[BV.pop.kind] ? r.right - w : r.left;
  pop.style.left = Math.max(8, Math.min(left, window.innerWidth - w - 8)) + 'px';
  const below = window.innerHeight - r.bottom - 20, above = r.top - 20;
  if (below < 260 && above > below){   // у нижнего края — над кнопкой
    pop.style.maxHeight = above + 'px';
    pop.style.top = Math.max(12, r.top - 8 - Math.min(pop.scrollHeight, above)) + 'px';
  } else {
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.maxHeight = below + 'px';
  }
}
window.addEventListener('resize', () => {
  if (typeof BV === 'undefined') return;   // bible-app.js ещё грузится: окно уже могло сменить размер
  if (BV.pop && !narrow()) placePop();
});
/* Перешли через границу «телефон» — перерисовать */
window.matchMedia('(max-width:760px)').addEventListener('change', () => {
  if (AUTH.mode !== 'in') return;
  BV.pop = null; BV.list.shown = false; render();
});

/* ----- Шапка основного окна (20.7.6): только действия; жёлтая линия сверху — основное окно ----- */
function mainHead(){
  return h('div', { class:'wh' }, h('div', { class:'sp' }), winActs('main', mainPlace(), copySel), h('div', { class:'prog', 'aria-hidden':'true' }));
}
