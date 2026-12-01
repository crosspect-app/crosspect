#!/usr/bin/env python3
"""Толкования (этап 20.7.7): модуль BibleQuote → data/comm/<источник>/b<книга>.json.

Источник — data/comm-src/<id>.zip (модуль BibleQuote: bibleqt.ini и .htm по книгам). Выход:
  data/comm/index.json            — список источников (название, лицензия, какие книги есть)
  data/comm/<id>/b<книга>.json    — { "<глава>": [ [с_стиха, по_стих, [абзацы], заголовок?], … ] }
Глава 0 — введение в книгу; запись с «с_стиха» = 0 в любой главе — текст «к главе» (введение, план).
Номера книг — по порядку в модуле: первые 66 книг идут как в Синодальной Библии формы (1–66); неканонические пропускаем.
Тот же разбор делает браузер при загрузке модуля (bible/bible-comm.js: parseBQBook) — тест сверяет оба (tests/test_stage2077.py).

Запуск: python3 tools/comm_data.py   (около 10 секунд)
"""
import html as htmllib
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'comm-src'
OUT = ROOT / 'data' / 'comm'

# Источники. Лицензии — docs/LICENSES.md
SOURCES = [
    {
        'id': 'lop', 'zip': 'lopuhin.zip',
        'name': 'Толковая Библия преемников А. Лопухина', 'short': 'Лопухин', 'years': '1904–1913',
        'license': 'Текст 1904–1913 годов, общественное достояние (авторы умерли более 70 лет назад). Электронный текст — модуль BibleQuote из pyeremenko/biblequote_modules, лицензия набора не указана (см. docs/LICENSES.md)',
    },
]
# В модуле Лопухина «Песнь песней» названа в ini So.htm, а файл — Son.htm
PATH_ALIAS = {'so.htm': 'son.htm'}

# Шрифт Symbol: латинские буквы — это греческие (так в бумажных переводах 90-х)
SYMBOL = dict(zip('abgdezhqiklmnxoprstufcyw', 'αβγδεζηθικλμνξοπρστυφχψω'))
SYMBOL.update({k.upper(): v.upper() for k, v in SYMBOL.items()})
SYMBOL.update({'V': 'ς', 'j': 'ϑ', 'J': 'ϑ'})
SYMBOL['V'] = 'ς'


def greek(s):
    return ''.join(SYMBOL.get(ch, ch) for ch in s)


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def clean(raw):
    """Абзац модуля → безопасный текст: теги только i, b, u, br; остальное убрано, Symbol → греческий."""
    s = re.sub(r'<font\s+face="?symbol"?[^>]*>(.*?)</font>', lambda m: greek(m.group(1)), raw, flags=re.I | re.S)
    out = []
    for part in re.split(r'(<[^>]*>)', s):
        if part.startswith('<') and part.endswith('>'):
            m = re.match(r'<\s*(/?)\s*(i|b|u|em|strong|br)\b', part, re.I)
            if m:
                name = {'em': 'i', 'strong': 'b'}.get(m.group(2).lower(), m.group(2).lower())
                out.append('<br>' if name == 'br' else '<' + m.group(1) + name + '>')
        else:
            out.append(esc(htmllib.unescape(part)))
    t = ''.join(out).replace('\xa0', ' ')
    t = re.sub(r'[ \t\r\n]+', ' ', t).strip()
    t = re.sub(r'<(i|b|u)>\s*</\1>', '', t)
    return t


MARK = re.compile(r'^(\d{1,3})(?:\s*[–—-]\s*(\d{1,3}))?(?=\.?[\s<])')
# «1. Переход к Иордану. 3. Приготовление…» — план главы одним абзацем: это текст «к главе», не толкование стиха
OUTLINE = re.compile(r'\s(\d{1,3})(?:\s*[–—-]\s*\d{1,3})?\.\s+[А-ЯЁ]')
HEAD = re.compile(r'^<(b|u)>[^<]{1,160}</\1>$')


def parse_book(text, zero=True):
    """Файл книги (str) → { номер главы: [записи] }. Главы нумеруются по порядку <h2>: первая — 0, «введение» (ChapterZero = Y в ini);
    zero=False — глав «0» нет, первая — глава 1."""
    chapters = {}
    for n, chunk in enumerate((c for c in re.split(r'(?=<h2[ >])', text) if re.match(r'<h2[ >]', c)), 0 if zero else 1):
        paras = re.split(r'<p(?:\s[^>]*)?>', re.sub(r'^<h2[^>]*>.*?</h2>', '', chunk, count=1, flags=re.S | re.I), flags=re.I)
        entries, cur, title, last = [], None, None, 0
        for raw in paras:
            p = clean(raw)
            if not p:
                continue
            m = MARK.match(p)
            if m:
                a = int(m.group(1))
                b = int(m.group(2)) if m.group(2) else a
                rest = re.sub(r'^\.', '', p[m.end():]).strip()
                outline = any(int(x.group(1)) > b for x in OUTLINE.finditer(rest))
                if a >= last and b >= a and not outline:
                    cur = [a, b, [rest]]
                    if title:
                        cur.append(title)
                        title = None
                    entries.append(cur)
                    last = a
                    continue
            if HEAD.match(p) and entries:
                title = re.sub(r'</?[bu]>', '', p)
                continue
            if cur is None:
                cur = [0, 0, []]
                entries.append(cur)
            cur[2].append(p)
        if entries:
            chapters[n] = entries
    return chapters


def roman(s):
    v = {'I': 1, 'V': 5, 'X': 10, 'L': 50}
    return sum(-v[c] if i + 1 < len(s) and v[c] < v[s[i + 1]] else v[c] for i, c in enumerate(s))


# Опечатки в самом модуле: у них заголовок главы не совпадает с порядковым номером (порядок верный)
LABEL_TYPOS = {('Jn.htm', 13)}


def check_labels(path, text):
    """Номер главы берём по порядку <h2> (в ini ChapterQty местами неверен); заголовки «12», «Глава III» должны с ним сходиться."""
    for n, h in enumerate(re.findall(r'<h2[^>]*>(.*?)</h2>', text, flags=re.S)):
        m = re.fullmatch(r'(?:Глава\s+)?(\d+|[IVXL]+)', re.sub(r'<[^>]*>', '', h).strip())
        if m and (int(m.group(1)) if m.group(1).isdigit() else roman(m.group(1))) != n and (path, n) not in LABEL_TYPOS:
            print('заголовок главы не совпадает с порядком: %s, глава %d' % (path, n), file=sys.stderr)


def parse_ini(text):
    books, cur = [], None
    for line in text.splitlines():
        m = re.match(r'\s*(PathName|FullName|ShortName|ChapterQty)\s*=\s*(.*)$', line)
        if not m:
            continue
        k, v = m.group(1), m.group(2).strip()
        if k == 'PathName':
            cur = {'path': v}
            books.append(cur)
        elif cur is not None:
            cur[k] = v
    return books


def build(src):
    zf = zipfile.ZipFile(SRC / src['zip'])
    names = {n.lower(): n for n in zf.namelist()}
    ini = parse_ini(zf.read(names['bibleqt.ini']).decode('cp1251', 'replace'))
    out_dir = OUT / src['id']
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob('b*.json'):
        old.unlink()
    have, total = [], 0
    for i, bk in enumerate(ini[:66], 1):
        key = bk['path'].lower()
        key = PATH_ALIAS.get(key, key)
        if key not in names:
            print('нет файла', bk['path'], file=sys.stderr)
            continue
        ch = parse_book(zf.read(names[key]).decode('cp1251', 'replace'))
        check_labels(bk['path'], zf.read(names[key]).decode('cp1251', 'replace'))
        data = json.dumps(ch, ensure_ascii=False, separators=(',', ':'))
        (out_dir / ('b%d.json' % i)).write_text(data, encoding='utf-8')
        total += len(data.encode('utf-8'))
        have.append(i)
    print('%s: книг %d, %.1f МБ' % (src['id'], len(have), total / 1e6))
    return have


def main():
    index = []
    for s in SOURCES:
        have = build(s)
        index.append({k: s[k] for k in ('id', 'name', 'short', 'years', 'license')} | {'books': have})
    (OUT / 'index.json').write_text(json.dumps({'sources': index}, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
