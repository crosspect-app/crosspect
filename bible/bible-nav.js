'use strict';

/* ========= Библия: настройки чтения «Aa», выбор книги и главы (этап 20.7.3) =========
   Выбор книги на компьютере: «Сверху» (кнопки в шапке окна, выпадающие списки) или «Слева» (постоянная панель
   с книгами), вариант выбирается в «Aa». На телефоне — список на весь экран. Всё помнится в браузере. */
const SIZE_MIN = 14, SIZE_MAX = 26, SIZE_DEFAULT = 17;
const LINES = { tight:['Плотно', 1.45], normal:['Обычно', 1.62], loose:['Свободно', 1.85] };
const VIEW = { size:SIZE_DEFAULT, lines:'normal', nav:'top' };
const wideQuery = window.matchMedia('(min-width:1000px)');   // у́же — панели слева не хватает места
const sideNav = () => VIEW.nav === 'side' && wideQuery.matches;

function loadView(){
  const size = parseInt(LS.get('swp-bible-size') || '', 10), lines = LS.get('swp-bible-lines');
  VIEW.size = size >= SIZE_MIN && size <= SIZE_MAX ? size : SIZE_DEFAULT;
  VIEW.lines = LINES[lines] ? lines : 'normal';
  VIEW.nav = LS.get('swp-bible-nav') === 'side' ? 'side' : 'top';
  BV.flow = LS.get('swp-bible-flow') === '1';
  applyView();
}
function applyView(){
  const root = document.documentElement.style;
  root.setProperty('--vsize', VIEW.size + 'px');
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
  if (!narrow() && sideNav()){ BV.pop = null; render(); const f = document.querySelector('.bl-find'); if (f) f.focus(); return; }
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

/* ----- «Aa»: размер, строки, стихи, выбор книги ----- */
function setSize(n){
  VIEW.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, n));
  LS.set('swp-bible-size', String(VIEW.size));
  applyView();
  // без render(): ползунок не должен пересоздаваться, пока его тянут
  const val = document.querySelector('.aa-val'), range = document.querySelector('.aa-range');
  if (val) val.textContent = String(VIEW.size);
  if (range){ range.value = String(VIEW.size); range.style.setProperty('--fill', (VIEW.size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN) * 100 + '%'); }
  const minus = document.querySelector('.aa-minus'), plus = document.querySelector('.aa-plus');
  if (minus) minus.disabled = VIEW.size <= SIZE_MIN;
  if (plus) plus.disabled = VIEW.size >= SIZE_MAX;
}
function aaPanel(){
  const row = (label, control) => h('div', { class:'aa-row' }, h('span', { class:'aa-label', text:label }), control);
  const fill = (VIEW.size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN) * 100;
  return h('div', { class:'aa' },
    row('Размер текста', h('div', { class:'aa-step' },
      h('button', { type:'button', class:'aa-minus', 'aria-label':'Меньше', disabled:VIEW.size <= SIZE_MIN, onclick:() => setSize(VIEW.size - 1) }, '−'),
      h('span', { class:'aa-val', text:String(VIEW.size) }),
      h('button', { type:'button', class:'aa-plus', 'aria-label':'Крупнее', disabled:VIEW.size >= SIZE_MAX, onclick:() => setSize(VIEW.size + 1) }, '+'))),
    h('input', { type:'range', class:'aa-range', min:String(SIZE_MIN), max:String(SIZE_MAX), step:'1', value:String(VIEW.size), style:'--fill:' + fill + '%',
      'aria-label':'Размер текста', oninput:e => setSize(+e.target.value) }),
    h('div', { class:'aa-scale', 'aria-hidden':'true' }, h('span', { text:'А' }), h('span', { text:'А' })),
    row('Строки', seg('Строки', Object.keys(LINES).map(id => [id, LINES[id][0]]), VIEW.lines,
      id => { VIEW.lines = id; LS.set('swp-bible-lines', id); applyView(); render(); })),
    row('Стихи', seg('Стихи', [[false, 'С новой строки'], [true, 'Сплошным текстом']], BV.flow,
      flow => { BV.flow = flow; LS.set('swp-bible-flow', flow ? '1' : '0'); render(); })),
    !narrow() && wideQuery.matches ? row('Выбор книги', seg('Выбор книги', [['top', 'Сверху'], ['side', 'Слева']], VIEW.nav,
      nav => { VIEW.nav = nav; LS.set('swp-bible-nav', nav); BV.list.shown = false; render(); })) : null);
}

/* ----- Выпадающие списки (компьютер) и окна на телефоне ----- */
const POP_ANCHOR = { books:'.wh-book', chapters:'.wh-ch', aa:'.wh-aa', win:'.wh-add', addtr:'.win.side .cmp-add', ctr:'.wh-ctr' };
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
function popContent(p){
  if (p.kind === 'aa') return aaPanel();
  if (p.kind === 'books') return booksPop();
  if (p.kind === 'chapters') return chaptersPop();
  if (p.kind === 'win') return h('div', { class:'win-pick' }, freeKinds().map(k => h('button', { type:'button', class:'tr-row', onclick:() => addSide(k) },
    h('span', { class:'tr-name', text:KINDS[k] }), h('span', { class:'tr-note', text:k === 'tr' ? 'стих или глава в других переводах' : 'язык оригинала: подстрочник, разбор слова, все места' }))));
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
window.addEventListener('resize', () => { if (BV.pop && !narrow()) placePop(); });
/* Перешли через границу «телефон» или «хватает места для панели слева» — перерисовать */
[window.matchMedia('(max-width:760px)'), wideQuery].forEach(q => q.addEventListener('change', () => {
  if (AUTH.mode !== 'in') return;
  BV.pop = null; BV.list.shown = false; render();
}));

/* ----- Шапка окна чтения: переходы по главам, книга, глава, перевод, «Aa» ----- */
function chapterButton(dir){
  const n = BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir);
  if (!n) return h('span', { class:'wh-step none' });
  const text = n.b === BV.b ? chapTitle(BV.t, n.b, n.c) : bookName(BV.t, n.b) + ' ' + n.c;
  const label = dir < 0 ? 'Предыдущая глава' : 'Следующая глава';
  return h('button', { type:'button', class:'wh-step ' + (dir < 0 ? 'prev' : 'next'), 'aria-label':label, title:label + ': ' + text + (dir < 0 ? ' (←)' : ' (→)'), onclick:() => step(dir) },
    dir < 0 ? h('span', { class:'st-arrow', text:'‹' }) : null, h('span', { class:'st-text', text }), dir > 0 ? h('span', { class:'st-arrow', text:'›' }) : null);
}
/* Строка управления над окнами (20.7.4, вариант А): переходы, книга, глава, «Aa», «＋ Окно» (нет, если открыты все окна) */
function toolBar(){
  if (narrow()) return null;
  const side = sideNav(), pk = BV.pop && BV.pop.kind;
  const aa = h('button', { type:'button', class:'wh-flow wh-aa' + (pk === 'aa' ? ' open' : ''), 'aria-haspopup':'dialog', title:'Размер и вид текста', onclick:() => openPop('aa') }, 'Aa');
  const add = freeKinds().length ? h('button', { type:'button', class:'wh-flow wh-add' + (pk === 'win' ? ' open' : ''), 'aria-haspopup':'dialog', onclick:() => openPop('win') }, '＋ Окно') : null;
  const arrow = dir => h('button', { type:'button', class:'nav-btn', 'aria-label':dir < 0 ? 'Предыдущая глава' : 'Следующая глава',
    title:dir < 0 ? 'Предыдущая глава (←)' : 'Следующая глава (→)', disabled:!(BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir)), onclick:() => step(dir) }, dir < 0 ? '‹' : '›');
  const nav = side ? [arrow(-1), h('span', { class:'wh-place', text:bookName(BV.t, BV.b) + ' ' + BV.c }), arrow(1)] : [
    chapterButton(-1), h('span', { class:'wh-sep', 'aria-hidden':'true' }),
    h('button', { type:'button', class:'wh-pick wh-book' + (pk === 'books' ? ' open' : ''), 'aria-haspopup':'dialog', onclick:() => openPop('books') },
      h('span', { class:'wh-name', text:bookName(BV.t, BV.b) }), h('span', { class:'caret', text:'▾' })),
    h('button', { type:'button', class:'wh-pick wh-ch' + (pk === 'chapters' ? ' open' : ''), 'aria-haspopup':'dialog', onclick:() => openPop('chapters') },
      h('span', { class:'wh-name' }, h('span', { class:'wh-word', text:chapWord(BV.t, BV.b) + ' ' }), String(BV.c)), h('span', { class:'caret', text:'▾' })),
    h('span', { class:'wh-sep', 'aria-hidden':'true' }), chapterButton(1)];
  return h('div', { class:'tb', role:'toolbar', 'aria-label':'Книга и глава' }, nav, h('div', { class:'sp' }), aa, add);
}
/* Шапка основного окна: перевод; жёлтая линия сверху — основное окно. Копировать — ⧉ при наведении на стих (bible-tools.js) */
function mainHead(){
  const tr = h('button', { type:'button', class:'wh-tr', 'aria-haspopup':'dialog', title:'Перевод', onclick:() => openSheet('tr') },
    h('span', { class:'wh-tr-full', text:trLabel(BV.t) }), h('span', { class:'wh-tr-abbr', text:(TR.byId[BV.t] || {}).abbr || trLabel(BV.t) }), h('span', { class:'caret', text:'▾' }));
  return h('div', { class:'wh' }, tr, h('div', { class:'sp' }), h('div', { class:'prog', 'aria-hidden':'true' }));
}
