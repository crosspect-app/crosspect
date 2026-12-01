'use strict';

/* ========= Библия: «Анализ → Язык оригинала» (этапы 20.7.5, 20.7.6) =========
   Подстрочник выделенных стихов (оригинал, чтение, слово Синодального; форма — только в карточке), карточка слова
   (лемма, Стронг, значение, разбор формы, роль, кого обозначает) и все места слова: «Места по переводу | форме | книгам». Данные — data/orig/ (tools/orig_data.py):
   b<книга>.json — оригинал по стихам (нумерация MACULA) и сдвиги к Синодальному, r<книга>.json — Синодальный по словам,
   lex-g/h.json — словарь, morph-g/h.json — формы, c-<g|h>-<0..63>.json — места слова и их формы. Устройство — docs/arch/bible.md */
const ORIG = { cache:{}, sel:null, filt:{ by:'tr', pick:null }, more:40, open:'', anchor:null };
const PL_BY = [['tr', 'переводу'], ['form', 'форме'], ['book', 'книгам']];
const ORIG_MAX_VERSES = 20;
const ORIG_PLACES_MAX = 7000;   // как PLACES_MAX в tools/orig_data.py
const SYN = 'ru';   // Синодальный: к нему привязаны слова подстрочника

const origFile = name => fetch(BV_DATA + 'orig/' + name + '.json?v=' + BV_BUILD).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
const origNow = name => ready(ORIG.cache, name, () => origFile(name));
const origFailed = name => !!FAILED[name];
const langOf = b => b >= 40 ? 'g' : 'h';

/* Экран не «едет» (Виталий, 1 декабря): элемент, на который нажали (data-anchor), после перерисовок стоит там же,
   где был, — окно докручивается на разницу. Перерисовок бывает несколько (переход основного окна, догрузка книги),
   поэтому выравниваем при каждой в течение короткого времени после нажатия */
function stay(e, fn, ms){
  const el = e && e.currentTarget && e.currentTarget.closest && e.currentTarget.closest('[data-anchor]');
  if (el) ORIG.anchor = { id:el.dataset.anchor, top:el.getBoundingClientRect().top, until:Date.now() + (ms || 1500) };
  const list = document.querySelector('.orig .pl-list');      // фильтр укоротил список — низ окна не подтягивается
  if (list) ORIG.minList = Math.max(ORIG.minList || 0, list.offsetHeight);
  fn();
  applyAnchor();
}
function applyAnchor(){
  const a = ORIG.anchor;
  if (!a) return;
  if (Date.now() > a.until){ ORIG.anchor = null; return; }
  const el = document.querySelector('[data-anchor="' + a.id + '"]');
  const sc = el && el.closest('.wb, .vpage');
  if (sc) sc.scrollTop += el.getBoundingClientRect().top - a.top;
}

/* Синодальный стих → стихи оригинала (по сдвигам «s» книги) */
function synInverse(book){
  if (book._inv) return book._inv;
  const inv = {};
  Object.keys(book.v).forEach(k => ((book.s && book.s[k]) || [k]).forEach(sk => { (inv[sk] = inv[sk] || []).push(k); }));
  return (book._inv = inv);
}
/* Место в любом переводе → стихи Синодального «глава:стих» ({ state:'ok', syn } | 'wait' | 'error'); толкования (bible-comm.js) нумеруют по нему же */
function synOf(place){
  if (place.t === SYN || !TR.byId[SYN]) return { state:'ok', syn:place.v.map(v => place.c + ':' + v) };
  const from = idxNow(place.t), to = idxNow(SYN);
  if (FAILED[place.t] || FAILED[SYN]) return { state:'error' };
  if (!from || !to) return { state:'wait' };
  return { state:'ok', syn:mapVerses(from, to, place.b, place.c, place.v).refs.map(r => r[0] + ':' + r[1]) };
}
/* Место в основном переводе → { state, keys:[стихи оригинала], missing:[стихи Синодального без оригинала] } */
function origPlace(place){
  const book = origNow('b' + place.b);
  if (origFailed('b' + place.b)) return { state:'error' };
  const so = synOf(place);
  if (so.state !== 'ok') return { state:so.state };
  const syn = so.syn;
  if (!book) return { state:'wait' };
  const inv = synInverse(book), keys = [], missing = [];
  syn.forEach(sk => { const o = inv[sk]; if (!o) missing.push(sk); else o.forEach(k => { if (!keys.includes(k)) keys.push(k); }); });
  const order = Object.keys(book.v);
  keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { state:'ok', book, keys, missing, lang:book.l };
}

/* ----- форма слова: подписи и пояснения простыми словами ----- */
const G_POS = { noun:'сущ.', verb:'глагол', det:'артикль', conj:'союз', pron:'местоим.', prep:'предлог', adj:'прил.', adv:'наречие', ptcl:'частица', num:'числ.', intj:'междом.' };
const G_POS_FULL = { noun:'существительное', verb:'глагол', det:'артикль', conj:'союз', pron:'местоимение', prep:'предлог', adj:'прилагательное', adv:'наречие', ptcl:'частица', num:'числительное', intj:'междометие' };
const TENSE = { present:['наст.', 'настоящее время'], imperfect:['имперф.', 'имперфект'], future:['буд.', 'будущее время'], aorist:['аор.', 'аорист'],
  perfect:['перф.', 'перфект'], pluperfect:['плюсквам.', 'плюсквамперфект'] };
const VOICE = { active:['действ.', 'действительный залог'], middle:['средн.', 'средний залог'], passive:['страд.', 'страдательный залог'], middlepassive:['средн./страд.', 'средний или страдательный залог'] };
const MOOD = { indicative:['изъяв.', 'изъявительное наклонение'], subjunctive:['сослаг.', 'сослагательное наклонение'], imperative:['повел.', 'повелительное наклонение'],
  optative:['желат.', 'желательное наклонение'], infinitive:['инфинитив', 'инфинитив'], participle:['причастие', 'причастие'] };
const CASE = { nominative:['им.', 'именительный'], genitive:['род.', 'родительный'], dative:['дат.', 'дательный'], accusative:['вин.', 'винительный'], vocative:['зват.', 'звательный'] };
const PERSON = { first:'1', second:'2', third:'3' };
const NUMBER = { singular:['ед.', 'единственное число'], plural:['мн.', 'множественное число'], dual:['дв.', 'двойственное число'] };
const GENDER = { masculine:['м. р.', 'мужской род'], feminine:['ж. р.', 'женский род'], neuter:['ср. р.', 'средний род'], common:['общ. р.', 'общий род'], both:['м./ж. р.', 'мужской или женский род'] };
const DEGREE = { comparative:['сравн.', 'сравнительная степень'], superlative:['превосх.', 'превосходная степень'] };
const H_POS = { noun:'сущ.', verb:'глагол', adjective:'прил.', pronoun:'местоим.', suffix:'суффикс', particle:'частица', preposition:'предлог', conjunction:'союз', adverb:'наречие' };
const H_POS_FULL = { noun:'существительное', verb:'глагол', adjective:'прилагательное', pronoun:'местоимение', suffix:'местоименный суффикс', particle:'частица',
  preposition:'предлог', conjunction:'союз', adverb:'наречие' };
const STEM = { qal:'кал', niphal:'нифал', piel:'пиэль', pual:'пуал', hiphil:'хифил', hophal:'хофал', hithpael:'хитпаэль', 'qal passive':'кал страд.', polel:'полель',
  poel:'поэль', pilpel:'пилпель', hithpolel:'хитполель', polal:'полаль', poal:'поаль', palel:'палель', pulal:'пулаль', hithpalpel:'хитпалпель', hishtaphel:'хиштафель',
  nithpael:'нитпаэль', peal:'пеаль (арам.)', peil:'пеиль (арам.)', pael:'паэль (арам.)', haphel:'хафель (арам.)', aphel:'афель (арам.)', hithpeel:'хитпеэль (арам.)',
  hithpaal:'хитпааль (арам.)', ithpeel:'итпеэль (арам.)', ithpaal:'итпааль (арам.)', shaphel:'шафель', saphel:'сафель', pealal:'пеалаль', polpal:'полпаль', pilel:'пилель', ithpoel:'итпоэль' };
const H_TYPE = { qatal:'перфект (катал)', yiqtol:'имперфект (йиктол)', wayyiqtol:'вайиктол', weqatal:'векатал', imperative:'повелит.', jussive:'юссив', cohortative:'когортатив',
  'infinitive construct':'инфинитив сопряж.', 'infinitive absolute':'инфинитив абсол.', 'participle active':'причастие действ.', 'participle passive':'причастие страд.' };
const STATE = { construct:'сопряж. сост.', determined:'определ. сост.' };

/* Пояснения: что форма обычно значит. Типичное значение, не богословский вывод */
const EXPLAIN = {
  perfect:'Перфект: действие завершено, а его результат сохраняется. Ин 19:30 τετέλεσται — «совершилось», и так остаётся.',
  aorist:'Аорист: действие названо целиком, как факт, без указания на длительность. Сам по себе не значит «однажды и навсегда» — это решает контекст.',
  present:'Настоящее время: действие показано в развитии — происходит, длится или повторяется.',
  imperfect:'Имперфект: длительное или повторявшееся действие в прошлом — «шёл», «говорил не раз».',
  future:'Будущее время: действие в будущем; иногда так выражено обещание или повеление.',
  pluperfect:'Плюсквамперфект: действие завершилось раньше другого события в прошлом, и его результат тогда сохранялся.',
  active:'Действительный залог: подлежащее само совершает действие.',
  middle:'Средний залог: подлежащее вовлечено в действие — делает что-то для себя или над собой.',
  passive:'Страдательный залог: действие совершается над подлежащим; кто его совершает, часто не назван.',
  middlepassive:'Средний или страдательный залог: по форме их не различить, решает контекст.',
  subjunctive:'Сослагательное наклонение: действие возможное, желаемое или ожидаемое; часто после «чтобы», «если», «когда».',
  imperative:'Повелительное наклонение: призыв, просьба или приказ.',
  optative:'Желательное наклонение: пожелание — «да будет», «да не будет».',
  infinitive:'Инфинитив: действие без лица и числа — «любить», «идти».',
  participle:'Причастие: глагол в роли прилагательного или обстоятельства — «верующий», «придя».',
  construct:'Сопряжённое состояние: слово связано со следующим — «X чего-то» («сын царя»).',
  qal:'Кал: основная порода — простое действие («писал», «пришёл»).',
  niphal:'Нифал: обычно страдательное или возвратное значение кала («был написан», «нашёлся»).',
  piel:'Пиэль: усиленное или направленное на результат действие («разбить вдребезги», «учить»).',
  pual:'Пуал: страдательная пара пиэля.',
  hiphil:'Хифил: причинное действие — заставить сделать («вывести» — заставить выйти).',
  hophal:'Хофал: страдательная пара хифиля.',
  hithpael:'Хитпаэль: возвратное или взаимное действие («освятиться», «ходить взад и вперёд»).',
  qatal:'Катал (перфект): обычно законченное действие, часто в прошлом.',
  yiqtol:'Йиктол (имперфект): обычно незаконченное — будущее, повторяющееся или желаемое действие.',
  wayyiqtol:'Вайиктол: основная форма рассказа о прошлом — «и сказал», «и сотворил».',
  weqatal:'Векатал: продолжает речь о будущем или о повторяющемся — «и скажешь».',
  jussive:'Юссив: пожелание или повеление в 3-м лице — «да будет».',
  cohortative:'Когортатив: побуждение себя или нас — «пойду же», «пойдём».',
  'infinitive absolute':'Инфинитив абсолютный: часто усиливает глагол рядом — «смертью умрёшь».'
};
const ROLE = { s:'подлежащее', o:'дополнение', o2:'второе дополнение', io:'косвенное дополнение', v:'сказуемое', vc:'связка', p:'именная часть сказуемого',
  adv:'обстоятельство', aux:'служебное слово' };

const join = a => a.filter(Boolean).join(' ');
function formShort(m, lang){
  if (!m) return '';
  if (lang === 'g'){
    const [, cls, tense, voice, mood, person, num, gender, kase, degree] = m;
    if (cls === 'verb'){
      if (mood === 'participle') return join(['прич.', (TENSE[tense] || [])[0], (VOICE[voice] || [])[0], (CASE[kase] || [])[0], (NUMBER[num] || [])[0]]);
      if (mood === 'infinitive') return join(['инф.', (TENSE[tense] || [])[0], (VOICE[voice] || [])[0]]);
      return join([(TENSE[tense] || [])[0], (VOICE[voice] || [])[0], (MOOD[mood] || [])[0], PERSON[person] ? PERSON[person] + ' ' + (NUMBER[num] || [''])[0] : '']);
    }
    return join([G_POS[cls], (CASE[kase] || [])[0], (NUMBER[num] || [])[0], (GENDER[gender] || [])[0], (DEGREE[degree] || [])[0]]);
  }
  const [, pos, stem, type, person, gender, num, state] = m;
  if (pos === 'verb') return join([STEM[stem] || '', H_TYPE[type] || '', PERSON[person] ? PERSON[person] + ' л.' : '', (GENDER[gender] || [])[0], (NUMBER[num] || [])[0]]);
  if (pos === 'suffix') return join(['суфф.', PERSON[person] ? PERSON[person] + ' л.' : '', (GENDER[gender] || [])[0], (NUMBER[num] || [])[0]]);
  return join([H_POS[pos], (GENDER[gender] || [])[0], (NUMBER[num] || [])[0], STATE[state] || '']);
}
function formFull(m, lang){
  if (!m) return { text:'', notes:[] };
  const notes = [];
  const note = k => { if (EXPLAIN[k] && !notes.includes(EXPLAIN[k])) notes.push(EXPLAIN[k]); };
  if (lang === 'g'){
    const [, cls, tense, voice, mood, person, num, gender, kase, degree] = m;
    const parts = [G_POS_FULL[cls] || cls];
    if (cls === 'verb'){
      parts.push((TENSE[tense] || [])[1], (VOICE[voice] || [])[1], (MOOD[mood] || [])[1]);
      [tense, voice, mood].forEach(note);
    }
    if (PERSON[person]) parts.push(PERSON[person] + '-е лицо');
    parts.push((NUMBER[num] || [])[1], (GENDER[gender] || [])[1], CASE[kase] ? CASE[kase][1] + ' падеж' : '', (DEGREE[degree] || [])[1]);
    return { text:parts.filter(Boolean).join(', '), notes };
  }
  const [, pos, stem, type, person, gender, num, state] = m;
  const parts = [H_POS_FULL[pos] || pos];
  if (pos === 'verb'){ parts.push(STEM[stem] ? 'порода ' + STEM[stem] : '', H_TYPE[type] || ''); note(stem); note(type); }
  if (PERSON[person]) parts.push(PERSON[person] + '-е лицо');
  parts.push((GENDER[gender] || [])[1], (NUMBER[num] || [])[1], state === 'construct' ? 'сопряжённое состояние' : '');
  if (state === 'construct') note('construct');
  return { text:parts.filter(Boolean).join(', '), notes };
}

/* Главная часть еврейского слова: существительное или глагол, а не приставка */
const MAIN_POS = new Set(['verb', 'noun', 'adjective', 'pronoun', 'adverb']);
function mainPart(w, lang){
  if (lang === 'g' || w[3].length < 2) return 0;
  const m = origNow('morph-' + lang) || [];
  const i = w[3].findIndex(p => m[p[1]] && MAIN_POS.has(m[p[1]][1]));
  return i >= 0 ? i : w[3].length - 1;
}

/* ----- тело режима ----- */
function origBody(place){
  if (!place) return h('p', { class:'cmp-msg cmp-empty', text:'Нажмите на стих в тексте или протяните по нескольким.' });
  const op = origPlace(place);
  if (op.state === 'error') return h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
  const lang = langOf(place.b), lex = origNow('lex-' + lang), morph = origNow('morph-' + lang);
  if (op.state === 'wait' || !lex || !morph) return h('p', { class:'cmp-msg', text:origFailed('lex-' + lang) ? 'Не удалось загрузить.' : 'Загружаю…' });
  const keys = op.keys.slice(0, ORIG_MAX_VERSES);
  const sel = ORIG.sel && ORIG.sel.b === place.b && op.keys.includes(ORIG.sel.k) ? ORIG.sel : null;
  const src = lang === 'g' ? 'греческом тексте (Nestle 1904)' : 'еврейском тексте (Ленинградский кодекс)';
  return h('div', { class:'orig', 'data-lang':lang },
    op.missing.length ? h('p', { class:'cmp-warn', text:'В ' + src + ' ' + (op.missing.length > 1 ? 'нет стихов ' : 'нет стиха ') + op.missing.join(', ') + '.' }) : null,
    keys.map(k => interlinear(place.b, op.book, k, lang, morph, sel)),
    op.keys.length > keys.length ? h('p', { class:'cmp-msg', text:'Показаны первые ' + ORIG_MAX_VERSES + ' стихов. Выделите отрывок короче.' }) : null,
    sel ? wordCard(op.book, sel, lang, lex, morph) : keys.length ? h('p', { class:'cmp-msg o-hint', text:'Нажмите на слово — ниже откроются его значение, форма и все места.' }) : null,
    h('p', { class:'o-src', text:'Оригинал и разбор: MACULA (Clear Bible, Biblica), CC BY 4.0. Слова Синодального — по разметке Стронга В. Столярского. Значения — STEPBible, CC BY 4.0, перевод на русский.' }));
}
function interlinear(b, book, k, lang, morph, sel){
  const words = book.v[k] || [];
  const syn = (book.s && book.s[k]) || [k];
  const label = syn.length && syn[0] !== k ? k + ' · в Синодальном ' + (syn.join(', ') || '—') : k;
  return h('section', { class:'il' },
    h('div', { class:'il-ref', text:label }),
    h('div', { class:'il-row', dir:lang === 'h' ? 'rtl' : 'ltr' }, words.map((w, i) => {
      const on = sel && sel.k === k && sel.i === i;
      return h('button', { type:'button', class:'il-w' + (on ? ' on' : '') + (w[2] ? '' : ' nr'), 'aria-pressed':String(!!on),
        'data-anchor':'w-' + k + '-' + i, onclick:e => stay(e, () => pickWord(b, k, i)) },
        h('span', { class:'o', lang:lang === 'g' ? 'grc' : 'he', text:w[0] }),
        h('span', { class:'x', dir:'ltr', text:w[1] }),
        h('span', { class:'r', dir:'ltr', text:w[2] || '—' }));
    })));
}
function pickWord(b, k, i){
  const same = ORIG.sel && ORIG.sel.b === b && ORIG.sel.k === k && ORIG.sel.i === i;
  ORIG.sel = same ? null : { b, k, i, part:null };
  ORIG.filt = { by:ORIG.filt.by, pick:null }; ORIG.more = 40; ORIG.open = ''; ORIG.minList = 0;
  repaintSides();
}
function pickPart(j){ ORIG.sel.part = j; ORIG.filt = { by:ORIG.filt.by, pick:null }; ORIG.more = 40; ORIG.open = ''; ORIG.minList = 0; repaintSides(); }
/* Нажали на место: основное окно переходит туда, а разбор того же слова, фильтры и список остаются — выбранным становится
   это же слово в новом стихе; строка места остаётся там, где была на экране */
function openPlace(e, p, target){
  const [b, c, v, wi] = p;
  stay(e, () => {
    const cur = ORIG.sel && origNow('b' + ORIG.sel.b), w = cur && cur.v[ORIG.sel.k] && cur.v[ORIG.sel.k][ORIG.sel.i];
    const lex = w && ORIG.sel.part != null ? w[3][ORIG.sel.part][0] : null;
    ORIG.sel = { b, k:c + ':' + v, i:wi, part:null, lex };
    ORIG.open = b + ':' + c + ':' + v + ':' + wi;
    goPlace(target);
  }, 4000);
}

/* ----- карточка слова ----- */
function wordCard(book, sel, lang, lex, morph){
  const w = book.v[sel.k][sel.i];
  if (sel.part == null && sel.lex != null){ const j = w[3].findIndex(q => q[0] === sel.lex); if (j >= 0) sel.part = j; }
  const pj = sel.part == null ? mainPart(w, lang) : sel.part, p = w[3][pj];
  const L = lex[p[0]] || [], m = morph[p[1]], f = formFull(m, lang);
  const [lemma, tr, strong, ru, n] = L;
  const row = (name, ...body) => h('div', { class:'wc-row' }, h('span', { class:'wc-k', text:name }), h('div', { class:'wc-v' }, body));
  const isVerb = lang === 'g' ? m && m[1] === 'verb' : m && m[1] === 'verb';
  const refs = (p[3] || '').split(' ').filter(Boolean).map(r => refWord(book, r)).filter(Boolean);
  return h('article', { class:'wc', 'aria-label':'Слово ' + lemma },
    lang === 'h' && w[3].length > 1 ? h('div', { class:'wc-parts', dir:'rtl' }, w[3].map((q, j) =>
      h('button', { type:'button', class:'chip' + (j === pj ? ' on' : ''), 'aria-pressed':String(j === pj), 'data-anchor':'part-' + j, onclick:e => stay(e, () => pickPart(j)) },
        h('span', { lang:'he', text:q[4] || '' }), ' ', h('small', { dir:'ltr', text:(lex[q[0]] || [])[3] || '' })))) : null,
    h('header', { class:'wc-h' },
      h('span', { class:'wc-lemma', lang:lang === 'g' ? 'grc' : 'he', text:lemma }),
      h('span', { class:'wc-tr', text:tr }),
      strong ? h('span', { class:'wc-strong', title:'Номер Стронга', text:strong }) : null),
    ru ? row('Значение', h('span', { text:ru })) : null,
    row('Здесь', h('span', { class:'o', lang:lang === 'g' ? 'grc' : 'he', text:w[0] }), ' — ',
      w[2] ? h('span', { text:'в Синодальном «' + w[2] + '»' }) : h('span', { class:'muted', text:'в Синодальном слово не размечено' })),
    f.text ? row('Форма', h('span', { text:f.text }), f.notes.map(t => h('p', { class:'wc-note', text:t }))) : null,
    lang === 'g' && ROLE[p[2]] ? row('Роль', h('span', { text:ROLE[p[2]] })) : null,
    refs.length ? row(isVerb ? 'Кто действует' : 'Кого обозначает', refs.map((r, j) => [j ? ', ' : null,
      h('span', { class:'o', lang:lang === 'g' ? 'grc' : 'he', text:r.w[0] }), r.w[2] ? ' (' + r.w[2] + ')' : '', r.k !== sel.k ? h('small', { text:' · ' + r.k }) : null])) : null,
    places(L, p[0], p[1], lang, morph));
}
function refWord(book, r){
  const m = /^(\d+:\d+):(\d+)$/.exec(r);
  const w = m && book.v[m[1]] && book.v[m[1]][+m[2]];
  return w ? { k:m[1], w } : null;
}

/* ----- все места слова: «Места по переводу | форме | книгам» (20.7.6). В каждом режиме строки одинаковые —
   название, число, полоса; нажатие оставляет только эти места, смена режима снимает выбор ----- */
/* Форма простыми словами для строки «По форме»: «имперфект, 3-е лицо ед.» */
function formMid(m, lang){
  if (!m) return '';
  if (lang !== 'g') return formShort(m, lang);
  const [, cls, tense, voice, mood, person, num, gender, kase] = m;
  if (cls !== 'verb') return [CASE[kase] ? CASE[kase][1] + ' падеж' : G_POS_FULL[cls], (NUMBER[num] || [])[0], (GENDER[gender] || [])[0]].filter(Boolean).join(', ');
  const t = ((TENSE[tense] || [])[1] || '').replace(' время', '');
  const md = mood === 'indicative' ? '' : ((MOOD[mood] || [])[1] || '').replace(' наклонение', '');
  return [mood === 'participle' || mood === 'infinitive' ? md : '', t, voice && voice !== 'active' ? (VOICE[voice] || [])[0] : '',
    mood !== 'participle' && mood !== 'infinitive' ? md : '',
    PERSON[person] ? PERSON[person] + '-е лицо ' + ((NUMBER[num] || [])[0] || '') : mood === 'participle' ? join([(CASE[kase] || [])[0], (NUMBER[num] || [])[0]]) : ''].filter(Boolean).join(', ');
}
const mostOf = (list, f) => { const c = new Map(); list.forEach(p => { const k = f(p); if (k != null) c.set(k, (c.get(k) || 0) + 1); }); let best = null, n = 0; c.forEach((v, k) => { if (v > n){ n = v; best = k; } }); return best; };
function setBy(by){ ORIG.filt = { by, pick:null }; ORIG.more = 40; repaintSides(); }
function setPick(key){ ORIG.filt.pick = ORIG.filt.pick === key ? null : key; ORIG.more = 40; repaintSides(); }
/* Строки режима: [{ key, name:[…], sub, n }] */
function plRows(by, all, L, mi, lang, morph, forms){
  const tops = L[6] || [];
  if (by === 'tr'){
    const cnt = new Map(); (all || []).forEach(p => cnt.set(p[5], (cnt.get(p[5]) || 0) + 1));
    const rows = tops.map(([w, c], j) => ({ key:j, label:w, name:[h('span', { class:'pr-w', text:w })], n:all ? cnt.get(j) || 0 : c }));
    if (all && cnt.get(-1)) rows.push({ key:-1, label:'другими словами', name:[h('span', { class:'pr-w muted', text:'другими словами' })], n:cnt.get(-1) });
    const none = all ? cnt.get(-2) || 0 : (L[4] || 0) - (L[7] || 0);
    if (none > 0) rows.push({ key:-2, label:'без отдельного слова', name:[h('span', { class:'pr-w muted', text:'без отдельного слова' })], sub:'в переводе слово не повторено или не размечено', n:none });
    return rows;
  }
  const by_mi = new Map();
  all.forEach(p => { if (!by_mi.has(p[4])) by_mi.set(p[4], []); by_mi.get(p[4]).push(p); });
  return Array.from(by_mi, ([m, ps]) => {
    const fi = mostOf(ps, p => p[8]), f = forms && forms[fi], usual = mostOf(ps, p => p[5] >= 0 ? p[5] : null);
    const sub = [formMid(morph[m], lang), usual != null && tops[usual] ? 'обычно «' + tops[usual][0] + '»' : '', m === mi ? 'в этом стихе' : ''].filter(Boolean).join(' · ');
    return { key:m, here:m === mi, n:ps.length, sub, label:f ? f[0] : formShort(morph[m], lang),
      name:f ? [h('span', { class:'o pr-o', lang:lang === 'g' ? 'grc' : 'he', text:f[0] }), h('span', { class:'pr-x', text:f[1] })] : [h('span', { class:'pr-w', text:formShort(morph[m], lang) })] };
  }).sort((a, b) => b.n - a.n);
}
function plRowList(rows){
  const mx = Math.max(1, ...rows.map(r => r.n));
  return h('div', { class:'pr-list' }, rows.map(r => {
    const on = ORIG.filt.pick === r.key;
    return h('button', { type:'button', class:'pr' + (on ? ' on' : '') + (r.here ? ' here' : ''), 'aria-pressed':String(on), disabled:!r.n, 'aria-label':r.label + ' ' + r.n,
      'data-anchor':'pr-' + r.key, onclick:e => stay(e, () => setPick(r.key)) },
      h('span', { class:'pr-name' }, r.name), h('span', { class:'pr-n', text:String(r.n) }),
      r.sub ? h('span', { class:'pr-sub', text:r.sub }) : null,
      h('span', { class:'pr-bar', 'aria-hidden':'true' }, h('i', { style:'width:' + Math.max(1, Math.round(r.n / mx * 100)) + '%' })));
  }));
}
function plBars(all, lang){
  const cnt = new Map(); all.forEach(p => cnt.set(p[0], (cnt.get(p[0]) || 0) + 1));
  const books = lang === 'g' ? BOOK_ORDER_NT : BOOK_ORDER_OT, mx = Math.max(1, ...cnt.values());
  return h('div', { class:'pb', role:'group', 'aria-label':'Места по книгам' }, books.map(b => {
    const n = cnt.get(b) || 0, on = ORIG.filt.pick === b;
    return h('button', { type:'button', class:'pb-b' + (on ? ' on' : '') + (n ? '' : ' off'), disabled:!n, 'aria-pressed':String(on),
      title:bookName(BV.t, b) + ': ' + n, 'aria-label':bookName(BV.t, b) + ': ' + n, 'data-anchor':'bar-' + b, onclick:e => stay(e, () => setPick(b)) },
      h('span', { class:'pb-n', text:n ? String(n) : '' }), h('span', { class:'pb-col' }, h('i', { style:'height:' + (n ? Math.max(4, Math.round(n / mx * 100)) : 2) + '%' })),
      h('span', { class:'pb-l', text:shortBook(b) }));
  }));
}
function places(L, li, mi, lang, morph){
  const total = L[4] || 0;
  const key = 'c-' + lang + '-' + (li % 64);
  const shard = total > ORIG_PLACES_MAX ? null : origNow(key);
  const src = lang === 'g' ? 'в греческом Новом Завете' : 'в еврейском Ветхом Завете';
  const head = h('h4', { class:'pl-h', text:'Встречается ' + total + ' ' + times(total) + ' ' + src });
  const all = shard && shard[li];
  const by = all ? ORIG.filt.by : 'tr';
  const tabs = h('div', { class:'pl-by' }, h('span', { class:'pl-by-l', text:'Места по:' }),
    h('div', { class:'seg', role:'group', 'aria-label':'Места по' }, PL_BY.map(([k, name]) =>
      h('button', { type:'button', class:'seg-b' + (by === k ? ' on' : ''), 'aria-pressed':String(by === k), disabled:!all && k !== 'tr',
        'data-anchor':'by-' + k, onclick:e => stay(e, () => setBy(k)) }, name))));
  const view = by === 'book' ? plBars(all, lang) : plRowList(plRows(by, all, L, mi, lang, morph, shard && shard['f' + li]));
  const note = msg => [head, tabs, view, h('p', { class:'cmp-msg', text:msg })];
  if (total > ORIG_PLACES_MAX || (shard && !all)) return note('Слово служебное и встречается очень часто, поэтому список мест не показываем.');
  if (origFailed(key)) return note('Не удалось загрузить места.');
  if (!shard) return note('Загружаю места…');
  const pick = ORIG.filt.pick;
  const list = pick == null ? all : all.filter(p => by === 'tr' ? p[5] === pick : by === 'form' ? p[4] === pick : p[0] === pick);
  const shown = list.slice(0, ORIG.more);
  return [head, tabs, view,
    h('div', { class:'pl-count', text:list.length === all.length ? 'Все места: ' + all.length : 'Мест: ' + list.length + ' из ' + all.length }),
    h('ol', { class:'pl-list', style:ORIG.minList ? 'min-height:' + ORIG.minList + 'px' : '' }, shown.map(p => placeRow(p, lang, morph))),
    list.length > shown.length ? h('button', { type:'button', class:'btn pl-more', 'data-anchor':'more', onclick:e => stay(e, () => { ORIG.more += 60; repaintSides(); }) }, 'Показать ещё') : null];
}
function times(n){ const a = n % 100, b = n % 10; return a > 10 && a < 20 ? 'раз' : b > 1 && b < 5 ? 'раза' : 'раз'; }
const bookPos = b => { const all = BOOK_ORDER_OT.concat(BOOK_ORDER_NT), i = all.indexOf(b); return i < 0 ? b : i; };
const shortBook = b => ABBR[b - 1].replace(/\.$/, '');
/* Одно место: ссылка в нумерации основного перевода, стих Синодального с выделенным словом */
function placeRow(p, lang, morph){
  const [b, c, v, , mi, , sk, segs] = p;
  const [sc, sv] = (sk || c + ':' + v).split(':').map(Number);
  let ref = placeRef(SYN, b, sc, [sv]), target = { t:SYN, b, c:sc, v:[sv] };
  if (BV.t !== SYN){
    const from = idxNow(SYN), to = idxNow(BV.t);
    if (from && to && to[b]){
      const r = mapVerses(from, to, b, sc, [sv]).refs;
      if (r.length) ref = placeRef(BV.t, b, r[0][0], r.filter(x => x[0] === r[0][0]).map(x => x[1]));
    }
  }
  const rv = origNow('r' + b), words = rv && rv[sk];
  const hl = new Set(segs || []);
  const id = b + ':' + c + ':' + v + ':' + p[3];
  return h('li', { class:'pl' + (ORIG.open === id ? ' on' : ''), 'data-anchor':'pl-' + id },
    h('button', { type:'button', class:'pl-go', title:'Открыть в тексте', onclick:e => openPlace(e, p, target) },
      h('span', { class:'pl-ref', text:ref }), h('span', { class:'pl-m', text:formShort(morph[mi], lang) })),
    h('p', { class:'pl-text' }, words ? words.map((t, j) => hl.has(j) ? h('mark', { text:t }) : t)
      : origFailed('r' + b) ? 'Не удалось загрузить текст.' : !sk ? 'В Синодальном этого стиха нет.' : 'Загружаю…'));
}
