'use strict';

/* ========= Библия: «Анализ → Предложение» (этап 20.7.11) =========
   Стих разложен на части предложения цветными блоками по синтаксическим деревьям MACULA: кто, действие, что / кого, кому,
   где / когда / как, связка… Придаточные — строками ниже, с отступом («↳ внутри …»); несколько стихов — подряд с номерами.
   Нажатие на блок — пояснение роли под его строкой, на слово в блоке — ещё карточка слова под разбором (wordCard из «Языка оригинала», общее ORIG.sel).
   Данные — data/orig/s<книга>.json (tools/sent_data.py): строка [глубина, роль родителя, [[роль, [слова], «Синодальный»]…]].
   Устройство — docs/arch/bible.md, раздел «Предложение» */
const SENT = { pick:null, only:'' };   // pick — { b, k, leaf }: блок без выбранного слова; only — роль, которую оставили в легенде
const SENT_LEAF = 8;                    // еврейский лист = слово·8 + часть, как MAX_LEAF_PART в tools/sent_data.py
const SENT_ROLE = {
  s:{ label:'кто', color:'#7fb2ff', text:'Подлежащее: кто действует или о ком речь.' },
  v:{ label:'действие', color:'#ffde59', text:'Сказуемое-глагол: что происходит.' },
  vc:{ label:'«есть»', color:'#e9cf6a', text:'Глагол «быть»: соединяет того, о ком речь, с тем, что о нём сказано.' },
  o:{ label:'что / кого', color:'#e3a6ff', text:'Дополнение: на что или на кого направлено действие (у глаголов речи — сами слова).' },
  o2:{ label:'что ещё', color:'#e3a6ff', text:'Второе дополнение: у некоторых глаголов их два — например, «научить кого» и «чему».' },
  io:{ label:'кому', color:'#ffb27f', text:'Косвенное дополнение: кому или для кого.' },
  p:{ label:'что сказано о нём', color:'#7fe0c0', text:'Именная часть сказуемого: кем или каким является тот, о ком речь.' },
  adv:{ label:'где / когда / как', color:'#d4bc94', text:'Обстоятельство: где, когда, как, почему.' },
  pp:{ label:'где / когда / кому', color:'#d4bc94', text:'Слова с предлогом: где, когда, как, кому, с кем. В разметке еврейского текста «кому» отдельно не выделено.' },
  cj:{ label:'связка', color:'#8d857a', text:'Союз: связывает части — «и», «же», «ибо», «когда».' },
  aux:{ label:'обращение', color:'#a39a8e', text:'Обращение или восклицание: «братия», «вот».' },
  x:{ label:'служебное', color:'#7f776c', text:'Служебное слово: артикль или частица без своей роли в предложении.' }
};
const sentRole = r => SENT_ROLE[r] || SENT_ROLE.x;
const leafWord = (lf, lang) => lang === 'g' ? [lf, null] : [Math.floor(lf / SENT_LEAF), lf % SENT_LEAF];

/* Слова блока: еврейские части одного слова — вместе; часть слова — только её текст */
function blockWords(leaves, words, lang){
  const out = [];
  leaves.forEach(lf => {
    const [i, pj] = leafWord(lf, lang), last = out[out.length - 1];
    if (last && last.i === i){ last.parts.push(pj); return; }
    out.push({ i, parts:[pj] });
  });
  out.forEach(x => {
    const w = words[x.i] || [''];
    x.text = lang === 'g' || x.parts.length >= (w[3] || []).length ? w[0] : x.parts.map(j => (w[3][j] || [])[4] || '').join('');
  });
  return out;
}

/* Выбранный блок: слово карточки (ORIG.sel) или блок без слова (SENT.pick) */
function sentActive(b){
  if (ORIG.sel && ORIG.sel.b === b){
    const s = ORIG.sel, part = s.part == null ? 0 : s.part;
    return { k:s.k, has:lf => { const [i, pj] = leafWord(lf, langOf(b)); return i === s.i && (pj == null || pj === part || s.part == null); }, word:true };
  }
  if (SENT.pick && SENT.pick.b === b) return { k:SENT.pick.k, has:lf => lf === SENT.pick.leaf, word:false };
  return null;
}
function pickBlock(b, k, bl){
  const act = sentActive(b);
  const same = act && act.k === k && bl[1].some(act.has);
  ORIG.sel = null;
  SENT.pick = same ? null : { b, k, leaf:bl[1][0] };
  repaintSides();
}
function pickSentWord(b, k, x, partial){
  const same = ORIG.sel && ORIG.sel.b === b && ORIG.sel.k === k && ORIG.sel.i === x.i && (ORIG.sel.part === (partial ? x.parts[0] : null));
  ORIG.sel = same ? null : { b, k, i:x.i, part:partial ? x.parts[0] : null };
  ORIG.filt = { by:ORIG.filt.by, pick:null }; ORIG.more = 40; ORIG.open = ''; ORIG.minList = 0;
  SENT.pick = null;
  repaintSides();
}
function setOnly(r){ SENT.only = SENT.only === r ? '' : r; repaintSides(); }

/* ----- тело режима ----- */
function sentBody(place){
  if (!place) return h('p', { class:'cmp-msg cmp-empty', text:'Нажмите на стих в тексте или протяните по нескольким.' });
  const op = origPlace(place), tree = origNow('s' + place.b);
  if (op.state === 'error' || origFailed('s' + place.b)) return h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
  const lang = langOf(place.b), lex = origNow('lex-' + lang), morph = origNow('morph-' + lang);
  if (op.state === 'wait' || !tree || !lex || !morph) return h('p', { class:'cmp-msg', text:origFailed('lex-' + lang) ? 'Не удалось загрузить.' : 'Загружаю…' });
  const keys = op.keys.slice(0, ORIG_MAX_VERSES), act = sentActive(place.b);
  const src = lang === 'g' ? 'греческом тексте (Nestle 1904)' : 'еврейском тексте (Ленинградский кодекс)';
  const used = new Set();
  keys.forEach(k => (tree.v[k] || []).forEach(r => r[2].forEach(bl => used.add(bl[0]))));
  const only = used.has(SENT.only) ? SENT.only : '';
  return h('div', { class:'orig sent', 'data-lang':lang },
    op.missing.length ? h('p', { class:'cmp-warn', text:'В ' + src + ' ' + (op.missing.length > 1 ? 'нет стихов ' : 'нет стиха ') + op.missing.join(', ') + '.' }) : null,
    keys.map(k => sentVerse(place.b, op.book, tree, k, lang, keys.length > 1, act && act.k === k ? act : null, only)),
    op.keys.length > keys.length ? h('p', { class:'cmp-msg', text:'Показаны первые ' + ORIG_MAX_VERSES + ' стихов. Выделите отрывок короче.' }) : null,
    act && act.word && keys.includes(ORIG.sel.k) ? wordCard(op.book, ORIG.sel, lang, lex, morph) : null,   // карточка — под разбором, как в «Языке оригинала»
    used.size ? h('div', { class:'sn-legend', role:'group', 'aria-label':'Показать только' }, Object.keys(SENT_ROLE).filter(r => used.has(r)).map(r =>
      h('button', { type:'button', class:'sn-lg' + (only === r ? ' on' : ''), 'aria-pressed':String(only === r), style:'--c:' + SENT_ROLE[r].color,
        'data-anchor':'lg-' + r, onclick:e => stay(e, () => setOnly(r)) }, SENT_ROLE[r].label))) : null);
}
function sentVerse(b, book, tree, k, lang, many, act, only){
  const words = book.v[k] || [], rows = tree.v[k] || [];
  const syn = (book.s && book.s[k]) || [k];
  const label = syn.length && syn[0] !== k ? k + ' · в Синодальном ' + (syn.join(', ') || '—') : k;
  return h('section', { class:'sn-v' },
    many || label !== k ? h('div', { class:'il-ref', text:label }) : null,
    rows.length ? rows.map(([depth, parent, blocks], ri) => {
      const on = act ? blocks.findIndex(bl => bl[1].some(act.has)) : -1;
      const row = h('div', { class:'sn-row', style:'--d:' + Math.min(depth, 4) },
        parent ? h('div', { class:'sn-par', text:'↳ внутри «' + sentRole(parent).label + '»' }) : null,
        h('div', { class:'sn-bl', dir:lang === 'h' ? 'rtl' : 'ltr' }, blocks.map((bl, bi) => sentBlock(b, k, bl, words, lang, bi === on, only, ri + '-' + bi))));
      if (on < 0) return row;
      const R = sentRole(blocks[on][0]);
      return [row, h('div', { class:'sn-ex', style:'--c:' + R.color },
        h('p', { class:'sn-ex-t' }, h('b', { text:R.label }), ' — ' + R.text),
        act.word ? null : h('p', { class:'sn-ex-h', text:'Нажмите на слово в блоке — откроется его карточка.' }))];
    }) : h('p', { class:'cmp-msg', text:'Для этого стиха разбора нет.' }));
}
function sentBlock(b, k, bl, words, lang, on, only, id){
  const [role, leaves, ru] = bl, R = sentRole(role);
  const ws = blockWords(leaves, words, lang);
  const sel = ORIG.sel && ORIG.sel.b === b && ORIG.sel.k === k ? ORIG.sel : null;
  return h('div', { class:'sn-b' + (on ? ' on' : '') + (only && only !== role ? ' dim' : '') + (role === 'cj' || role === 'x' ? ' sn-lk' : ''),
    style:'--c:' + R.color, 'data-role':role, 'data-anchor':'sb-' + k + '-' + id,
    onclick:e => { if (!e.target.closest('.sn-w')) stay(e, () => pickBlock(b, k, bl)); } },
    h('button', { type:'button', class:'sn-l', 'aria-pressed':String(on), title:R.text }, R.label),
    h('span', { class:'sn-o' }, ws.map(x => {
      const partial = lang === 'h' && x.parts.length < ((words[x.i] || [])[3] || []).length;
      const won = sel && sel.i === x.i && (!partial || sel.part === x.parts[0]);
      return h('button', { type:'button', class:'sn-w' + (won ? ' on' : ''), 'aria-pressed':String(!!won), lang:lang === 'g' ? 'grc' : 'he',
        'data-anchor':'sw-' + k + '-' + x.i + '-' + x.parts[0], onclick:e => stay(e, () => pickSentWord(b, k, x, partial)) }, x.text);
    })),
    h('span', { class:'sn-r', dir:'ltr', text:ru || '—' }));
}
