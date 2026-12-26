'use strict';

/* ========= Экран выбора: «Библия», «Конспекты», «Презентации» (этапы 20.7.3 и 11.2) =========
   Открывается по адресу без презентации и списка (crosspect.app); список презентаций — #list, ссылка на презентацию (#s=…), Библия
   (bible/#…) и «Конспекты» (outlines/) открываются сразу. Сюда возвращает Crosspect в шапке. Автор, редактор и админ видят три окна.
   Оператор — два, как раньше: вместо «Презентаций» — сообщение с «Назад» (mode 'nonotes', cloud.js). Проповедника здесь
   не бывает: его сразу уводит в «Конспекты» (cloudUser в cloud.js). */

/* Картинка окна «Библия»: три маленьких экрана — текст, подстрочник (Ин 1:1), толкование (полосками, без чьих-то слов).
   Это рисунок: подстрочника и толкований в Библии пока нет (этапы после 20.7.4) */
const PICK_GREEK = [['Ἐν', 'в'], ['ἀρχῇ', 'начале'], ['ἦν', 'было'], ['ὁ', '—'], ['λόγος', 'Слово'], ['καὶ', 'и'],
  ['ὁ', '—'], ['λόγος', 'Слово'], ['ἦν', 'было'], ['πρὸς', 'у'], ['τὸν', '—'], ['θεόν', 'Бога']];
const PICK_LINES = [['h', 55], ['', 100], ['', 92], ['', 97], ['', 64], ['s', 40], ['', 96], ['', 100], ['', 88], ['', 94], ['', 52]];

function pickScreens(){
  const scr = body => h('span', { class:'pk-scr' }, body);
  const verse = (n, text) => [h('sup', { text:String(n) }), '\u00a0' + text + ' '];
  return h('span', { class:'pk-screens' },
    scr(h('span', { class:'pk-text' },
      h('span', { class:'pk-mark' }, verse(1, 'В начале было Слово, и Слово было у Бога, и Слово было Бог.')),
      verse(2, 'Оно было в начале у Бога.'),
      verse(3, 'Все чрез Него начало быть, и без Него ничто не начало быть, что начало быть.'))),
    scr(h('span', { class:'pk-inter' }, PICK_GREEK.map(([g, r]) => h('span', { class:'pk-pair' },
      h('span', { class:'pk-gr', lang:'grc', text:g }), h('span', { class:'pk-ru', text:r }))))),
    scr(h('span', { class:'pk-com' }, PICK_LINES.map(([c, w]) => h('i', { class:c, style:'width:' + w + '%' })))));
}
function pickWindow(key, href, title, art){
  return h('a', { class:'pk-win pk-' + key, href },
    h('span', { class:'pk-art', 'aria-hidden':'true' }, art),
    h('span', { class:'pk-name' }, h('span', { text:title }), h('span', { class:'pk-go', 'aria-hidden':'true', text:'→' })));
}
/* Картинка окна «Конспекты»: лист, как в самом конспекте, — название, заставка, текст, место Писания, тезис */
function pickSheet(){
  return h('span', { class:'pk-page' }, [['t', 62], ['b', 100], ['', 96], ['', 100], ['', 70], ['b', 100], ['', 92], ['b', 100], ['', 84]].map(([c, w]) => h('i', { class:c, style:'width:' + w + '%' })));
}
function renderPick(){
  const three = cloudOn();
  mainEl.append(h('nav', { class:'pick', 'aria-label':'Разделы Crosspect' }, h('div', { class:'pk-wins' + (three ? ' three' : '') },
    pickWindow('bible', 'bible/', 'Библия', pickScreens()),
    three ? pickWindow('outlines', 'outlines/', 'Конспекты', pickSheet()) : null,
    pickWindow('notes', LIST_HASH, 'Презентации', null))));   // картинка — стена слайдов (css)
}
/* Презентации тому, кого в них не добавили, но кто пользуется Библией */
function renderNoNotes(){
  mainEl.append(h('div', { class:'pk-gate' }, h('div', { class:'gate-card' },
    h('h1', { text:'Нет доступа' }),
    h('p', { class:'gate-text' }, 'Аккаунт ' + (cloud.user ? cloud.user.email : '') + ' не\u00a0добавлен в\u00a0«Презентации». Чтобы получить доступ, обратитесь к\u00a0администратору (',
      h('a', { class:'gate-mail', href:'mailto:' + CONTACT_EMAIL, text:CONTACT_EMAIL }), ').'),
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:() => navigate('') }, 'Назад')))));
}
