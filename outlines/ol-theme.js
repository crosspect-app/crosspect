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
