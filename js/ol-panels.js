'use strict';

/* ========= Стол вокруг листа (этапы 11.5, 11.6, 11.9) =========
   На компьютере лист лежит на сером фоне. С 11.9 — три колонки: слева слайды (лента slides.js), посередине лист, справа выбранный слайд
   и его меню. Образец — docs/mockups/11/three. Данные ему отдаёт texttab.js:
     OL_PANELS.use({ words: [заголовок, «скрыть», «показать», «новый»], add(),
                     list() → [{ k, href, title, day, st, stText, on }], sig() → строка: поменялась — список конспектов перерисовать,
                     rows() → строки листа или null, mark(id) — выбран слайд,
                     sides() → { left, right } — колонки или null, draw() — обновить их })
     OL_PANELS.cols(main)     сетка с колонками вокруг <main class="scr">
     OL_PANELS.tri()          помещаются ли три колонки (от 1000 px; телефон и планшет в вертикали — нет)
     OL_PANELS.fit()          html[data-cols]: 0 — только лист во всю ширину, 1 — лист на сером фоне, 3 — три колонки
     OL_PANELS.touch()        что-то поменялось: перерисовать, когда набор даст паузу
     OL_PANELS.fresh()        открыт другой документ
     OL_PANELS.go(id)         прокрутить лист к слайду и подсветить его
     OL_PANELS.mine()         «Мои конспекты» — поверх листа; close() — убрать, true — были открыты
   Строки панелей не пересоздаются, а правятся на месте: фокус, прокрутка и подсветка не сбиваются. */
const OL_PANELS = (() => {
  const root = document.documentElement, coarse = matchMedia('(pointer:coarse)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let level = 0, over = false, mine = null, t = 0, sig = '', src = { rows:() => null, list:() => [], sig:() => '', words:[] };
  const use = x => { src = x; };

  /* ----- Разметка ----- */
  function cols(main){
    mine = h('div', { class:'lst', id:'mine-l' }); sig = '';
    const s = src.sides();
    const el = h('div', { class:'cols olp' + (s ? ' tri' : '') },   // olp — палитра листа: действует только здесь
      s ? s.left : null, main, s ? s.right : null,
      h('nav', { class:'pan mine', 'aria-label':src.words[0] },
        h('div', { class:'pnh' }, h('span', { text:src.words[0] }), h('button', { type:'button', class:'icon add', 'aria-label':src.words[3], onclick:() => { close(); src.add(); } }, ic('plus')),
          h('button', { type:'button', class:'icon off', 'aria-label':src.words[1], onclick:close }, ic('close'))), mine),
      h('div', { class:'veil', onclick:close }));
    /* Колонки и серый фон курсор из листа не забирают — кроме полей, куда пишут, и полос прокрутки */
    el.addEventListener('mousedown', e => { const n = e.target; if (level && !n.closest('.paper, input, textarea, select, .rich, summary, [draggable]') && !(n.matches('.scr,.lst,.film,.sv') && e.offsetX >= n.clientWidth)) e.preventDefault(); });
    label();
    return el;
  }
  const label = () => root.classList.toggle('mine-over', over);
  function openMine(){ over = true; label(); paintMine(); }
  function close(){ const was = over; over = false; label(); return was; }

  const calc = () => { const w = root.clientWidth; return onPhone() || w < 890 || (coarse.matches && (w < 1000 || innerHeight > w)) ? 0 : w < 1000 ? 1 : 3; };
  function fit(){
    const n = calc();
    if (n === level && root.dataset.cols) return;
    level = n; over = false; root.dataset.cols = n; label();
    if (src.rows()) paint();
  }

  /* ----- Содержимое ----- */
  /* list — [{ id, … }]; make(x) — новая строка, fill(el, x) — подписи */
  function same(host, list, make, fill){
    const have = new Map([...host.children].map(n => [n.dataset.k, n]));
    list.forEach((x, i) => {
      const n = have.get(x.k) || make(x); have.delete(x.k); n.dataset.k = x.k; fill(n, x, i);
      if (host.children[i] !== n) host.insertBefore(n, host.children[i] || null);
    });
    have.forEach(n => n.remove());
  }
  const say = (n, s) => { if (n.textContent !== s) n.textContent = s; };
  function paintMine(){
    const first = !mine.firstChild;
    same(mine, src.list(), () => h('a', { onclick:close }, h('b'), h('span'), h('span')), (n, x) => {
      const [b, d, s] = n.children;
      n.setAttribute('href', x.href); n.classList.toggle('on', x.on); if (x.on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current');
      say(b, x.title); say(d, x.day ? x.day + ' · ' : ''); say(s, x.stText); s.className = x.st;
    });
    if (first) near(mine, mine.querySelector('.on'));
  }
  const slideName = r => {
    const name = OL_KINDS[r.type] || 'Строка', s = String((r.type === 'thesis' && r.verses ? (r.verses.find(v => v.text.trim()) || {}).text : r.text) || '').slice(0, 300).replace(/\s+/g, ' ').trim();
    if (r.nm) return r.nm;   // имя даёт форма: часть отрывка, слайд из нескольких частей
    if (r.type === 'splash') return name;
    if (r.type === 'scripture') return olRef(r) || name;
    if (r.type === 'quote'){ const who = (r.last || r.first || '').trim(); return name + (who ? ' · ' + who : ''); }
    return r.type === 'video' && /^https?:\/\/\S+$/.test(s) ? name : s || name;
  };
  function paint(){
    clearTimeout(t); t = 0;
    if (!level || !mine || !mine.isConnected) return;
    sig = src.sig();
    paintMine();
    if (level > 1) src.draw();
  }
  /* Набор текста список конспектов не трогает: в нём только название, дата и статус */
  function touch(){
    if (!level || t) return;
    t = setTimeout(() => {
      t = 0;
      if (src.rows() && mine && mine.isConnected && sig === src.sig()){ if (level > 1) src.draw(); } else paint();
    }, 120);
  }
  const fresh = () => paint();

  /* ----- Где мы: переход к слайду и подсветка текущего ----- */
  const scr = () => document.querySelector('.cols > .scr'), line = (w, id) => w.querySelector('.ln[data-id="' + CSS.escape(id) + '"]');
  const near = (box, n) => { if (!n) return; const a = n.getBoundingClientRect(), b = box.getBoundingClientRect(); if (a.top < b.top) box.scrollTop -= b.top - a.top + 8; else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 8; };
  function go(id){
    const w = scr(), n = w && line(w, id); if (!n) return;
    const a = n.getBoundingClientRect(), b = w.getBoundingClientRect(), top = Math.max(0, Math.min(w.scrollHeight - w.clientHeight, Math.round(w.scrollTop + a.top - b.top - 90)));
    if (a.top < b.top + 8 || Math.min(a.bottom, a.top + 120) > b.bottom - 8) w.scrollTo({ top, behavior:calm.matches ? 'auto' : 'smooth' });   // слайд и так на виду — лист стоит
    src.mark(id);
    n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit');
    clearTimeout(n._hit); n._hit = setTimeout(() => n.classList.remove('hit'), 1000);
  }
  window.addEventListener('resize', () => { if (root.dataset.cols) fit(); });   // до первого конспекта колонок нет
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && over && !document.querySelector('dialog[open]')) close(); });
  document.addEventListener('pointerdown', e => { if (over && !e.target.closest('.cols')) close(); });
  return { use, cols, fit, touch, fresh, mine:openMine, close, paint, go, same, near, name:slideName, tri:() => calc() === 3, wide:() => level > 0 };
})();
