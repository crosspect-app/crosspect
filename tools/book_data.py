#!/usr/bin/env python3
"""«О книге» (этап 20.7.8): data/book-src/<книга>.json → data/book/b<книга>.json и data/book/index.json.

Источник пишется руками (факты, дорожки структуры, ключевые слова с номерами Стронга), нумерация — Синодальная.
Скрипт проверяет места по Синодальному (data/bible/ru — собрать: python3 tools/bible_data.py --only ru),
что дорожки с "cover" покрывают книгу без дыр и наложений, и считает ключевые слова по data/orig (MACULA).

Выход: {"b", "facts": [[заголовок, текст]], "lanes": [{"id", "name", "cover"?, "items": [[гл, ст, гл, ст, подпись, пояснение?, бледный?]]}],
        "words": [{"w", "g": [Стронг], "n": всего, "at": [[гл, ст, сколько]]}]}
Запуск: python3 tools/book_data.py  (≈1 с)
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'book-src'
OUT = ROOT / 'data' / 'book'
SYN = ROOT / 'data' / 'bible' / 'ru'
ORIG = ROOT / 'data' / 'orig'


def ref(s, counts, where):
    c, v = (int(x) for x in s.split(':'))
    if c not in counts or not 1 <= v <= counts[c]:
        raise SystemExit(f'{where}: места {s} нет в Синодальном')
    return c, v


def key(cv):
    return cv[0] * 1000 + cv[1]


def next_verse(cv, counts):
    c, v = cv
    return (c, v + 1) if v < counts[c] else (c + 1, 1)


def words(b, spec):
    """Ключевые слова: сколько раз слово с этими номерами Стронга стоит в каждом стихе (нумерация Синодальная)"""
    data = json.loads((ORIG / f'b{b}.json').read_text('utf-8'))
    lex = json.loads((ORIG / f'lex-{data["l"]}.json').read_text('utf-8'))
    shift = data.get('s', {})
    out = []
    for wd in spec:
        want = set(wd['g'])
        at = {}
        for vk, ws in data['v'].items():
            n = sum(1 for w in ws if any(lex[p[0]][2] in want for p in w[3]))
            if not n:
                continue
            for syn in shift.get(vk, [vk]):
                at[syn] = at.get(syn, 0) + n
        rows = sorted(([*map(int, k.split(':')), n] for k, n in at.items()), key=lambda r: (r[0], r[1]))
        if not rows:
            raise SystemExit(f'книга {b}: слово «{wd["w"]}» ({", ".join(wd["g"])}) не найдено')
        out.append({'w': wd['w'], 'g': wd['g'], 'n': sum(r[2] for r in rows), 'at': rows})
    return out


def build(path):
    src = json.loads(path.read_text('utf-8'))
    b = src['b']
    idx = json.loads((SYN / 'index.json').read_text('utf-8'))
    counts = {c: n for c, n in idx['books'][str(b)]}
    first, last = (min(counts), 1), (max(counts), counts[max(counts)])
    lanes = []
    for lane in src['lanes']:
        items = []
        for it in lane['items']:
            where = f'{path.name}, {lane["name"]}, «{it["l"]}»'
            f, t = ref(it['f'], counts, where), ref(it['to'], counts, where)
            if key(f) > key(t):
                raise SystemExit(f'{where}: начало после конца')
            row = [f[0], f[1], t[0], t[1], it['l']]
            if it.get('n') or it.get('dim'):
                row.append(it.get('n', ''))
            if it.get('dim'):
                row.append(1)
            items.append(row)
        items.sort(key=lambda r: (r[0], r[1], -r[2], -r[3]))
        if lane.get('cover'):   # части, разделы, истории — подряд, без дыр и наложений
            at = first
            for r in items:
                if (r[0], r[1]) != at:
                    raise SystemExit(f'{path.name}, {lane["name"]}: ожидалось начало {at[0]}:{at[1]}, а «{r[4]}» с {r[0]}:{r[1]}')
                at = next_verse((r[2], r[3]), counts)
            if at != next_verse(last, counts):
                raise SystemExit(f'{path.name}, {lane["name"]}: не дошли до конца книги')
        one = {'id': lane['id'], 'name': lane['name'], 'items': items}
        if lane.get('cover'):
            one['cover'] = 1
        lanes.append(one)
    out = {'b': b, 'facts': [[f['k'], f['t']] for f in src.get('facts', [])], 'lanes': lanes}
    if src.get('words'):
        out['words'] = words(b, src['words'])
    return b, out


def main():
    if not (SYN / 'index.json').exists():
        sys.exit('нет data/bible/ru — сначала: python3 tools/bible_data.py --only ru')
    OUT.mkdir(parents=True, exist_ok=True)
    books = []
    for path in sorted(SRC.glob('*.json'), key=lambda p: int(p.stem)):
        b, out = build(path)
        (OUT / f'b{b}.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
        books.append(b)
    (OUT / 'index.json').write_text(json.dumps({'books': books}) + '\n', 'utf-8')
    print('собрано', OUT, books)


if __name__ == '__main__':
    main()
