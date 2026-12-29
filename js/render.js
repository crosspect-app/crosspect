'use strict';

/* Проповедник: из списка («Фамилия Имя») или вручную — имя и фамилия отдельно (на заставке «Имя ФАМИЛИЯ») */
/* Автор (этап 7.8). Список авторов пространства — люди из таблицы «Пространство» → «Люди» (этап 10, space.js):
   • список есть: «Выберите автора» → имена → линия → «Без автора» (meta.noAuthor, этап 10.9.6.8) и «Ввести вручную»; «Имя» и «Фамилия» видны только при «Ввести вручную»;
   • списка нет: поле «Ввести вручную» не раскрывается, под ним сразу «Имя» и «Фамилия».
   Данные из аккаунта Google не берём: только список или ручной ввод */
function preacherField(){
  const m = state.meta, key = preacherKey(m), list = PREACHERS.slice();
  const upd = () => { change(); refreshSplash(); };
  const recheck = () => { const f = trig && trig.closest('.author-field'); if (f && f._recheck) f._recheck(); };   // окно «О проповеди» обновляет ошибку (этап 10.1.3)
  let trig = null;
  const manualNow = !list.length || (!!key && !list.includes(key));
  const first = h('input', { class:'input', placeholder:'Имя', 'aria-label':'Имя', autocomplete:'off', value:manualNow ? m.firstName || '' : '', oninput:e => { m.firstName = e.target.value; delete m.noAuthor; upd(); } });
  const last = h('input', { class:'input', placeholder:'Фамилия', 'aria-label':'Фамилия', autocomplete:'off', value:manualNow ? m.lastName || '' : '', oninput:e => { m.lastName = e.target.value; delete m.noAuthor; upd(); } });
  const names = h('div', { class:'grid-eq author-names', style:manualNow ? '' : 'display:none' }, first, last);
  const label = k => preacherName(splitPreacher(k));
  if (!list.length){
    return h('div', { class:'field author-field' }, h('span', { class:'lbl', text:'Автор' }),
      h('div', { class:'dfield fixed', 'aria-disabled':'true', title:'Списка авторов в пространстве пока нет: имя вводится вручную' }, 'Ввести вручную'), names);
  }
  const text = h('span', { class:'dtext' });
  const show = mode => {
    const k = preacherKey(m);
    if (mode === 'manual'){ text.textContent = 'Ввести вручную'; text.classList.remove('ph'); names.style.display = ''; }
    else if (k && list.includes(k)){ text.textContent = label(k); text.classList.remove('ph'); names.style.display = 'none'; }
    else if (m.noAuthor && !k){ text.textContent = 'Без автора'; text.classList.remove('ph'); names.style.display = 'none'; }
    else { text.textContent = 'Выберите автора'; text.classList.add('ph'); names.style.display = 'none'; }
  };
  trig = h('button', { type:'button', class:'dfield', 'aria-haspopup':'listbox', 'aria-label':'Автор', onclick:() => dropdown(trig, [
      ...list.map(k => ({ label:label(k), on:k === preacherKey(m) && names.style.display === 'none', pick:() => { Object.assign(m, splitPreacher(k)); delete m.noAuthor; upd(); show(); recheck(); } })),
      { sep:true },
      { label:'Без автора', on:!!m.noAuthor && !preacherKey(m), pick:() => { Object.assign(m, { firstName:'', lastName:'', noAuthor:true }); upd(); show(); recheck(); } },
      { label:'Ввести вручную', cls:'man', on:names.style.display !== 'none', pick:() => { m.firstName = ''; m.lastName = ''; delete m.noAuthor; first.value = ''; last.value = ''; upd(); show('manual'); recheck(); first.focus(); } }]) },
    text, ic('down'));
  show(manualNow ? 'manual' : '');
  return h('div', { class:'field author-field' }, h('span', { class:'lbl', text:'Автор' }), trig, names);
}
/* Выпадающий список в стиле формы (линия-разделитель — { sep:true }). Esc и щелчок мимо — закрыть.
   opts.fit (этап А, 24 ноября): ширина по самому длинному пункту, без переносов; не влезает справа — список сдвигается влево, к краю окна */
let ddEl = null;
function closeDropdown(){ if (ddEl){ ddEl.remove(); ddEl = null; } }
function dropdown(anchor, items, opts){
  if (ddEl){ closeDropdown(); return; }
  const fit = !!(opts && opts.fit);
  ddEl = h('div', { class:'dd-list' + (fit ? ' dd-fit' : ''), role:'listbox' }, items.map(it => it.sep ? h('hr') : it.head ? h('div', { class:'dd-head', role:'presentation', text:it.head }) :
    h('button', { type:'button', role:'option', class:(it.cls || '') + (it.on ? ' on' : ''), 'aria-selected':String(!!it.on), disabled:it.off ? true : null, title:it.tip || null, onclick:() => { closeDropdown(); it.pick(); anchor.focus(); } }, it.label)));
  document.body.append(ddEl);
  const r = anchor.getBoundingClientRect();
  if (fit){
    ddEl.style.minWidth = r.width + 'px';
    ddEl.style.left = Math.max(8, Math.min(r.left, innerWidth - 8 - ddEl.offsetWidth)) + 'px';
  } else { ddEl.style.left = r.left + 'px'; ddEl.style.width = r.width + 'px'; }
  const below = r.bottom + 6, hgt = ddEl.offsetHeight;
  ddEl.style.top = (below + hgt > innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : below) + 'px';
  ddEl.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const bs = [...ddEl.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
  });
  setTimeout(() => {
    const away = e => { if (!ddEl){ document.removeEventListener('pointerdown', away, true); return; } if (!ddEl.contains(e.target) && !anchor.contains(e.target)){ closeDropdown(); document.removeEventListener('pointerdown', away, true); } };
    document.addEventListener('pointerdown', away, true);
  }, 0);
  (ddEl.querySelector('button.on') || ddEl.querySelector('button')).focus({ preventScroll:true });
}
/* Шапка поменялась — заставки перерисовываются */
function refreshSplash(){ state.blocks.forEach(b => { if (b.type === 'splash') schedulePreview(b); }); }
/* Заставки целиком (этап 10.9.3): сменился фон заставки серии или серия конспекта — сцена, лента, кнопка «JPEG» и панель справа */
function refreshSplashAll(){
  if (!state || screen !== 'sermon') return;
  refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); });
  const cur = typeof curBlock === 'function' ? curBlock() : null;
  if (cur && cur.type === 'splash'){
    const bar = stageEl && stageEl.querySelector('.stage-bar'); if (bar) bar.replaceWith(stageBar(cur, slideNums()[cur.id]));
    if (typeof splashPanelRefresh === 'function') splashPanelRefresh();
  }
}

/* Отметка «доработать» (toggleTodo) — в editor.js */

/* поля */
function field(label, control){ return h('label', { class:'field' }, h('span', { class:'lbl', text:label }), control); }
function grow(t){ t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
function sw(label, checked, fn){
  return h('label', { class:'switch' }, h('input', { type:'checkbox', checked:!!checked, onchange:e => fn(e.target.checked) }), h('span', { class:'sw' }), label);
}
function toggle(opts, cur, fn){
  return h('div', { class:'toggle' }, opts.map(o => h('button', { type:'button', class:o[0] === cur ? 'on' : '', onclick:() => { if (o[0] !== cur) fn(o[0]); } }, o[1])));
}

/* Размер текста: цитата — от 100% (= на 10% крупнее имени автора) до 85%, тезис — от 100% до 70%, шаг 1% */
const scaleRange = t => { const z = slidesCfg().kinds[t]; return z && z.max ? { min:z.min, max:z.max } : null; };   // диапазон из общих настроек слайдов
const blkScale = b => { const R = scaleRange(b.type); return R ? Math.min(R.max, Math.max(R.min, Math.round(+b.scale || 100))) : 100; };
/* Ширина области текста у цитаты «слева / справа» (этап 9.5): ползунок 30–80 %, число рядом */
function halfWidthRow(b){
  const v0 = clampHalfW(b.halfW), val = h('span', { class:'half-w-val', text:v0 + '%' });
  const inp = h('input', { type:'range', min:String(HALF_W.min), max:String(HALF_W.max), step:String(HALF_W.step), value:String(v0), 'aria-label':'Ширина текста, % ширины слайда',
    oninput:e => { b.halfW = clampHalfW(e.target.value); val.textContent = b.halfW + '%'; change(); updateCounter(b); } });
  return h('div', { class:'half-w' }, h('div', { class:'lbl-row' }, h('span', { class:'lbl', text:'Ширина текста' }), val), inp);
}
/* Название тезиса по умолчанию: первые слова текста (до 5), сколько целиком влезет в лимит длины.
   Пока название не правили руками, оно меняется вместе с текстом */
function autoName(html){
  const max = slidesCfg().names.maxLength;
  const words = plain(html || '').split('\n').map(l => l.replace(LIST_RE, '')).join(' ')
    .replace(BAD_CHARS, ' ').replace(/[«»"„“”]/g, '').split(/\s+/).filter(w => /[0-9A-Za-zА-Яа-яЁёІіЇїЄєҐґ]/.test(w));
  let out = '';
  const take = [];
  for (const w of words.slice(0, 5)){ if ((take.concat(w)).join(' ').length > max) break; take.push(w); }
  // не обрываем название на предлоге, союзе или частице: «…к Богу и» → «…к Богу»
  const weak = /^(.{1,2}|для|без|при|про|что|как|или|над|под|ибо|если|чем|это|тот|где|когда|чтобы)$/i;
  while (take.length > 1 && weak.test(take[take.length - 1].replace(/[^0-9A-Za-zА-Яа-яЁёІіЇїЄєҐґ]/g, ''))) take.pop();
  out = take.join(' ');
  out = out.replace(/[\s,.;:!?—–-]+$/, '');
  return cleanName(out ? out.charAt(0).toUpperCase() + out.slice(1) : '');
}
function syncAutoName(b){
  if (b.type !== 'thesis') return;
  b.name = autoName(b.text);   // с 9.5 поля нет: название всегда из первых слов (старые ручные названия в данных не трогаем, их не показываем)
}

/* ----- Списки в тезисе: строки, начинающиеся с «• » или «1. » -----
   Хранятся как обычный текст с переносами строк; на слайде такие строки становятся пунктами списка с висячим отступом */
const LIST_RE = /^(•|\d{1,2}[.)])[ \u00a0]/;

/* ----- Действия с блоками ----- */
/* Окно выбора нового слайда. Заголовок — номер, который получит слайд (этап 9.8): «Слайд 5» */
function openSheet(at){
  sheetAt = at;
  const nums = slideNums(), before = state.blocks.slice(0, at).reduce((m, x) => Math.max(m, nums[x.id] || 0), 0);
  sheetTitle.textContent = !state.blocks.length ? 'Что добавить?' : 'Слайд ' + (before + 1);
  sheetOverlay.classList.add('open');
}
function closeSheet(){ sheetOverlay.classList.remove('open'); }
function addBlock(type, at){
  const nb = newBlock(type);
  state.blocks.splice(at, 0, nb);
  closeSheet(); selId = nb.id;
  motionFilm(() => { change(); renderMain(); }, { add:nb.id, done:() => flash(nb.id) });   // новая миниатюра вырастает, соседи раздвигаются (motion.js)
  if (txOn() && matchMedia('(pointer:fine)').matches) OL_EDITOR.edit(nb.id);   // рядом лист: пишут на нём
}
function continueScripture(b){
  const scr = b.items.filter(it => it.kind === 'scripture'), lp = scr[scr.length - 1];
  const nb = newBlock('scripture');
  if (lp.manual){
    const last = lp.verses[lp.verses.length - 1];
    const nx = nextNum(last.num);
    const it = Object.assign(newPart(), { mBook:lp.mBook || '', mChapter:lp.mChapter || '', mVerses:nx, translation:lp.translation, verses:[{ num:nx, text:'' }] });
    it.ref = manualRef(it);
    nb.items = [it];
  } else {
    const it = Object.assign(newScripture(lp.lang), { book:lp.book, chapter:lp.chapter, trName:lp.trName || '' });
    const cv = chapterVerses(it), next = lp.sel.length ? lp.sel[lp.sel.length - 1] + 1 : 0;
    if (cv && cv[next] != null) it.sel = [next];
    syncVerses(it);
    nb.items = [it];
  }
  state.blocks.splice(state.blocks.indexOf(b) + 1, 0, nb);
  selId = nb.id;
  motionFilm(() => { change(); renderMain(); }, { add:nb.id, done:() => flash(nb.id) });
  toast('Новый слайд с тем же местом');
}
function move(b, dir){
  const list = state.blocks.filter(x => x.type !== 'video'), i = list.indexOf(b), last = list.length - 1;
  const j = dir === -Infinity ? 0 : dir === Infinity ? last : i + dir;   // ±Infinity — в самый верх или низ
  if (j < 0 || j > last || j === i) return;
  const next = list[j > i ? j + 1 : j];
  moveTo(b, next ? state.blocks.indexOf(next) : state.blocks.length);   // соседи плавно отъезжают, слайд доезжает на место
}
/* Перетащили в ленте: поставить слайд перед блоком с номером at (at = длина — в конец) */
function moveTo(b, at, o){
  o = o || {};
  const i = state.blocks.indexOf(b); if (i < 0) return;
  const j = at > i ? at - 1 : at;
  if (j === i){ if (o.prep) motionFilm(o.prep, { lift:o.lift }); return; }
  const run = [b]; while (state.blocks[i + run.length] && state.blocks[i + run.length].type === 'video') run.push(state.blocks[i + run.length]);   // видео едет со своим слайдом
  const rest = state.blocks.filter(x => !run.includes(x)), next = state.blocks.slice(at).find(x => !run.includes(x));
  rest.splice(next ? rest.indexOf(next) : rest.length, 0, ...run); state.blocks = rest;
  selId = b.id;
  motionFilm(() => { if (o.prep) o.prep(); change(); renderMain(); }, { lift:o.lift, done:() => flash(b.id) });   // перетаскивание: слайд доезжает из-под указателя (slides.js)
}
function duplicate(b){
  const c = JSON.parse(JSON.stringify(b)); c.id = uid();
  const had = TYPES[b.type].slide && unitsOf(b).some(u => plain(u.speech).trim());
  if (TYPES[b.type].slide) c.speech = '';   // текст к слайду не копируется: иначе он окажется в проповеди дважды
  if (c.split) delete c.split.speech;   // у отрывка — и тексты к его частям
  state.blocks.splice(state.blocks.indexOf(b) + 1, 0, c);
  selId = c.id;
  motionFilm(() => { change(); renderMain(); }, { add:c.id, hl:c.id, done:() => flash(c.id, b.id) });   // копия вырастает под исходным и ~1 с светится жёлтой рамкой; видны обе
  toast(had ? 'Слайд скопирован без текста к нему' : TYPES[b.type].slide ? 'Слайд скопирован' : 'Заметка скопирована');
}
/* Удаление слайда: его «Текст к слайду» не пропадает, а переходит к слайду перед ним (или после, если это первый) */
function removeBlock(b){
  const i = state.blocks.indexOf(b);
  let heir = null, heirOld = '';
  const said = TYPES[b.type].slide ? unitsOf(b).map(u => u.speech).reduce(joinSpeech, '') : '';   // у отрывка — тексты всех его частей
  if (plain(said).trim()){
    const prev = state.blocks.slice(0, i).reverse().find(x => TYPES[x.type].slide), next = state.blocks.slice(i + 1).find(x => TYPES[x.type].slide);
    heir = prev ? unitsOf(prev).slice(-1)[0] : next ? unitsOf(next)[0] : null;   // соседний отрывок: его последняя или первая часть
    if (heir){ heirOld = heir.speech; heir.speech = prev ? joinSpeech(heir.speech, said) : joinSpeech(said, heir.speech); }
  }
  state.blocks.splice(i, 1);
  { const nb = state.blocks[Math.min(i, state.blocks.length - 1)]; selId = nb ? nb.id : null; }   // выбран следующий слайд (удалили последний — предыдущий)
  motionFilm(() => { change(); renderMain(); }, { remove:b.id, done:() => { if (inSlides()) filmReveal(selId); } });   // миниатюра гаснет и схлопывается, остальные подъезжают; выбранный (следующий) — на виду
  const msg = heir ? 'Слайд удалён, текст к нему перенесён к слайду ' + slideNums()[heir.id] : TYPES[b.type].slide ? 'Слайд удалён' : 'Заметка удалена';
  toast(msg, 'Вернуть', () => {
    if (heir) heir.speech = heirOld;
    state.blocks.splice(Math.min(i, state.blocks.length), 0, b);
    selId = b.id;
    motionFilm(() => { change(); renderMain(); }, { add:b.id, done:() => flash(b.id) });
  });
}
/* Короткая подсветка миниатюры в ленте: слайд добавлен, перенесён, скопирован. Лента докручивается так, чтобы он был виден
   целиком (with — второй слайд, который тоже стоит показать: исходный у копии) */
function flash(id, withId){
  if (!inSlides()) return;
  const c = filmEl.querySelector('.st[data-id="' + id + '"]'); if (!c) return;
  c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
  filmReveal(id, { with:withId });
}

function slideText(b){
  const P = p => {
    const head = (p.ref || '') + (p.translation ? ' (' + p.translation + ')' : '');
    const body = p.verses.filter(v => plain(v.text).trim()).map(v => (v.num ? v.num + ' ' : '') + plain(v.text).trim()).join(' ');
    return [head, body].filter(Boolean).join('\n');
  };
  switch (b.type){
    case 'scripture':  return b.items.filter(it => it.kind !== 'line').map(it => it.kind === 'text' ? plain(it.html).trim() : P(it)).filter(Boolean).join('\n\n');
    case 'thesis':     return plain(b.text).trim();
    case 'quote':      return '«' + plain(b.text).trim() + '»' + (quoteAuthor(b) || b.caption ? '\n— ' + [quoteAuthor(b), b.caption].filter(Boolean).join(', ') : '');
    case 'splash':     return state.meta.title || '';
    case 'video':      return [b.url, b.desc].filter(Boolean).join('\n');
    default:           return b.desc || '';
  }
}
function copyText(t, prefix){
  const done = () => toast(prefix ? prefix + t : 'Скопировано');
  const fallback = () => {
    const ta = h('textarea', { style:'position:fixed;opacity:0;top:0' }); ta.value = t; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch(e){ toast('Не удалось скопировать'); }
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
}

