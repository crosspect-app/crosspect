'use strict';

/* ========= «Конспекты»: вход, адреса, шапка (этап 11.2) =========
   Отдельная страница того же сайта, как bible/: вход Google общий, с базой говорит js/cloud-api.mjs (раздел «Конспекты»).
   Адреса: пусто — список, #trash — корзина, #o=<id>&sp=<пространство> — конспект (лист рисует ol-editor.js).
   Пускают админа всей формы и участников с ролью из OL_ROLES; оператора — нет. Проповеднику (speaker) открыты только
   «Конспекты» и «Библия», поэтому «Презентаций» у него в меню нет. Что можно на самом деле, решает база (cloud/firestore.rules). */
const OL_BUILD = (document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src || '') || [])[1] || 'dev';
const OL_FIREBASE = '13.1.0';   // та же версия SDK, что FIREBASE_VERSION в js/cloud.js (сверяет тест)
const OL_ROLES = ['admin', 'editor', 'preacher', 'speaker'];
const AUTH = { api:null, explain:null, user:null, mode:'wait', error:'', form:false };   // mode: wait | out | noaccess | error | in; form — открыты ли «Презентации»
const OL = { spaces:[], lists:new Map(), seen:new Set(), listError:'', unsubs:[], cur:null, menu:false };   // spaces: { id, name, role, firstName, lastName }; cur — открытый конспект { id, space, o, unsub, shell, s — сеанс правки (ol-sync.js) }
const app = document.getElementById('app');
const inAppBrowser = () => /Telegram|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent || '');
const listReady = () => OL.spaces.every(s => OL.seen.has(s.id));

/* Точка в календаре — на эту дату уже есть свой конспект (кроме того, чью дату меняют) */
Object.assign(CAL, { has:'уже есть конспект', tips:false, taken:() => new Set(olList().filter(o => o.date && !(OL.cur && OL.cur.id === o.id && !document.querySelector('dialog[open]'))).map(o => o.date)) });

/* ----- Вход ----- */
async function loadAPI(){
  if (window.CROSSPECT_FAKE_API) return window.CROSSPECT_FAKE_API;   // подмена — только в тестах
  const G = 'https://www.gstatic.com/firebasejs/' + OL_FIREBASE + '/';
  const [fa, A, F, mod] = await Promise.all([import(G + 'firebase-app.js'), import(G + 'firebase-auth.js'), import(G + 'firebase-firestore.js'),
    import(new URL('../js/cloud-api.mjs?v=' + OL_BUILD, document.baseURI).href)]);
  const fb = fa.initializeApp(FIREBASE_CONFIG);
  let db;
  try { db = F.initializeFirestore(fb, { localCache:F.persistentLocalCache({ tabManager:F.persistentMultipleTabManager() }) }); }   // тот же кеш, что у формы: список виден и без сети
  catch(e){ db = F.getFirestore(fb); }
  AUTH.explain = mod.explain;
  return mod.createCloudAPI({ auth:A.getAuth(fb), db, A, F });
}
async function startAuth(){
  try { AUTH.api = await loadAPI(); }
  catch(e){ AUTH.mode = 'error'; AUTH.error = 'Не удалось подключиться. Проверьте интернет.'; render(); return; }
  AUTH.api.onUser(u => onUser(u));
}
async function onUser(u){
  stopAll();
  Object.assign(AUTH, { user:u, error:'', mode:u ? 'wait' : 'out' });
  render();
  if (!u) return;
  try {
    const spaces = await loadSpaces(u.email);
    if (AUTH.user !== u) return;   // пока ждали, вошли под другой почтой или вышли
    OL.spaces = spaces;
    AUTH.mode = spaces.length ? 'in' : 'noaccess';
  } catch(e){ if (AUTH.user !== u) return; AUTH.mode = 'error'; AUTH.error = 'Не удалось проверить доступ. Проверьте интернет.'; }
  if (AUTH.mode === 'in'){ listenLists(); OL_SYNC.flushAll(); }
  route();
}
/* Пространства, где человеку открыты «Конспекты». Имя и фамилия — из его собственной записи в «Людях»: чужие записи проповеднику не видны */
async function loadSpaces(email){
  const admin = AUTH.api.isAdmin ? await AUTH.api.isAdmin(email) : false;
  const all = (await AUTH.api.spacesOf(email)).filter(m => m.role !== 'claude'), mine = all.filter(m => OL_ROLES.includes(m.role));
  AUTH.form = admin || all.some(m => m.role !== 'speaker');
  if (AUTH.api.markSeen) mine.forEach(m => AUTH.api.markSeen(m.spaceId, email).catch(() => {}));   // «Последний вход» в «Людях»
  const space = (id, sp, role, m) => ({ id, name:sp.name || '', role, firstName:(m && m.firstName) || '', lastName:(m && m.lastName) || '' });
  const list = admin ? (await AUTH.api.allSpaces()).map(sp => space(sp.id, sp, 'admin', mine.find(m => m.spaceId === sp.id)))
    : (await Promise.all(mine.map(async m => {
      let sp = null;
      try { sp = await AUTH.api.getSpace(m.spaceId); } catch(e){ if (!/permission-denied/.test((e && e.code) || '')) throw e; }
      return sp ? space(m.spaceId, sp, m.role, m) : null;
    }))).filter(Boolean);
  return list.sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.id.localeCompare(b.id));
}
async function signIn(){ try { await AUTH.api.signIn(); } catch(e){ const m = olExplain(e); if (m) toast(m); } }
async function signOut(){ closeOutline(); await OL_SYNC.settled(3000); try { await AUTH.api.signOut(); } catch(e){} }

/* Свои списки: по слушателю на пространство */
function listenLists(){
  stopLists();
  const lists = OL.lists;   // слушатели этого запуска
  OL.unsubs = OL.spaces.map(s => {
    const failed = msg => { if (OL.lists !== lists) return; OL.seen.add(s.id); OL.listError = msg; listChanged(); };
    return AUTH.api.watchOutlines(s.id, AUTH.user.email, (list, meta) => {
      if (OL.lists !== lists) return;
      if (meta && meta.fromCache && !list.length){   // пустая копия из браузера — ещё не ответ базы: «Конспектов пока нет» было бы неправдой
        setTimeout(() => { if (!OL.seen.has(s.id)) failed('Нет связи с\u00a0облаком. Проверьте интернет.'); }, 3000);
        return;
      }
      if (!(meta && meta.fromCache)) OL.listError = '';
      lists.set(s.id, list); OL.seen.add(s.id); listChanged();
    }, e => failed(olExplain(e)));
  });
  if (!OL.cur) render();
}
function stopLists(){
  OL.unsubs.forEach(f => { try { f(); } catch(e){} });
  OL.unsubs = []; OL.lists = new Map(); OL.seen = new Set(); OL.listError = '';
}
const listChanged = () => { if (AUTH.mode !== 'in' || OL.next) return; if (OL.cur) OL_PANELS.paint(); else render(); };
function stopAll(){ closeOutline(); OL_SYNC.reset(); stopLists(); OL.spaces = []; OL.menu = false; document.querySelectorAll('dialog').forEach(d => d.close()); }

/* Ошибки словами. Общие (связь, вход, лимит) — explain из cloud-api.mjs */
function olExplain(e){
  const c = (e && e.code) || '';
  if (c === 'missing') return 'Этого конспекта уже нет.';
  if (c === 'trashed') return 'Конспект в\u00a0корзине. Чтобы изменить его, восстановите его из\u00a0корзины.';
  if (c === 'too-big') return 'Конспект слишком большой. Уберите лишний текст.';
  if (c === 'conflict') return 'Конспект изменён на\u00a0другом устройстве.';
  if (/permission-denied/.test(c)) return 'Нет прав на это действие. Обновите страницу и попробуйте ещё раз.';
  return AUTH.explain ? AUTH.explain(e) : String((e && e.message) || e);
}

/* ----- Адреса ----- */
function route(){
  if (AUTH.mode !== 'in'){ render(); return; }
  const p = new URLSearchParams(location.hash.slice(1)), id = p.get('o');
  document.querySelectorAll('dialog').forEach(d => d.close());
  OL.menu = false;
  if (!id){ closeOutline(); render(); window.scrollTo(0, 0); return; }
  const sp = p.get('sp') || (OL.spaces[0] || {}).id;
  if (OL.cur && OL.cur.id === id && OL.cur.space === sp) return;
  closeOutline(true);
  if (!OL.spaces.some(s => s.id === sp)){ leave('Этот конспект\u00a0— из\u00a0пространства, куда у\u00a0вас нет доступа'); return; }
  openOutline(sp, id);
}
window.addEventListener('hashchange', route);
function leave(msg){ closeOutline(); history.replaceState(null, '', location.pathname + location.search); render(); toast(msg); }

/* ----- Открытый конспект: слушатель и шапка — здесь, лист — OL_EDITOR, сохранение — OL_SYNC ----- */
async function openOutline(space, id){
  const cur = OL.cur = { id, space, o:null, unsub:null, shell:null, s:null };
  const gone = 'Этот конспект не\u00a0открыть: его нет или он ещё в\u00a0работе';
  render();
  const s = cur.s = await OL_SYNC.open(space, id, {
    apply:o => { if (OL.cur === cur && cur.o){ cur.o = Object.assign({}, cur.o, o); OL_EDITOR.update(cur.o); paintStatus(); setTitle(); OL_PANELS.touch(); } },
    state:k => { if (OL.cur === cur) paintSave(k); },
    moved:n => { if (OL.cur === cur) location.hash = olHref({ id:n, space }); }
  });
  if (OL.cur !== cur){ OL_SYNC.leave(s); return; }
  const show = doc => {
    cur.o = Object.assign({}, doc, { rows:s.o.rows, title:s.o.title, date:s.o.date, status:s.o.status });
    const mine = doc.owner === AUTH.user.email;
    render();
    OL_EDITOR.open(cur.shell, cur.o, { id, mine, wide:OL_PANELS.wide, pics:img => OL_SYNC.pics.get(s, img),
      session:{ add:p => OL_SYNC.pics.add(s, p), now:() => OL_SYNC.now(s) },
      onChange:o => { cur.o = o; OL_SYNC.edit(s, olContent(o)); paintStatus(); setTitle(); OL_PANELS.touch(); },
      onHist:(u, r) => { const h = document.querySelectorAll('.hd .hist'); if (h.length){ h[0].disabled = !u; h[1].disabled = !r; } } });
    OL_PANELS.fresh();
    paintSave(s.st, true);
    if (s.conf) OL_SYNC.ask(s);
  };
  /* Облако молчит, а правки этого конспекта есть в браузере — открываем их */
  const own = () => { if (OL.cur === cur && !cur.o && s.o) show(Object.assign({ id, space, owner:AUTH.user.email, rev:s.base }, s.o)); };
  setTimeout(own, navigator.onLine ? 4000 : 0);
  setTimeout(() => { if (OL.cur === cur && !cur.o) leave('Не\u00a0удалось загрузить конспект. Проверьте интернет.'); }, 15000);
  const off = AUTH.api.watchOutline(space, id, (doc, meta) => {
    if (OL.cur !== cur) return;
    if (!doc){ if (!(meta && meta.fromCache)) leave(gone); return; }   // «нет в копии браузера» — ещё не ответ базы
    if (doc.deletedAt){ leave('Конспект «' + olTitle(doc) + '» в\u00a0корзине'); return; }
    OL_SYNC.remote(s, doc);
    if (!cur.o) show(normOutline(doc));
  }, e => {
    if (OL.cur !== cur) return;
    if (/permission-denied/.test((e && e.code) || '')) leave(gone); else if (!cur.o && s.o) own(); else if (!cur.o) leave(olExplain(e));
  });
  if (OL.cur === cur) cur.unsub = off; else off();
}
/* next — сразу откроется другой: страница остаётся во всю высоту, иначе «Мои конспекты» прокрутятся в начало */
function closeOutline(next){
  const cur = OL.cur;
  if (!cur) return;
  if (cur.o) OL_EDITOR.close();
  OL.cur = null; OL.next = !!next;
  if (!next) document.documentElement.classList.remove('ed');
  if (cur.unsub) try { cur.unsub(); } catch(e){}
  if (cur.s) OL_SYNC.leave(cur.s);
  OL.next = false;
}
/* Сохранение в шапке: ok — всё в облаке, busy — уходит, off — нет связи (правки в браузере), err — ошибка, conf — две версии */
const SAVE = { ok:'Сохранено', busy:'Сохраняю…', off:'Нет связи', err:'Не сохранено', conf:'Две версии' };
let saveT = 0, saveAt = 0;
function paintSave(k, now){
  const el = document.getElementById('ok');
  if (!el) return;
  clearTimeout(saveT);
  const was = el.dataset.k;
  if (k === 'ok' && was === 'busy' && !now){   // колечко видно не меньше 650 мс, иначе мелькает
    const wait = 650 - (Date.now() - saveAt);
    if (wait > 0){ saveT = setTimeout(() => paintSave(k), wait); return; }
  }
  if (k === 'busy' && was !== 'busy') saveAt = Date.now();
  el.dataset.k = k;
  el.className = 'ok ' + k + (k === 'ok' && !now && was !== 'ok' ? ' dn' : '');
  el.lastChild.textContent = SAVE[k];
  el.disabled = k === 'ok' || k === 'busy';
}
function saveMark(){
  return h('button', { type:'button', class:'ok', id:'ok', role:'status', disabled:true, onclick:() => { const c = OL.cur; if (!c || !c.s) return; OL_SYNC.tell(c.s); if (c.s.st !== 'conf') OL_SYNC.now(c.s); } },
    h('span', { class:'ok-i', html:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="o" cx="12" cy="12" r="10"/><path class="c" d="m7.5 12.5 3 3 6-6.5"/><path class="w" d="M12 7v6M12 16.6v.1"/></svg>' }), h('span', { text:SAVE.ok }));
}
/* «В работе» / «Готово»: у своего — переключатель, у чужого — подпись */
function statusSwitch(o){
  if (o.owner !== AUTH.user.email) return olChip(o);
  return h('div', { class:'st ' + o.status, role:'group', 'aria-label':'Статус' }, Object.keys(OL_STATUS).map(k =>
    h('button', { type:'button', 'data-st':k, 'aria-pressed':String(o.status === k), onmousedown:e => e.preventDefault(), onclick:() => setStatus(k) }, OL_STATUS[k])));
}
function paintStatus(){
  const el = document.querySelector('.st'), cur = OL.cur;
  if (!el || !cur || !cur.o || el.classList.contains(cur.o.status)) return;
  el.className = 'st ' + cur.o.status;
  el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.st === cur.o.status)));
}
/* Статус — такая же правка: сохраняется той же очередью, поэтому работает и без сети */
function setStatus(k){
  const cur = OL.cur;
  if (!cur || !cur.o || cur.o.status === k) return;
  OL_EDITOR.setStatus(k);
  if (k === 'ready') document.querySelector('.st').classList.add('go');
}

/* ----- Стол: «Мои конспекты» и «Слайды» (ol-panels.js) ----- */
OL_PANELS.use({ words:['Мои конспекты', 'Скрыть конспекты', 'Показать конспекты', 'Новый конспект'], add:() => openNew(),
  rows:() => OL.cur && OL.cur.o ? OL.cur.o.rows : null,
  sig(){ const o = OL.cur && OL.cur.o; return o ? [o.title, o.date, o.status].join('\n') : ''; },
  list(){ const c = OL.cur; return olList(c && c.o).map(o => ({ k:o.space + '|' + o.id, href:olHref(o), title:olTitle(o), day:o.date ? olDay(o.date) : '', st:o.status, stText:OL_STATUS[o.status], on:!!c && c.id === o.id && c.space === o.space })); } });

/* ----- Экран ----- */
function setTitle(){
  const o = OL.cur && OL.cur.o;
  document.title = (AUTH.mode !== 'in' ? 'Конспекты' : o ? olTitle(o) : location.hash === '#trash' ? 'Корзина' : 'Конспекты') + ' · Crosspect';
}
function render(){
  setTitle();
  if (AUTH.mode !== 'in'){ app.replaceChildren(gate()); return; }
  const cur = OL.cur;
  document.documentElement.classList.toggle('ed', !!cur);   // конспект — во всю высоту окна, прокручивается лист
  if (cur) cur.shell = h('div', { class:'paper' }, cur.o ? null : h('p', { class:'msg', role:'status', text:'Загружаю…' }));
  const main = cur && h('main', { class:'scr' }, cur.shell), cols = cur && app.querySelector('.cols');
  if (cols){   // из конспекта в конспект: панели остаются на месте
    app.firstElementChild.replaceWith(topBar(cur)); cols.querySelector('.scr').replaceWith(main);
    const m = app.querySelector('.menu-wrap'); if (m) m.remove();
  }
  else app.replaceChildren(topBar(cur), cur ? OL_PANELS.cols(main) : location.hash === '#trash' ? trashScreen() : listScreen());
  if (cur){ OL_PANELS.fit(); OL_PANELS.paint(); }
  if (OL.menu) app.append(userMenu());
}
function topBar(cur){
  const me = AUTH.user || {}, letter = (me.name || me.email || '?').trim().charAt(0).toUpperCase();
  return h('header', { class:'hd' },
    cur ? h('a', { class:'btn ghost back', href:'#', 'aria-label':'К списку конспектов' }, ic('back'), h('span', { text:'Конспекты' }))
      : h('a', { class:'logo', href:AUTH.form ? '../' : '#', 'aria-label':AUTH.form ? 'Crosspect: все разделы' : 'Конспекты' }, logoMark(), h('span', { class:'logo-t', text:'Crosspect' })),
    h('div', { class:'sp' }),
    cur && cur.o && cur.o.owner === me.email ? [histBtn('undo', 'Отменить'), histBtn('redo', 'Вернуть'), saveMark()] : null,
    cur && cur.o ? statusSwitch(cur.o) : null,
    h('button', { type:'button', class:'user' + (cur ? ' in-ol' : ''), 'aria-label':'Меню', 'aria-haspopup':'menu', 'aria-expanded':String(OL.menu), onclick:() => { OL.menu ? closeMenu() : openMenu(); } }, letter));
}
const histBtn = (k, label) => h('button', { type:'button', class:'icon hist', 'aria-label':label, disabled:true, onmousedown:e => e.preventDefault(), onclick:() => OL_EDITOR[k]() }, ic(k));
function openMenu(){ OL.menu = true; app.append(userMenu()); document.querySelector('.user').setAttribute('aria-expanded', 'true'); const a = document.querySelector('.menu a'); if (a) a.focus({ preventScroll:true }); }
function closeMenu(){ OL.menu = false; const m = document.querySelector('.menu-wrap'), u = document.querySelector('.user'); if (m) m.remove(); if (u) u.setAttribute('aria-expanded', 'false'); }
function userMenu(){
  return h('div', { class:'menu-wrap', onclick:e => { if (e.target === e.currentTarget) closeMenu(); } },
    h('div', { class:'menu', role:'menu' },
      h('div', { class:'menu-mail', text:(AUTH.user || {}).email || '' }),
      h('a', { role:'menuitem', href:'../bible/' }, 'Библия'),
      AUTH.form ? h('a', { role:'menuitem', href:'../#list' }, 'Презентации') : null,
      SIZE.items(), themeSwitch(),
      h('button', { type:'button', role:'menuitem', onclick:() => { closeMenu(); signOut(); } }, 'Выйти')));
}
function themeSwitch(){
  const g = h('div', { class:'theme-g', role:'group', 'aria-label':'Тема' }, Object.keys(THEME.NAMES).map(k =>
    h('button', { type:'button', role:'menuitemradio', 'data-theme-k':k, 'aria-checked':String(THEME.pick === k), onclick:() => { THEME.set(k); g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeK === k))); } }, THEME.NAMES[k])));
  return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Тема' }), g);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && OL.menu){ closeMenu(); const u = document.querySelector('.user'); if (u) u.focus(); } });

function gate(){
  const other = () => h('button', { type:'button', class:'btn primary', onclick:() => signOut().then(signIn) }, 'Войти через другой аккаунт');
  let body;
  if (AUTH.mode === 'wait') body = [h('p', { class:'gate-text', role:'status', text:'Проверяю вход…' })];
  else if (AUTH.mode === 'noaccess') body = [h('h1', { text:'Нет доступа' }),
    h('p', { class:'gate-text' }, 'Аккаунт ' + (AUTH.user ? AUTH.user.email : '') + ' не\u00a0добавлен в\u00a0«Конспекты». Войдите через другой аккаунт Google или обратитесь к\u00a0администратору (',
      h('a', { class:'gate-mail', href:'mailto:' + CONTACT_EMAIL, text:CONTACT_EMAIL }), ').'), other()];
  else if (AUTH.mode === 'error') body = [h('h1', { text:'Нет связи' }), h('p', { class:'gate-text', text:AUTH.error }),
    h('button', { type:'button', class:'btn primary', onclick:() => { AUTH.mode = 'wait'; render(); AUTH.api ? onUser(AUTH.user) : startAuth(); } }, 'Повторить')];
  else body = [h('h1', { text:'Конспекты' }), h('button', { type:'button', class:'btn primary', onclick:signIn }, 'Войти через Google'),
    inAppBrowser() ? h('p', { class:'gate-warn', text:'Похоже, страница открыта внутри Telegram или другого приложения. Google не даёт войти отсюда: откройте ссылку в Chrome или Safari.' }) : null];
  return h('div', { class:'gate' }, h('div', { class:'gate-card' }, h('div', { class:'logo' }, logoMark(), h('span', { class:'logo-t', text:'Crosspect' })), body));
}

/* ----- Окно и сообщение ----- */
function openDialog(title){
  const d = h('dialog', { class:'dlg', 'aria-label':title, onclose:() => { closeCalendar(); d.remove(); } },
    h('div', { class:'dlg-in' }, h('h2', { text:title }), Array.prototype.slice.call(arguments, 1)));
  document.body.append(d);
  d.showModal();
  return d;
}
function toast(msg, action, fn){
  document.querySelectorAll('.toast').forEach(x => x.remove());
  if (!msg) return;
  const el = h('div', { class:'toast', role:'status' }, h('span', { text:msg }), action ? h('button', { type:'button', onclick:() => { el.remove(); fn(); } }, action) : null);
  document.body.append(el);
  setTimeout(() => el.remove(), action ? 7000 : 4000);
}

startAuth();
render();
