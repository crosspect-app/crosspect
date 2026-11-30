'use strict';

/* ========= Библия: вход и окно чтения (этап 20.7.1) =========
   Вход — тот же Google, что в форме, и пускают тех же: админа и участников любого пространства (пространств и ролей
   в Библии нет). Основное окно — чтение главы: книга, глава, перевод, выделение стихов, «Копировать».
   Боковые окна и страница стиха — bible-side.js. Устройство — docs/arch/bible.md */
const BV_FIREBASE = '13.1.0';   // та же версия SDK, что FIREBASE_VERSION в js/cloud.js (сверяет тест)
const AUTH = { api:null, user:null, mode:'wait', error:'' };   // mode: wait | out | noaccess | error | in
const BV = { t:'', b:43, c:1, v:[], anchor:0, idx:null, chap:null, status:'', sheet:null, flow:false, menu:false, vpage:false };
const app = document.getElementById('app');
const inAppBrowser = () => /Telegram|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent || '');
const tapMode = () => window.matchMedia('(hover:none)').matches;   // касание: нажатие добавляет и убирает стих

/* ----- Вход ----- */
async function loadAuthAPI(){
  if (window.CROSSPECT_FAKE_API) return window.CROSSPECT_FAKE_API;   // подмена — только в тестах
  const G = 'https://www.gstatic.com/firebasejs/' + BV_FIREBASE + '/';
  const [fa, A, F, mod] = await Promise.all([import(G + 'firebase-app.js'), import(G + 'firebase-auth.js'), import(G + 'firebase-firestore.js'),
    import(new URL('../js/cloud-api.mjs?v=' + BV_BUILD, document.baseURI).href)]);
  const fb = fa.initializeApp(FIREBASE_CONFIG);
  return mod.createCloudAPI({ auth:A.getAuth(fb), db:F.getFirestore(fb), A, F });
}
async function startAuth(){
  try { AUTH.api = await loadAuthAPI(); }
  catch(e){ AUTH.mode = 'error'; AUTH.error = 'Не удалось подключиться. Проверьте интернет.'; render(); return; }
  AUTH.api.onUser(u => onUser(u));
}
async function onUser(u){
  AUTH.user = u; AUTH.error = '';
  if (!u){ AUTH.mode = 'out'; render(); return; }
  AUTH.mode = 'wait'; render();
  try {
    const ok = await hasAccess(u.email);
    if (AUTH.user !== u) return;
    AUTH.mode = ok ? 'in' : 'noaccess';
  } catch(e){ AUTH.mode = 'error'; AUTH.error = 'Не удалось проверить доступ. Проверьте интернет.'; }
  render();
  if (AUTH.mode === 'in') openReader();
}
/* Пускают админа всей формы и участника хотя бы одного пространства в любой роли */
async function hasAccess(email){
  if (AUTH.api.isAdmin && await AUTH.api.isAdmin(email)) return true;
  return (await AUTH.api.spacesOf(email)).some(m => m.role !== 'claude');   // claude — старая служебная роль без входа
}
async function signIn(){ try { await AUTH.api.signIn(); } catch(e){ if (!/popup-closed|cancelled-popup/.test((e && e.code) || '')) toast('Не получилось войти. Попробуйте ещё раз.'); } }
async function signOut(){ try { await AUTH.api.signOut(); } catch(e){} }

function renderGate(){
  const other = h('button', { type:'button', class:'btn primary', onclick:() => signOut().then(signIn) }, 'Войти через другой аккаунт');
  let body;
  if (AUTH.mode === 'wait') body = [h('p', { class:'gate-text', role:'status', text:'Проверяю вход…' })];
  else if (AUTH.mode === 'noaccess') body = [h('h1', { text:'Нет доступа' }),
    h('p', { class:'gate-text' }, 'Аккаунт ' + (AUTH.user ? AUTH.user.email : '') + ' не\u00a0подключён к\u00a0Crosspect. Войдите через другой аккаунт Google или обратитесь к\u00a0администратору (',
      h('a', { class:'gate-mail', href:'mailto:' + CONTACT_EMAIL, text:CONTACT_EMAIL }), ').'), h('div', { class:'chips' }, other)];
  else if (AUTH.mode === 'error') body = [h('h1', { text:'Нет связи' }), h('p', { class:'gate-text', text:AUTH.error }),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:() => { AUTH.mode = 'wait'; render(); AUTH.api ? onUser(AUTH.user) : startAuth(); } }, 'Повторить'))];
  else body = [h('h1', { text:'Библия' }),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary big', onclick:signIn }, 'Войти через Google')),
    inAppBrowser() ? h('p', { class:'gate-warn', text:'Похоже, страница открыта внутри Telegram или другого приложения. Google не даёт войти отсюда: откройте ссылку в Chrome или Safari.' }) : null];
  app.replaceChildren(h('div', { class:'gate' }, h('div', { class:'gate-card' },
    h('div', { class:'gate-logo' }, logoMark(), h('span', { class:'logo-t', text:'Crosspect' })), body)));
}

/* ----- Чтение ----- */
async function openReader(){
  if (!TR.list.length) await loadTranslations();
  BV.flow = LS.get('swp-bible-flow') === '1';
  loadSides();
  const last = (() => { try { return JSON.parse(LS.get('swp-bible') || 'null') || {}; } catch(e){ return {}; } })();
  const hp = readHash();
  const t = TR.byId[hp.t] ? hp.t : TR.byId[last.t] ? last.t : (TR.list[0] || {}).id;
  BV.vpage = narrow() && hp.s && hp.v.length > 0;
  if (hp.b) await go(t, hp.b, hp.c || 1, hp.v, { replace:true });
  else await go(t, last.b || 43, last.c || 1, [], { replace:true });   // в первый раз — Евангелие от Иоанна
}
/* Перейти к месту. opts: replace — не добавлять шаг в историю браузера, keepScroll — не прокручивать */
async function go(t, b, c, v, opts){
  opts = opts || {};
  const same = BV.t === t && BV.b === b && BV.c === c && BV.chap;
  Object.assign(BV, { t, b, c, v:v || [], anchor:(v && v[0]) || 0 });
  if (!same){ BV.chap = null; BV.status = 'loading'; }
  setHash(!!opts.replace || same);
  LS.set('swp-bible', JSON.stringify({ t, b, c }));
  render();
  if (same){ render(); scrollToSel(); return; }
  const slow = setTimeout(() => { if (BV.status === 'loading'){ BV.status = 'slow'; render(); } }, 300);
  try {
    const idx = await trIndex(t);
    if (BV.t !== t) return;
    BV.idx = idx;
    if (!idx[b]){ BV.status = 'nobook'; render(); return; }
    const chs = chaptersOf(idx, b);
    if (!chs.includes(c)){ BV.c = c = c > chs[chs.length - 1] ? chs[chs.length - 1] : chs[0]; setHash(true); }
    const book = await bookText(t, b);
    if (BV.t !== t || BV.b !== b || BV.c !== c) return;
    BV.chap = book[c] || [];
    BV.status = '';
  } catch(e){
    if (BV.t === t && BV.b === b) BV.status = 'error';
  } finally { clearTimeout(slow); }
  render();
  if (BV.v.length) scrollToSel(); else if (!opts.keepScroll) scrollTop();
}
/* Сменить перевод основного окна, оставшись на том же тексте: номера пересчитываются (Псалом 22 СП = Psalm 23).
   Нет книги в одном из переводов или не загрузилось — номера остаются как были */
async function switchTr(t){
  const from = BV.t, b = BV.b, c = BV.c, v = BV.v.slice();
  let nc = c, nv = v;
  try {
    const [a, z] = await Promise.all([trIndex(from), trIndex(t)]);
    if (a[b] && z[b]){
      const refs = mapVerses(a, z, b, c, v.length ? v : [1]).refs;
      if (refs.length){ nc = refs[0][0]; if (v.length) nv = refs.filter(r => r[0] === nc).map(r => r[1]); }
    }
  } catch(e){}
  if (BV.t !== from || BV.b !== b || BV.c !== c) return;   // пока грузилось, ушли в другое место
  go(t, b, nc, nv, { keepScroll:true });
}
function setHash(replace){
  const hs = hashOf(BV.t, BV.b, BV.c, BV.v) + (BV.vpage ? '&s=1' : '');
  if (location.hash === hs) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', hs);
}
window.addEventListener('popstate', () => {
  if (AUTH.mode !== 'in') return;
  const hp = readHash();
  BV.vpage = narrow() && hp.s && hp.v.length > 0;
  vpagePushed = BV.vpage;
  if (hp.b) go(TR.byId[hp.t] ? hp.t : BV.t, hp.b, hp.c || 1, hp.v, { replace:true });
});
function step(dir){
  if (!BV.idx) return;
  const n = stepChapter(BV.idx, BV.b, BV.c, dir);
  if (n) go(BV.t, n.b, n.c, []);
}

function render(){
  if (AUTH.mode !== 'in'){ document.body.classList.add('at-gate'); renderGate(); return; }
  document.body.classList.remove('at-gate');
  const scroller = winBody(), keep = scroller ? scroller.scrollTop : 0, pageKeep = window.scrollY;
  const sideKeep = Array.from(document.querySelectorAll('.win.side .wb, .vpage'), el => el.scrollTop);
  app.replaceChildren(...[topBar(), bookStrip(), h('main', { class:'bw' + (SIDE.wins.length ? ' split' : '') }, mainWindow(), sideWindows()), selBar(), versePage(),
    BV.sheet ? sheetEl() : null, BV.menu ? userMenu() : null].filter(Boolean));
  document.body.classList.toggle('at-verse', !!document.querySelector('.vpage'));
  document.querySelectorAll('.win.side .wb, .vpage').forEach((el, i) => { el.scrollTop = sideKeep[i] || 0; });
  const s2 = winBody();
  if (s2) s2.scrollTop = keep;
  window.scrollTo(0, pageKeep);
}
const winBody = () => document.querySelector('.win.main .wb');

function topBar(){
  const prev = BV.idx && stepChapter(BV.idx, BV.b, BV.c, -1), next = BV.idx && stepChapter(BV.idx, BV.b, BV.c, 1);
  const me = AUTH.user || {}, letter = (me.name || me.email || '?').trim().charAt(0).toUpperCase();
  return h('header', { class:'bt' },
    h('a', { class:'bt-logo', href:'../', title:'Crosspect: Библия и конспекты', 'aria-label':'Crosspect: Библия и конспекты' },   // на экран выбора (этап 20.7.3)
      logoMark(), h('span', { class:'bt-word', text:'Crosspect' })),
    h('span', { class:'bt-sep', 'aria-hidden':'true' }),
    h('span', { class:'bt-name', text:'Библия' }),
    h('div', { class:'bt-nav' },
      h('button', { type:'button', class:'nav-btn', 'aria-label':'Предыдущая глава', title:'Предыдущая глава (←)', disabled:!prev, onclick:() => step(-1) }, '‹'),
      h('button', { type:'button', class:'bt-place', 'aria-haspopup':'dialog', onclick:() => openSheet('books') },
        h('span', { text:bookName(BV.t, BV.b) + ' ' + BV.c }), h('span', { class:'caret', text:'▾' })),
      h('button', { type:'button', class:'nav-btn', 'aria-label':'Следующая глава', title:'Следующая глава (→)', disabled:!next, onclick:() => step(1) }, '›')),
    h('div', { class:'sp' }),
    h('button', { type:'button', class:'bt-tr', 'aria-haspopup':'dialog', title:'Перевод', onclick:() => openSheet('tr') },
      h('span', { class:'bt-tr-full', text:trLabel(BV.t) }), h('span', { class:'bt-tr-abbr', text:(TR.byId[BV.t] || {}).abbr || trLabel(BV.t) }), h('span', { class:'caret', text:'▾' })),
    h('button', { type:'button', class:'bt-user', title:me.email || '', 'aria-label':'Аккаунт', onclick:() => { BV.menu = !BV.menu; render(); } }, letter));
}
function userMenu(){
  const close = () => { BV.menu = false; render(); };
  return h('div', { class:'umenu-wrap', onclick:e => { if (e.target === e.currentTarget) close(); } },
    h('div', { class:'umenu', role:'menu' },
      h('div', { class:'umenu-mail', text:(AUTH.user || {}).email || '' }),
      h('a', { class:'umenu-item', role:'menuitem', href:'../#list' }, 'Конспекты'),
      h('button', { type:'button', class:'umenu-item', role:'menuitem', onclick:() => { BV.menu = false; signOut(); } }, 'Выйти')));
}

/* Полоса книги (телефон): главы по объёму, жёлтым — где вы сейчас; нажатие переходит к главе */
function bookStrip(){
  const chs = BV.idx && BV.idx[BV.b];
  if (!chs || chs.length < 2) return null;
  const total = chs.reduce((s, x) => s + x[1], 0);
  return h('nav', { class:'bstrip', 'aria-label':'Главы книги' },
    chs.map(([c, n]) => h('button', { type:'button', class:'bs-seg' + (c === BV.c ? ' on' : ''), style:'flex-grow:' + n, 'aria-label':'Глава ' + c,
      'aria-current':c === BV.c ? 'true' : null, onclick:() => go(BV.t, BV.b, c, []) })),
    h('span', { class:'bs-here', style:'left:' + hereAt(chs, total) + '%', text:'вы здесь' }));
}
function hereAt(chs, total){
  let before = 0;
  for (const [c, n] of chs){ if (c === BV.c) return Math.min(92, Math.max(8, (before + n / 2) / total * 100)); before += n; }
  return 0;
}

function mainWindow(){
  return h('section', { class:'win main', 'aria-label':'Чтение' },
    h('div', { class:'wh' },
      h('span', { class:'mode-pill', text:'Библия' }),
      h('button', { type:'button', class:'wh-tr', onclick:() => openSheet('tr') }, trLabel(BV.t), h('span', { class:'caret', text:'▾' })),
      h('div', { class:'sp' }),
      SIDE.wins.length < MAX_SIDES ? h('button', { type:'button', class:'wh-flow wh-add', onclick:addSide }, '＋ Окно') : null,
      h('button', { type:'button', class:'wh-flow', onclick:() => { BV.flow = !BV.flow; LS.set('swp-bible-flow', BV.flow ? '1' : '0'); render(); } }, BV.flow ? 'Стихи с новой строки' : 'Сплошной текст')),
    h('div', { class:'wb' }, chapterHead(), chapterBody(), chapterNav()));
}
function chapterHead(){
  return h('header', { class:'chap-h' },
    h('div', { class:'chap-book', text:BV.b === 19 ? bookName(BV.t, 19) : bookName(BV.t, BV.b) }),
    h('div', { class:'chap-num' }, BV.b === 19 ? [h('span', { class:'chap-word', text:bookRefName(BV.t, 19) }), ' '] : null, String(BV.c)));
}
function chapterBody(){
  const st = BV.status;
  if (st === 'loading') return h('div', { class:'vt vt-wait' });
  if (st === 'slow') return h('div', { class:'vt vt-wait' }, h('p', { class:'vt-msg', role:'status', text:'Загружаю главу…' }));
  if (st === 'error') return h('div', { class:'vt' }, h('p', { class:'vt-msg', text:'Не удалось загрузить текст. Проверьте интернет.' }),
    h('button', { type:'button', class:'btn', onclick:() => { BV.chap = null; go(BV.t, BV.b, BV.c, BV.v, { replace:true }); } }, 'Повторить'));
  if (st === 'nobook') return h('div', { class:'vt' },
    h('p', { class:'vt-msg', text:'В переводе «' + trLabel(BV.t) + '» нет книги «' + bookName(BV.t, BV.b) + '».' }),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:() => openSheet('books') }, 'Выбрать книгу'),
      h('button', { type:'button', class:'btn', onclick:() => openSheet('tr') }, 'Другой перевод')));
  const sel = new Set(BV.v);
  const verses = (BV.chap || []).map(([n, text]) => h('span', { class:'v' + (sel.has(n) ? ' on' : '') + (text ? '' : ' empty'), 'data-v':String(n) },
    h('sup', { class:'vn', text:String(n) }), text || '—', ' '));
  return h('div', { class:'vt' + (BV.flow ? ' flow' : ''), lang:(TR.byId[BV.t] || {}).books || 'ru', onclick:verseClick,
    onmousedown:e => { if (e.shiftKey && e.target.closest('.v')) e.preventDefault(); } }, verses);
}
function chapterNav(){
  if (!BV.idx || BV.status) return null;
  const btn = (dir, cls) => {
    const n = stepChapter(BV.idx, BV.b, BV.c, dir);
    if (!n) return h('span');
    return h('button', { type:'button', class:'cn-btn ' + cls, onclick:() => step(dir) },
      dir < 0 ? '‹ ' : '', bookName(BV.t, n.b) + ' ' + n.c, dir > 0 ? ' ›' : '');
  };
  return h('nav', { class:'chap-nav', 'aria-label':'Главы' }, btn(-1, 'prev'), btn(1, 'next'));
}

/* ----- Выделение стихов: щелчок — один стих, Shift — диапазон, Ctrl / ⌘ — добавить; на сенсорном экране нажатие добавляет и убирает ----- */
function verseClick(e){
  const el = e.target.closest('.v');
  if (!el) return;
  if (String(window.getSelection() || '').trim()) return;   // выделяют мышью кусок текста — не мешаем
  const n = +el.dataset.v, cur = new Set(BV.v);
  if (narrow() && !cur.size){ openVPage(n); return; }   // телефон: нажатие открывает страницу стиха
  if (e.shiftKey && BV.anchor){
    const a = Math.min(BV.anchor, n), b = Math.max(BV.anchor, n);
    BV.v = BV.chap.map(x => x[0]).filter(x => x >= a && x <= b);
  } else if (e.ctrlKey || e.metaKey || tapMode()){
    if (cur.has(n)) cur.delete(n); else cur.add(n);
    BV.v = Array.from(cur).sort((x, y) => x - y); BV.anchor = n;
  } else {
    BV.v = cur.size === 1 && cur.has(n) ? [] : [n]; BV.anchor = n;
  }
  setHash(true);
  paintSel();
}
function paintSel(){
  const sel = new Set(BV.v);
  document.querySelectorAll('.vt .v').forEach(el => el.classList.toggle('on', sel.has(+el.dataset.v)));
  const old = document.querySelector('.selbar'), nu = selBar();
  if (old) old.remove();
  if (nu) app.append(nu);
  repaintSides();
}
function selBar(){
  if (!BV.v.length || !BV.chap) return null;
  return h('div', { class:'selbar', role:'toolbar', 'aria-label':'Выделенные стихи' },
    h('span', { class:'sb-ref', text:placeRef(BV.t, BV.b, BV.c, BV.v) }),
    h('button', { type:'button', class:'btn primary', onclick:copySel }, 'Копировать'),
    h('button', { type:'button', class:'sb-x', 'aria-label':'Снять выделение', title:'Снять выделение (Esc)', onclick:clearSel }, '✕'));
}
function clearSel(){ BV.v = []; BV.anchor = 0; setHash(true); paintSel(); }
/* Текст для вставки: стихи (несколько — с номерами), ниже место и перевод */
function selText(){
  const map = new Map(BV.chap), many = BV.v.length > 1;
  return BV.v.map(n => (many ? n + ' ' : '') + (map.get(n) || '')).join('\n') + '\n' + placeRef(BV.t, BV.b, BV.c, BV.v) + ' (' + trLabel(BV.t) + ')';
}
async function copySel(){
  const text = selText();
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch(e){
    const ta = h('textarea', { class:'copy-ta', value:text }); document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch(e2){}
    ta.remove();
  }
  toast(ok ? 'Скопировано: ' + placeRef(BV.t, BV.b, BV.c, BV.v) : 'Не получилось скопировать');
}
function scrollToSel(){
  const el = document.querySelector('.vt .v.on');
  if (el) el.scrollIntoView({ block:'center' });
}
function scrollTop(){ const s = winBody(); if (s) s.scrollTop = 0; window.scrollTo(0, 0); }

/* ----- Окна выбора: книга и глава, перевод ----- */
function openSheet(kind){   // books | tr | add (перевод в список режима «Стих»)
 BV.sheet = { kind, book:0, q:'' }; BV.menu = false; render(); const f = document.querySelector('.sheet input'); if (f && !tapMode()) f.focus(); }
function closeSheet(){ BV.sheet = null; render(); }
function sheetEl(){
  const s = BV.sheet;
  const isTr = s.kind === 'tr' || s.kind === 'add';
  const body = isTr ? trList(s.kind === 'add') : s.book ? chapterGrid(s.book) : bookGrid();
  const title = s.kind === 'add' ? 'Добавить перевод' : isTr ? 'Перевод' : s.book ? bookName(BV.t, s.book) : 'Книга';
  return h('div', { class:'sheet-wrap', onclick:e => { if (e.target === e.currentTarget) closeSheet(); } },
    h('div', { class:'sheet' + (isTr ? ' tr' : ''), role:'dialog', 'aria-label':title },
      h('div', { class:'sh-head' },
        s.kind === 'books' && s.book ? h('button', { type:'button', class:'sh-back', onclick:() => { s.book = 0; render(); } }, '‹ Книги') : null,
        h('h2', { text:title }),
        h('div', { class:'sp' }),
        h('button', { type:'button', class:'sh-x', 'aria-label':'Закрыть', onclick:closeSheet }, '✕')),
      s.kind === 'books' && !s.book ? h('input', { type:'search', class:'sh-find', placeholder:'Книга или место: ин 3:16', value:s.q, 'aria-label':'Найти книгу',
        oninput:e => { s.q = e.target.value; const g = document.querySelector('.sh-body'); if (g) g.replaceWith(h('div', { class:'sh-body' }, bookGrid())); },
        onkeydown:e => { if (e.key === 'Enter') pickFirst(); } }) : null,
      h('div', { class:'sh-body' }, body)));
}
function bookGrid(){
  const s = BV.sheet, idx = BV.idx || {};
  const found = s.q.trim() ? new Set(findPlaces(BV.t, s.q).map(x => x.b)) : null;
  const col = (title, list) => {
    const items = list.filter(b => !found || found.has(b));
    if (!items.length) return null;
    return h('section', { class:'bk-col' }, h('h3', { text:title }),
      h('div', { class:'bk-grid' }, items.map(b => h('button', { type:'button', class:'bk' + (b === BV.b ? ' on' : '') + (idx[b] ? '' : ' off'),
        disabled:!idx[b], title:idx[b] ? null : 'Нет в этом переводе', onclick:() => pickBook(b) }, bookName(BV.t, b).replace(/^(\d) /, '$1\u00a0')))));
  };
  const cols = [col('Ветхий Завет', BOOK_ORDER_OT), col('Новый Завет', BOOK_ORDER_NT)].filter(Boolean);
  return cols.length ? h('div', { class:'bk-cols' }, cols) : h('p', { class:'vt-msg', text:'Такой книги нет' });
}
function pickBook(b){
  const chs = chaptersOf(BV.idx || {}, b);
  if (chs.length === 1){ BV.sheet = null; go(BV.t, b, chs[0], []); return; }
  BV.sheet.book = b; render();
}
function pickFirst(){
  const q = BV.sheet.q, hit = findPlaces(BV.t, q).find(x => (BV.idx || {})[x.b]);
  if (!hit) return;
  if (hit.c){ BV.sheet = null; go(BV.t, hit.b, hit.c, hit.v); }
  else pickBook(hit.b);
}
function chapterGrid(b){
  return h('div', { class:'ch-grid' }, chaptersOf(BV.idx || {}, b).map(c => h('button', { type:'button', class:'ch' + (b === BV.b && c === BV.c ? ' on' : ''),
    onclick:() => { BV.sheet = null; go(BV.t, b, c, []); } }, String(c))));
}
function trList(adding){
  return TR.groups.map(([g, name]) => {
    const items = TR.list.filter(t => t.group === g);
    if (!items.length) return null;
    return h('section', { class:'tr-group' }, h('h3', { text:name }),
      items.map(t => {
        const on = adding ? SIDE.cmp.includes(t.id) : t.id === BV.t;
        return h('button', { type:'button', class:'tr-row' + (on ? ' on' : ''), 'aria-pressed':String(on), disabled:adding && on,
          onclick:() => { BV.sheet = null; if (adding){ addTr(t.id); render(); } else switchTr(t.id); } },
        h('span', { class:'tr-name', text:t.label }), t.note ? h('span', { class:'tr-note', text:t.note }) : null,
          adding && on ? h('span', { class:'tr-note', text:'в списке' }) : null);
      }));
  });
}

/* ----- Мелочи ----- */
function toast(msg){
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const el = h('div', { class:'toast', role:'status', text:msg });
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}
document.addEventListener('keydown', e => {
  if (AUTH.mode !== 'in') return;
  const typing = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === 'Escape'){
    if (BV.sheet) closeSheet(); else if (BV.menu){ BV.menu = false; render(); } else if (BV.vpage) closeVPage(); else if (BV.v.length) clearSel();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && BV.v.length && !typing && !String(window.getSelection() || '').trim()){ e.preventDefault(); copySel(); return; }
  if (typing || BV.sheet || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft'){ e.preventDefault(); BV.vpage ? stepVerse(-1) : step(-1); }
  else if (e.key === 'ArrowRight'){ e.preventDefault(); BV.vpage ? stepVerse(1) : step(1); }
});

render();
startAuth();
