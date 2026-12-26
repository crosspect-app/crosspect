'use strict';

/* ========= Стол вокруг листа (этапы 11.5, 11.6) =========
   На компьютере лист лежит на сером фоне: слева свои документы, справа «Слайды». Образец — docs/mockups/11/layout, вариант 4, и docs/mockups/11/unified.
   Стол общий для «Конспектов» (ol-app.js) и вкладки «Текст» (js/texttab.js); страница отдаёт ему данные:
     OL_PANELS.use({ words: [заголовок, «скрыть», «показать», «новый»], add(),
                     list() → [{ k, href, title, day, st, stText, on }], sig() → строка: поменялась — список слева перерисовать,
                     rows() → строки листа или null, num(строка, i), slides — свой узел списка слайдов (нет — колонка справа),
                     mark(id) — выбран слайд, go(id) — слайд нажали в списке (нет — прокрутить лист), spy: false — прокрутка листа выбор не меняет })
     OL_PANELS.cols(main)     сетка с панелями вокруг <main class="scr">; при смене документа меняется только лист
     OL_PANELS.fit()          сколько колонок помещается: html[data-cols] — 0 (телефон, планшет в вертикали: только лист, как раньше),
                              1 — лист, 2 — лист и «Слайды», 3 — всё. При 1 и 2 левая панель открывается поверх листа (html.mine-over)
     OL_PANELS.touch()        что-то поменялось: перерисовать, когда набор даст паузу
     OL_PANELS.fresh()        открыт другой документ
     OL_PANELS.go(id)         прокрутить лист к слайду и подсветить его
     OL_PANELS.close()        убрать левую панель, открытую поверх листа; true — была открыта
   Строки панелей не пересоздаются, а правятся на месте: фокус, прокрутка и подсветка не сбиваются. */
const OL_PANELS = (() => {
  const KEY = 'ol-mine', root = document.documentElement, coarse = matchMedia('(pointer:coarse)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  const PANEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M9 5v14"/></svg>';
  let level = 0, hide = LS.get(KEY) === '0', over = false, mine = null, plan = null, tgl = null, t = 0, raf = 0, sig = '', pin = null, on = '', src = { rows:() => null, list:() => [], sig:() => '', words:[] };
  const use = x => { src = x; };

  /* ----- Разметка ----- */
  function cols(main){
    tgl = h('button', { type:'button', class:'icon tgl', 'aria-controls':'mine-l', onclick:toggle, html:PANEL });
    mine = h('div', { class:'lst', id:'mine-l' }); plan = src.slides || h('div', { class:'lst' }); sig = on = '';
    const el = h('div', { class:'cols' + (src.slides ? ' olp' : '') },   // olp — палитра листа: в форме она действует только здесь
      h('nav', { class:'pan mine', 'aria-label':src.words[0] },
        h('div', { class:'pnh' }, tgl, h('span', { text:src.words[0] }), h('button', { type:'button', class:'icon add', 'aria-label':src.words[3], onclick:() => { close(); src.add(); } }, ic('plus'))), mine),
      main,
      src.slides ? null : h('nav', { class:'pan plan', 'aria-label':'Слайды' }, h('div', { class:'pnh' }, h('span', { text:'Слайды' })), plan),
      h('div', { class:'veil', onclick:close }));
    /* Панели и серый фон курсор из листа не забирают */
    el.addEventListener('mousedown', e => { const n = e.target; if (level && !n.closest('.paper') && !(n.matches('.scr,.lst') && e.offsetX >= n.clientWidth)) e.preventDefault(); });
    el.addEventListener('wheel', () => { pin = null; }, { passive:true });
    label();
    return el;
  }
  const label = () => {
    const open = level === 3 ? !hide : over;
    root.classList.toggle('mine-off', hide); root.classList.toggle('mine-over', over);
    if (tgl){ tgl.setAttribute('aria-label', open ? src.words[1] : src.words[2]); tgl.setAttribute('aria-expanded', String(open)); }
  };
  function toggle(){ if (level === 3){ move(); hide = !hide; LS.set(KEY, hide ? '0' : '1'); } else over = !over; label(); }
  /* Колонки едут плавно только от кнопки: при смене размера окна — сразу */
  let mt = 0;
  function move(){ const c = document.querySelector('.cols'); c.classList.add('mv'); clearTimeout(mt); mt = setTimeout(() => { c.classList.remove('mv'); spy(); }, 320); }
  function close(){ const was = over; over = false; label(); return was; }

  /* Ширина текста не меньше 720 px: лист 800 + полоса с кнопкой 60 + «Слайды» 210 + прокрутка (outlines.css) */
  function fit(){
    const w = root.clientWidth, n = w < 890 || (coarse.matches && (w < 1000 || innerHeight > w)) ? 0 : w < 1096 ? 1 : w < 1280 ? 2 : 3;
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
    const name = OL_KINDS[r.type] || 'Строка', s = String(r.text || '').slice(0, 300).replace(/\s+/g, ' ').trim();
    if (r.nm) return r.nm;   // имя даёт форма: часть отрывка, слайд из нескольких частей
    if (r.type === 'splash') return name;
    if (r.type === 'scripture') return olRef(r) || name;
    if (r.type === 'quote'){ const who = (r.last || r.first || '').trim(); return name + (who ? ' · ' + who : ''); }
    return r.type === 'video' && /^https?:\/\/\S+$/.test(s) ? name : s || name;
  };
  /* Вид «Слайдов» — только здесь: host — прокручиваемая колонка, по кнопке на слайд, data-k — id строки (ставит same) */
  function drawSlides(host, slides){
    same(host, slides.map(r => ({ k:r.id, s:slideName(r), n:src.num ? src.num(r) : 0 })), x => h('button', { type:'button', onclick:() => (src.go || go)(x.k) }, h('i'), h('span')), (n, x, i) => { say(n.children[0], String(x.n || i + 1)); say(n.children[1], x.s); if (src.item) src.item(n, x); });
  }
  function paintPlan(){
    drawSlides(plan, (src.rows() || []).filter(r => r.type !== 'text' && r.type !== 'note'));
    spy();
  }
  function paint(){
    clearTimeout(t); t = 0;
    if (!level || !mine || !mine.isConnected) return;
    sig = src.sig();
    paintMine();
    if (level > 1) paintPlan();
  }
  /* Набор текста список конспектов не трогает: в нём только название, дата и статус */
  function touch(){
    if (!level || t) return;
    t = setTimeout(() => {
      t = 0;
      if (src.rows() && mine && mine.isConnected && sig === src.sig()){ if (level > 1) paintPlan(); } else paint();
    }, 120);
  }
  function fresh(){ pin = null; on = ''; const w = scr(); if (w) w.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; spy(); }); }, { passive:true }); paint(); }

  /* ----- Где мы: переход к слайду и подсветка текущего ----- */
  const scr = () => document.querySelector('.cols > .scr'), line = (w, id) => w.querySelector('.ln[data-id="' + CSS.escape(id) + '"]');
  const near = (box, n) => { if (!n) return; const a = n.getBoundingClientRect(), b = box.getBoundingClientRect(); if (a.top < b.top) box.scrollTop -= b.top - a.top + 8; else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 8; };
  function mark(id){
    if (src.mark) src.mark(id);
    [...plan.children].forEach(b => { const y = b.dataset.k === id; b.classList.toggle('on', y); if (y) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    if (on !== id){ on = id; near(plan, plan.querySelector('.on')); }
  }
  function go(id){
    const w = scr(), n = w && line(w, id); if (!n) return;
    const top = Math.max(0, Math.min(w.scrollHeight - w.clientHeight, Math.round(w.scrollTop + n.getBoundingClientRect().top - w.getBoundingClientRect().top - 90)));
    pin = { id, top, at:Date.now(), done:false };
    w.scrollTo({ top, behavior:calm.matches ? 'auto' : 'smooth' });
    mark(id);
    n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit');
    clearTimeout(n._hit); n._hit = setTimeout(() => n.classList.remove('hit'), 1000);
  }
  /* Курсор поставили или печатают: текущий — слайд, где курсор; в обычном тексте — ближайший выше */
  function caret(){
    const w = scr(), n = w && w.contains(document.activeElement) && w.querySelector('.ln.cur'), a = src.rows(); if (!n || !a || level < 2) return;
    let i = a.findIndex(r => r.id === n.dataset.id); while (i > 0 && /^(text|note)$/.test(a[i].type)) i--;
    if (i < 0) return;
    pin = { id:a[i].id, top:w.scrollTop, at:Date.now(), caret:true };
    mark(pin.id);
  }
  /* Текущий — последний слайд выше черты. Черта — у верха листа, а к концу прокрутки опускается: иначе последние слайды её не достигнут.
     После нажатия и там, где курсор, текущий — выбранный (pin), пока лист не прокрутили сами */
  function spy(){
    const w = scr(); if (!w || level < 2 || !plan.firstChild) return;
    if (pin && !line(w, pin.id)) pin = null;
    if (pin && pin.caret && Date.now() - pin.at < 300) pin.top = w.scrollTop;   // лист подвинулся за курсором
    if (pin){
      const here = Math.abs(w.scrollTop - pin.top) < 3;
      if (here) pin.done = true; else if (pin.done || pin.caret || Date.now() - pin.at > 2000) pin = null;
      if (pin){ mark(pin.id); return; }
    }
    if (src.spy === false) return;
    const H = w.clientHeight, max = w.scrollHeight - H, span = Math.min(max, H * 0.6), k = max > 1 ? Math.max(0, (w.scrollTop - max + span) / span) : 0;
    const y = w.getBoundingClientRect().top + 140 + (H - 140) * Math.min(1, k), at = new Map([...w.querySelectorAll('.ln')].map(n => [n.dataset.id, n]));
    let id = plan.firstChild.dataset.k;
    for (const b of plan.children){ const n = at.get(b.dataset.k); if (n && n.getBoundingClientRect().top <= y) id = b.dataset.k; else if (n) break; }
    mark(id);
  }

  window.addEventListener('resize', () => { if (root.dataset.cols) fit(); });   // до первого конспекта колонок нет
  document.addEventListener('selectionchange', caret);   // после обработчика листа: он уже отметил строку (.cur)
  document.addEventListener('focusin', caret);           // имя и фамилия автора, заставка, Писание
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && over && !document.querySelector('dialog[open]')){ close(); tgl.focus(); } });
  document.addEventListener('pointerdown', e => { if (over && !e.target.closest('.cols')) close(); });
  return { use, cols, fit, touch, fresh, close, paint, go, mark, level:() => level, wide:() => level > 0 };
})();
