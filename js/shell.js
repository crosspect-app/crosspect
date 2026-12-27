'use strict';

/* ========= Каркас страницы =========
   Шапка (`topbar`) и тело (`mainEl`) перерисовываются в app.js; здесь — то, что создаётся один раз:
   меню «⋯», окно «Что добавить?», окно настроек, панель оформления, всплывающие сообщения. */
const app = $('#app');
const topbar = h('header', { class:'topbar' });
const mainEl = h('main', { class:'app-main', id:'main' });

const menuItem = (icon, label, fn, off, cls) => h('button', { type:'button', class:cls || null, disabled:!!off, title:off || null, onclick:() => { closeMenu(); fn(); } }, ic(icon), label);   // off — почему пункт неактивен
const menuEl = h('div', { class:'menu', id:'menu' });
/* Меню зависит от экрана: выгрузка — только внутри проповеди; «Настройки слайдов» — только админу и редактору.
   Открыть файл в форме нельзя (с этапа 8 проповеди только в облаке). «Новый конспект» и «Скачать файл» из меню убраны (этап 9.2):
   новый конспект делает кнопка на списке, копии базы — ночной бэкап */
function fillMenu(){
  menuEl.innerHTML = '';
  if (!cloudOn() || screen === 'pick'){   // экран входа и экран выбора: из меню — только выйти
    if (cloud.user) menuEl.append(h('div', { class:'menu-who', text:cloud.user.email }), menuItem('back', 'Выйти', () => cloudSignOut()));
    return;
  }
  if (screen === 'sermon' && state && histOn() && slidesOn()) menuEl.append(   // этап 10.1.1: ↶ ↷ в шапке на телефоне нет — они здесь (на компьютере пункты скрыты, css .only-sm)
    menuItem('undo', 'Отменить', () => undo(), canUndo() ? '' : 'Нечего отменять', 'only-sm'),
    menuItem('redo', 'Вернуть', () => redo(), canRedo() ? '' : 'Нечего возвращать', 'only-sm'),
    h('div', { class:'menu-sep only-sm' }));
  if (screen === 'sermon' && state){   // этап 9.7: копии — всем, кто видит конспект; история — тем, кто может его править
    menuEl.append(menuItem('dup', 'Сделать копию', () => saveAsCopy({ keep:true })),
      menuItem('dup', 'Копировать в пространство…', () => openCopyToSpace(), multiSpace() ? '' : 'У вас одно пространство'));
    if (canHistory()) menuEl.append(menuItem('undo', 'История', () => openHistory()));
  }
  if (screen === 'sermon' && view === 'slides' && state && state.blocks.length) menuEl.append(h('div', { class:'menu-sep' }), menuItem('search', 'Найти и заменить', () => findOpen()));   // этап 9.6; то же — Ctrl+F
  if (screen === 'sermon' && state && !isSpeaker()) menuEl.append(h('div', { class:'menu-sep' }), menuItem('play', 'Показ', () => showOpen(true)));   // F5 — с первого слайда, Shift+F5 — с выбранного
  if (screen === 'sermon' && state && !isSpeaker() && !onPhone()) menuEl.append(   // этап 10.9.5: показ на проекторе там, где браузер не выводит его на второй экран сам
    h('button', { type:'button', title:'Слайды откроются в отдельном окне, пульт — здесь. Окно перетащите на проектор и нажмите в нём F', onclick:() => { closeMenu(); showOpen(true, 'win'); } }, ic('play'), 'Показ в отдельном окне'));
  if (screen === 'sermon') menuEl.append(   // этап 10.1.3: «Экспорт» — JPEG, PowerPoint, PDF; «Поделиться» — ссылка (тем, кто правит) и PDF
    h('div', { class:'menu-sep' }),
    isSpeaker() ? '' : menuItem('save', 'Экспорт', () => openExport()),   // проповеднику — PDF в «Поделиться»
    menuItem('share', 'Поделиться', () => openShare(), '', 'only-sm'));   // на компьютере — кнопка в шапке
  if (screen === 'sermon' && view === 'text') menuEl.append(h('div', { class:'menu-sep' }), themeItems());   // светлая и тёмная — у вкладки «Текст» (этап 11.6)
  const resetItem = screen === 'sermon' && view === 'slides' && wideScreen();   // «Сбросить настройки экрана» — ширина и порядок панелей; стоит сразу под «Настройки слайдов»
  const slidesItem = canEditSlidesCfg() && !onPhone(), textItem = screen === 'sermon' && view === 'text';
  if (slidesItem || textItem) menuEl.append(h('div', { class:'menu-sep' }));
  if (slidesItem) menuEl.append(menuItem('frame', 'Настройки слайдов', () => openSlidesCfg()));   // общие для пространства: админ и редактор
  if (textItem) menuEl.append(menuItem('textset', 'Настройки текста', () => LOOK.open()));   // свои у каждого, есть у всех
  if (resetItem){
    if (!canEditSlidesCfg()) menuEl.append(h('div', { class:'menu-sep' }));   // у автора «Настроек слайдов» нет: пункт стоит один
    menuEl.append(menuItem('reset', 'Сбросить настройки экрана', () => resetLayout()));
  }
  if (screen !== 'help') menuEl.append(h('div', { class:'menu-sep' }), menuItem('help', 'Как пользоваться', () => openHelp()));   // инструкция (этап 7.8 — пока пустая страница)
  menuEl.append(h('div', { class:'menu-sep' }), h('div', { class:'menu-who', text:cloud.user.email }), menuItem('back', 'Выйти', () => cloudSignOut()));
}

/* выбор типа слайда: плитки парами одинакового размера, порядок — как в TYPES */
const typesGrid = h('div', { class:'types' });
Object.keys(TYPES).forEach(t => {
  const T = TYPES[t];
  typesGrid.append(h('button', { type:'button', class:'type t-' + t, style:'--tc:var(--c-' + t + ')', onclick:() => addBlock(t, sheetAt) },
    h('span', { class:'type-ic' }, ic(T.icon)),
    h('span', null, h('div', { class:'type-name', text:T.label }), h('div', { class:'type-desc', text:T.desc }))));
});
const sheetTitle = h('div', { class:'sheet-title', text:'Что добавить?' });
const sheetOverlay = h('div', { class:'overlay', onclick:e => { if (e.target === sheetOverlay) closeSheet(); } },
  h('div', { class:'sheet', role:'dialog', 'aria-label':'Новый блок' },
    h('div', { class:'sheet-head' }, sheetTitle, iconBtn('close', 'Закрыть', () => closeSheet())),
    typesGrid));
const settingsOverlay = h('div', { class:'overlay', onclick:e => { if (e.target === settingsOverlay) closeSettings(); } });

/* Панель оформления: своя у каждого места с текстом (`.fmt-zone`) и стоит там всегда — неактивная, пока в поле нет курсора.
   Раньше панель была одна и появлялась над полем при наборе: соседние плашки сдвигались. Поля и кнопки связывает render.js (fmtFocus) */
function fbtn(content, title, act, cls){
  const b = h('button', { type:'button', class:'fbtn ' + (cls || ''), title:title, 'aria-label':title }, content);
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('touchstart', e => { e.preventDefault(); act(); }, { passive:false });
  b.addEventListener('click', act);
  return b;
}
function fmtBar(lists){
  const bar = h('div', { class:'fmtbar' + (lists ? ' lists' : ''), role:'toolbar', 'aria-label':'Оформление текста' });
  const btn = (content, title, act, cls) => fbtn(content, title, () => { if (fmtFocus(bar)) act(); }, cls);
  bar.append(
    btn('Ж', 'Жирный', () => fmt('bold'), 'b'),
    btn('К', 'Курсив', () => fmt('italic'), 'i'),
    btn('Ч', 'Подчеркнуть', () => fmt('underline'), 'u'),
    btn(ic('marker'), 'Выделить цветом', () => toggleMark()),
    btn('АА', 'Все прописные', () => toggleUp(), 'up-btn'),
    lists ? h('span', { class:'fsep' }) : '',
    lists ? btn('•', 'Список с точками', () => toggleList('•'), 'lst') : '',
    lists ? btn('1.', 'Нумерованный список', () => toggleList('1'), 'lst') : '',
    h('span', { class:'fsep' }),
    btn(ic('clear'), 'Убрать оформление', () => clearFmt()));
  bar.addEventListener('mousedown', e => e.preventDefault());   // промах мимо кнопки не снимает курсор и выделение
  return bar;
}
const toastBox = h('div', { class:'toasts', 'aria-live':'polite' });   // стопка уведомлений (misc.js, toast)

app.append(topbar, mainEl);
/* Высота шапки на разных экранах разная (список — 63px, проповедь — 59px) — в CSS она приходит переменной --hd.
   Раньше там стояло 57px, страница выходила на пару пикселей длиннее окна, и появлялась полоса прокрутки (25.12) */
const hdSync = () => { const v = topbar.getBoundingClientRect().height; if (v) document.documentElement.style.setProperty('--hd', v + 'px'); };   // 0 — шапка скрыта (заставка)
if (window.ResizeObserver) new ResizeObserver(hdSync).observe(topbar, { box:'border-box' });
document.body.append(sheetOverlay, settingsOverlay, toastBox);
try { document.execCommand('styleWithCSS', false, false); } catch(e){}
