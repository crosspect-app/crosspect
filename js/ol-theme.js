'use strict';

/* ========= «Конспекты»: тема (этап 11.5) =========
   Подключён в <head> до стилей: тема стоит раньше первой отрисовки, чужой цвет не мигает. Выбор — в этом браузере (localStorage 'ol-theme').
   html[data-theme] — всегда готовый ответ, light или dark: цвета в outlines.css держатся на нём, а «Как в системе» следит за системой здесь. */
const THEME = (() => {
  const KEY = 'ol-theme', NAMES = { system:'Как в системе', light:'Светлая', dark:'Тёмная' }, BAR = { light:'#f7f6f3', dark:'#171614' };
  const mq = matchMedia('(prefers-color-scheme: dark)');
  let pick = 'system';   // хранилище закрыто — выбор живёт до перезагрузки
  const read = () => { try { const v = localStorage.getItem(KEY); pick = v === 'light' || v === 'dark' ? v : 'system'; } catch(e){} };
  function apply(){
    const t = pick === 'system' ? (mq.matches ? 'dark' : 'light') : pick;
    document.documentElement.dataset.theme = t;
    document.dispatchEvent(new Event('themechange'));   // «Текст» в форме красит и шапку (js/texttab.js)
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = BAR[t]; });
  }
  function set(v){
    pick = NAMES[v] ? v : 'system';
    try { if (pick === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, pick); } catch(e){}
    apply();
  }
  read(); apply();
  mq.addEventListener('change', apply);
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null){ read(); apply(); } });   // выбрали в другой вкладке
  return { NAMES, set, get pick(){ return pick; } };
})();

/* Размер текста листа: 90–175 %, выбор — в этом браузере (localStorage 'ol-text'; прежний 'ol-size' был от крупного размера: его 80 % — нынешние 100 %). На слайды не влияет */
const SIZE = (() => {
  const KEY = 'ol-text', OLD = 'ol-size', TOUCH = matchMedia('(pointer:coarse)').matches, STEPS = TOUCH ? [100, 110, 125, 150, 175] : [90, 100, 110, 125, 150, 175];   // с пальца мельче 100 % нельзя: iPhone сам увеличит страницу
  let pick = 100;
  const read = () => { try {
    const was = +localStorage.getItem(OLD); if (was){ localStorage.removeItem(OLD); if (was > 80) localStorage.setItem(KEY, { 90:110, 110:125, 120:150, 140:175 }[was] || 100); }
    const v = +localStorage.getItem(KEY); pick = STEPS.includes(v) ? v : 100;
  } catch(e){} };
  function apply(){ document.documentElement.style.setProperty('--k', pick / 100); window.dispatchEvent(new Event('resize')); }   // resize — панели над листом встают на место
  function set(v){
    pick = v;
    try { if (v === 100) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch(e){}
    apply();
  }
  const step = d => STEPS[STEPS.indexOf(pick) + d];
  /* Строка меню «⋯»: − 100 % + ; нажатие на число возвращает 100 % */
  function items(){
    const b = (label, text, go) => h('button', { type:'button', 'aria-label':label, text, onclick:e => { e.stopPropagation(); const v = go(); if (v){ set(v); draw(); } } });
    const less = b('Уменьшить текст', '−', () => step(-1)), more = b('Увеличить текст', '+', () => step(1)), now = b('Обычный размер текста', '', () => 100);
    const draw = () => { now.textContent = pick + ' %'; less.disabled = !step(-1); more.disabled = !step(1); };
    draw();
    return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Размер текста' }), h('div', { class:'size-g', role:'group', 'aria-label':'Размер текста' }, less, now, more));
  }
  read(); apply();
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null){ read(); apply(); } });
  return { set, items, get pick(){ return pick; } };
})();
