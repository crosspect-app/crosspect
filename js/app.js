'use strict';

/* ========= Экраны, шапка, окно «О проповеди» =========
   Адрес: пусто — экран выбора «Библия» / «Конспекты» (этапы 20.7.3 и 11.8, pick.js); #list — список конспектов; #s=<id>&sp=<пространство> — проповедь на вкладке «Текст» (этап 11.6), …&v=slides — «Слайды»; #op=<ключ> — страница оператора (этап 9).
   sp (этап 8) — в каком пространстве проповедь: ссылка открывает её, даже если человек сейчас в другом.
   Ссылка без sp (до этапа 8) открывает проповедь в текущем пространстве. */
const LIST_HASH = '#list';
function navigate(hash){
  if ((location.hash || '') === hash || (!hash && !location.hash)) route();   // тот же адрес: события hashchange не будет
  else location.hash = hash;
}
const sermonHash = (id, v) => '#s=' + encodeURIComponent(id) + (cloud.space ? '&sp=' + encodeURIComponent(cloud.space) : '') + (v === 'slides' ? '&v=slides' : '');

function route(){
  LOOK.close();   // «Настройки текста» — только над листом
  const seq = ++routeSeq;
  const p = new URLSearchParams(location.hash.slice(1)), id = p.get('s'), help = p.has('help');
  const pick = !id && !help && !p.has('list');   // ни конспекта, ни списка — экран выбора
  // инструкция открывается поверх работы: правка, замок и история отмены остаются, «Назад» возвращает в тот же конспект
  if (!help && (!id || !state || state.id !== id)) hist.id = null;   // ушли с проповеди: история отмены начнётся заново
  if (metaNew && (!id || id !== metaNew)) dropNewSermon();   // ушли от нового конспекта, не подтвердив «О проповеди», — как «Отмена» (этап 10.1.3)
  if (help || !id || !state || state.id !== id) txLeave();   // лист дописывает незаконченное до того, как конспект сохранится
  if (screen === 'sermon' && state) persistDraft();   // уходим с проповеди: черновик сохраняем сразу, не ждём паузы
  if (!help && ed.id && ed.id !== id) endCloud();   // ушли с облачной проповеди: сохранить и отпустить замок
  if (p.has('op')){ openOperator(p.get('op')); return; }   // страница оператора (этап 9, operator.js): открывается без входа
  if (screen === 'op') closeOperator();   // ушли со страницы оператора: дальше обычная форма
  const gate = cloudGate();
  if (gate === 'nonotes'){ screen = pick ? 'pick' : 'nonotes'; renderAll(); window.scrollTo(0, 0); return; }   // оператор: оба окна, вместо конспектов — сообщение
  if (gate){ screen = 'home'; renderAll(); return; }   // сначала вход; адрес остаётся, после входа откроется эта же проповедь
  const sp = p.get('sp');
  if (sp && sp !== cloud.space && !switchSpace(sp, true)){   // ссылка из другого пространства: переключаемся (cloud.js)
    screen = 'home'; renderAll(); navigate(LIST_HASH); toast('Эта ссылка — из пространства, куда у вас нет доступа'); return;
  }
  if (p.has('o')){ openMoved(p.get('o'), sp || cloud.space, seq); return; }   // ссылка на прежний конспект (moveoutlines.js)
  if (help){   // «Как пользоваться» (этап 7.8): своя страница, «Назад» возвращает туда, откуда пришли
    screen = 'help'; renderAll(); window.scrollTo(0, 0); return;
  }
  if (id){
    if (!state || state.id !== id || ed.id !== id){
      let d = readDraft(id);
      if (d && ((d.cloudSpace && d.cloudSpace !== cloud.space) || !draftMine(d))) d = null;   // черновик того же номера из другого пространства — не наш
      // данных нет дольше ~300 мс — заготовка экрана «Слайды» (серые миниатюры), а не пустые рамки (этап 7.7)
      const skel = setTimeout(() => { if (seq === routeSeq) showSkeleton(); }, 300);
      Promise.all([openCloudSermon(id, d, seq), slideAssetsReady()]).then(([r]) => {
        clearTimeout(skel);
        if (!r || seq !== routeSeq) return;
        if (r.missing){
          screen = 'home'; renderAll(); navigate(LIST_HASH);
          if (r.trashed) toast('Этот конспект в корзине', canTrash(cloud.list && cloud.list.get(id) || {}) ? 'Корзина' : null, () => openTrash());
          else toast(r.failed ? 'Нет связи с облаком, конспект не открылся' : 'Этот конспект не найден');
          return;
        }
        state = r.state; selId = null;
        beginCloud(r.remote, r.local, r.offline);   // просмотр или правка (замок)
        persistDraft();   // в просмотре ничего не пишет
        bgReady().then(() => {   // картинка фона расшифрована — миниатюры появятся сразу с фоном
          if (seq !== routeSeq || !state || state.id !== id) return;
          showSermon(p);
          if (r.note) toast(r.note);
        });
      });
      return;
    }
    showSermon(p);
  } else if (pick){
    screen = 'pick'; renderAll(); window.scrollTo(0, 0);
  } else {
    const from = screen === 'sermon' ? leaveSermon() : null;   // (со страницы инструкции — без анимации)   // «← Проповеди»: экран проповеди уезжает вправо (этап 7.7)
    if (from) wallHold = true;   // стена слайдов появится, когда конспект уедет (этап 9.2): её показ занимает главный поток, и движение вставало
    screen = 'home'; renderAll(); window.scrollTo(0, 0);
    if (from) enterHome();
    if (p.has('trash')){ history.replaceState(null, '', LIST_HASH); openTrash(); }   // прежний адрес корзины «Конспектов»
  }
}
function showSermon(p){
  const was = screen === 'sermon' && state && hist.id === state.id ? view : '';   // с какого вида пришли (пусто — открыли проповедь заново)
  const fromHome = screen !== 'sermon' || !!document.querySelector('#app > .sk-sv');   // открыли из списка (или вместо заготовки)
  screen = 'sermon'; view = p.get('v') === 'slides' && slidesOn() ? 'slides' : 'text';   // при трёх колонках видно и то и другое
  if (shapeNow() === 'slides') txLeave();
  if (hist.id !== state.id) histReset();   // «Слайды» ↔ «Текст» историю не сбрасывают
  LS.set('swp-sermon:last', state.id);
  if (was && was !== view && shapeNow() !== 'tri'){   // переход «Слайды» ↔ «Текст» (этап 7.6): растворение, выбранная миниатюра «перетекает» в свой блок и обратно
    const sel = selId, toText = view === 'text';
    const thumb = () => toText ? document.querySelector('.film .st[data-id="' + sel + '"] .st-thumb') : null;
    const thumbNew = () => toText ? null : document.querySelector('.film .st[data-id="' + sel + '"] .st-thumb');
    // из «Текста» в «Слайды»: лента сразу прокручена к выбранному слайду, он ближе к середине (этап 7.7)
    viewTransition(() => { renderAll(); if (!toText) { window.scrollTo(0, 0); filmReveal(sel, { center:true, instant:true }); } }, { from:thumb, to:thumbNew });
  } else {
    renderAll(); window.scrollTo(0, 0);
    if (fromHome) enterSermon();
  }
  if (editing() && isDirty()) scheduleSave(1000);
}
window.addEventListener('hashchange', route);

/* ----- Переходы между списком и проповедью (этап 7.7) ----- */
/* Шрифты слайда — до первого показа миниатюр: иначе слайд раскладывается запасным шрифтом и тут же перекладывается.
   Ждём не дольше 1,2 с: без сети шрифтов может и не быть */
let slideFontsP = null;
function slideAssetsReady(){
  if (!slideFontsP){
    const f = document.fonts && document.fonts.load
      ? Promise.all(['325 50px Unbounded', '700 50px Unbounded', '900 50px Unbounded', '400 50px Inter'].map(x => document.fonts.load(x, 'АБВabc').catch(() => null)))
      : Promise.resolve();
    slideFontsP = Promise.race([f, new Promise(r => setTimeout(r, 1200))]).then(() => { FM = null; });
  }
  return slideFontsP;
}
/* Картинка фона открытой проповеди (генератор 7.3/7.5) — расшифрована до показа, чтобы миниатюры не мигнули без фона */
const bgDecoded = new Set();
function bgReady(){
  let u = '';
  try { const bg = curBg(); if (bg) u = (/^url\((.*)\)$/.exec(bgImage(bg)) || [])[1] || ''; } catch(e){}
  if (!u || bgDecoded.has(u)) return Promise.resolve();
  const img = new Image(); img.src = u;
  const p = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
  return Promise.race([p, new Promise(r => setTimeout(r, 400))]).then(() => { bgDecoded.add(u); });
}
/* Заготовка экрана проповеди, пока данные идут дольше ~300 мс: серые миниатюры и слайд с бегущим бликом */
function showSkeleton(){
  if (screen === 'sermon' || cloudGate() || mainEl.querySelector(':scope > .gate')) return;   // заставка входа остаётся вместо заготовки
  const was = mainEl.querySelector('.home');
  mainEl.innerHTML = '';
  svFor = null; filmEl = stageEl = sideEl = null;
  if (!slidesOn() || OL_PANELS.tri() || new URLSearchParams(location.hash.slice(1)).get('v') !== 'slides'){   // откроется «Текст» (этап 11.6): вместо миниатюр — пустой лист
    const bars = n => Array.from({ length:n }, (_, i) => h('div', { class:'sk-line ' + ['w2', 'w3', 'w1'][i % 3] }));
    const tri = slidesOn() && OL_PANELS.tri();
    mainEl.append(tri ? h('div', { class:'sk-tri', role:'status', 'aria-label':'Открываю конспект…', 'aria-busy':'true' },
        h('div', null, [0, 1, 2, 3].map(() => h('div', { class:'sk-img' }))), h('div', null, bars(8)), h('div', null, h('div', { class:'sk-img' }), bars(2)))
      : h('div', { class:'sv sk-sv sk-text', role:'status', 'aria-label':'Открываю конспект…', 'aria-busy':'true' }, h('div', { class:'sk-line w2' }), h('div', { class:'sk-line w3' }), h('div', { class:'sk-line w3' }), h('div', { class:'sk-line w1' })));
    if (was) motionAnimate(mainEl.firstElementChild, [{ opacity:0 }, { opacity:1 }], MOTION.ms('--motion', 200));
    return;
  }
  mainEl.append(h('div', { class:'sv sk-sv', role:'status', 'aria-label':'Открываю конспект…', 'aria-busy':'true' },
    h('div', { class:'film' }, [0, 1, 2, 3, 4].map(() => h('div', { class:'sk-thumb' }, h('div', { class:'sk-img' }), h('div', { class:'sk-line w1' })))),
    h('div', { class:'stage' }, h('div', { class:'sk-stage' }, h('div', { class:'sk-img' }))),
    h('div', { class:'side' }, h('div', { class:'sk-line w2' }), h('div', { class:'sk-line w3' }), h('div', { class:'sk-line w1' }))));
  if (was) motionAnimate(mainEl.firstElementChild, [{ opacity:0 }, { opacity:1 }], MOTION.ms('--motion', 200));
}
/* Экран проповеди въезжает справа (~250 мс): сдвиг и проявление. К этому моменту миниатюры уже разложены */
function enterSermon(){
  if (MOTION.off() || document.querySelector('.gate-ghost')) return;   // открыли по ссылке сразу после заставки: она сама расплывается
  const d = MOTION.ms('--motion-slow', 250);
  motionAnimate(mainEl, [{ opacity:0, transform:'translateX(56px)' }, { opacity:1, transform:'none' }], d);
  topbar.querySelectorAll(':scope > *').forEach(x => motionAnimate(x, [{ opacity:0 }, { opacity:1 }], d));
}
/* «← Проповеди»: прежний экран проповеди уезжает вправо и гаснет поверх списка (сам узел, не копия: он уже разложен) */
function leaveSermon(){
  if (MOTION.off() || TX.shape !== 'slides') return null;
  const sv = mainEl.querySelector(':scope > .sv'); if (!sv) return null;
  const r = sv.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const wrap = h('div', { class:'leave-ghost', 'aria-hidden':'true' });
  wrap.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + Math.min(r.height, innerHeight - r.top) + 'px';
  sv.inert = true;
  wrap.append(sv); document.body.append(wrap);
  const a = motionAnimate(wrap, [{ opacity:1, transform:'none' }, { opacity:0, transform:'translateX(56px)' }], MOTION.ms('--motion-slow', 250), { fill:'forwards', easing:'cubic-bezier(.4,0,1,1)' });
  if (a) a.addEventListener('finish', () => wrap.remove()); else wrap.remove();
  setTimeout(() => wrap.remove(), 900);
  filmEl = stageEl = sideEl = null; svFor = null;
  return wrap;
}
/* Список лежит под уезжающей проповедью сразу, непрозрачный: гаснет только она, поэтому «провала» яркости посередине нет (раньше гасли оба).
   Сам список чуть подъезжает слева, шапка проявляется */
let wallHold = false;   // пока true, фон главной (стена) не показывается
function wallRelease(){
  wallHold = false;
  if (screen !== 'home' || cloudGate()) return;
  document.body.classList.add('wall-on');
  motionAnimate(WALL.root, [{ opacity:0 }, { opacity:1 }], 500, { easing:'ease-out' });
}
function enterHome(){
  const d = MOTION.ms('--motion-slow', 250);
  setTimeout(wallRelease, d + 40);
  const home = mainEl.querySelector('.home');
  if (home) motionAnimate(home, [{ transform:'translateX(-28px)' }, { transform:'none' }], d, { easing:'cubic-bezier(0,0,.2,1)' });
  topbar.querySelectorAll(':scope > *').forEach(x => motionAnimate(x, [{ opacity:0 }, { opacity:1 }], d, { easing:'ease-out' }));
}

function renderAll(){
  const gate = !!mainEl.querySelector(':scope > .gate');
  if (gate) MOTION.gateW = document.documentElement.clientWidth;   // ширина окна, пока на экране заставка: до шапки и полосы прокрутки (gateDissolve)
  renderTopbar();
  if (gate) hdSync();
  renderMain();
}
function renderMain(){
  txPage(screen === 'sermon' && !!state);   // конспект — светлый или тёмный по теме, остальное тёмное (texttab.js)
  document.body.dataset.screen = screen;
  document.body.classList.toggle('wall-on', screen === 'home' && !cloudGate() && !wallHold);   // стена слайдов на фоне — только за списком (этап 9.2)
  document.body.classList.toggle('ro', readOnly());
  // тот же конспект уже на экране — обновить точечно: лента, лист, слайд и меню не пересобираются (этап 7.7)
  if (screen === 'sermon' && state && syncSermon()){
    document.title = (state.meta.title || 'Проповедь') + ' · Crosspect';
    updateStatus();
    return;
  }
  svFor = null; if (screen !== 'sermon') TX.shape = '';
  const gate = !(screen === 'home' && cloudGate()) ? gateDissolve() : null;   // уходим с экрана входа: он расплывается (этап 7.7)
  mainEl.innerHTML = '';
  if (screen === 'home' && cloudGate()){ document.title = 'Вход · Crosspect'; renderGate(); }
  else if (screen === 'pick'){ document.title = 'Crosspect'; renderPick(); }
  else if (screen === 'nonotes'){ document.title = 'Конспекты · Crosspect'; renderNoNotes(); }
  else if (screen === 'home'){ document.title = 'Конспекты · ' + (cloud.spaceName || 'Crosspect'); renderHome(); }
  else if (screen === 'help'){ document.title = 'Как пользоваться · Crosspect'; renderHelp(); }
  else if (screen === 'op') renderOperator();   // страница оператора: свой заголовок страницы
  else {
    document.title = (state.meta.title || 'Проповедь') + ' · Crosspect';
    renderSermon();
  }
  updateStatus();
  if (gate) gateReveal();
}

function setView(v){
  navigate(sermonHash(state.id, v));
}

/* ----- Шапка ----- */
function renderTopbar(){
  if (screen === 'op'){ topbar.className = 'topbar is-op'; topbar.innerHTML = ''; MOTION.ui.id = ''; return; }   // у страницы оператора шапки нет (этап 9)
  fillMenu();
  topbar.innerHTML = '';
  const more = h('div', { class:'actions' },
    iconBtn('more', 'Ещё', e => { e.stopPropagation(); toggleMenu(); }, 'hd-more'), menuEl);
  if (screen === 'home') MOTION.ui.id = '';   // на главной и экране входа анимации шапки проповеди забываются
  if (screen === 'home' && cloudGate()){
    topbar.className = 'topbar is-home is-splash';   // экран входа и заставка — без шапки (этап 7.8; с 14.11 и экран входа): «Войти через другой аккаунт» — на самой карточке
    return;
  }
  const who = () => cloud.user ? h('span', { class:'who hide-sm', title:cloud.user.email,
    text:(cloud.user.name || cloud.user.email) + ' · ' + (cloudOn() ? ROLE_NAMES[cloud.role] || '' : 'оператор') }) : null;
  const home = { href:'#', title:'Crosspect: все разделы' };   // Crosspect в шапке — на экран выбора
  if (screen === 'pick' || screen === 'nonotes'){
    topbar.className = 'topbar is-home is-pick';
    logoReset();
    MOTION.ui.id = '';
    put(topbar, logoLockup('logo', home), h('div', { class:'grow' }), who(), more);
    return;
  }
  if (screen === 'help'){
    topbar.className = 'topbar is-home';
    topbar.append(logoLockup('logo', home), h('span', { class:'vsep' }),
      h('button', { type:'button', class:'btn ghost', onclick:() => closeHelp() }, ic('back'), 'Назад'), h('div', { class:'grow' }), more);
    return;
  }
  if (screen === 'home'){
    topbar.className = 'topbar is-home' + (homeQuery ? ' sq-open' : '');   // на телефоне поле поиска раскрыто, пока в нём что-то есть (этап 10.1.1)
    logoReset();   // на главной знак всегда обычный: незаконченная анимация сохранения относилась к проповеди
    const q = h('input', { type:'search', placeholder:'Название, автор, стих', 'aria-label':'Поиск', value:homeQuery,
      oninput:e => { homeQuery = e.target.value; renderHomeList(); } });
    const closeSearch = () => { homeQuery = ''; q.value = ''; topbar.classList.remove('sq-open'); renderHomeList(); };
    put(topbar,
      logoLockup('logo', home),
      spacePicker(),
      h('div', { class:'grow' }),
      h('button', { type:'button', class:'icon-btn hd-sq', title:'Поиск', 'aria-label':'Поиск', onclick:() => { topbar.classList.add('sq-open'); q.focus(); } }, ic('search')),   // только на телефоне (css)
      h('label', { class:'search' }, ic('search'), q,
        h('button', { type:'button', class:'icon-btn sq-close', title:'Закрыть поиск', 'aria-label':'Закрыть поиск', onclick:closeSearch }, ic('close'))),
      h('button', { type:'button', class:'btn ghost hd-help', title:'Как пользоваться Crosspect', onclick:() => openHelp() }, ic('help'), h('span', { class:'hide-sm', text:'Как пользоваться' })),
      cloudOn() ? who() : null,
      more);
    return;
  }
  /* Шапка проповеди (этап 11.6, вариант «С названием»): слева назад, название и статус, посередине вкладки, справа отмена, «Поделиться» и правка.
     Одна на обеих вкладках; просмотр и правка — на тех же местах. Остальное («Показ», «Экспорт»…) — в «⋯» (fillMenu). Вид — css/text.css */
  topbar.className = 'topbar is-doc';
  const m = state.meta, st = sermonStatus(state);
  const tabs = slidesOn() && !OL_PANELS.tri();
  topbar.append(
    h('div', { class:'z z1' },
      h('a', { class:'icon-btn hd-back', href:LIST_HASH, 'aria-label':'К списку конспектов' }, ic('back')),
      h('button', { type:'button', class:'hd-title', title:readOnly() ? 'О проповеди' : 'Изменить название, дату, автора', onclick:() => openMeta() },
        h('span', { class:'hd-name' + (m.title ? '' : ' empty'), text:m.title || 'Без названия' })),
      cloudSermon() ? statusSwitch() : h('span', { class:'stchip st-' + st.key }, h('i', { class:'st-dot' }), st.label)),   // статус и список (editor.js)
    h('span', { class:'hd-break', 'aria-hidden':'true' }),   // только на телефоне: перенос на вторую строку шапки (css)
    tabs ? h('div', { class:'seg', role:'group', 'aria-label':'Вид конспекта' },
      h('button', { type:'button', class:view === 'text' ? 'on' : '', 'aria-pressed':String(view === 'text'), onclick:() => setView('text') }, 'Текст'),
      h('button', { type:'button', class:view === 'slides' ? 'on' : '', 'aria-pressed':String(view === 'slides'), onclick:() => setView('slides') }, 'Слайды')) : h('span', { class:'seg-no' }),   // три колонки видны сразу; на телефоне — только лист
    h('div', { class:'z z3' },
      h('div', { class:'hd-info' }, histTools(),   // ↶ ↷ — пока проповедь правится (history.js)
        h('span', { id:'hd-sub', class:'hd-sub', role:'status' }), h('span', { id:'hd-save', class:'hd-save' })),   // ход сохранения; почему нельзя править (updateStatus)
      h('button', { type:'button', class:'btn ghost hd-share', onclick:() => openShare() }, ic('share'), 'Поделиться'),
      headAction(),   // «Редактировать» / «Сохранить» (lock.js)
      more));
  updateStatus();
  motionAfterTopbar();   // замок (motion.js)
}

/* Пространство в шапке главной: название, а у кого их несколько (и у админа) — выбор. Смена — сразу на главную нового */
/* Пространство в шапке главной: выпадающий список пространств, под чертой — «Настроить пространства» (этап 10.1.2, админу и редактору)
   и «Фотобанк» (этап 10.5, только админу).
   Одно пространство и настраивать нечего — просто название */
function spacePicker(){
  if (!multiSpace() && !setupSpaces().length) return h('span', { class:'org', text:cloud.spaceName });
  const trig = h('button', { type:'button', class:'org-pick', 'aria-haspopup':'listbox', 'aria-label':'Пространство: ' + cloud.spaceName,
    title:'Пространство: конспекты, люди и настройки слайдов у каждого свои', onclick:() => spaceMenu(trig) }, h('span', { class:'org-name', text:cloud.spaceName }));
  return h('span', { class:'org org-sel' }, trig, ic('down'));
}
function spaceMenu(anchor){
  const items = cloud.spaces.map(sp => ({ label:sp.name || sp.id, on:sp.id === cloud.space, pick:() => switchSpace(sp.id) }));
  if (setupSpaces().length) items.push({ sep:true }, { label:'Настроить пространства', cls:'dd-act', pick:() => openSpaces() });
  if (cloud.admin) items.push({ label:'Фотобанк', cls:'dd-act', pick:() => openPhotoBank() });   // этап 10.5, photobank.js
  dropdown(anchor, items);
  if (typeof ddEl !== 'undefined' && ddEl){   // название в шапке короткое, пункты длиннее: список шире кнопки, но не за краем окна
    ddEl.style.width = ''; ddEl.style.minWidth = Math.max(240, anchor.getBoundingClientRect().width) + 'px';
    ddEl.style.left = Math.max(8, Math.min(parseFloat(ddEl.style.left), innerWidth - ddEl.offsetWidth - 8)) + 'px';
  }
}

/* Состояние сохранения в шапке и счётчики над лентой слайдов — обновляются на каждую правку */
function updateStatus(){
  if (!state || screen !== 'sermon') return;
  histButtons();
  const sub = $('#hd-sub');
  if (sub){ const t = editing() ? editSub() : ''; if (sub.textContent !== t) sub.textContent = t; sub.title = t === 'Сохранено' ? 'Сохранено в ' + fmtTime(state.savedAt || state.cloudAt) : ''; }
  const s = $('#hd-save');
  if (s){
    if (cloudSermon()){
      const [cls, text, click] = cloudStatusLine();
      s.className = 'hd-save ' + cls; s.textContent = text; s.title = text; s.onclick = click || null;
    }
    else { s.className = 'hd-save'; s.textContent = ''; s.title = ''; s.onclick = null; }
  }
  checksLater();   // «Проверка» под настройками слайда (slides.js)
  const fc = $('#film-count');
  if (fc){
    const n = slideCount(state), sp = state.blocks.filter(b => b.type === 'splash').length, todo = units().filter(todoOn).length;   // слайды без заставок — как в списке (этап 7.7)
    const words = state.blocks.reduce((t, b) => t + (b.speech ? wordCount(b.speech) : 0), leadText(state) ? wordCount(leadText(state)) : 0), min = words / WORDS_PER_MIN;
    fc.innerHTML = '';
    fc.append(...[h('span', { text:n + ' ' + plural(n, 'слайд', 'слайда', 'слайдов') + (sp ? ' + ' + sp + ' ' + plural(sp, 'заставка', 'заставки', 'заставок') : ''), title:'Как в списке проповедей: заставки считаются отдельно' }),
      todo || filmOnlyTodo ? h('button', { type:'button', class:'film-todo' + (filmOnlyTodo ? ' on' : ''), 'aria-pressed':String(filmOnlyTodo),
        title:filmOnlyTodo ? 'Показать все слайды' : 'Показать только слайды с отметкой «доработать»', onclick:() => toggleOnlyTodo(),
        text:filmOnlyTodo ? 'только доработать · все' : todo + ' доработать' }) : null,
      words ? h('span', { class:'film-time', text:'текст ' + (min < 0.75 ? 'меньше минуты' : '≈ ' + Math.round(min) + ' мин') }) : null].filter(Boolean));   // append(null) вывел бы «null»
  }
}

/* ----- Окно «О проповеди»: название, дата, автор (раскладка и выбор даты — этап 7.8), серия и формат фона (этап 10) -----
   Одна колонка: название; дата — три ближайших воскресенья кнопками и «Другая дата…» (свой календарь); автор — список
   (preacherField в render.js), «Имя» и «Фамилия» под ним только при «Ввести вручную»; серия проповедей и (если этой роли можно
   выбирать фон вручную) формат фона — space.js. Серия и формат меняют фон слайдов сразу.
   Этап 10.1.3: название и автор обязательны — в правке окно не закрывается, пока они пусты (дата и серия заполнены всегда).
   У нового конспекта окно открывается само, «Отмена» отменяет создание; пока окно не подтвердили, в облако он не уходит
   (metaNew). В просмотре окно открывается только для чтения */
let metaOpen = false, metaNew = null;   // metaNew — id нового конспекта, у которого «О проповеди» ещё не подтвердили
const metaMissing = m => [!String(m.title || '').trim() && 'title', !preacherKey(m) && !m.noAuthor && 'author'].filter(Boolean);
const META_ERR = { 'title,author':'Укажите название и автора проповеди.', title:'Укажите название проповеди.', author:'Укажите автора проповеди.' };
function openMeta(){
  const ro = readOnly(), m = state.meta;
  const upd = () => { change(); refreshSplash(); document.title = (m.title || 'Проповедь') + ' · Crosspect'; if (fmt && fmt.isConnected) fmt._paint(); };   // превью фона — это заставка с названием, автором и датой
  const title = h('input', { class:'input', placeholder:'Название проповеди', value:m.title, autocomplete:'off', 'aria-label':'Название проповеди',
    oninput:e => { m.title = e.target.value; upd(); } });
  const fmt = isSpeaker() ? null : formatField(m, () => { upd(); refreshSlides(); });   // оформление — дело автора и редактора
  const titleF = field('Название', title), authorF = preacherField();
  const err = h('span', { class:'meta-err', role:'alert' });
  const grid = h('div', { class:'set-grid', title:'Название, автор и дата попадают на заставку' },
    titleF, dateField(m, upd), authorF,
    isSpeaker() ? null : seriesField(m, () => { upd(); refreshSlides(); refreshSplashAll(); if (fmt && fmt._refresh) fmt._refresh(); }),   // у серии бывает свой фон заставки (этап 10.9.3)
    fmt);
  let shown = false;   // ошибку показали: дальше она обновляется на ходу
  const check = show => {
    const miss = metaMissing(m);
    if (show) shown = true;
    if (shown){
      titleF.classList.toggle('invalid', miss.includes('title'));
      authorF.classList.toggle('invalid', miss.includes('author'));
      err.textContent = META_ERR[miss.join(',')] || '';
    }
    return !miss.length;
  };
  const foot = ro ? [h('span'), h('button', { type:'button', class:'btn', onclick:() => closeSettings() }, 'Закрыть')]
    : [metaNew === state.id ? h('button', { type:'button', class:'btn ghost', onclick:() => cancelNewSermon() }, 'Отмена') : h('span'),
       err, h('button', { type:'button', class:'btn primary', onclick:() => closeSettings() }, 'Готово')];
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(h('div', { class:'sheet meta-sheet' + (ro ? ' ro' : ''), role:'dialog', 'aria-label':'О проповеди' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'О проповеди' }), iconBtn('close', 'Закрыть', () => closeSettings())),
    grid, h('div', { class:'sheet-foot' }, foot)));
  if (ro) grid.inert = true;   // просмотр: поля серые, ничего не меняется
  else {
    grid.addEventListener('input', () => { if (shown) check(); });
    settingsGuard = () => {
      if (!check(true)){ (metaMissing(m)[0] === 'title' ? title : authorF.querySelector('.dfield, input')).focus(); return false; }
      if (metaNew === state.id){ metaNew = null; if (editing() && isDirty()) scheduleSave(0); }   // подтвердили: теперь конспект уходит в облако
      return true;
    };
    authorF._recheck = () => { if (shown) check(); };   // выбрали автора из списка (render.js)
  }
  metaOpen = true;
  settingsOverlay.classList.add('open');
  if (fmt) fmt._paint();   // превью фона (этап 10.8): слайду нужна ширина, поэтому рисуем после показа окна
  if (!ro && window.matchMedia('(pointer:fine)').matches) title.focus();
}
/* «Отмена» у нового конспекта: его не создаём — черновик в браузере стираем, в облако он не уходил (metaNew) */
function cancelNewSermon(){
  dropNewSermon();
  if (screen === 'sermon') navigate(LIST_HASH);
}
function dropNewSermon(){
  const id = metaNew; metaNew = null;
  if (!id) return;
  settingsGuard = null; metaOpen = false;
  settingsOverlay.classList.remove('open'); closeCalendar(); closeDropdown();
  if (ed.id === id) resetCloud();
  try { localStorage.removeItem('swp-sermon:' + id); if (LS.get('swp-sermon:last') === id) localStorage.removeItem('swp-sermon:last'); } catch(e){}
  clearTimeout(draftTimer); draftTimer = null;   // отложенная запись черновика его бы вернула
  if (state && state.id === id){ state = blank(); selId = null; screen = 'home'; }   // экран — главная: route не запишет пустой черновик
}

/* ----- Дата: кнопки и календарь — js/calendar.js ----- */
/* Даты других конспектов этого пространства — точкой в календаре, чтобы не завести второй на то же воскресенье */
function takenDates(){
  const out = new Set();
  if (cloud.list) cloud.list.forEach((r, id) => { if (r.meta && r.meta.date && (!state || id !== state.id)) out.add(r.meta.date); });
  return out;
}
CAL.taken = () => takenDates();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ddEl){ e.preventDefault(); e.stopImmediatePropagation(); closeDropdown(); } }, true);

/* Окно закрыли: шапка и заставка показывают новые название, дату и проповедника */
function afterMeta(){
  renderTopbar();
  if (inSlides()){ const b = curBlock(); if (b && b.type === 'splash') renderSide(); }
  if (txOn()) renderMain();
}

/* ----- «Как пользоваться» (этап 7.8: кнопка и страница; сама инструкция — отдельным этапом) ----- */
let helpBack = null;   // откуда открыли: туда и возвращаемся
function openHelp(){
  if (location.hash.indexOf('help') >= 0) return;
  helpBack = location.hash || '';
  navigate('#help');
}
function closeHelp(){
  if (helpBack !== null){ helpBack = null; history.back(); }   // открыли из формы: на шаг назад, туда же, где были
  else navigate('');   // открыли ссылкой #help сразу — на главную
}
function renderHelp(){
  mainEl.append(h('div', { class:'home help' },
    h('div', { class:'home-top' }, h('h1', { text:'Как пользоваться' })),
    h('div', { class:'empty' },
      h('div', { class:'empty-title', text:'Инструкция скоро появится' }),
      h('p', { class:'hint', text:'Здесь будет короткий рассказ о том, как собрать конспект, добавить слайды и передать их на вёрстку.' }),
      h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:() => closeHelp() }, ic('back'), 'Вернуться')))));
}
