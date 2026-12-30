'use strict';

/* ========= Облако: вход Google и сохранение проповедей =========
   Связь с Firebase — в cloud-api.mjs (подключается по требованию). Здесь — состояние входа, экран входа,
   пространства, список проповедей из облака и сохранение. С этапа 8 без входа форма не работает:
   все проповеди — в облаке, в браузере лежат только черновики несохранённых правок.
   Админ всей формы (admins/{почта} в базе) видит все пространства; остальные — те, куда их добавили.
   Кто состоит в нескольких пространствах (и админ), переключается между ними в шапке главной.
   Замок, правка и автосохранение — в lock.js. */
const BUILD_ID = (document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src || '') || [])[1] || 'dev';
const FIREBASE_VERSION = '13.1.0';
const ROLE_NAMES = { admin:'админ', editor:'редактор', preacher:'автор', speaker:'проповедник' };   // в данных и правилах роль автора — preacher, проповедника — speaker

/* mode: wait — подключаемся, out — не вошли, noaccess — почты нет ни в одном пространстве, nonotes — только оператор, nospaces — админ, но пространств
   ещё нет, error — не вышло, in — всё есть.
   spaces — куда можно войти: [{ id, name, settings, role, member }]; role — admin (админ всей формы), editor, preacher (автор) или speaker (проповедник).
   list — живой список проповедей текущего пространства: Map id → строка-сводка (cloud-api.mjs, fromSummary) */
const cloud = { mode:'wait', api:null, user:null, admin:false, spaces:[], space:'', spaceName:'', role:'', member:null, settings:{}, people:null,
  list:null, fromCache:false, listError:'', error:'', unsub:null, started:false, authOn:false };
/* Роли участника, с которыми входят в форму (admin — старая, это редактор). Оператор сюда не входит */
const FORM_ROLES = ['admin', 'editor', 'preacher', 'speaker'];
/* Пишут своё: автор и проповедник. Проповедник (этап 11.8) видит только свои конспекты и только «Текст» */
const isWriter = () => cloud.role === 'preacher' || cloud.role === 'speaker';
const isSpeaker = () => cloud.role === 'speaker';
/* Есть ли вкладка «Слайды»: у проповедника и на телефоне — нет */
const slidesOn = () => !onPhone();
const cloudOn = () => cloud.mode === 'in';
/* Что показывать вместо главной и проповеди: null — ничего, можно работать */
const cloudGate = () => cloudOn() || cloud.mode === 'nonotes' ? (introHold() ? 'wait' : cloudOn() ? null : 'nonotes') : cloud.mode;   // при открытии формы заставка держится ~1,5 с (motion.js)
const inAppBrowser = () => /Telegram|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent || '');

async function loadFirebaseAPI(){
  const G = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
  const [app, A, F, mod] = await Promise.all([
    import(G + 'firebase-app.js'), import(G + 'firebase-auth.js'), import(G + 'firebase-firestore.js'),
    import(new URL('js/cloud-api.mjs?v=' + BUILD_ID, document.baseURI).href)]);
  const fbApp = app.initializeApp(FIREBASE_CONFIG);
  let db;
  try { db = F.initializeFirestore(fbApp, { localCache:F.persistentLocalCache({ tabManager:F.persistentMultipleTabManager() }) }); }   // свой кеш в браузере: список и офлайн
  catch(e){ db = F.getFirestore(fbApp); }
  const api = mod.createCloudAPI({ auth:A.getAuth(fbApp), db, A, F });
  api.explain = mod.explain;
  return api;
}

async function initCloud(){
  if (cloud.started) return;
  cloud.started = true; cloud.mode = 'wait';
  try {
    cloud.api = window.CROSSPECT_FAKE_API || await loadFirebaseAPI();   // подмена нужна только тестам
  } catch(e){
    cloud.mode = 'error'; cloud.error = 'Не удалось подключиться к облаку. Проверьте интернет.'; cloud.started = false;
    cloudChanged(); return;
  }
  if (opMode()){ route(); return; }   // страница оператора (этап 9): вход не нужен, лишнего не читаем; вход начнётся, когда уйдут со страницы (closeOperator)
  startAuth();
}
/* Следить за входом. Один раз за страницу */
function startAuth(){
  if (cloud.authOn || !cloud.api) return;
  cloud.authOn = true;
  cloud.api.onUser(u => cloudUser(u));
}

async function cloudUser(user){
  stopListen(); resetCloud(); photoBankStop();   // фотобанк общий, слушается с первого обращения (photos.js); сменился человек — заново
  Object.assign(cloud, { user, admin:false, operator:false, spaces:[], list:null, space:'', spaceName:'', role:'', member:null, settings:{}, error:'' });
  if (!user){ cloud.mode = 'out'; cloudChanged(); return; }
  cloud.mode = 'wait'; cloudChanged();
  try {
    cloud.spaces = await spacesFor(user.email);
    if (cloud.user !== user) return;   // пока ждали, вошли под другой почтой или вышли
    if (!cloud.spaces.length){ cloud.mode = cloud.admin ? 'nospaces' : cloud.operator ? 'nonotes' : 'noaccess'; cloudChanged(); return; }
    // «Последний вход» в таблице людей (этап 10.1.2): при каждом входе во всех пространствах, где человек участник
    if (cloud.api.markSeen) cloud.spaces.forEach(sp => { if (sp.member) cloud.api.markSeen(sp.id, user.email).catch(() => {}); });
    // пространство: из ссылки (#…&sp=…), иначе то, где человек был в прошлый раз, иначе первое по алфавиту
    const want = new URLSearchParams(location.hash.slice(1)).get('sp') || LS.get('swp-space');
    useSpace(cloud.spaces.find(x => x.id === want) || cloud.spaces[0]);
    cloud.mode = 'in';
    startListen();
    moveOutlines();   // прежние «Конспекты» этого человека — в общий документ (moveoutlines.js, этап 11.8)
    loadLayoutPrefs();   // раскладка экрана у человека (layout.js)
  } catch(e){
    cloud.mode = 'error'; cloud.error = cloudExplain(e) || 'Не удалось получить доступ к облаку.';
  }
  cloudChanged();
}
/* Куда можно войти. Админ всей формы — во все пространства (роль admin), остальные — туда, где они участники.
   Старая роль admin у участника (до этапа 8) — это редактор. Оператор (этап 10.1.2) в форму не входит, даже если у него есть почта */
async function spacesFor(email){
  cloud.admin = cloud.api.isAdmin ? await cloud.api.isAdmin(email) : false;
  const member = (await cloud.api.spacesOf(email)).filter(m => m.role !== 'claude');   // claude — бывшая роль «Claude User» (этап 10.5, убрана): без входа
  const mine = member.filter(m => FORM_ROLES.includes(m.role));   // только названные роли: неизвестная не должна сойти за редактора
  cloud.operator = member.some(m => m.role === 'operator');   // где-то оператор: экран выбора и Библия открыты, конспекты того пространства — нет
  let list;
  if (cloud.admin){
    const all = await cloud.api.allSpaces();
    list = all.map(sp => ({ id:sp.id, name:sp.name || '', settings:sp.settings || {}, role:'admin', member:mine.find(m => m.spaceId === sp.id) || null }));
  } else {
    list = (await Promise.all(mine.map(async m => {
      let sp = null;
      try { sp = await cloud.api.getSpace(m.spaceId); } catch(e){ if (!/permission-denied/.test((e && e.code) || '')) throw e; }
      return sp ? { id:m.spaceId, name:sp.name || '', settings:sp.settings || {}, role:m.role === 'admin' ? 'editor' : m.role, member:m } : null;
    }))).filter(Boolean);
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.id.localeCompare(b.id));
}
/* Сделать пространство текущим (слушатели запускает и останавливает вызывающий) */
function useSpace(sp){
  Object.assign(cloud, { space:sp.id, spaceName:sp.name, settings:sp.settings || {}, role:sp.role, member:sp.member, list:null, listError:'', fromCache:false, people:null, appPreachers:false });
  LS.set('swp-space', sp.id);
  PREACHERS.length = 0;   // список авторов — из людей этого пространства (этап 10), придёт слушателем
  loadSlidesCache(sp.id);   // настройки слайдов этого пространства — последняя копия, пока не пришли из облака
  loadSeriesCache(sp.id);   // и серии проповедей (space.js)
}
/* Переключатель пространств в шапке главной. Правку (если была) сохраняем и отпускаем, потом — на главную нового пространства */
function switchSpace(id, keepRoute){
  const sp = cloud.spaces.find(x => x.id === id);
  if (!sp || !cloudOn() || id === cloud.space) return !!sp;
  endCloud();
  stopListen();
  useSpace(sp);
  startListen();
  if (!keepRoute){ if (location.hash && location.hash !== LIST_HASH) navigate(LIST_HASH); else renderAll(); }
  return true;
}
const multiSpace = () => cloudOn() && cloud.spaces.length > 1;
function cloudExplain(e){ return cloud.api && cloud.api.explain ? cloud.api.explain(e) : String((e && e.message) || e); }

/* Вход или выход сменили экран: перерисовать то, что показано (и открыть проповедь по ссылке, если вошли) */
function cloudChanged(){ if (typeof route === 'function') route(); }

function startListen(){
  const restrict = isSpeaker() || (cloud.role === 'preacher' && cloud.settings.preachersSeeAll === false) ? cloud.user.email : null;
  const space = cloud.space;
  cloud.unsub = cloud.api.listen(space, restrict, (items, fromCache) => {
    if (fromCache && !items.length && !cloud.list){   // пустая копия из браузера — ещё не ответ базы: «Пока нет ни одного» было бы неправдой
      setTimeout(() => { if (cloudOn() && cloud.space === space && !cloud.list && !cloud.listError){ cloud.listError = 'Нет связи с\u00a0облаком. Проверьте интернет.'; if (screen === 'home') renderHomeList(); } }, navigator.onLine ? 5000 : 0);
      return;
    }
    cloud.list = new Map(items.map(r => [r.id, r])); cloud.fromCache = !!fromCache; cloud.listError = '';
    if (screen === 'home' && cloudOn()) renderHomeList();
    if (!fromCache) flushDrafts();   // правки, которые остались в этом браузере (lock.js)
    if (txOn()) OL_PANELS.paint();   // «Мои конспекты» на вкладке «Текст»
    renderTrash();   // окно «Корзина» открыто — обновить (trash.js)
    renderSpaceSheet();   // окно «Пространства»: можно ли удалить серию (space.js)
  }, e => {
    cloud.listError = cloudExplain(e) || 'Не удалось загрузить список конспектов.';
    if (screen === 'home' && cloudOn()) renderHomeList();
  });
  // настройки слайдов пространства (этап 7.1): приходят сразу и при каждом изменении, у всех участников
  if (cloud.api.watchSlides) cloud.slidesUnsub = cloud.api.watchSlides(cloud.space, cfg => slidesFromCloud(cfg), () => {});
  // люди пространства и серии проповедей (этап 10, space.js): список авторов и получателей в Telegram, фон по серии
  // список людей проповеднику закрыт: в «О проповеди» у него один автор — он сам
  if (isSpeaker()){ const m = cloud.member || {}; setPeople([{ key:myEmail(), email:myEmail(), role:'speaker', firstName:m.firstName || '', lastName:m.lastName || '', tg:'', seenAt:0, seen:false }]); }
  else if (cloud.api.watchMembers) cloud.peopleUnsub = cloud.api.watchMembers(cloud.space, list => setPeople(list), () => {});
  if (cloud.api.watchSeries) cloud.seriesUnsub = cloud.api.watchSeries(cloud.space, m => setSeriesData(m), () => {});
  // авторы приходят только из SWP Planner (этап 11.17): в «О проповеди» нет «Ввести вручную»
  if (cloud.api.appConfig) cloud.api.appConfig(space).then(c => { if (cloud.space === space) cloud.appPreachers = !!(c && c.preachers); }, () => {});
  if (canSpace()) migrateOps(cloud.space);   // операторы этапа 10.1 → люди с ролью «Оператор» (этап 10.1.2, space.js)
}
function stopListen(){
  if (cloud.unsub){ try { cloud.unsub(); } catch(e){} cloud.unsub = null; }
  if (cloud.slidesUnsub){ try { cloud.slidesUnsub(); } catch(e){} cloud.slidesUnsub = null; }
  ['peopleUnsub', 'seriesUnsub'].forEach(k => { if (cloud[k]){ try { cloud[k](); } catch(e){} cloud[k] = null; } });
}

async function cloudSignIn(){
  if (!cloud.started) await initCloud();
  if (!cloud.api) return;
  try { await cloud.api.signIn(); }
  catch(e){ const m = cloudExplain(e); if (m) toast(m); }
}
async function cloudSignOut(){
  try { await endCloud(); } catch(e){}   // правили — сохранить и отпустить, пока ещё есть вход
  try { await cloud.api.signOut(); } catch(e){}
  stopListen();
}

/* ----- Экран входа ----- */
function renderGate(){
  const mode = cloudGate();
  const other = () => h('button', { type:'button', class:'btn primary', onclick:() => cloudSignOut().then(() => cloudSignIn()) }, 'Войти через другой аккаунт');
  let body;
  // заставка при открытии (этап 7.7): только знак и зерно; если облако отвечает дольше ~1,5 с — тихая строка «Подключаюсь к облаку…»
  if (mode === 'wait') body = [h('p', { class:'gate-text gate-wait', role:'status', text:'Подключаюсь к облаку…' })];
  else if (mode === 'noaccess') body = [
    h('h1', { text:'Нет доступа' }),
    h('p', { class:'gate-text' }, 'Аккаунт ' + (cloud.user ? cloud.user.email : '') + ' не\u00a0подключён к\u00a0Crosspect. Войдите через другой аккаунт Google или обратитесь к\u00a0администратору (',
      h('a', { class:'gate-mail', href:'mailto:' + CONTACT_EMAIL, text:CONTACT_EMAIL }), ').'),
    h('div', { class:'chips' }, other())];
  else if (mode === 'nospaces') body = [
    h('h1', { text:'Пространств пока нет' }),
    h('p', { class:'gate-text', text:'Вы админ, но в облаке ещё нет ни одного пространства. Заведите первое: у пространства свои конспекты, люди и настройки слайдов.' }),
    h('div', { class:'chips' },
      h('button', { type:'button', class:'btn primary', onclick:() => openNewSpace() }, 'Создать пространство'), other())];
  else if (mode === 'error') body = [
    h('h1', { text:'Облако недоступно' }),
    h('p', { class:'gate-text', text:cloud.error }),
    h('div', { class:'chips' },
      h('button', { type:'button', class:'btn primary', onclick:() => { if (cloud.user) cloudUser(cloud.user); else { cloud.started = false; initCloud(); } } }, 'Повторить'))];
  else body = [
    h('h1', { text:'Конспекты' }),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary big', onclick:() => cloudSignIn() }, 'Войти через Google')),
    inAppBrowser() ? h('p', { class:'gate-warn', text:'Похоже, страница открыта внутри Telegram или другого приложения. Google не даёт войти отсюда: откройте ссылку в Chrome или Safari.' }) : null];
  // этап 7.6: логотип собирается (~900 мс, один раз при открытии экрана; перерисовка в первую секунду продолжает, а не начинает заново), на фоне живое зерно
  const lg = logoLockup('gate-logo'), el = Date.now() - (MOTION.gateAt || (MOTION.gateAt = Date.now()));
  if (el < 1000){ lg.classList.add('intro'); lg.style.setProperty('--el', el + 'ms'); }
  mainEl.append(h('div', { class:'gate-fx', 'aria-hidden':'true' }, h('div', { class:'gate-grain' })),
    h('div', { class:'gate' + (mode === 'wait' ? ' full' : '') }, h('div', { class:'gate-card' + (mode === 'wait' ? ' splash' : '') }, lg, body)));
}

/* ----- Права ----- */
const myEmail = () => (cloud.user ? cloud.user.email : '');
/* Редактор и админ правят всё, автор — только свои и только пока конспект не «У редактора» (так же отвечает и база) */
const ownSermon = d => { d = d || state; return d.cloudOwner == null || d.cloudOwner === myEmail(); };
function canEditCloud(d){
  if (!cloudOn()) return true;
  if (!isWriter()) return true;
  d = d || state;
  return ownSermon(d) && !atEditor(d);
}
/* Свой конспект автора, который сейчас «У редактора»: смотреть можно, править — нет */
const authorWaits = d => cloudOn() && isWriter() && ownSermon(d) && atEditor(d || state);
/* Почему автор не правит свой конспект: «У редактора» или «Готова» (этап 9.7) */
const atEditorMsg = d => statusKey((d || state || {}).cloudStatus) === 'ready' ? 'Конспект уже готов: если нужны правки, напишите редактору' : 'Конспект у редактора: если нужны правки, напишите ему';
const isUnsaved = d => d.updatedAt > (d.savedAt || 0) && (docFull(d) || !!d.meta.title);

/* ----- Сохранение ----- */
/* Проповедь сохраняется в облако сама (lock.js): Ctrl+S и кнопка — «сохранить сейчас» */
function saveSermon(){
  if (!cloudOn() || screen !== 'sermon') return;
  if (!cloudSermon()) beginCloud(null);
  saveNow();
}

/* Пока проповедь правили здесь, её же сохранили в облаке: человек решает, чья версия главнее */
function conflictSheet(remote){
  const when = remote && remote.cloudAt ? fmtTime(remote.cloudAt) : '', by = remote && remote.cloudBy ? ' (' + remote.cloudBy + ')' : '';
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(h('div', { class:'sheet', role:'dialog', 'aria-label':'Конспект уже изменили' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'Конспект уже изменили' }), iconBtn('close', 'Закрыть', closeSettings)),
    h('p', { class:'hint', style:'font-size:12px;margin-bottom:16px', text:'В облаке есть версия' + (when ? ' от ' + when : '') + by + ', которой нет у вас. Если заменить её вашей, те правки пропадут. Можно сохранить вашу версию отдельной копией или взять облачную, тогда пропадут ваши несохранённые правки. Пока вы не выберете, ваши правки в облако не уходят.' }),
    h('div', { class:'sheet-foot wrap' },
      h('button', { type:'button', class:'btn', onclick:() => { closeSettings(); takeRemote(remote); } }, 'Взять облачную'),
      h('button', { type:'button', class:'btn', onclick:() => { closeSettings(); saveAsCopy(); } }, 'Сохранить копией'),
      h('button', { type:'button', class:'btn primary', onclick:() => { closeSettings(); forceSave(); } }, 'Заменить облачную'))));
  settingsOverlay.classList.add('open');
}
function takeRemote(remote){
  ed.conflict = null;
  state = normalize(remote); state.savedAt = state.updatedAt; selId = null;
  if (!ed.myAt) beginCloud(remote);   // замка у нас нет — дальше просмотр; если есть, правка продолжается с облачной версии
  histReset();
  persistDraft(); renderAll(); toast('Открыта версия из облака');
}
/* Копия получает новый номер и уходит в облако как отдельная проповедь: черновик того, кто копирует (этап 9.7 — «Сделать копию»
   у всех, кто видит конспект). keep — оригинал сохраняется как обычно (меню «⋯»); без него — оригинал не сохраняется,
   его несохранённые правки уходят только в копию (окно «Конспект уже изменили») */
function copyOf(src, space){
  const c = JSON.parse(JSON.stringify(src));
  c.id = uid();
  CLOUD_FIELDS.forEach(k => delete c[k]);
  delete c.lock; delete c.deletedAt; delete c.deletedBy;
  if (c.settings) delete c.settings.outline;   // копия — уже не тот конспект, который перенесли (moveoutlines.js)
  c.cloudSpace = space;
  c.savedAt = 0; c.updatedAt = Date.now();
  return c;
}
function saveAsCopy(o){
  o = o || {};
  txLeave();
  const old = state, copy = copyOf(state, cloud.space);
  copy.meta.title = (copy.meta.title || 'Проповедь') + ' (копия)';
  endCloud({ discard:!o.keep });   // замок оригинала отпускаем; keep — его правки сохраняются, иначе уходят только в копию
  state = copy;
  if (!o.keep) try { localStorage.removeItem('swp-sermon:' + old.id); } catch(e){}
  if (cloudOn()) beginCloud(null);
  histReset();
  persistDraft();
  history.replaceState(null, '', sermonHash(state.id, view));
  renderAll();
  if (cloudOn()) saveNow();
}

/* «Копировать в пространство…» (этап 9.7): у кого больше одного пространства. Копия — черновик того, кто копирует,
   в выбранном пространстве (название то же); открытый конспект не меняется */
function openCopyToSpace(){
  if (!multiSpace()) return;
  const others = cloud.spaces.filter(x => x.id !== cloud.space);
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(h('div', { class:'sheet copy-sheet', role:'dialog', 'aria-label':'Копировать в пространство' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'Копировать в пространство' }), iconBtn('close', 'Закрыть', closeSettings)),
    h('p', { class:'hint', style:'font-size:12px;margin-bottom:14px', text:'Копия станет вашим черновиком в выбранном пространстве. Этот конспект останется как есть.' }),
    h('div', { class:'copy-list' }, others.map(sp => h('button', { type:'button', class:'btn wide', onclick:() => { closeSettings(); copyToSpace(sp.id); } }, ic('dup'), sp.name || sp.id)))));
  settingsOverlay.classList.add('open');
}
async function copyToSpace(spaceId){
  const sp = cloud.spaces.find(x => x.id === spaceId);
  if (!sp || !state) return;
  const c = copyOf(state, spaceId), name = sp.name || sp.id;
  try {
    await cloud.api.save(spaceId, c, cloud.user, { status:'draft' });
    toast('Копия — в пространстве «' + name + '»', 'Открыть', () => navigate('#s=' + encodeURIComponent(c.id) + '&sp=' + encodeURIComponent(spaceId)));
  } catch(e){ toast(cloudExplain(e) || 'Не получилось скопировать'); }
}

/* ----- Удаление: с этапа 9.1 — в корзину (trash.js) ----- */

/* ----- Открыть проповедь из облака (адрес #s=<id>) ----- */
let routeSeq = 0;
async function openCloudSermon(id, local, seq){
  // этап 7.7: прежний экран остаётся, пока проповедь не готова; дольше ~300 мс — заготовка (showSkeleton в app.js)
  let remote = null, failed = false;
  try { remote = await cloud.api.get(cloud.space, id); } catch(e){ failed = !/permission-denied/.test((e && e.code) || ''); }
  if (remote && remote.deletedAt) return { missing:true, trashed:true };   // в корзине (этап 9.1): не открывается, пока не вернут
  // «нет прав» — это «нет такой для вас», а не обрыв связи
  if (remote || (failed && local)) await adoptDead(id, remote ? remote.lock : undefined);   // правку начала вкладка, которой уже нет (lock.js)
  if (seq !== routeSeq) return null;   // пока грузили, человек ушёл на другой экран
  const unsaved = local && isUnsaved(local);
  let pick = null, note = '';
  if (remote){
    if (!local || !unsaved) pick = remote;
    else if (local.cloudAt === remote.cloudAt) pick = local;
    else if (remote.lock && remote.lock.email === myEmail() && remote.lock.at === recallAt(id) && remote.cloudBy === myEmail()) pick = local;   // облачная новее из-за нашей же записи (перезагрузили посреди правки)
    else if (confirm('В браузере остались несохранённые правки этого конспекта, а в облаке он уже новее. Оставить ваши правки? («Отмена» откроет облачную версию, а ваши правки сохранятся копией.)')) pick = local;
    else { pick = remote; const c = await rescueCopy(normalize(local)); note = 'Ваши правки — в копии «' + c.title + '»'; if (seq !== routeSeq) return null; }
  } else if (local){ pick = local; if (failed) note = 'Нет связи с облаком: открыта копия из браузера'; }
  if (!pick) return { missing:true, failed };
  const s = normalize(pick);
  if (pick === remote) s.savedAt = s.updatedAt;
  return { state:s, note, remote, local:pick === local, offline:failed };
}
