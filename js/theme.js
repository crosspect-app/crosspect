'use strict';

/* ========= Тема: светлая или тёмная — одна на всю программу =========
   Подключён в <head> до стилей и в форме (index.html), и в Библии (bible/index.html): тема стоит раньше первой отрисовки, чужой цвет не мигает.
   Выбор — в этом браузере (localStorage 'ol-theme': прежнее имя, чтобы не потерять выбор), общий для всех экранов и вкладок.
   html[data-theme] — всегда готовый ответ, light или dark: на нём держатся цвета в css; за «Как в системе» следит этот файл.
   Всегда тёмные — страница оператора (#op=…: её смотрят в тёмном зале) и показ слайдов с пультом (.slideshow, css). */
const THEME = (() => {
  const KEY = 'ol-theme', NAMES = { system:'Как в системе', light:'Светлая', dark:'Тёмная' }, BAR = { light:'#f7f6f3', dark:'#0e0e0e' };
  const mq = matchMedia('(prefers-color-scheme: dark)');
  let pick = 'system';   // хранилище закрыто — выбор живёт до перезагрузки
  const read = () => { try { const v = localStorage.getItem(KEY); pick = v === 'light' || v === 'dark' ? v : 'system'; } catch(e){} };
  function apply(){
    const t = /^#op=/.test(location.hash) ? 'dark' : pick === 'system' ? (mq.matches ? 'dark' : 'light') : pick;
    document.documentElement.dataset.theme = t;
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = BAR[t]; });
  }
  function set(v){
    pick = NAMES[v] ? v : 'system';
    try { if (pick === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, pick); } catch(e){}
    apply();
  }
  read(); apply();
  mq.addEventListener('change', apply);
  window.addEventListener('hashchange', apply);
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null){ read(); apply(); } });   // выбрали в другой вкладке
  return { NAMES, set, get pick(){ return pick; } };
})();

/* Выбор темы в меню «⋯» формы и в меню Библии */
function themeItems(){
  const g = h('div', { class:'theme-g', role:'group', 'aria-label':'Тема' }, Object.keys(THEME.NAMES).map(k =>
    h('button', { type:'button', role:'menuitemradio', 'data-theme-k':k, 'aria-checked':String(THEME.pick === k), onclick:e => { e.stopPropagation(); THEME.set(k); g.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeK === k))); } }, THEME.NAMES[k])));
  return h('div', { class:'theme' }, h('div', { class:'theme-t', text:'Тема' }), g);
}
