'use strict';

/* ========= Слайды: лента, выбранный слайд, его меню =========
   Три колонки (этап 11.9, texttab.js): лента — слева от листа, выбранный слайд — справа, меню — под ним (BODY[type] из render.js, кнопки — under.js).
   Во вкладке «Слайды» (узкое окно, планшет) — то же без листа, под слайдом ещё «Текст к слайду». */
let filmEl = null, stageEl = null, sideEl = null;
let filmOnlyTodo = false;   // в ленте только слайды с отметкой «доработать» (для редактора)
let svFor = null;           // для какой проповеди построен экран «Слайды»: пока она та же, экран обновляется точечно (syncSlides)
/* Выбранный слайд — «единица»: обычный блок или часть отрывка (passage.js). Части больше нет — последняя часть того же блока */
const curBlock = () => { const u = unitById(selId); if (u && u.id !== selId) selId = u.id; return u; };
const blockById = id => (state && state.blocks.find(b => b.id === srcId(id))) || null;   // блок в данных (у части — весь отрывок)
const inSlides = () => screen === 'sermon' && !!filmEl && filmEl.isConnected;

/* Экран «Слайды» с нуля: открыли проповедь, пришли из «Текста», появился первый слайд.
   Дальше (правка, сохранение, отмена, перестановка, обновление из облака) — syncSlides: живые узлы, без пустых кадров (этап 7.7) */
function slidesMake(){
  filmEl = h('nav', { class:'film', 'aria-label':'Слайды проповеди' });
  stageEl = h('section', { class:'stage' });
  sideEl = h('aside', { class:'side', 'aria-label':'Настройки слайда' });
  svFor = state.id;
}
function slidesFill(o){
  if (!curBlock()) selId = state.blocks.length ? state.blocks[0].id : null;
  renderFilm(); renderStage(); renderSide();
  filmReveal(selId, { instant:true, center:!!(o && o.center) });   // выбранный слайд виден в ленте (из «Текста» — ближе к середине)
  if (state.blocks.some(b => b.type === 'scripture')) loadBible(curLang());
}
function renderSlides(o){
  if (!state.blocks.length){ filmEl = stageEl = sideEl = null; svFor = null; mainEl.append(emptyState()); return; }
  slidesMake();
  mainEl.append(h('div', { class:'sv' + (speechOpen ? ' speech-open' : '') }, filmEl, stageEl, sideEl));
  slidesFill(o);
}
/* Та же проповедь уже на экране: обновить только то, что изменилось. false — экрана нет, нужен renderSlides */
function syncSlides(){
  if (!filmEl || !filmEl.isConnected || svFor !== state.id || (!state.blocks.length && !triOn())) return false;
  if (!curBlock()) selId = state.blocks.length ? state.blocks[0].id : null;
  const sv = stageEl.closest('.sv'); if (sv) sv.classList.toggle('speech-open', speechOpen && !triOn());
  syncFilm(); syncStage(); syncSide();
  if (state.blocks.some(b => b.type === 'scripture')) loadBible(curLang());
  return true;
}
/* Слайд выбрали на листе: лента, слайд справа и меню — за ним */
function slidesPick(){
  if (!inSlides()) return;
  markFilm(); filmReveal(selId); closeTrPanel(); renderStage(); renderSide();
}
function markFilm(){ filmEl.querySelectorAll('.st').forEach(x => x.classList.toggle('on', x.dataset.id === selId)); }

function emptyState(){
  return h('div', { class:'home' }, h('div', { class:'empty' },
    h('div', { class:'empty-title', text:'Соберите конспект из слайдов' }),
    h('ol', null,
      h('li', null, 'Добавляйте слайды по ходу проповеди: места Писания, тезисы, цитаты, картинки.'),
      h('li', null, 'У каждого слайда есть «Текст к слайду»: что вы говорите, пока он на экране. На экран этот текст не выводится, его видит оператор.'),
      h('li', null, 'Если какое-то время говорите без слайда, добавьте «Заставку проповеди»: на экране будет название проповеди.'),
      h('li', null, '«Заметка оператору» — просьба к оператору: запустить видео, включить музыку.'),
      h('li', null, cloudOn() ? 'Правки сами уходят в облако церкви, их видят редакторы. Закончили — нажмите «Сохранить».' : 'Готово? Нажмите «Сохранить» и отправьте получившийся файл.')),
    readOnly() ? null : h('div', { class:'chips' },
      h('button', { type:'button', class:'btn primary', onclick:() => addBlock('splash', 0) }, ic('plus'), 'Добавить заставку'),
      h('button', { type:'button', class:'btn', onclick:() => openSheet(0) }, ic('plus'), 'Другой слайд'))));
}

/* ----- Что показывать вместо слайда у картинки, видео и свободного слайда ----- */
function mediaInfo(b, n){
  const name = cleanName(b.name), d = (b.desc || '').trim();
  if (b.type === 'image' && picOn(b)){   // этап 10.9.6.8: слайд собран — что на нём, а не «ещё не загрузили»; надписи слайда — строками
    const k = picCount(b);
    return { icon:'image', name, title:k > 1 ? 'Картинок: ' + k : k ? 'Картинка загружена' : 'Текст на слайде', lines:picItems(b).filter(l => l.kind === 'text').map(l => String(l.text || '').trim()).concat(d || []), short:'' };
  }
  if (b.type === 'image' && b.mode === 'upload') return { icon:'image', name, title:'Картинку ещё не загрузили', lines:[], short:'Нет картинки' };   // этап 10.9.1; с картинкой — слайд
  if (b.type === 'image') return { icon:'image', name, title:'Картинку сделает редактор', lines:[d], short:d || 'Сделает редактор' };   // этап 10.9.2: «Попросить редактора»
  if (b.type === 'video'){
    const t = b.mode === 'link' && (b.from || b.to) ? (b.from || '0:00') + '–' + (b.to || 'до конца') : '';
    return { icon:'video', name, title:b.mode === 'link' ? 'Видео по ссылке' : 'Видео сделает редактор',
      lines:[b.mode === 'link' ? (b.url || '').trim() : '', t && 'Показать: ' + t, d], short:b.mode === 'link' ? 'Видео' + (t ? ' · ' + t : '') : 'Сделает редактор' };
  }
  return { icon:'free', name, title:'Свободный слайд', lines:[d || 'Описание не заполнено'], short:d || 'Свободный слайд' };
}
/* Подпись под миниатюрой: номер отдельно, а здесь — название без «[N] » */
function thumbName(b, n){
  if (!TYPES[b.type].slide) return 'Заметка';
  const nm = slideName(b, n).replace(/^\[\d+\]\s*/, '');
  return nm || TYPES[b.type].label;
}
const isMissing = b => !!(flagMissing && NAMED[b.type] && !cleanName(b.name));

/* ----- Лента -----
   Миниатюры живут, пока жив слайд: узел .st-box[data-box=id] создаётся один раз, при перестановке переезжает,
   перерисовывается только слайд, у которого изменилось содержимое (отпечаток thumbFp). Новая миниатюра раскладывается
   сразу, до показа: пустой рамки без текста не бывает. Обработчики ищут блок по id: после отмены и обновления из облака
   объекты блоков новые, а узлы те же */
function thumbBody(b, n){
  if (slideDrawn(b)){ const sl = slideEl(b); if (previewRO) previewRO.observe(sl); return sl; }   // с картинкой (этап 10.9.1) — тоже слайд
  if (b.type === 'note') return h('div', { class:'mini-note', text:(b.text || '').trim() || 'Заметка оператору' });
  return h('div', { class:'ph-thumb' }, h('span', { text:mediaInfo(b, n).short }));
}
/* Отпечаток того, что видно на слайде: содержимое без отметок и текста к слайду; у заставки — ещё название, автор, дата и размер.
   Настройки слайдов сюда не входят: их смену разносит refreshSlides (settings.js) */
function thumbFp(b){
  const c = Object.assign({}, b); delete c.todo; delete c.done; delete c.collapsed; delete c.speech; delete c.custom;
  if (b.type === 'splash'){ const m = state.meta; c.m = [m.title, m.firstName, m.lastName, m.date, state.settings && state.settings.splash, splashFootOn(b), splashTitleOn(b), splashFootScale(b), splashMode(), splashDim(), splashMode() !== 'normal' && splashImage() ? splashImage().imageId : '']; }
  return JSON.stringify(c);
}
function filmActs(id){
  const B = fn => () => { const b = blockById(id); if (b) fn(b); };
  return h('div', { class:'st-acts' }, iconBtn('dup', 'Дублировать', B(duplicate)), iconBtn('trash', 'Удалить', B(removeBlock), 'danger'));
}
function filmItem(b, n){
  const id = b.id, part = isPart(b);
  const btn = h('button', { type:'button', 'data-id':id, style:'--tc:var(--c-' + b.type + ')', onclick:() => { if (!dragClick) selectBlock(id); },
    onkeydown:e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && canArrange()){ e.preventDefault(); const x = blockById(id); if (x) move(x, e.key === 'ArrowUp' ? -1 : 1); } },   // Alt+↑/↓ — переставить с клавиатуры
    class:'st t-' + b.type },
    h('div', { class:'st-thumb' }, thumbBody(b, n), h('span', { class:'fl', text:'доработать' }), part ? h('span', { class:'st-pn', text:(b._part.k + 1) + '/' + b._part.n }) : null),
    h('div', { class:'st-cap' },
      TYPES[b.type].slide ? h('span', { class:'st-n' }) : h('span', { class:'st-n' }, ic('note')),
      TYPES[b.type].slide ? h('span', { class:'st-ic', html:FILM_SVG(OL_EDITOR.ICO[b.type] || '') }) : null,
      h('span', { class:'st-name' })));
  // «Дублировать» и «Удалить» (этап 7.4): значки на миниатюре — при наведении и при фокусе; на телефоне и планшете у выбранной видны всегда. Не вложены в кнопку слайда
  const box = part ? h('div', { class:'st-box ppart', 'data-unit':id }, btn) : h('div', { class:'st-box', 'data-box':id, 'data-unit':id }, btn);
  box._fp = null;
  updateItem(box, b, n);
  return box;
}
/* Проблемные слайды (этап 9.6): жёлтый треугольник на миниатюре со статуса «Готова к вёрстке» и дальше, в «Черновике» — нет.
   Видят все роли; щелчок выбирает слайд (значок лежит внутри кнопки миниатюры). Подсказка при наведении — одна короткая фраза */
const SQUEEZE = {};   // id слайда → «текст сжат до N %» (ставит runPreview, когда Писание сжалось ниже допустимого или тезис/цитата упёрлись в минимальный размер); 0 — нет
const problemsOn = () => !!state && statusKey(state.cloudStatus) !== 'draft';
function slideProblem(b){
  const T = TYPES[b.type]; if (!T || !T.slide || b.type === 'splash') return '';
  if (NAMED[b.type] && !cleanName(b.name)) return 'Нет названия слайда';
  if (b.type === 'scripture'){
    const its = b.items || [], sc = its.filter(it => it.kind === 'scripture');
    if (!sc.length){ if (!its.some(it => it.kind === 'text' && plain(it.html).trim())) return 'Не указано место Писания'; }
    else if (sc.some(it => !String(refString(it)).trim())) return 'Не указано место Писания';
    else if (sc.some(it => !(it.verses || []).some(v => plain(v.text).trim()))) return 'Нет текста стихов';
  } else if (b.type === 'thesis' || b.type === 'quote'){
    if (!plain(b.text).trim()) return 'Слайд пустой';
    const c = charCount(b), lim = limitFor(b);
    if (lim && c > lim) return 'Много текста: ' + c + ' из ' + lim + ' символов';
  }
  const sq = SQUEEZE[b.id];
  if (sq) return 'Текст сжат до ' + sq + '%: лучше разбить на два слайда';
  return '';
}
function paintProblem(box, b){
  const btn = box.firstElementChild; if (!btn) return;
  const msg = problemsOn() ? slideProblem(b) : '';
  let m = btn.querySelector('.pb');
  if (!msg){ if (m) m.remove(); btn.classList.remove('prob'); return; }
  if (!m){ m = h('span', { class:'pb', text:'!' }); btn.querySelector('.st-thumb').append(m); }
  if (m.title !== msg) m.title = msg;
  btn.classList.add('prob');
}
/* Подпись, номер, отметки и значки миниатюры — без пересборки */
function updateItem(box, b, n){
  const btn = box.firstElementChild;
  btn.classList.toggle('on', b.id === selId);
  btn.classList.toggle('todo', todoOn(b));
  btn.classList.toggle('missing', isMissing(b));
  const num = btn.querySelector('.st-n'); if (TYPES[b.type].slide && num.textContent !== String(n)) num.textContent = String(n);
  const nm = btn.querySelector('.st-name'), name = thumbName(b, n); if (nm.textContent !== name) nm.textContent = name;
  if (b.type === 'image'){   // этап 10.9.1: загрузили картинку или сменили режим — заглушка и слайд меняются местами
    const th = btn.querySelector('.st-thumb'), cur = th && th.firstElementChild;
    if (cur && cur.classList.contains('sl') !== picOn(b)) cur.replaceWith(thumbBody(b, n));
  }
  const ph = btn.querySelector('.ph-thumb span'); if (ph) ph.textContent = mediaInfo(b, n).short;
  const mn = btn.querySelector('.mini-note'); if (mn) mn.textContent = (b.text || '').trim() || 'Заметка оператору';
  paintProblem(box, b);
  if (isPart(b)){ const pn = btn.querySelector('.st-pn'), t = (b._part.k + 1) + '/' + b._part.n; if (pn && pn.textContent !== t) pn.textContent = t; return; }   // у частей отрывка значков нет: они у подписи отрывка
  const acts = box.querySelector('.st-acts');
  if (readOnly()){ if (acts) acts.remove(); }
  else if (!acts) box.append(filmActs(b.id));
}
/* Отрывок в ленте (этап 10.4): части в одной обёртке со скобкой слева, над ними подпись и значки «Дублировать» / «Удалить» на весь отрывок.
   Перетаскивается обёртка целиком; «+» между частями нет */
function filmGroup(b){
  const box = h('div', { class:'st-box pgroup', 'data-box':b.id, style:'--tc:var(--c-' + b.type + ')' },
    h('div', { class:'pg-head' }, h('span', { class:'pg-cap' })), h('div', { class:'pg-body' }));
  box._parts = new Map();
  return box;
}
function syncGroup(box, b, nums){
  const cap = box.querySelector('.pg-cap'), t = passageLabel(b); if (cap.textContent !== t) cap.textContent = t;
  const head = box.firstElementChild, acts = head.querySelector('.st-acts');
  if (readOnly()){ if (acts) acts.remove(); } else if (!acts) head.append(filmActs(b.id));
  const body = box.querySelector('.pg-body'), want = [];
  unitsOf(b).forEach(u => {
    if (filmOnlyTodo && !todoOn(u)) return;
    let pb = box._parts.get(u.id);
    if (pb){ box._parts.delete(u.id); updateItem(pb, u, nums[u.id]); } else pb = filmItem(u, nums[u.id]);
    want.push([u.id, pb]);
  });
  box._parts.forEach(x => x.remove());
  box._parts = new Map(want);
  let ref = body.firstChild;
  want.forEach(([, n]) => { if (n === ref) ref = ref.nextSibling; else body.insertBefore(n, ref); });
  while (ref){ const nx = ref.nextSibling; ref.remove(); ref = nx; }
}
/* Узел миниатюры слайда или части по id */
const unitBox = id => filmEl && filmEl.querySelector('.st-box[data-unit="' + id + '"]');
/* Верх ленты: скрыть, «Слайды», список или миниатюры; под ним — сколько слайдов и времени (updateStatus) */
const FILM_SVG = p => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
const FILM_ICO = { hide:FILM_SVG('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.500v15"/>'), list:FILM_SVG('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
  thumb:FILM_SVG('<rect x="4" y="4" width="16" height="7" rx="1.500"/><rect x="4" y="14" width="16" height="6" rx="1.500"/>') };
function filmHead(){
  let hd = filmEl.querySelector(':scope > .film-head');
  if (!hd){
    const b = (k, fn) => h('button', { type:'button', class:'tb', 'data-nav':k, html:FILM_ICO[k], onclick:fn });
    hd = h('div', { class:'film-head' }, h('div', { class:'film-top' },
      b('hide', () => setNav(layout.nav === 'hide' ? layout.last || 'thumb' : 'hide')), h('span', { class:'film-t', text:'Слайды' }), b('list', () => setNav('list')), b('thumb', () => setNav('thumb'))),
      h('div', { class:'film-count', id:'film-count' }));
    filmEl.prepend(hd);
  }
  const nav = triOn() ? layout.nav : 'thumb', set = (k, label, on) => { const x = hd.querySelector('[data-nav=' + k + ']'); x.setAttribute('aria-label', label); x.title = label; if (on !== undefined) x.setAttribute('aria-pressed', String(on)); };
  set('hide', nav === 'hide' ? 'Показать слайды' : 'Скрыть слайды'); set('list', 'Списком', nav === 'list'); set('thumb', 'Миниатюрами', nav === 'thumb');
  filmEl.classList.toggle('list', nav === 'list'); filmEl.classList.toggle('hid', nav === 'hide');
}
function setNav(v){
  if (v === layout.nav) return;
  if (v !== 'hide') layout.last = v;
  layout.nav = v; saveLayout(); filmHead(); applyLayout();
  units().forEach(b => { const box = unitBox(b.id); if (box) box._fp = null; }); syncFilm(); filmReveal(selId, { instant:true });
}
function renderFilm(){
  filmEl.innerHTML = '';
  syncFilm();
}
function syncFilm(){
  filmHead();
  const nums = slideNums();
  if (filmOnlyTodo && !units().some(todoOn)) filmOnlyTodo = false;   // отмеченных не осталось: показываем всё
  const head = filmEl.querySelector(':scope > .film-head');
  const arrange = canArrange(), ro = readOnly();
  filmEl.classList.toggle('arrange', arrange);
  const old = new Map();
  filmEl.querySelectorAll(':scope > .st-box').forEach(x => old.set(x.dataset.box, x));
  const want = [];
  state.blocks.forEach((b, i) => {
    const grp = !!passageParts(b);
    if (filmOnlyTodo && !unitsOf(b).some(todoOn)) return;
    let box = old.get(b.id), gap = null;
    if (box && box.classList.contains('pgroup') !== grp){ gap = box._gap; old.delete(b.id); box.remove(); box = null; }   // отрывок стал одним слайдом или наоборот — новый узел
    if (box){ old.delete(b.id); if (grp) syncGroup(box, b, nums); else updateItem(box, b, nums[b.id]); }
    else { box = grp ? filmGroup(b) : filmItem(b, nums[b.id]); if (gap) box._gap = gap; if (grp) syncGroup(box, b, nums); }
    if (arrange){ const g = box._gap || (box._gap = filmGap()); g.dataset.at = String(i); g.classList.toggle('first', !want.length); want.push(g); }   // «+» между слайдами и перед первым: вставить сюда; виден при наведении (этап 9.8)
    want.push(box);
  });
  if (!ro){
    // после последнего слайда — пунктирная плашка размером с миниатюру (этап 9.8; только в правке): видна всегда
    let add = filmEl.querySelector(':scope > .film-end');
    if (!add){
      add = h('div', { class:'film-end' });
      add.append(h('button', { type:'button', class:'film-ins film-plate', title:'Добавить', onclick:() => openSheet(state.blocks.length) }, ic('plus'), 'Добавить'));
    }
    add.dataset.at = String(state.blocks.length);
    want.push(add);
  }
  // расставить по порядку: узлы, что уже стоят на месте, не трогаем; лишнее (удалённые слайды, «+» в просмотре) — убрать
  const focus = filmEl.contains(document.activeElement) ? document.activeElement : null;
  let ref = head.nextSibling;
  want.forEach(n => { if (n === ref) ref = ref.nextSibling; else filmEl.insertBefore(n, ref); });
  while (ref){ const nx = ref.nextSibling; ref.remove(); ref = nx; }
  if (focus && focus.isConnected && document.activeElement !== focus) focus.focus({ preventScroll:true });
  if (arrange) armDrag(filmEl);
  // новые миниатюры — разложить сразу (шрифты и фон к этому времени готовы: slideAssetsReady в app.js); изменённые — на месте
  units().forEach(b => {
    if (!slideDrawn(b)) return;
    const box = unitBox(b.id); if (!box) return;
    if (box._fp !== thumbFp(b)){ clearTimeout(previewTimers[b.id]); runPreview(b, box); }
  });
  updateStatus();
}
/* Переставлять и вставлять можно, когда проповедь правится и в ленте видны все слайды */
const canArrange = () => !readOnly() && !filmOnlyTodo;
function filmGap(){
  const g = h('div', { class:'film-gap' });
  g.append(h('button', { type:'button', class:'film-ins', title:'Добавить', 'aria-label':'Добавить', onclick:() => openSheet(+g.dataset.at) }, ic('plus')));
  return g;
}

/* Выбранный слайд целиком в видимой части ленты. Положение берём по раскладке (offsetTop), а не по экрану:
   во время плавного переезда миниатюры сдвинуты. o.center — ближе к середине (переход из «Текста»), o.with — второй слайд,
   который тоже должен быть виден, если оба помещаются (копия и исходный), o.instant — без плавной прокрутки */
function filmReveal(id, o){
  o = o || {};
  if (!inSlides() || !id) return;
  const box = unitBox(id); if (!box) return;
  const row = getComputedStyle(filmEl).flexDirection === 'row';
  const pos = el => { let a = 0, e = el; while (e && e !== filmEl){ a += row ? e.offsetLeft : e.offsetTop; e = e.offsetParent; } return a; };
  const view = row ? filmEl.clientWidth : filmEl.clientHeight, cur = row ? filmEl.scrollLeft : filmEl.scrollTop, m = 10;
  let a = pos(box), z = a + (row ? box.offsetWidth : box.offsetHeight);
  const other = o.with && unitBox(o.with);
  if (other){ const oa = pos(other), oz = oa + (row ? other.offsetWidth : other.offsetHeight); if (Math.max(z, oz) - Math.min(a, oa) + 2 * m <= view){ a = Math.min(a, oa); z = Math.max(z, oz); } }
  let to = cur;
  if (o.center) to = (a + z) / 2 - view / 2;
  else if (a - m < cur) to = a - m;
  else if (z + m > cur + view) to = z + m - view;
  const max = (row ? filmEl.scrollWidth : filmEl.scrollHeight) - view;
  to = Math.max(0, Math.min(max, Math.round(to)));
  if (Math.abs(to - cur) < 1) return;
  filmEl.scrollTo({ [row ? 'left' : 'top']:to, behavior:o.instant || MOTION.off() ? 'auto' : 'smooth' });
}

/* ----- Перетаскивание слайдов в ленте -----
   Мышь: нажать и повести. Телефон: подержать палец на слайде, пока он не приподнимется, и вести.
   Слайд приподнимается (тень, чуть крупнее) и идёт за указателем; соседи плавно раздвигаются там, где он встанет.
   Отпустили — данные меняются, узлы переставляются, и слайд мягко доезжает на место (motionFilm). Номера и названия [N]
   пересчитываются сами. Узлы не пересоздаются, ничего не подгружается. У края ленты она прокручивается сама, плавно */
let drag = null, dragClick = false;
function armDrag(film){
  if (film.dataset.armed) return;
  film.dataset.armed = '1';
  film.addEventListener('pointerdown', e => {
    const it = e.target.closest('.st'); if (!it || e.button > 0 || !canArrange()) return;
    const gb = it.closest('.pgroup') || it.closest('.st-box');   // часть отрывка тянет весь отрывок
    const d = drag = { id:gb.dataset.box, it, box:gb, x0:e.clientX, y0:e.clientY, x:e.clientX, y:e.clientY, pid:e.pointerId, mouse:e.pointerType === 'mouse', on:false, at:-1, timer:0, raf:0 };
    if (!d.mouse) d.timer = setTimeout(() => { if (drag === d) startDrag(film, d); }, 380);
  });
  film.addEventListener('pointermove', e => {
    const d = drag; if (!d || e.pointerId !== d.pid) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.on){
      const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
      if (d.mouse && dist > 6) startDrag(film, d);
      else if (!d.mouse && dist > 10){ clearTimeout(d.timer); drag = null; }   // палец повели сразу — это прокрутка ленты
      if (!d.on) return;
    }
    e.preventDefault();
    dragFollow(film, d);
  });
  const end = e => {
    const d = drag; if (!d || (e && e.pointerId !== d.pid)) return;
    clearTimeout(d.timer); cancelAnimationFrame(d.raf); drag = null;
    if (!d.on) return;
    dragClick = true; setTimeout(() => { dragClick = false; }, 0);   // отпускание после перетаскивания — не выбор слайда
    const b = state.blocks.find(x => x.id === d.id);
    const ok = e && e.type === 'pointerup' && b && d.at >= 0;
    const clear = () => dragClear(film, d);
    if (ok) moveTo(b, d.at, { prep:clear, lift:d.id });   // данные и узлы — на новое место, слайд доезжает из-под указателя
    else motionFilm(clear, { lift:d.id });                  // на своё же место: просто мягко вернуть
  };
  film.addEventListener('pointerup', end);
  film.addEventListener('pointercancel', end);
  film.addEventListener('touchmove', e => { if (drag && drag.on) e.preventDefault(); }, { passive:false });   // пока тянем — лента не прокручивается
  film.addEventListener('contextmenu', e => { if (drag) e.preventDefault(); });
}
function startDrag(film, d){
  d.on = true;
  d.row = getComputedStyle(film).flexDirection === 'row';
  const boxes = [...film.querySelectorAll(':scope > .st-box')];
  const fr = film.getBoundingClientRect(), sc = () => d.row ? film.scrollLeft : film.scrollTop;
  d.sc0 = sc(); d.sc = sc;
  // места в координатах содержимого ленты (не зависят от прокрутки): начало, середина, размер
  d.slots = boxes.map(x => { const r = x.getBoundingClientRect(); const a = (d.row ? r.left - fr.left : r.top - fr.top) + d.sc0; return { el:x, id:x.dataset.box, a, size:d.row ? r.width : r.height }; });
  d.from = d.slots.findIndex(s => s.el === d.box);
  const me = d.slots[d.from], next = d.slots[d.from + 1], prev = d.slots[d.from - 1];
  d.step = next ? next.a - me.a : prev ? me.a - prev.a : me.size;   // сколько места занимает слайд вместе с промежутком
  d.pos = d.from;
  film.classList.add('dragging'); d.it.classList.add('dragging'); d.box.classList.add('lifted');
  d.slots.forEach(s => { if (s.el !== d.box) s.el.classList.add('shifting'); });
  try { film.setPointerCapture(d.pid); } catch(err){}
  if (!d.mouse && navigator.vibrate) try { navigator.vibrate(12); } catch(err){}
  const loop = () => { if (drag !== d) return; dragEdge(film, d); d.raf = requestAnimationFrame(loop); };
  d.raf = requestAnimationFrame(loop);
  dragFollow(film, d);
}
/* Слайд — под указателем; соседи сдвигаются туда, где окажутся, если отпустить сейчас */
function dragFollow(film, d){
  const ds = d.sc() - d.sc0;
  const off = (d.row ? d.x - d.x0 : d.y - d.y0) + ds;
  d.box.style.transform = (d.row ? 'translateX(' : 'translateY(') + off + 'px) scale(1.04)';   // идёт вдоль ленты
  const me = d.slots[d.from], mid = me.a + off + me.size / 2;
  // куда встанет: сколько соседей (по их прежним местам) осталось выше середины перетаскиваемого
  let pos = 0;
  d.slots.forEach((s, k) => { if (k !== d.from && s.a + s.size / 2 < mid) pos++; });
  if (pos !== d.pos || !d.shown){
    d.pos = pos; d.shown = true;
    d.slots.forEach((s, k) => {
      if (k === d.from) return;
      const j = k < d.from ? k : k - 1;                       // место среди остальных
      const was = k, now = j < pos ? j : j + 1;                // где стоит сейчас и где будет
      const sh = (now - was) * d.step;
      s.el.style.transform = sh ? (d.row ? 'translateX(' + sh + 'px)' : 'translateY(' + sh + 'px)') : '';
    });
  }
  // в данных: вставить перед блоком, который окажется следующим; в конец — длина списка
  const others = d.slots.filter((s, k) => k !== d.from);
  const nextId = others[pos] ? others[pos].id : null;
  const at = nextId ? state.blocks.findIndex(b => b.id === nextId) : state.blocks.length;
  const from = state.blocks.findIndex(b => b.id === d.id);
  d.at = at === from || at === from + 1 ? -1 : at;   // на своё же место — ничего не меняется
}
/* У края ленты — прокрутка, тем быстрее, чем ближе к краю (каждый кадр, а не шагами) */
function dragEdge(film, d){
  const fr = film.getBoundingClientRect(), edge = 56;
  const p = d.row ? d.x : d.y, lo = d.row ? fr.left : fr.top, hi = d.row ? fr.right : fr.bottom;
  let v = 0;
  if (p < lo + edge) v = -Math.ceil(14 * Math.min(1, (lo + edge - p) / edge));
  else if (p > hi - edge) v = Math.ceil(14 * Math.min(1, (p - hi + edge) / edge));
  if (!v) return;
  const before = d.sc();
  if (d.row) film.scrollLeft += v; else film.scrollTop += v;
  if (d.sc() !== before) dragFollow(film, d);
}
/* Снять с узлов всё, что ставило перетаскивание (сдвиги без обратной анимации: дальше их ведёт motionFilm) */
function dragClear(film, d){
  film.classList.remove('dragging');
  d.it.classList.remove('dragging');
  d.slots.forEach(s => { s.el.classList.remove('lifted', 'shifting'); s.el.style.transform = ''; });
}
/* Счётчик «N доработать» над лентой: щелчок оставляет в ленте только отмеченные слайды и возвращает все */
function toggleOnlyTodo(){ filmOnlyTodo = !filmOnlyTodo; syncFilm(); }

/* Обновить подпись и отметки одной миниатюры, не пересобирая ленту */
function refreshThumb(b){
  if (!inSlides()) return;
  if (b.type === 'scripture'){ syncFilm(); return; }   // Писание может стать отрывком или перестать им быть: лента точечно (части, подпись)
  const box = unitBox(b.id); if (!box) return;
  updateItem(box, b, slideNums()[b.id]);
  updateStatus();
}

function selectBlock(id){
  if (id === selId || !unitById(id)) return;
  selId = id; histSel(id);
  slidesPick();   // стрелки у сцены, щелчок у края: миниатюра докручивается в видимую часть
  txGo(id);       // и лист — к этому слайду
}
function stepSel(d){
  const us = units(), i = us.indexOf(curBlock()), j = i + d;
  if (j >= 0 && j < us.length) selectBlock(us[j].id);
}

/* ----- Сцена: слайд, панель над ним, «Текст к слайду» -----
   Собирается заново только при выборе другого слайда; слайд раскладывается сразу (без пустого кадра).
   Тот же слайд (правка, сохранение, вход в правку и выход) — syncStage: панель над слайдом, раскладка на месте, «Текст к слайду» — если изменился */
function renderStage(){
  const b = curBlock(), prev = stageEl.querySelector('.stage-hold') || stageEl.querySelector('.stage-slide > .sl');
  partPick = -1;   // выбранная часть слайда (under.js) — у прежнего слайда
  stageEl.innerHTML = ''; stageEl._id = null; if (!b) return;
  const n = slideNums()[b.id];
  stageEl.className = 'stage t-' + b.type;
  stageEl.style.setProperty('--tc', 'var(--c-' + b.type + ')');
  put(stageEl, stageBar(b, n),
    h('div', { class:'stage-view' }, stageVisual(b, n), h('div', { class:'stage-info' })),
    TYPES[b.type].slide && !triOn() ? speechBox(b) : null);   // рядом с листом поле не нужно: текст — на листе
  stageEl._id = b.id; stageEl._fp = thumbFp(b); stageEl._ro = readOnly();
  if (slideDrawn(b)){ clearTimeout(previewTimers[b.id]); runPreview(b); }   // и картинка — сразу, а не через 90 мс после ResizeObserver (этап 10.9.6.8)
  stageHold(b, prev);
}
/* Этап 10.9.6.8: пока картинка или фото нового слайда не готовы к показу, поверх лежит прежний кадр — иначе на миг виден один фон.
   Не дольше STAGE_HOLD мс: картинка, которой ещё нет в браузере, может идти из облака долго */
const STAGE_HOLD = 600;
function stageHold(b, prev){
  const box = stageEl.querySelector('.stage-slide'), sl = box && box.querySelector('.sl');
  if (!prev || !sl || !sl.clientWidth) return;
  const pics = picItems(b).some(l => l.kind === 'pic'), imgs = () => [...sl.querySelectorAll('.sl-pic img, .sl-photo img')].filter(im => im.getAttribute('src'));
  if (!pics && !imgs().length) return;
  if (previewRO) previewRO.unobserve(prev);
  prev.removeAttribute('data-id'); prev.removeAttribute('aria-label'); prev.setAttribute('aria-hidden', 'true');   // кадр больше не слайд: его не перерисовывают
  prev.classList.add('stage-hold');
  box.append(prev);
  const ready = (async () => {
    if (pics){ await picReady(b); if (sl.isConnected) picPaint(sl, b); }
    await Promise.all(imgs().map(im => im.decode().catch(() => {})));
  })();
  Promise.race([ready, new Promise(res => setTimeout(res, STAGE_HOLD))]).catch(() => {}).then(() => prev.remove());
}
function syncStage(){
  const b = curBlock();
  if (!b){ if (stageEl._id != null || stageEl.firstChild) renderStage(); return; }
  if (stageEl._id !== b.id){ renderStage(); return; }
  const n = slideNums()[b.id];
  const bar = stageEl.querySelector('.stage-bar'); if (bar) bar.replaceWith(stageBar(b, n));
  const fp = thumbFp(b), ro = readOnly();
  if (stageEl._fp !== fp || (b.type === 'image' && stageEl._ro !== ro)){   // «+» на пустой картинке — только в правке
    stageEl._fp = fp; stageEl._ro = ro;
    if (b.type === 'image') imageStage(b, n);
    else if (PREVIEW[b.type]){ clearTimeout(previewTimers[b.id]); runPreview(b); }
    else { const v = stageEl.querySelector('.ph-big, .note-plate'); if (v) v.replaceWith(stageVisual(b, n)); }
  }
  const sp = stageEl.querySelector('.speech');
  if (sp && (sp._b !== b || sp._v !== b.speech)) sp.replaceWith(speechBox(b));   // другой объект (отмена, облако) или другой текст
  else if (sp){ const r = sp.querySelector('.rich'); if (r) r.inert = readOnly(); }   // вход в правку и выход: только доступность
}
function stageBar(b, n){
  const T = TYPES[b.type], us = units(), i = us.indexOf(b), total = us.length;
  const P = b._part;
  return h('div', { class:'stage-bar' },
    h('span', { class:'cap strong', text:(T.slide ? n + ' · ' : '') + T.label + (P ? ' · отрывок, слайд ' + (P.k + 1) + ' из ' + P.n : '') }),
    h('div', { class:'grow' }),
    T.slide && h('button', { type:'button', class:'btn nm-btn', title:'Скопировать название слайда для Holyrics', 'aria-label':'Скопировать название слайда', onclick:() => copyText(slideName(b, n), 'Скопировано: ') }, ic('tag'), 'Название'),
    (PREVIEW[b.type] || BLANK_JPEG[b.type]) && h('button', { type:'button', class:'btn jpg-btn', disabled:isCustomSplash(b) && !picOn(b), title:isCustomSplash(b) && !picOn(b) ? 'Заставку не загрузили — JPEG не собирается' : BLANK_JPEG[b.type] && !picOn(b) ? 'Скачать пустой слайд в JPEG: рамка и фон без текста, основа для Canva' : 'Скачать слайд в JPEG', onclick:() => exportOne(b) }, ic('jpg'), 'JPEG'),
    T.slide && canFlag() && h('button', { type:'button', class:'btn todo' + (b.todo ? ' on' : ''), 'aria-pressed':String(!!b.todo),
      title:b.todo ? 'Снять отметку «доработать»' : 'Отметить «доработать»: слайд нужно сделать или поправить вручную.' + (cloudOn() ? ' Автор тоже её увидит.' : ''), onclick:() => toggleTodo(b) }, ic('flag'), 'Доработать'),
    h('div', { class:'stepper' },
      h('button', { type:'button', class:'icon-btn', 'aria-label':'Предыдущий слайд', title:'Предыдущий', disabled:i <= 0, onclick:() => stepSel(-1) }, ic('back')),
      h('span', { text:(i + 1) + ' / ' + total }),
      h('button', { type:'button', class:'icon-btn', 'aria-label':'Следующий слайд', title:'Следующий', disabled:i >= total - 1, onclick:() => stepSel(1) }, ic('next'))));
}
function stageVisual(b, n, show){
  if (slideDrawn(b)){ const sl = slideEl(b), box = h('div', { class:'stage-slide' }, sl); if (previewRO) previewRO.observe(sl); return b.type === 'image' ? picDrop(box, b.id) : box; }
  if (b.type === 'note') return h('div', { class:'note-plate' },
    h('div', { class:'note-tag' }, ic('note'), 'Оператору'),
    h('div', { class:'note-text' + ((b.text || '').trim() ? '' : ' empty'), text:(b.text || '').trim() || 'Текст заметки' }));
  if (b.type === 'image' && !show){ const sl = slideEl(b); if (previewRO) previewRO.observe(sl); return picDrop(h('div', { class:'stage-slide im-on' }, sl, picEmpty(b)), b.id); }   // картинки ещё нет: рамка и фон, место под неё
  const M = mediaInfo(b, n);
  return h('div', { class:'ph-big' }, ic(M.icon),
    h('div', null, h('div', { class:'ph-name' + (M.name ? '' : ' empty'), text:M.name || 'Без названия' }),
      h('div', { class:'ph-title', text:M.title }),
      M.lines.filter(Boolean).map(t => h('div', { class:'ph-line', text:t }))));
}
/* «Картинка»: появилась первая картинка или убрали последнюю — слайд и место под картинку меняются местами; слайд уже стоит — картинку перерисовал picRepaintAll */
function imageStage(b, n){
  const v = stageEl.querySelector('.stage-slide'); if (!v) return;
  if (picOn(b) === !!v.querySelector('.im-empty')){ v.replaceWith(stageVisual(b, n)); }
  clearTimeout(previewTimers[b.id]); runPreview(b);
}
/* «Текст к слайду»: что проповедник говорит, пока слайд на экране. На экран не идёт; оператор видит его в виде «Текст» и в PDF */
function speechBox(b){
  const cnt = h('span', { class:'count' }), show = () => { cnt.textContent = speechInfo(wordCount(b.speech)); };
  show();
  const toggleBtn = h('button', { type:'button', class:'btn ghost small speech-toggle', onclick:() => {
    speechOpen = !speechOpen;
    const sv = stageEl.closest('.sv'); if (sv) sv.classList.toggle('speech-open', speechOpen);
    toggleBtn.textContent = speechOpen ? 'Свернуть ↓' : 'Развернуть ↑';
    if (PREVIEW[b.type]) schedulePreview(b);
  } }, speechOpen ? 'Свернуть ↓' : 'Развернуть ↑');
  const box = rich(b.speech, { key:b.id + ':speech', cls:'speech-text',
    ph:b.type === 'splash' ? 'Что вы говорите, пока на экране заставка: вступление, история, переход к следующей мысли' : 'Что вы говорите, пока этот слайд на экране. Оператор увидит этот текст у себя',
    onInput:v => { b.speech = v; sec._v = v; show(); change(); } });
  const bar = fmtBar();
  if (readOnly()) box.inert = bar.inert = true;   // просмотр: серое поле, щелчок подсвечивает «Редактировать» (lock.js)
  const sec = h('section', { class:'speech fmt-zone', 'aria-label':'Текст к слайду' },
    h('div', { class:'speech-head' }, h('span', { class:'cap', text:'Текст к слайду' }), bar, cnt, toggleBtn), box);
  sec._b = b; sec._v = b.speech;   // syncStage: пересобрать, только если блок или текст поменялись не отсюда
  return sec;
}

/* ----- Меню и поля слайда -----
   Пересобираются, когда выбран другой слайд, поменялись его номер, объект (отмена, облако), режим правки или права;
   иначе syncSide их не трогает (прокрутка панели сохраняется) */
function sideKey(b){ return [underKey(b), b.id, slideNums()[b.id], readOnly(), canFlag(), canEditSlidesCfg(), authorWaits(), canEditCloud()].join('|'); }
function renderSide(){
  const b = curBlock(); sideEl.innerHTML = ''; sideEl._key = null; sideEl._b = null; if (!b) return;
  const n = slideNums()[b.id];
  sideEl.className = 'side t-' + b.type;
  sideEl.style.setProperty('--tc', 'var(--c-' + b.type + ')');
  const body = h('div', { class:'bbody' });
  BODY[b.type](srcOf(b), body, n);   // у части отрывка правится весь отрывок
  if (readOnly()) body.inert = true;   // просмотр: поля серые (CSS по [inert]), щелчок подсвечивает «Редактировать» (lock.js); плашки «Только просмотр» нет с этапа 9.8
  const rows = underRows(b);
  put(sideEl, rows.length ? h('div', { class:'under' }, rows) : null, body.firstChild ? body : null, checksCard());
  // «доработать» — кнопкой над слайдом (stageBar); переставляют, дублируют и удаляют слайды в ленте слева
  growAll(sideEl);   // «Дублировать» и «Удалить» — значками на миниатюре в ленте (этап 7.4)
  sideEl._key = sideKey(b); sideEl._b = b;
}
function syncSide(){
  const b = curBlock();
  if (b ? sideEl._b === b && sideEl._key === sideKey(b) : !sideEl.firstChild) return;
  const top = sideEl.scrollTop, same = b && sideEl._b && sideEl._b.id === b.id;
  renderSide();
  if (same) sideEl.scrollTop = top;
}

/* ----- Проверка (до этапа 11.6 — карточка на вкладке «Текст») -----
   Под настройками слайда: замечания по всему конспекту, нажатие открывает слайд */
function sermonChecks(){
  const out = [], nums = slideNums();
  missingNames().forEach(b => out.push({ id:b.id, text:'Слайд ' + nums[b.id] + ' — нет названия' }));
  state.blocks.forEach(b => {
    const k = nums[b.id];
    if (b.type === 'thesis' || b.type === 'quote'){ const c = charCount(b), lim = limitFor(b); if (c > lim) out.push({ id:b.id, text:'Слайд ' + k + ' — длинный текст: ' + c + ' знаков, лимит ' + lim }); }
    if (b.type === 'image' && b.mode === 'upload' && !picOn(b)) out.push({ id:b.id, text:'Слайд ' + k + ' — картинку не загрузили' });
    if (b.type === 'image' && b.mode === 'ask' && !(b.desc || '').trim()) out.push({ id:b.id, text:'Слайд ' + k + ' — не описано, какая нужна картинка' });
    if (b.type === 'video' && b.mode === 'link' && !(b.url || '').trim()) out.push({ id:b.id, text:'Слайд ' + k + ' — нет ссылки на видео' });
    if (b.type === 'video' && b.mode === 'ask' && !(b.desc || '').trim()) out.push({ id:b.id, text:'Слайд ' + k + ' — не описано, какое видео нужно' });
    if (b.type === 'scripture' && !b.items.some(it => it.kind === 'scripture' && (it.verses || []).some(v => plain(v.text).trim()))) out.push({ id:b.id, text:'Слайд ' + k + ' — не выбрано место Писания' });
  });
  units().filter(todoOn).forEach(b => out.push({ id:b.id, text:'Слайд ' + nums[b.id] + ' — доработать' }));
  return out.sort((a, b) => nums[a.id] - nums[b.id]);
}
let checksT = 0;
function checksCard(){ const el = h('section', { class:'chk-card', 'aria-label':'Проверка' }); paintChecks(el); return el; }
function paintChecks(el){
  const list = sermonChecks(), key = JSON.stringify(list); if (el._key === key) return;
  el._key = key;
  el.replaceChildren(h('div', { class:'cap', text:'Проверка' }), list.length ? h('div', { class:'chk-list' }, list.map(x => h('button', { type:'button', class:'chk', onclick:() => selectBlock(x.id) }, h('span', { class:'warn', 'aria-hidden':'true', text:'!' }), h('span', { text:x.text }))))
    : h('div', { class:'chk' }, h('span', { class:'ok', 'aria-hidden':'true', text:'✓' }), h('span', { text:'Замечаний нет' })));
}
/* После правки — когда набор даст паузу */
function checksLater(){ clearTimeout(checksT); checksT = setTimeout(() => { const el = inSlides() && sideEl.querySelector('.chk-card'); if (el) paintChecks(el); }, 400); }

/* ----- Обновление после правки ----- */
/* Перерисовать настройки и панель выбранного слайда; миниатюра и предпросмотр обновляются сразу, без паузы */
function rerender(b, focusKey, offset){
  if (!inSlides()) return;
  if (b.type === 'scripture'){ rerenderPassage(srcOf(b), focusKey, offset); return; }
  if (b.id === selId){
    const bar = stageEl.querySelector('.stage-bar');
    if (bar) bar.replaceWith(stageBar(b, slideNums()[b.id]));
    renderSide();
    stageEl._fp = thumbFp(b);
  }
  refreshThumb(b);
  if (PREVIEW[b.type]){ clearTimeout(previewTimers[b.id]); runPreview(b); }
  else updateCounter(b);
  if (focusKey) focusRich(focusKey, offset);
}
/* Писание (и отрывок): части могли появиться, пропасть или сдвинуться — лента и сцена точечно, справа — заново */
function rerenderPassage(b, focusKey, offset){
  const cur = curBlock();
  syncFilm();
  if (cur && srcOf(cur) === b){
    const u = curBlock();
    if (stageEl._id !== u.id) renderStage();
    else { const bar = stageEl.querySelector('.stage-bar'); if (bar) bar.replaceWith(stageBar(u, slideNums()[u.id])); syncStage(); }
    renderSide();
    stageEl._fp = thumbFp(u);
  }
  unitsOf(b).forEach(u => { clearTimeout(previewTimers[u.id]); runPreview(u); });
  if (focusKey) focusRich(focusKey, offset);
}
/* Данные слайда изменились: пересчитать предпросмотр, подпись и заглушку */
function updateCounter(b){
  if (!inSlides()) return;
  if (slideDrawn(b)) schedulePreview(b);
  refreshThumb(b);
  if (!PREVIEW[b.type] && b.id === selId){
    // картинка (этап 10.9.1): загрузили или сменили режим — заглушка и слайд меняются местами
    if (b.type === 'image'){ imageStage(b, slideNums()[b.id]); return; }
    const v = stageEl.querySelector('.ph-big, .note-plate'); if (v) v.replaceWith(stageVisual(b, slideNums()[b.id]));
  }
}
