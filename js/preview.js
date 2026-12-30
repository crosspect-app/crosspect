'use strict';

/* ========= Предпросмотр слайдов =========
   Кадр 1920×1080, раскладывается в полном размере и только масштабируется.
   Писание: место Писания стоит на фиксированной высоте; отступ от базовой линии нижней строки до низа фона
   не меньше, чем от верха букв места Писания до верха фона, иначе всё содержимое пропорционально уменьшается.
   Тезис и цитата: текст по центру своей области (тезис можно выровнять влево или вправо); если не помещается, уменьшается. */
const SL = { W:1920, H:1080, min:16, trGap:48 };
/* Заставка: название от size × размер проповеди (короткое) до size × min% (три строки), слова не переносятся; длиннее — мельче,
   лишь бы влезло. Размеры — в настройках слайдов (kinds.splash); размер −/+ — один на всю проповедь (settings.splash, %) */
const SPLASH = { gap:56 };
const splashMax = () => slidesCfg().kinds.splash.size;
const splashMin3 = () => Math.round(splashMax() * slidesCfg().kinds.splash.min / 100);
function splashScale(b){
  const R = scaleRange('splash'), v = b && b.meta ? 100 : +((state && state.settings && state.settings.splash) || 100);   // b.meta — пример в окне настроек
  return Math.min(R.max, Math.max(R.min, Math.round(v)));
}
const splashBase = b => splashMax() * splashScale(b) / 100;
const CUSTOM_SPLASH_TEXT = 'Добавить свою заставку', CUSTOM_SPLASH_PX = 100;   // «своя заставка» на сцене, миниатюрах и в PowerPoint (этап 9.6; с 10.1.3 — серая заглушка, текст вдвое крупнее)
let lastScale = 0;   // масштаб последнего предпросмотра в редакторе   // trGap — запас между текстом и подписью перевода
/* Размеры 100% в px — в настройках слайдов (kinds): Писание 52,8 (= 48 × 110%), тезис 50,4, цитата 51,48; имя автора цитаты — 52 */
const basePx = t => slidesCfg().kinds[t].size;
const scrPx = () => basePx('scripture');
const NBSP = '\u00a0';
/* Язык текста слайда (этап 9.6): у слайда Писания — по переводу его первого места, у остальных — по языку проповеди (последний выбранный перевод).
   От него зависят проверка орфографии в полях (атрибут lang) и неразрывные пробелы после коротких слов на слайде */
function textLang(b){
  const g = l => (LANGS[l] && LANGS[l].group) || '';
  if (b && b.type === 'scripture' && Array.isArray(b.items)){
    const it = b.items.find(x => x && x.kind === 'scripture' && !x.manual && g(x.lang));
    if (it) return g(it.lang);
  }
  return g(curLang()) || 'ru';
}
let typoLang = 'ru';   // язык слайда, который сейчас раскладывается (ставит fitSlide)
/* Короткие слова, после которых пробел неразрывный: 1–2 буквы у всех языков (в польском — с диакритикой: że, są, aż), плюс свой список предлогов и союзов из трёх и более букв */
const SHORT_LETTERS = 'А-Яа-яЁёІіЇїЄєҐґA-Za-zĄąĆćĘęŁłŃńÓóŚśŹźŻż';
const SHORT_MORE = {
  ru:'[БбДдНнПпЧчКкИиОо](?:ез|ля|ад|од|ри|ро|то|ак|ли|бо|зо|ем)',
  uk:'(?:[Бб]ез|[Дд]ля|[Нн]ад|[Пп]ід|[Пп]ри|[Пп]ро|[Мм]іж|[Вв]ід|[Аа]бо|[Аа]ле|[Щщ]об|[Хх]оч|[Тт]ож)',
  pl:'(?:[Dd]la|[Nn]ad|[Pp]od|[Bb]ez|[Ll]ub|[Aa]le|[Aa]by|[Cc]zy|[Gg]dy)',
  en:''
};
const PARTICLES = { ru:'же|ли|ль|бы|б|ж', uk:'же|би|б|ж|ли', pl:'', en:'' };
const shortRes = {};
function shortRe(lang){
  if (!shortRes[lang]){
    const more = SHORT_MORE[lang] != null ? SHORT_MORE[lang] : SHORT_MORE.ru, pt = PARTICLES[lang] != null ? PARTICLES[lang] : PARTICLES.ru;
    shortRes[lang] = {
      words:new RegExp('(?<=^|[\\s(«"„])([' + SHORT_LETTERS + ']{1,2}' + (more ? '|' + more : '') + ') (?=\\S|$)', 'g'),
      particles:pt ? new RegExp(' (' + pt + ')(?=[\\s,.!?;:]|$)', 'gi') : null
    };
  }
  return shortRes[lang];
}
function typoText(s, lang){
  const re = shortRe(lang || typoLang);
  let t = String(s).replace(/[\t\r\n]+/g, ' ')
    .replace(/ {2,}/g, m => NBSP.repeat(m.length - 1) + ' ')   // несколько пробелов подряд остаются на слайде
    .replace(/(\d)\s*[-–]\s*(\d)/g, '$1–$2')
    .replace(/ - /g, ' — ').replace(/ —/g, NBSP + '—')
    .replace(re.words, '$1' + NBSP);
  return re.particles ? t.replace(re.particles, NBSP + '$1') : t;
}
function typoDom(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), ns = []; let n;
  while ((n = w.nextNode())) ns.push(n);
  ns.forEach(t => { t.nodeValue = typoText(t.nodeValue); });
}
/* Греческие и еврейские слова (с диакритикой) оборачиваются в <span class="xl"> — шрифт Inter / Noto Sans Hebrew */
const XL_RE = /[\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF\uFB1D-\uFB4F][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF\uFB1D-\uFB4F]*/g;
function wrapScripts(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), ns = []; let n;
  while ((n = w.nextNode())) if (!(n.parentNode && n.parentNode.classList && n.parentNode.classList.contains('xl'))) { XL_RE.lastIndex = 0; if (XL_RE.test(n.nodeValue)) ns.push(n); }
  ns.forEach(t => {
    const frag = document.createDocumentFragment(), v = t.nodeValue; let last = 0, m;
    XL_RE.lastIndex = 0;
    while ((m = XL_RE.exec(v))){
      if (m.index > last) frag.append(v.slice(last, m.index));
      const sp = document.createElement('span'); sp.className = 'xl'; sp.textContent = m[0]; frag.append(sp);
      last = m.index + m[0].length;
    }
    if (last < v.length) frag.append(v.slice(last));
    t.parentNode.replaceChild(frag, t);
  });
}
/* Если на последней строке одно слово — переносим перед последней группой слов предпоследней строки.
   Перенос отменяется, если строка над ним стала бы короче ORPHAN_MIN ширины текста (решение Виталия 21.11.2026): лучше одно слово внизу, чем дыра.
   Группы, склеенные неразрывными пробелами (предлоги, союзы, частицы — typoText), не разрываются никогда: здесь ищутся только обычные пробелы */
const ORPHAN_MIN = 2 / 3;
function fixOrphan(p){
  const sps = [], tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n;
  while ((n = tw.nextNode())) for (let i = 0; i < n.nodeValue.length; i++) if (n.nodeValue[i] === ' ') sps.push({ n, i });
  if (!sps.length) return;
  const rectAt = (node, i) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return r.getClientRects()[0]; };
  const topAfter = sp => {
    let node = sp.n, i = sp.i + 1;
    if (i >= node.nodeValue.length){
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); w.currentNode = node; node = w.nextNode();
      while (node && !node.nodeValue.length) node = w.nextNode();
      if (!node) return null; i = 0;
    }
    const rc = rectAt(node, i); return rc ? rc.top : null;
  };
  const fw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let fn = fw.nextNode();
  while (fn && !fn.nodeValue.trim()) fn = fw.nextNode();
  if (!fn) return;
  const f = rectAt(fn, 0); let lastTop = f ? f.top : -Infinity;
  const tol = (f ? f.height : 10) * 0.4;
  const starts = [];
  sps.forEach((sp, k) => { const t = topAfter(sp); if (t != null && t > lastTop + tol){ starts.push(k); lastTop = t; } });
  if (!starts.length) return;
  const ls = starts[starts.length - 1];
  if (ls !== sps.length - 1) return;
  const txt = p.textContent, tail = txt.slice(txt.lastIndexOf(' ') + 1);
  if (tail.split(/[\s\u00a0]+/).filter(Boolean).length > 1) return;
  const prev = starts.length > 1 ? starts[starts.length - 2] : -1, cand = ls - 1;
  if (cand <= prev) return;
  const sp = sps[cand], from = prev >= 0 ? sps[prev] : null;
  const lineLeft = () => {   // левый край первого знака строки, на которой стоит перенос
    if (!from){ const r = rectAt(fn, fn.nodeValue.search(/\S/)); return r ? r.left : null; }
    let node = from.n, i = from.i + 1;
    if (i >= node.nodeValue.length){ const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); w.currentNode = node; node = w.nextNode(); i = 0; }
    const r = node && rectAt(node, i); return r ? r.left : null;
  };
  const after = sp.n.splitText(sp.i), br = document.createElement('br');
  after.nodeValue = after.nodeValue.slice(1);
  sp.n.parentNode.insertBefore(br, after);
  const cs = getComputedStyle(p), box = p.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const endRc = sp.i > 0 ? rectAt(sp.n, sp.i - 1) : null, left = lineLeft();
  if (endRc && left != null && box > 0 && endRc.right - left < box * ORPHAN_MIN){   // строка над переносом слишком короткая — оставляем как было
    br.remove(); after.nodeValue = ' ' + after.nodeValue; p.normalize();
  }
}

/* Шум зерна (NOISE, --noise) — в background.js: теперь он одинаковый при каждом открытии */

let FM = null;
function fontMetrics(){
  if (FM) return FM;
  const c = document.createElement('canvas').getContext('2d');
  const get = wt => {
    c.font = wt + ' 100px Unbounded';
    const m = c.measureText('НЕБ');
    return { asc:(m.fontBoundingBoxAscent || 96) / 100, cap:(m.actualBoundingBoxAscent || 72) / 100 };
  };
  FM = { 700:get('700'), 400:get('400') };
  return FM;
}

function slideEl(b){
  // слайд всегда раскладывается в полном кадре 1920×1080 и только масштабируется — переносы как в итоговом JPEG
  // фон: прежние пятна (.sl-glow) или картинка генератора (.sl-bg) — выбирают переменные из slideVars (background.js, bgVars)
  const kids = [h('div', { class:'sl-frame' }),
    h('div', { class:'sl-panel' }, h('div', { class:'sl-glow' }), h('div', { class:'sl-bg' }), h('div', { class:'sl-grain' }), h('div', { class:'sl-vig' }))];
  if (picOn(b) && b.type !== 'splash') kids.push(h('div', { class:'sl-pic' }));   // слои «Картинки» (этапы 10.9.1, 10.9.2, slideimages.js: picPaint) — поверх фона
  else if (b.type === 'splash' && !b.meta) kids.push(   // этап 10.9.1.1: у заставки картинка (своя заставка) и название лежат вместе, что видно — решает fitSlide
    h('div', { class:'sl-pic' }, h('img', { alt:'', 'data-l':'splash' })), h('div', { class:'sl-sp-box' }, h('div', { class:'sl-sp-title' })),
    h('div', { class:'sl-sp-foot' }, h('div', { class:'sl-hr' }), h('div', { class:'sl-sp-row' }, h('span', { class:'sl-sp-name' }), h('span', { class:'sl-sp-date' }))));
  else if (!PREVIEW[b.type]){}   // картинка, видео, свободный: пустой слайд (рамка и фон) для JPEG
  else if (b.type === 'scripture') kids.push(h('div', { class:'sl-content' }), h('div', { class:'sl-tr' }));
  else if (b.type === 'splash') kids.push(
    h('div', { class:'sl-sp-box' }, h('div', { class:'sl-sp-title' })),
    h('div', { class:'sl-sp-foot' }, h('div', { class:'sl-hr' }), h('div', { class:'sl-sp-row' }, h('span', { class:'sl-sp-name' }), h('span', { class:'sl-sp-date' }))));
  else {
    kids.push(h('div', { class:'sl-box sl-box-' + b.type }, h('div', { class:'sl-inner' })));
    if (b.type === 'quote'){ kids.splice(2, 0, h('div', { class:'sl-photo' }, h('img', { alt:'' }))); kids.push(h('div', { class:'sl-author' })); }   // фото автора (этап 10.5) — над фоном и рамкой, под текстом
  }
  // масштаб берём от последнего разложенного слайда: иначе новый предпросмотр на миг рисуется мелким и сбоку виден чёрный фон
  // поля, шрифты и расстояния — переменными на самом слайде: так они попадают и в JPEG, и в пример в окне настроек
  const v = slideVars(slidesCfg()), st = h('div', { class:'sl-stage' }, kids);
  Object.keys(v).forEach(k => st.style.setProperty(k, v[k]));
  return h('div', { class:'sl', 'data-id':b.id, 'aria-label':'Предпросмотр слайда', style:lastScale ? '--s:' + lastScale : null }, st);
}
/* Убрать первые n букв текста из HTML (маркер списка), не трогая оформление */
function dropChars(html, n){
  const t = document.createElement('template'); t.innerHTML = html;
  const w = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT); let node;
  while (n > 0 && (node = w.nextNode())){ const k = Math.min(n, node.nodeValue.length); node.nodeValue = node.nodeValue.slice(k); n -= k; }
  return t.innerHTML;
}
/* Строки текста → абзацы; с lists строки «• …» и «1. …» собираются в список */
function paraHTML(html, lists){
  let out = '', list = '';
  const flush = () => { if (list){ out += '<div class="sl-list">' + list + '</div>'; list = ''; } };
  html.split('<br>').forEach(x => {
    const m = lists && LIST_RE.exec(plain(x).replace(/^\s+/, ''));
    if (m){
      const lead = plain(x).length - plain(x).replace(/^\s+/, '').length;
      const mk = m[1] === '•' ? '<span class="sl-mk"><span class="sl-dot"></span></span>' : '<span class="sl-mk num">' + esc(m[1].replace(')', '.')) + '</span>';
      list += '<p class="sl-tp sl-li">' + mk + '<span class="sl-lt">' + dropChars(x, lead + m[0].length) + '</span></p>';
    } else { flush(); out += '<p class="sl-tp">' + (x || '<br>') + '</p>'; }
  });
  flush();
  return out;
}
/* Вид стихов — общий для всех слайдов Писания (настройки слайдов, verses) */
const versesCfg = () => slidesCfg().verses;
/* Размер блока «Текст» на слайде Писания (этап 10.5.6): доля от размера стихов = (размер из настроек / размер стихов) × размер блока */
const textItemEm = it => { const c = slidesCfg().kinds, R = scaleRange('scrText'), sc = Math.min(R.max, Math.max(R.min, Math.round(+it.scale || 100)));
  return Math.round(c.scrText.size / c.scripture.size * sc) / 100; };
function slideHTML(b){
  const out = [], V = versesCfg();
  b.items.forEach((it, i) => {
    const at = ' data-i="' + i + '"';   // какая это часть слайда (under.js)
    if (it.kind === 'text'){
      const html = sanitize(it.html);
      if (!plain(html).trim()) return;
      out.push('<div class="sl-text"' + at + ' style="text-align:' + it.align + ';font-size:' + textItemEm(it) + 'em">' + paraHTML(html) + '</div>');
      return;
    }
    if (it.kind === 'line'){ out.push('<div class="sl-hr"' + at + '></div>'); return; }   // линия там, где стоит в слайде: и сверху, и снизу
    const vs = it.verses.filter(v => plain(v.text).trim());
    const ref = (it.ref || '').trim();
    const hasText = out.some(x => !/^<div class="sl-hr"/.test(x)), own = [];   // own — куски этого места
    if (!ref && !vs.length && hasText) return;
    own.push(ref ? '<div class="sl-ref"' + at + '>' + esc(typoText(ref)) + '</div>' : '<div class="sl-ref ph"' + at + '>Место Писания</div>');
    const fr = scrFrame(b, it) ? ' framed' : '', al = scrAlign(it);
    const sup = v => v.num ? '<sup>' + esc(v.num) + '</sup>' + NBSP : '';
    if (vs.length && V.flow === 'lines' && al === 'left')   // с новой строки, номера колонкой слева
      own.push('<div class="sl-vlist' + fr + '"' + at + '>' + vs.map(v => '<span class="sl-vn">' + esc(v.num) + '</span><p class="sl-verse sl-vt">' + sanitize(v.text) + '</p>').join('') + '</div>');
    else if (vs.length && V.flow === 'lines')   // с новой строки по центру или справа: номер перед стихом, весь текст выровнен
      own.push('<div class="sl-vstack' + fr + '"' + at + '>' + vs.map(v => '<p class="sl-verse">' + sup(v) + sanitize(v.text) + '</p>').join('') + '</div>');
    else if (vs.length)                          // все стихи в строку
      own.push('<p class="sl-verse' + fr + '"' + at + '>' + vs.map(v => sup(v) + sanitize(v.text)).join(' ') + '</p>');
    if (!vs.length && !hasText) own.push('<p class="sl-verse sl-empty"' + at + '>Здесь появится текст стихов</p>');
    const k = lookScale(it);   // свой размер или выравнивание места — в своей обёртке; без них разметка прежняя
    if (k === 100 && al === V.align) out.push(...own);
    else out.push('<div class="sl-item' + (al === 'left' ? ' al-left' : '') + '" style="' + (k === 100 ? '' : 'font-size:' + k / 100 + 'em;') + 'text-align:' + al + '">' + own.join('') + '</div>');
  });
  if (!out.length) out.push('<div class="sl-ref ph">Место Писания</div>');
  return out.join('');
}
function boxHTML(b){
  if (b.type === 'thesis' && Array.isArray(b.parts)){
    const R = scaleRange('thesis'), out = [];
    b.parts.forEach((p, i) => {
      const at = ' data-i="' + i + '"';
      if (p.kind === 'line'){ out.push('<div class="sl-hr"' + at + '></div>'); return; }
      const html = sanitize(p.html); if (!plain(html).trim()) return;
      const sc = Math.min(R.max, Math.max(R.min, Math.round(+p.scale || 100))) / 100;
      out.push('<div class="sl-part' + (p.frame ? ' framed' : '') + '"' + at + ' data-align="' + p.align + '" style="text-align:' + p.align + ';font-size:' + sc + 'em">' + paraHTML(html, true) + '</div>');
    });
    // линия остаётся там, где стоит, и сверху, и снизу текста; без текста — заглушка вместе с линиями
    if (!out.some(x => !/^<div class="sl-hr"/.test(x))) out.splice(out.length ? 1 : 0, 0, '<p class="sl-tp sl-empty">Текст тезиса</p>');
    return out.join('');
  }
  const html = sanitize(b.text);
  if (plain(html).trim()) return paraHTML(html, b.type === 'thesis');
  return '<p class="sl-tp sl-empty">' + (b.type === 'quote' ? 'Текст цитаты' : 'Текст тезиса') + '</p>';
}
/* Автор «Жан Кальвин» → ЖАН **КАЛЬВИН**; подпись («Наставление») — мелко второй строкой */
function authorHTML(b){
  const f = String(b.first || '').trim(), l = String(b.last || '').trim(), src = String(b.caption || '').trim();   // этап 10.5: жирным — всё поле «Фамилия»
  const nm = (f ? esc(typoText(f)) + (l ? ' ' : '') : '') + (l ? '<b>' + esc(typoText(l)) + '</b>' : '');
  return nm + (src ? '<span class="src">' + esc(typoText(src)) + '</span>' : '');
}
/* Заставка: «Имя ФАМИЛИЯ» (фамилия жирным) и дата «дд/мм» */
function splashNameHTML(m){
  const f = String(m.firstName || '').trim(), l = String(m.lastName || '').trim();
  return (f ? esc(typoText(f)) + (l ? ' ' : '') : '') + (l ? '<b>' + esc(l) + '</b>' : '');
}
function splashDate(s){ const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? m[3] + '/' + m[2] : ''; }
function layoutSplash(sl, b, px){
  const m = b.meta || state.meta, box = sl.querySelector('.sl-sp-box'), t = sl.querySelector('.sl-sp-title'), foot = sl.querySelector('.sl-sp-foot');
  // «Своя заставка» (этап 9.6; с 10.1.3 — серая заглушка, как у картинки и видео, и так же в PowerPoint): рамки, фона и названия проповеди нет
  const custom = !b.meta && isCustomSplash(b);
  sl.classList.toggle('sl-custom', custom);
  if (custom){
    foot.style.display = 'none'; box.style.bottom = '0px';
    t.classList.remove('sl-empty'); t.textContent = CUSTOM_SPLASH_TEXT; t.style.fontSize = CUSTOM_SPLASH_PX + 'px';
    return true;
  }
  sl.querySelector('.sl-sp-name').innerHTML = splashNameHTML(m);
  sl.querySelector('.sl-sp-date').textContent = splashDate(m.date);
  // «Только название» (настройка слайдов, этап 7.3): линии, имени и даты нет, название — посередине всей области текста
  const only = !splashFootOn(b);   // этап 9.5: у проповеди своя «нижняя строка», по умолчанию — из настроек слайдов
  foot.style.display = only ? 'none' : '';
  const fk = splashFootScale(b); foot.style.fontSize = fk === 100 ? '' : 'calc(var(--sp-foot,44px) * ' + fk / 100 + ')';   // 26.11: свой размер нижней строки
  box.style.bottom = only ? 'var(--sl-b)' : (SL.H - foot.offsetTop + SPLASH.gap) + 'px';   // иначе — посередине над линией с именем и датой
  const title = String(m.title || '').trim();
  t.style.visibility = splashTitleOn(b) ? '' : 'hidden';   // 26.11: название можно выключить — остаются фон и нижняя строка
  t.classList.toggle('sl-empty', !title);
  t.textContent = typoText(title || 'Название проповеди');
  wrapScripts(t);
  t.style.fontSize = px + 'px';
  const lines = Math.round(t.offsetHeight / (px * slidesCfg().kinds.splash.lead));
  return t.scrollWidth <= t.clientWidth + 1 && t.offsetHeight <= box.clientHeight && (lines <= 3 || px <= splashMin3());
}
function firstTextRect(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode()) && !n.nodeValue.replace(/\s/g, ''));
  if (!n) return null;
  let i = 0; while (i < n.nodeValue.length - 1 && /\s/.test(n.nodeValue[i])) i++;
  const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
  const rc = r.getClientRects()[0], cs = getComputedStyle(n.parentNode);
  return rc ? { top:rc.top, fs:parseFloat(cs.fontSize), wt:parseInt(cs.fontWeight, 10) >= 600 ? 700 : 400 } : null;
}
function lastTextRect(root){
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n, last = null;
  while ((n = w.nextNode())) if (n.nodeValue.replace(/\s/g, '')) last = n;
  if (!last) return null;
  let i = last.nodeValue.length - 1; while (i > 0 && /\s/.test(last.nodeValue[i])) i--;
  const r = document.createRange(); r.setStart(last, i); r.setEnd(last, i + 1);
  const rc = r.getClientRects()[0], cs = getComputedStyle(last.parentNode);
  return rc ? { top:rc.top, fs:parseFloat(cs.fontSize), wt:parseInt(cs.fontWeight, 10) >= 600 ? 700 : 400 } : null;
}
/* Подпись перевода внизу слайда: «· Синодальный перевод»; несколько разных переводов — через точку */
function slideTrName(it){
  if (it.manual) return (it.translation || '').trim();
  const L = LANGS[it.lang]; return L ? (L.slide || L.tr || '') : (it.translation || '');
}
function trFooterText(b){
  if (!scrTr(b)) return '';
  const names = [];
  b.items.forEach(it => {
    if (it.kind !== 'scripture' || !(it.verses || []).some(v => plain(v.text).trim())) return;
    const n = slideTrName(it); if (n && !names.includes(n)) names.push(n);
  });
  return names.length ? TR_FOOTER.replace('{name}', names.join(' · ')) : '';
}
/* Между строками (этап 11.9): процент от расстояния из «Настроек слайдов». Не меняли — своего значения у слайда нет */
function setLead(el, from, v){
  v = leadOf(v);
  if (v === 100){ el.style.removeProperty('--lead'); el.style.removeProperty('--st-lead'); return; }
  el.style.setProperty('--lead', 'calc(var(' + from + ',1.05) * ' + v / 100 + ')');
  if (from === '--sc-lead') el.style.setProperty('--st-lead', String(slidesCfg().kinds.scrText.lead * v / 100));
}
function layoutAt(sl, b, px){
  const content = sl.querySelector('.sl-content'), V = versesCfg();
  content.style.fontSize = px + 'px';
  content.style.transform = '';
  content.style.textAlign = V.align;
  content.classList.toggle('al-left', V.align === 'left');
  content.classList.toggle('al-right', V.align === 'right');
  content.classList.toggle('caps', V.caps);
  setLead(content, '--sc-lead', b.look && b.look.lead);
  content.innerHTML = slideHTML(b);
  content.querySelectorAll('.sl-verse, .sl-tp').forEach(typoDom);
  wrapScripts(content);
  content.querySelectorAll('.sl-verse, .sl-tp').forEach(fixOrphan);
  const fm = fontMetrics(), panel = sl.querySelector('.sl-panel').getBoundingClientRect();
  const k = sl.getBoundingClientRect().width / SL.W;   // масштаб предпросмотра: размеры шрифта в кадре, прямоугольники — на экране
  const ft = firstTextRect(content);
  if (!ft) return true;
  const topGap = ft.top + (fm[ft.wt].asc - fm[ft.wt].cap) * ft.fs * k - panel.top;   // верх заглавных букв первой строки → верх фона
  const lt = lastTextRect(content);
  if (!lt) return true;
  let baseline = lt.top + fm[lt.wt].asc * lt.fs * k;
  content.querySelectorAll('.framed, .sl-hr').forEach(f => { baseline = Math.max(baseline, f.getBoundingClientRect().bottom); });   // рамка пунктиром и линия ниже текста
  const foot = sl.querySelector('.sl-tr'), ftxt = trFooterText(b);
  if (foot){ foot.textContent = ftxt ? typoText(ftxt) : ''; foot.classList.toggle('on', !!ftxt); foot.style.fontSize = (scrPx() * 0.9) + 'px'; foot.style.textAlign = content.style.textAlign; }   // подпись перевода — 90% от размера стихов
  // свободное место снизу: до подписи перевода (с запасом) или столько же, сколько сверху
  const free = foot && ftxt ? (foot.getBoundingClientRect().top - baseline) - SL.trGap * k : (panel.bottom - baseline) - (topGap - 0.5 * k);
  if (free < 0) return false;
  if (V.valign === 'center' || V.valign === 'bottom') content.style.transform = 'translateY(' + ((V.valign === 'bottom' ? free : free / 2) / k) + 'px)';
  return true;
}
function layoutBox(sl, b, px){
  const box = sl.querySelector('.sl-box'), inner = sl.querySelector('.sl-inner');
  const au = sl.querySelector('.sl-author');
  if (au) au.innerHTML = authorHTML(b);
  const half = b.type === 'quote' && (b.half === 'left' || b.half === 'right') ? b.half : 'full';   // этап 9.3: текст цитаты на половине слайда
  box.dataset.half = half; if (au) au.dataset.half = half;
  const hw = clampHalfW(b.halfW) + '%';   // этап 9.5: ширина области текста; на «Во всю ширину» не используется
  box.style.setProperty('--hw', hw); if (au) au.style.setProperty('--hw', hw);
  const tb = textBoxOn(b);   // этап 10.5.5: своя рамка текста у цитаты с фото — вместо «Места» и «Ширины текста»
  placeTextBox(box, au, b, tb);
  inner.style.fontSize = px + 'px';
  setLead(box, b.type === 'thesis' ? '--th-lead' : '--qt-lead', b.lead);
  const align = b.type === 'thesis' ? (b.align || 'center') : tb ? tb.ha : 'center';
  inner.style.textAlign = align; inner.dataset.align = align;
  const va = b.type === 'thesis' ? b.valign : tb ? tb.va : 'center';
  box.style.justifyContent = { top:'flex-start', bottom:'flex-end' }[va] || 'center';
  inner.classList.toggle('framed', b.type === 'quote' && !!b.frame);   // обводка пунктиром (этап 9.5), как у части тезиса
  inner.classList.toggle('parts', b.type === 'thesis');
  inner.innerHTML = boxHTML(b);
  inner.querySelectorAll('.sl-tp').forEach(typoDom);
  wrapScripts(inner);
  inner.querySelectorAll('.sl-tp:not(.sl-li), .sl-lt').forEach(fixOrphan);
  return inner.offsetHeight <= box.clientHeight;   // размеры в пикселях кадра: масштаб на них не влияет
}
function fitSlide(sl, b){
  const w = sl.clientWidth; if (!w) return null;
  typoLang = textLang(b);   // этап 9.6: неразрывные пробелы — по языку этого слайда
  sl.style.setProperty('--s', w / SL.W);
  if (w < SL.W && !sl.closest('.film, .toc, .scfg, .hb-wall, .slideshow, .fmt-prev')) lastScale = w / SL.W;   // масштаб берём с крупных слайдов, не с миниатюр
  const fit = b.type === 'scripture' ? layoutAt : b.type === 'splash' ? layoutSplash : layoutBox;
  if (b.type === 'splash' && !b.meta){   // этап 10.9.1.1: заставка с картинкой — название и линия скрыты (.sl-picsplash на кадре, чтобы это попало и в JPEG)
    const on = picOn(b), bg = isBgSplash(b), st = sl.querySelector('.sl-stage'), im = sl.querySelector('.sl-pic img');
    if (st){
      st.classList.toggle('sl-picsplash', on);
      st.classList.toggle('sl-bgsplash', bg);   // этап 10.9.2.1: «Свой фон» — картинка вместо фона, затемнение --sp-dim, текст заставки остаётся
      if (bg) st.style.setProperty('--sp-dim', String(splashDim() / 100)); else st.style.removeProperty('--sp-dim');
    }
    if (!on && !bg && im){ im.style.display = 'none'; im.removeAttribute('src'); }
  }
  if (picOn(b)){ picPaint(sl, b); return 1; }
  if (isBgSplash(b)) picPaint(sl, b);   // слайд с загруженной картинкой (этап 10.9.1): текста нет
  if (!PREVIEW[b.type]) return 1;   // пустой слайд (картинка, видео, свободный): только рамка и фон
  if (b.type === 'quote') paintPhoto(sl, b);   // фото автора (этап 10.5, photos.js) от текста не зависит
  const r = fitText(sl, b, fit);
  if (b.type === 'quote' && typeof paintTextFrame === 'function') paintTextFrame(sl, b);   // рамка текста для мыши на большом слайде (этап 10.5.5)
  return r;
}
function fitText(sl, b, fit){
  const base = b.type === 'scripture' ? scrPx() * lookScale(b) / 100 : b.type === 'splash' ? splashBase(b) : basePx(b.type) * blkScale(b) / 100;
  if (fit(sl, b, base)) return 1;
  let lo = SL.min, hi = base;
  if (!fit(sl, b, lo)) return lo / base;
  for (let k = 0; k < 10; k++){ const mid = (lo + hi) / 2; if (fit(sl, b, mid)) lo = mid; else hi = mid; }
  fit(sl, b, lo);
  return lo / base;
}
/* Рамка текста цитаты (этап 10.5.5): одна и та же для сцены, ленты, JPEG и PowerPoint — inline-стили на .sl-box в кадре 1920×1080.
   Автор и подпись — внизу слайда, по внешнему краю рамки (при «Тексте справа» — по правому, при «Тексте слева» — по левому) */
const textBoxOn = b => b.type === 'quote' && (b.half === 'left' || b.half === 'right') && b.textBox ? b.textBox : null;
function placeTextBox(box, au, b, tb){
  const S = box.style;
  if (!tb){ S.left = S.top = S.width = S.height = S.right = S.bottom = ''; if (au) au.style.left = au.style.right = au.style.maxWidth = ''; return; }
  Object.assign(S, { left:tb.x * SL.W + 'px', top:tb.y * SL.H + 'px', width:tb.w * SL.W + 'px', height:tb.h * SL.H + 'px', right:'auto', bottom:'auto' });
  if (!au) return;
  if (b.half === 'left') Object.assign(au.style, { left:tb.x * SL.W + 'px', right:'auto' });
  else Object.assign(au.style, { right:(1 - tb.x - tb.w) * SL.W + 'px', left:'auto' });
  au.style.maxWidth = tb.w * SL.W + 'px';
}
const previewTimers = {};
function schedulePreview(b){
  if (passageParts(b)){ unitsOf(b).forEach(schedulePreview); return; }   // отрывок: раскладываются его части (этап 10.4)
  clearTimeout(previewTimers[b.id]);
  previewTimers[b.id] = setTimeout(() => runPreview(b), 90);
}
/* Слайд может стоять в нескольких местах сразу (лента, сцена, вид «Текст»): раскладываем каждый,
   а подпись под сценой и пометку «длинный текст» считаем по большому слайду, если он есть */
function runPreview(b){
  if (passageParts(b)){ unitsOf(b).forEach(u => runPreview(u)); return; }
  const sls = mainEl.querySelectorAll('.sl[data-id="' + b.id + '"]'); if (!sls.length) return;
  if (!PREVIEW[b.type] || picOn(b)){ sls.forEach(sl => fitSlide(sl, b)); return; }   // слайд с картинкой (этап 10.9.1, заставка — 10.9.1.1): только масштаб и картинка
  let ratio = null, main = null;
  sls.forEach(sl => {
    const r = fitSlide(sl, b);
    if (r != null && (ratio == null || sl.closest('.stage'))){ ratio = r; if (sl.closest('.stage')) main = sl; }
  });
  if (stageEl && stageEl._id === b.id) paintParts();   // рамка выбранной части (under.js)
  if (ratio == null) return;
  const pct = Math.round(ratio * 100);
  let over, msg;
  if (isCustomSplash(b)){
    over = false;
    msg = 'Заставку не загрузили: в PowerPoint — эта заглушка, в архив JPEG не входит';
  } else if (b.type === 'splash'){
    const px = Math.round(ratio * splashBase(b));
    over = px < splashMin3();
    msg = 'название ' + px + ' px' + (over ? ' — длинное, лучше короче' : '');
  } else if (b.type === 'scripture'){
    const min = slidesCfg().kinds.scripture.min;
    over = pct < min;
    msg = pct >= 100 ? 'текст 100%' : (over ? 'текст ' + pct + '% — лучше разбить на два слайда' : 'текст уменьшен до ' + pct + '%');
  } else {
    const lim = limitFor(b), c = charCount(b);
    over = c > lim;
    const real = Math.round(ratio * blkScale(b));
    msg = c + ' / ' + lim + ' символов · текст ' + real + '%' + (pct < 100 ? ' (не поместился, уменьшен)' : '');
    if (over) msg += ' — многовато, лучше разбить';
  }
  // этап 9.6: «текст сжат до предела» — для значка проблемы на миниатюре (slides.js, slideProblem)
  const base = b.type === 'scripture' ? scrPx() * lookScale(b) / 100 : b.type === 'splash' ? 0 : basePx(b.type) * blkScale(b) / 100;
  SQUEEZE[b.id] = b.type === 'scripture' ? (over ? pct : 0) : (base && ratio * base <= SL.min + 0.5 ? pct : 0);
  const th = filmEl && filmEl.isConnected ? filmEl.querySelector('.st[data-id="' + b.id + '"]') : null;
  if (th){ th.classList.toggle('over', over); paintProblem(th.parentNode, b); }
  // этап 7.7: запомнить, по какому содержимому разложено, — syncSlides не будет раскладывать то же самое ещё раз
  const fp = thumbFp(b);
  if (th) th.parentNode._fp = fp;
  if (stageEl && stageEl._id === b.id) stageEl._fp = fp;
  if (main){
    const info = main.closest('.stage-view') && main.closest('.stage-view').querySelector('.stage-info');
    if (info){
      info.textContent = msg; info.classList.toggle('over', over);
      // этап 10.4: слишком много стихов на одном слайде — «Разбить» включает «По стихам»
      const src = srcOf(b);
      if (over && b.type === 'scripture' && !isPart(b) && splitItem(src) && splitItem(src).verses.length > 1 && !readOnly())
        info.append(' ', h('button', { type:'button', class:'btn small split-now', onclick:() => { setSplitMode(src, 'verses', suggestPer(src, pct)); change(); rerender(src); } }, 'Разбить'));
    }
  }
}
/* Кадр всегда 1920×1080, раскладка от ширины не зависит: масштаб — сразу, вместе с рамкой (этап 11.12), остальное (первая раскладка, чёткость картинки) — после паузы */
const previewRO = window.ResizeObserver ? new ResizeObserver(es => es.forEach(e => {
  const sl = e.target, w = sl.clientWidth, b = unitById(sl.dataset.id); if (!b) return;
  if (w) sl.style.setProperty('--s', w / SL.W);
  if (stageEl && stageEl.contains(sl)) paintParts();   // рамка выбранной части — в пикселях экрана
  schedulePreview(b);
})) : null;
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
  FM = null;
  if (state) state.blocks.forEach(b => { if (PREVIEW[b.type]) schedulePreview(b); });
});

