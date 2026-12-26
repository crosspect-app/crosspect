'use strict';

/* ========= Библия: вход и окно чтения (этап 20.7.1) =========
   Вход — тот же Google, что в форме, и пускают тех же: админа и участников любого пространства (пространств и ролей
   в Библии нет). Основное окно — чтение главы: перевод, выделение стихов, «Копировать»; выбор книги, главы и вида текста — bible-nav.js.
   Боковые окна и страница стиха — bible-side.js, «Под рукой», плашка места и действия в шапках окон — bible-tray.js,
   удобства и хранение в аккаунте — bible-tools.js. Устройство — docs/arch/bible.md */
const BV_FIREBASE = '13.1.0';   // та же версия SDK, что FIREBASE_VERSION в js/cloud.js (сверяет тест)
const AUTH = { api:null, user:null, mode:'wait', error:'', form:true, outlines:false };   // mode: wait | out | noaccess | error | in; form и outlines — какие ещё разделы открыты человеку (меню)
const BV = { t:'', b:43, c:1, v:[], anchor:0, idx:null, chap:null, title:'', status:'', sheet:null, flow:false, menu:false, vpage:false, kpage:false,
  multi:false, anim:0, pop:null, list:{ at:0, open:0, nt:false, q:'', shown:false } };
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
/* Пускают админа всей формы и участника хотя бы одного пространства в любой роли. Заодно — какие разделы показать в меню (этап 11.2):
   проповеднику (speaker) закрыты «Презентации», оператору — «Конспекты» */
async function hasAccess(email){
  AUTH.form = AUTH.outlines = true;
  if (AUTH.api.isAdmin && await AUTH.api.isAdmin(email)) return true;
  const roles = (await AUTH.api.spacesOf(email)).map(m => m.role).filter(r => r !== 'claude');   // claude — старая служебная роль без входа
  AUTH.form = roles.some(r => r !== 'speaker');
  AUTH.outlines = roles.some(r => r !== 'operator');
  return roles.length > 0;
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
  loadSides();
  loadView();
  pullPrefs();
  const last = (() => { try { return JSON.parse(LS.get('swp-bible') || 'null') || {}; } catch(e){ return {}; } })();
  const hp = readHash();
  const t = TR.byId[hp.t] ? hp.t : TR.byId[last.t] ? last.t : (TR.list[0] || {}).id;
  BV.vpage = narrow() && hp.s && hp.v.length > 0;
  BV.kpage = narrow() && !BV.vpage && hp.k || false;
  if (hp.b) await go(t, hp.b, hp.c || 1, hp.v, { replace:true });
  else await go(t, last.b || 43, last.c || 1, [], { replace:true });   // в первый раз — Евангелие от Иоанна
}
/* Перейти к месту. opts: replace — не добавлять шаг в историю браузера, keepScroll — не прокручивать, dir — соседняя глава (анимация) */
async function go(t, b, c, v, opts){
  opts = opts || {};
  const same = BV.t === t && BV.b === b && BV.c === c && BV.chap;
  if (!same && BV.t === t && BV.chap && !reduced()) BV.anim = opts.dir || (b === BV.b ? Math.sign(c - BV.c) : Math.sign(BOOK_SEQ.indexOf(b) - BOOK_SEQ.indexOf(BV.b)));
  const sameT = BV.t === t;
  Object.assign(BV, { t, b, c, v:v || [], anchor:(v && v[0]) || 0, multi:false });
  const quick = !same && BV.idx && sameT && BDONE[t + '/' + b] && chaptersOf(BV.idx, b).includes(c) ? BDONE[t + '/' + b] : null;
  if (quick){ BV.chap = quick[c] || []; BV.title = (quick.titles && quick.titles[c]) || ''; BV.status = ''; }
  else if (!same){ BV.chap = null; BV.title = ''; BV.status = 'loading'; }
  setHash(!!opts.replace || same);
  LS.set('swp-bible', JSON.stringify({ t, b, c }));
  render();
  if (quick){
    BV.anim = 0;
    if (BV.v.length) scrollToSel(opts.top); else if (!opts.keepScroll) scrollTop();
    progress();
    return;
  }
  if (same){ render(); scrollToSel(opts.top); return; }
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
    BV.title = (book.titles && book.titles[c]) || '';   // надписание псалма без номера (ESV)
    BV.status = '';
  } catch(e){
    if (BV.t === t && BV.b === b) BV.status = 'error';
  } finally { clearTimeout(slow); }
  render();
  BV.anim = 0;
  if (BV.v.length) scrollToSel(opts.top); else if (!opts.keepScroll) scrollTop();
  progress();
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
  const hs = hashOf(BV.t, BV.b, BV.c, BV.v) + (BV.vpage ? '&s=1' : BV.kpage ? '&k=' + ({ book:1, chron:2, syn:3 }[BV.kpage] || 1) : '');
  if (location.hash === hs) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', hs);
}
window.addEventListener('popstate', () => {
  if (AUTH.mode !== 'in') return;
  const hp = readHash();
  BV.vpage = narrow() && hp.s && hp.v.length > 0;
  BV.kpage = narrow() && !BV.vpage && hp.k || false;
  BV.pop = null;
  vpagePushed = BV.vpage;
  kpagePushed = !!BV.kpage;
  if (hp.b) go(TR.byId[hp.t] ? hp.t : BV.t, hp.b, hp.c || 1, hp.v, { replace:true });
});
function step(dir){
  if (!BV.idx) return;
  const n = stepChapter(BV.idx, BV.b, BV.c, dir);
  if (n) go(BV.t, n.b, n.c, [], { dir });
}

function render(){
  if (AUTH.mode !== 'in'){ document.body.classList.add('at-gate'); renderGate(); return; }
  document.body.classList.remove('at-gate');
  const scroller = winBody(), keep = scroller ? scroller.scrollTop : 0, pageKeep = window.scrollY;
  const sideKeep = Array.from(document.querySelectorAll('.win.side .wb, .vpage'), el => el.scrollTop);
  const listKeep = (document.querySelector('.bl-scroll') || {}).scrollTop;
  app.replaceChildren(...[topBar(), bookStrip(), h('main', { class:'bw' + (SIDE.wins.length && !narrow() ? ' split' : '') }, trayPanel(), mainWindow(), sideWindows()), versePage(), bookPage(), chronPage(), synPage(),
    verseBar(), BV.sheet ? sheetEl() : null, popEl(), BV.menu ? userMenu() : null].filter(Boolean));
  watchMain();
  document.body.classList.toggle('at-verse', !!document.querySelector('.vpage'));   // и страница «О книге» (.vpage.kpage)
  document.querySelectorAll('.win.side .wb, .vpage').forEach((el, i) => { el.scrollTop = sideKeep[i] || 0; });
  applyAnchor();
  const s2 = winBody();
  if (s2) s2.scrollTop = keep;
  window.scrollTo(0, pageKeep);
  placePop();
  restoreList(listKeep);
  progress();
  align();   // сразу, а не через таймер: иначе текст сначала рисуется, а потом дёргается
  if (s2) s2.scrollTop = keep;
  alignSoon();
}
const winBody = () => document.querySelector('.win.main .wb');

function topBar(){
  const prev = BV.idx && stepChapter(BV.idx, BV.b, BV.c, -1), next = BV.idx && stepChapter(BV.idx, BV.b, BV.c, 1);
  const me = AUTH.user || {}, letter = (me.name || me.email || '?').trim().charAt(0).toUpperCase();
  return h('header', { class:'bt' },
    h('a', { class:'bt-logo', href:AUTH.form ? '../' : '../outlines/', 'aria-label':AUTH.form ? 'Crosspect: все разделы' : 'Конспекты' },   // на экран выбора (этап 20.7.3); проповеднику — в «Конспекты» (11.2)
      logoMark()),
    plaque(),
    h('div', { class:'bt-nav' },   // на телефоне; на компьютере место — в плашке над основным окном (bible-tray.js)
      h('button', { type:'button', class:'nav-btn', 'aria-label':'Предыдущая глава', title:'Предыдущая глава (←)', disabled:!prev, onclick:() => step(-1) }, '‹'),
      h('button', { type:'button', class:'bt-place', 'aria-haspopup':'dialog', onclick:() => openBooks() },
        h('span', { class:'bt-book', text:bookName(BV.t, BV.b) }), h('span', { class:'bt-num', text:' ' + BV.c }), h('span', { class:'caret', text:'▾' })),
      h('button', { type:'button', class:'nav-btn', 'aria-label':'Следующая глава', title:'Следующая глава (→)', disabled:!next, onclick:() => step(1) }, '›')),
    narrow() ? h('div', { class:'prog', 'aria-hidden':'true' }) : null,
    h('div', { class:'sp' }),
    h('button', { type:'button', class:'bt-tr', 'aria-haspopup':'dialog', title:'Перевод', onclick:() => openSheet('tr') },
      h('span', { class:'bt-tr-full', text:trLabel(BV.t) }), h('span', { class:'bt-tr-abbr', text:(TR.byId[BV.t] || {}).abbr || trLabel(BV.t) }), h('span', { class:'caret', text:'▾' })),
    h('button', { type:'button', class:'bt-aa', 'aria-haspopup':'dialog', 'aria-label':'Размер и вид текста', onclick:() => openPop('aa') }, 'Aa'),
    narrow() ? null : h('button', { type:'button', class:'bt-btn bt-view' + (BV.pop && BV.pop.kind === 'aa' ? ' open' : ''), 'aria-haspopup':'dialog', title:'Строки и стихи', onclick:() => openPop('aa') }, 'Вид'),
    narrow() || !freeKinds().length || SIDE.wins.length >= MAX_SIDES ? null : h('button', { type:'button', class:'bt-btn wh-add' + (BV.pop && BV.pop.kind === 'win' ? ' open' : ''), 'aria-haspopup':'dialog', onclick:() => openPop('win') }, '＋ Окно'),
    h('button', { type:'button', class:'bt-user', title:me.email || '', 'aria-label':'Аккаунт', onclick:() => { BV.menu = !BV.menu; BV.pop = null; render(); } }, letter));
}
function userMenu(){
  const close = () => { BV.menu = false; render(); };
  return h('div', { class:'umenu-wrap', onclick:e => { if (e.target === e.currentTarget) close(); } },
    h('div', { class:'umenu', role:'menu' },
      h('div', { class:'umenu-mail', text:(AUTH.user || {}).email || '' }),
      AUTH.outlines ? h('a', { class:'umenu-item', role:'menuitem', href:'../outlines/' }, 'Конспекты') : null,
      AUTH.form ? h('a', { class:'umenu-item', role:'menuitem', href:'../#list' }, 'Презентации') : null,
      h('button', { type:'button', class:'umenu-item', role:'menuitem', onclick:() => openSheet('src') }, 'Источники'),
      h('button', { type:'button', class:'umenu-item', role:'menuitem', onclick:() => { BV.menu = false; signOut(); } }, 'Выйти')));
}

/* Полоса книги (телефон): главы по объёму, жёлтым — где вы сейчас; нажатие переходит к главе */
function bookStrip(){
  const chs = BV.idx && BV.idx[BV.b];
  if (!chs || !chs.length) return null;
  const total = chs.reduce((s, x) => s + x[1], 0);
  return h('nav', { class:'bstrip', 'aria-label':'Главы книги' },
    h('div', { class:'bs-track' },
      chs.map(([c, n]) => h('button', { type:'button', class:'bs-seg' + (c === BV.c ? ' on' : ''), style:'flex-grow:' + n, 'aria-label':'Глава ' + c,
        'aria-current':c === BV.c ? 'true' : null, onclick:() => go(BV.t, BV.b, c, []) })),
      h('span', { class:'bs-here', style:'left:' + hereAt(chs, total) + '%', text:'вы здесь' })),
    h('button', { type:'button', class:'bs-about', onclick:() => openKPage('book') }, 'О книге'),   // этап 20.7.8
    h('button', { type:'button', class:'bs-about bs-time', onclick:() => openKPage('chron') }, 'Время'),   // этап 20.7.9
    SY_G.includes(BV.b) ? h('button', { type:'button', class:'bs-about bs-syn', onclick:() => openKPage('syn') }, 'Синопсис') : null);   // этап 20.7.10
}
function hereAt(chs, total){
  let before = 0;
  for (const [c, n] of chs){ if (c === BV.c) return Math.min(92, Math.max(8, (before + n / 2) / total * 100)); before += n; }
  return 0;
}

function mainWindow(){
  return h('section', { class:'win main', 'aria-label':'Чтение', style:winStyle(0, 'main') }, mainHead(),
    h('div', { class:'wb', onscroll:() => { progress(); syncScroll(); } }, chapterHead(), chapterBody(), chapterNav()));
}
/* Шапка главы; при смене главы номер прокручивается (BV.anim — направление) */
function chapterHead(){
  const roll = BV.anim && BV.chap ? (BV.anim > 0 ? ' roll-up' : ' roll-down') : '';
  return h('header', { class:'chap-h' },
    h('div', { class:'chap-book', text:headBook(BV.t, BV.b) }),
    h('div', { class:'chap-num' }, chapWord(BV.t, BV.b) + ' ', h('span', { class:'chap-n' + roll }, h('span', { text:String(BV.c) }))));
}
function chapterBody(){
  const st = BV.status;
  if (st === 'loading') return h('div', { class:'vt vt-wait' });
  if (st === 'slow') return h('div', { class:'vt vt-wait' }, h('p', { class:'vt-msg', role:'status', text:'Загружаю главу…' }));
  if (st === 'error') return h('div', { class:'vt' }, h('p', { class:'vt-msg', text:'Не удалось загрузить текст. Проверьте интернет.' }),
    h('button', { type:'button', class:'btn', onclick:() => { BV.chap = null; go(BV.t, BV.b, BV.c, BV.v, { replace:true }); } }, 'Повторить'));
  if (st === 'nobook') return h('div', { class:'vt' },
    h('p', { class:'vt-msg', text:'В переводе «' + trLabel(BV.t) + '» нет книги «' + bookName(BV.t, BV.b) + '».' }),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:() => openBooks() }, 'Выбрать книгу'),
      h('button', { type:'button', class:'btn', onclick:() => openSheet('tr') }, 'Другой перевод')));
  const sel = new Set(BV.v);
  const verses = (BV.chap || []).map(([n, text]) => h('span', { class:'v' + (sel.has(n) ? ' on' : '') + (text ? '' : ' empty'), 'data-v':String(n) },
    h('sup', { class:'vn', text:String(n) }), text || '—', ' '));
  const anim = BV.anim ? (BV.anim > 0 ? ' in-r' : ' in-l') : '';
  return h('div', { class:'vt' + (BV.flow ? ' flow' : '') + anim + (BV.multi ? ' multi' : ''), lang:(TR.byId[BV.t] || {}).books || 'ru',
    onpointerdown:e => { lastPointer = e.pointerType; if (e.pointerType === 'mouse') mouseSelect(e); else if (e.target.closest('.v') || narrow()) touchStart(e); },
    onclick:verseClick, oncontextmenu:e => { if (lastPointer === 'touch') e.preventDefault(); } },
    BV.title ? h('p', { class:'ps-title main-title' }, h('span', { class:'tlab', text:'надписание · без номера' }), ' ', h('span', { class:'ttxt', text:BV.title })) : null,
    verses);
}
let lastPointer = 'mouse';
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

/* ----- Выделение стихов (20.7.4): мышью — bible-tools.js (mouseSelect: щелчок, протяжка, Shift), пальцем — нажатие
   выделяет один стих, под ним — панель действий (touchStart, touchTap; 20.7.6) ----- */
function verseClick(e){
  const el = e.target.closest('.v');
  if (!el || lastPointer === 'mouse') return;
  if (touchUsed){ touchUsed = false; return; }
  touchTap(+el.dataset.v);
}
/* light — во время протяжки: только основное окно */
function paintSel(light){
  const sel = new Set(BV.v);
  document.querySelectorAll('.win.main .vt .v').forEach(el => el.classList.toggle('on', sel.has(+el.dataset.v)));
  document.querySelectorAll('.win.side .vt.al .v[data-v]').forEach(el => el.classList.toggle('sel2', sel.has(+el.dataset.v)));
  const vt = document.querySelector('.win.main .vt'); if (vt) vt.classList.toggle('multi', BV.multi);
  if (!light){ repaintActs(); repaintSides(); }
}
function clearSel(){ BV.v = []; BV.anchor = 0; BV.multi = false; setHash(true); paintSel(); }
/* Текст для вставки: стихи (несколько — с номерами), ниже место и перевод */
function selText(){
  const map = new Map(BV.chap), many = BV.v.length > 1;
  return BV.v.map(n => (many ? n + ' ' : '') + (map.get(n) || '')).join('\n') + '\n' + placeRef(BV.t, BV.b, BV.c, BV.v) + ' (' + trLabel(BV.t) + ')';
}
const copySel = () => copyText(selText(), shortRef(BV.t, BV.b, BV.c, BV.v) + ' (' + trAbbr(BV.t) + ')');
async function copyText(text, label){
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch(e){
    const ta = h('textarea', { class:'copy-ta', value:text }); document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch(e2){}
    ta.remove();
  }
  toast(ok ? 'Скопировано: ' + label : 'Не получилось скопировать');
  BV.multi = false;
}
function scrollToSel(top){
  const el = document.querySelector('.win.main .vt .v.on') || document.querySelector('.vt .v.on');
  if (!el) return;
  const wb = winBody();
  if (top && wb && wb.contains(el)){   // «Открыть в тексте»: стих — у верхнего края основного окна
    wb.scrollTop += el.getBoundingClientRect().top - wb.getBoundingClientRect().top - 10;
    return;
  }
  el.scrollIntoView({ block:top ? 'start' : 'center' });
}
function scrollTop(){ const s = winBody(); if (s) s.scrollTop = 0; window.scrollTo(0, 0); }

/* ----- Окно выбора перевода (книга и глава — bible-nav.js) ----- */
function openSheet(kind){   // tr | add (перевод в список режима «Стих») | src («Источники», 20.7.8)
  BV.sheet = { kind }; BV.menu = false; BV.pop = null; render();
}
function closeSheet(){ BV.sheet = null; render(); }
function sheetEl(){
  if (BV.sheet.kind === 'src') return sourcesSheet();
  const adding = BV.sheet.kind === 'add', title = adding ? 'Добавить перевод' : 'Перевод';
  return h('div', { class:'sheet-wrap', onclick:e => { if (e.target === e.currentTarget) closeSheet(); } },
    h('div', { class:'sheet tr', role:'dialog', 'aria-label':title },
      h('div', { class:'sh-head' }, h('h2', { text:title }), h('div', { class:'sp' }),
        h('button', { type:'button', class:'sh-x', 'aria-label':'Закрыть', onclick:closeSheet }, '✕')),
      h('div', { class:'sh-body' }, trList(adding))));
}
/* «Источники» (этап 20.7.8): авторство данных — условие CC BY 4.0 для MACULA и STEPBible (docs/LICENSES.md) */
const CC_BY = 'https://creativecommons.org/licenses/by/4.0/deed.ru';
const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ru';
const SOURCES = [
  ['Переводы Библии', 'Тексты переводов — с разрешения правообладателей.'],
  ['Язык оригинала и «Предложение»', 'MACULA Greek (Nestle 1904) и MACULA Hebrew (WLC) — Clear Bible, Biblica. Части предложения — по их синтаксической разметке.', 'https://github.com/Clear-Bible', CC_BY],
  ['Значения слов', 'Краткие словари TBESG и TBESH — STEPBible, Tyndale House, Кембридж. Значения переведены на русский для Crosspect.', 'https://github.com/STEPBible/STEPBible-Data', CC_BY],
  ['Слова Синодального перевода', 'Синодальный перевод с номерами Стронга, разметка В. Столярского.'],
  ['Толкования', '«Толковая Библия» преемников А. П. Лопухина, 1904–1913.'],
  ['О книге', 'Сведения и структура книг составлены для Crosspect; ключевые слова посчитаны по MACULA.'],
  ['Хронология', 'События, их даты и места — Theographic Bible Metadata (Р. Руз), хронология Ф. Н. Джонса. Названия событий переведены, эпохи, правители и даты книг дописаны для Crosspect; эти данные распространяются на тех же условиях.',
    'https://github.com/robertrouse/theographic-bible-metadata', CC_BY_SA, 'CC BY-SA 4.0'],
  ['Люди', 'Имена, родство и места — TIPNR, STEPBible, Tyndale House, Кембридж. Имена — как в Синодальном переводе; справки — по библейскому словарю Истона (1897), сокращённо.',
    'https://github.com/STEPBible/STEPBible-Data', CC_BY],
  ['Синопсис', 'Порядок событий — по гармонии Евангелий А. Т. Робертсона (1922, общественное достояние); названия событий и выравнивание строк — Crosspect, по словам греческого текста MACULA.'],
];
function sourcesSheet(){
  return h('div', { class:'sheet-wrap', onclick:e => { if (e.target === e.currentTarget) closeSheet(); } },
    h('div', { class:'sheet tr src', role:'dialog', 'aria-label':'Источники' },
      h('div', { class:'sh-head' }, h('h2', { text:'Источники' }), h('div', { class:'sp' }),
        h('button', { type:'button', class:'sh-x', 'aria-label':'Закрыть', onclick:closeSheet }, '✕')),
      h('div', { class:'sh-body' }, h('dl', { class:'src-list' }, SOURCES.map(([k, t, url, lic, licName]) => [h('dt', { text:k }),
        h('dd', null, typo(t), url ? [' ', h('a', { href:url, target:'_blank', rel:'noopener', text:'Данные на GitHub' })] : null,
          lic ? [' · ', h('a', { href:lic, target:'_blank', rel:'noopener', text:licName || 'CC BY 4.0' })] : null)])))));
}
function trList(adding){
  return TR.groups.map(([g, name]) => {
    const items = TR.list.filter(t => t.group === g && !(adding && t.id === BV.t));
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
  if (document.querySelector('.find-wrap')) return;   // поиск сам обрабатывает клавиши
  const typing = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === 'Escape'){
    if (sizeOpen){ sizeOpen = ''; render(); } else if (BV.sheet) closeSheet(); else if (BV.pop) closePop(); else if (BV.menu){ BV.menu = false; render(); } else if (BV.vpage) closeVPage(); else if (BV.kpage) closeKPage(); else if (BV.v.length || BV.multi) clearSel();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && !e.altKey){ e.preventDefault(); openFind(''); return; }
  if (!typing && !BV.sheet && !BV.pop && !BV.vpage && !BV.kpage && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && /[\p{L}\d]/u.test(e.key)){
    e.preventDefault(); openFind(e.key); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && BV.v.length && !typing && !String(window.getSelection() || '').trim()){ e.preventDefault(); copySel(); return; }
  if (typing || BV.sheet || BV.pop || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft'){ e.preventDefault(); BV.vpage ? stepVerse(-1) : (plqFlashNow(-1), step(-1)); }
  else if (e.key === 'ArrowRight'){ e.preventDefault(); BV.vpage ? stepVerse(1) : (plqFlashNow(1), step(1)); }
});

render();
startAuth();
