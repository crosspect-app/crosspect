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

/* Настройки текста листа: размер, между строками, между абзацами — в процентах от обычного вида. Свои у каждого человека: в облаке
   people/{почта}/prefs/screen → layout.text (телефон — отдельно, layout.textPhone), пишет и читает js/layout.js; копия в браузере —
   'ol-look' с почтой, чья она. На слайды не влияют. С пальца мельче 100 % нельзя: iPhone при наборе сам увеличит страницу */
const LOOK = (() => {
  const KEY = 'ol-look', OLD = 'ol-text', TOUCH = matchMedia('(pointer:coarse)').matches, DEF = { k:100, lk:100, pk:100 };
  const ROWS = [['k', 'Размер', TOUCH ? 100 : 50, 150, 5], ['lk', 'Между строками', 70, 150, 5], ['pk', 'Между абзацами', 0, 300, 10]];
  const norm = o => { const r = {}; ROWS.forEach(([k, , a, b]) => { const v = o && typeof o === 'object' ? +o[k] : NaN; r[k] = isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : 100; }); return r; };
  let pick = norm(null), who = '';
  const read = () => { try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null'), was = +localStorage.getItem(OLD) || 0;   // OLD — прежний «Размер текста»: одно число, чьё — неизвестно
    pick = norm(o || (was ? { k:was } : null)); who = (o && o.who) || '';
  } catch(e){} };
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ who }, pick))); localStorage.removeItem(OLD); } catch(e){} };
  function show(v){ ROWS.forEach(([k]) => document.documentElement.style.setProperty('--' + k, v[k] / 100)); window.dispatchEvent(new Event('resize')); }   // resize — панели над листом встают на место
  /* Вошёл человек: его значения из облака; там пусто — остаются здешние, если они его же (или ничьи) */
  function login(email, prefs){
    const c = prefs && prefs[TOUCH ? 'textPhone' : 'text'];
    if (c) pick = norm(c); else if (who && who !== email) pick = norm(null);
    who = email; write(); if (!panel) show(pick);
  }

  /* Окно: пока двигают — видно на листе; «Сохранить» — запомнить, закрыли без него — как было */
  let panel = null;
  function close(){ if (!panel) return; panel.remove(); panel = null; show(pick); }
  function open(){
    close();
    const v = Object.assign({}, pick), draws = [];
    const rows = ROWS.map(([k, name, min, max, step]) => {
      const out = h('output'), r = h('input', { type:'range', min, max, step, 'aria-label':name, oninput:() => { v[k] = +r.value; draw(); show(v); } });
      const draw = () => { r.value = v[k]; out.textContent = v[k] + ' %'; };
      draw(); draws.push(draw);
      return h('label', null, h('span', { class:'look-n' }, h('span', { text:name }), out), r);
    });
    panel = h('div', { class:'look', role:'dialog', 'aria-label':'Настройки текста', onkeydown:e => { if (e.key === 'Escape'){ e.stopPropagation(); close(); } } },
      h('div', { class:'look-h' }, h('span', { text:'Настройки текста' }), iconBtn('close', 'Закрыть', close)), ...rows,
      h('div', { class:'look-b' },
        h('button', { type:'button', class:'btn', onclick:() => { Object.assign(v, DEF); draws.forEach(d => d()); show(v); } }, 'Сбросить'),
        h('button', { type:'button', class:'btn primary', onclick:() => { pick = norm(v); write(); close(); saveLook(TOUCH ? 'textPhone' : 'text', pick); } }, 'Сохранить')));
    document.body.append(panel);
    panel.querySelector('input').focus({ preventScroll:true });
  }
  read(); show(pick);
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null){ read(); if (!panel) show(pick); } });
  return { open, close, login, get pick(){ return Object.assign({}, pick); } };
})();
