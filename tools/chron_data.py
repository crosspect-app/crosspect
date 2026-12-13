#!/usr/bin/env python3
"""Хронология и люди (этап 20.7.9): события и даты — Theographic (хронология Ф. Н. Джонса), люди — STEPBible TIPNR,
свои дорожки (эпохи, правители, первосвященники, когда написаны книги) и переводы — data/chron-src/.

Источники (лицензии — docs/LICENSES.md), версии закреплены в SOURCES:
  - Theographic Bible Metadata (R. Rouse) — CC BY-SA 4.0: события, их даты и стихи, годы жизни, годы стихов;
  - STEPBible TIPNR — CC BY 4.0: люди, родство, все места, краткие описания;
  - имена по-русски — как в Синодальном (data/orig/lex-*.json, собирает tools/orig_data.py), чего там нет — data/chron-src/names-ru.tsv.

Места источников — в западной нумерации (KJV); в Синодальную их переводит bible/bible-versif.js (через node),
нужен data/bible/ru (python3 tools/bible_data.py --only ru).

Выход — data/chron/ (лежит в репозитории):
  time.json   — эпохи, дорожки, события; годы — астрономические (0 = 1 до н. э., −4003 = 4004 до н. э.), дробная часть — месяц и день
  here.json   — «вы здесь»: книга → [[гл, ст, гл, ст, с, по, № события или −1]] (нумерация Синодальная)
  people.json — люди: [[имя, кто это, пол и эпоха, сколько мест, годы жизни]] (номер человека — номер строки)
  pv-<книга>.json — кто упомянут в стихе: {"гл": [[ст, [номера людей]]]}
  pd-<n>.json — подробно (n = номер % 32): {номер: {"en", "also", "rel", "at", "note"}}
Запуск: python3 tools/chron_data.py [--src ~/.cache/crosspect-chron]   (≈30 с)
"""
import argparse, collections, json, re, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / 'data' / 'chron-src'
OUT = ROOT / 'data' / 'chron'
SYN = ROOT / 'data' / 'bible' / 'ru'
ORIG = ROOT / 'data' / 'orig'

THEO = 'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/4886c5adb73e2237463cc35d3e97cb4a8614fabd/json/'
STEP = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/5de0a47f35f0fc13dfe1430d104e5db8a4285f9c/'
SOURCES = {
    'events': (THEO + 'events.json', 'events.json'),
    'people': (THEO + 'people.json', 'people.json'),
    'verses': (THEO + 'verses.json', 'verses.json'),
    'tipnr': (STEP + 'Proper%20Nouns/TIPNR%20-%20Translators%20Individualised%20Proper%20Names%20with%20all%20References%20-%20STEPBible.org%20CC%20BY.txt', 'TIPNR.txt'),
}

OSIS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam '
        'Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil '
        'Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split()
STEPB = ('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol '
         'Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb '
         'Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev').split()
BOOK = {c: i + 1 for i, c in enumerate(OSIS)}
BOOK.update({c: i + 1 for i, c in enumerate(STEPB)})
NT_FIRST = 40
SHARDS = 32


def fetch(src: Path):
    src.mkdir(parents=True, exist_ok=True)
    for url, name in SOURCES.values():
        p = src / name
        if not p.exists() or p.stat().st_size < 1000:
            print('скачиваю', name, file=sys.stderr)
            urllib.request.urlretrieve(url, p)
    return {k: src / n for k, (u, n) in SOURCES.items()}


def read_tsv(name, cols):
    """data/chron-src/<name>: строки «ключ \\t …», # — комментарий. Возвращает ключ → список полей (cols штук)."""
    out = {}
    p = SRC_DIR / name
    if not p.exists():
        return out
    for n, line in enumerate(open(p, encoding='utf-8'), 1):
        line = line.rstrip('\n')
        if not line.strip() or line.startswith('#'):
            continue
        f = line.split('\t')
        if f[0] in out:
            raise SystemExit(f'{name}:{n}: ключ {f[0]} повторяется')
        out[f[0]] = [x.strip() for x in (f[1:] + [''] * cols)[:cols]]
    return out


# ---------- места ----------

def parse_ref(s):
    """'Mat.26.3', 'Gen.4.5a', 'LXX Est.1.1' → (книга, глава, стих) в западной нумерации или None"""
    s = s.strip()
    if s.startswith('LXX'):
        return None
    m = re.match(r'([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)', s)
    if not m or m.group(1) not in BOOK:
        return None
    return BOOK[m.group(1)], int(m.group(2)), int(m.group(3))


class Versif:
    """Западная нумерация → Синодальная (bible/bible-versif.js, как в Библии на сайте)"""
    def __init__(self):
        self.idx = json.loads((SYN / 'index.json').read_text('utf-8'))['books']
        self.counts = {int(b): {c: n for c, n in chs} for b, chs in self.idx.items()}
        self.cache = {}

    def run(self, refs):
        todo = sorted({r for r in refs if r not in self.cache})
        if todo:
            js = (ROOT / 'bible' / 'bible-versif.js').read_text('utf-8')
            code = js + '\nconst idx = ' + json.dumps({b: v for b, v in self.idx.items()}) + ';\n' + r'''
let buf = ''; process.stdin.on('data', d => buf += d).on('end', () => {
  const out = JSON.parse(buf).map(([b, c, v]) => fromWest(idx, b, c, v)[0]);
  process.stdout.write(JSON.stringify(out));
});'''
            res = subprocess.run(['node', '-e', code], input=json.dumps(todo), capture_output=True, text=True, check=True)
            for r, (c, v) in zip(todo, json.loads(res.stdout)):
                b = r[0]
                ok = c in self.counts.get(b, {}) and 1 <= v <= self.counts[b][c]
                self.cache[r] = (b, c, v) if ok else None
        return [self.cache[r] for r in refs]

    def one(self, r):
        return self.run([r])[0]

    def next(self, b, c, v):
        cnt = self.counts[b]
        return (b, c, v + 1) if v < cnt[c] else (b, c + 1, 1) if c + 1 in cnt else None


def ranges(vs, vf):
    """Стихи (Синодальные) → [[книга, гл, ст, гл, ст]] — подряд идущие слиты"""
    out = []
    for b, c, v in sorted(set(vs)):
        if out and out[-1][0] == b and vf.next(b, out[-1][3], out[-1][4]) == (b, c, v):
            out[-1][3], out[-1][4] = c, v
        else:
            out.append([b, c, v, c, v])
    return out


# ---------- годы ----------

def year_of(s):
    """startDate Theographic: '-4003', '29', '0030-04-04' → дробный астрономический год"""
    m = re.match(r'(-?\d+)(?:-(\d\d)-(\d\d))?$', s.strip())
    y = int(m.group(1))
    if m.group(2):
        y += (int(m.group(2)) - 1) / 12 + (int(m.group(3)) - 1) / 365
    return y


def dur_of(s):
    """'7D', '40Y', '7Y6M', '3M10D', '2.5Y' → годы"""
    t = 0.0
    for n, u in re.findall(r'([\d.]+)\s*([DWMY])', s or ''):
        t += float(n) * {'D': 1 / 365, 'W': 7 / 365, 'M': 1 / 12, 'Y': 1}[u]
    return t


def rnd(x):
    return round(x, 3)


# ---------- TIPNR ----------

def not_person(n):
    """Строка имён TIPNR не про самого человека: народ («Group»: Jews|Judah — «иудеи», израильтяне), другое значение
    (God|Israel), другое чтение рукописей (David|Judah) — эти места не его. «Jacob|Israel», «Christ|Jesus» — тот же человек"""
    pre = n[1].split('|')[0] if '|' in n[1] else ''
    return 'Group' in n[0] or 'alt. meaning' in n[0] or 'same ref[s]' in n[0] or pre == 'Jews' or pre.endswith('ite')


def read_tipnr(path):
    recs, cur = [], None
    for line in open(path, encoding='utf-8'):
        line = line.rstrip('\n')
        if line.startswith('$=========='):
            cur = {'kind': line.strip('$= \t').split('\t')[0].strip(), 'names': []}
            recs.append(cur)
            continue
        if cur is None:
            continue
        cells = line.split('\t')
        if 'head' not in cur and cells[0] and not cells[0].startswith(('–', '@')):
            cur['head'] = [c.strip() for c in cells]
            continue
        if cells[0].startswith('–'):
            cur['names'].append([c.strip() for c in cells])
            continue
        m = re.match(r'@(\w+)=\s*(.*)', line)
        if m:
            cur[m.group(1)] = m.group(2).split('\t')[0].strip()
    out = []
    for r in recs:
        h = r.get('head')
        if not r['kind'].startswith('PERSON') or not h or len(h) < 9 or h[8] not in ('Male', 'Female'):
            continue
        uname, _, ustrong = h[0].partition('=')
        refs, strongs, alt = [], [], []
        for n in r['names']:
            if n[0].startswith('– Total') or len(n) < 5 or not_person(n):
                continue
            for x in n[4].split(';'):
                p = parse_ref(x)
                if p:
                    refs.append(p)
            ds = re.findall(r'[GH]\d+[a-zA-Z]?', n[2])
            strongs += ds[:1]
            alt.append(n[3].split('(')[0].strip())
        out.append({'key': uname, 'strong': ustrong, 'name': uname.split('@')[0].replace('_', ' '), 'desc': h[1], 'sex': h[8],
                    'parents': h[2], 'siblings': h[3], 'partners': h[4], 'offspring': h[5], 'refs': refs, 'strongs': strongs,
                    'brief': r.get('Brief', ''), 'short': r.get('Short', '')})
    return out


def split_names(s):
    return [x.strip() for x in re.split(r'[,+]', s or '') if '@' in x]


def lexicon():
    lex = {}
    for f in 'gh':
        for it in json.loads((ORIG / f'lex-{f}.json').read_text('utf-8')):
            lex.setdefault(it[2], it[3])
    return lex


def base_strong(s):
    m = re.match(r'([GH])0*(\d+)', s or '')
    return m.group(1) + m.group(2) if m else None


# ---------- имена по-русски: как стоят в Синодальном ----------

def read_rst(path):
    sys.path.insert(0, str(ROOT / 'tools'))
    import orig_data
    return orig_data.read_rst(path)


def snum(s):
    m = re.search(r'(\d+)', s or '')
    return int(m.group(1)) if m else 0


CASES = {'c': ('а', 'у', 'ом', 'е', 'ы'), 'й': ('я', 'ю', 'ем', 'е', 'и'), 'ь': ('я', 'ю', 'ем', 'е', 'и', 'ью', 'ью'),
         'а': ('ы', 'и', 'е', 'у', 'ою', 'ой'), 'я': ('и', 'ю', 'ею', 'ей', 'е')}
ADJ = re.compile(r'(ск(ий|ого|ому|им|ом|ая|ой|ую|ое|ие|их|ими)|ян(е|ам|ами|ах)?)$')


def paradigm(f):
    """Формы, которые получаются из f склонением (f — предполагаемый именительный падеж)"""
    last = f[-1]
    if last in 'бвгджзклмнпрстфхцчшщ':
        return {f + e for e in CASES['c']}
    if last in CASES:
        return {f[:-1] + e for e in CASES[last]}
    return set()


def possessive(f, st):
    """«Петров», «Иудин», «Ванеев», «Израилевых» — притяжательные от другой формы из того же набора"""
    m = re.match(r'(.+?)(ов|ев|ин)(а|у|ы|о|ым|ых|ой|ою|ом|ыми|е)?$', f)
    if not m:
        return False
    base = m.group(1)
    return base in st or base + 'а' in st or base + 'я' in st or base + 'й' in st or base + 'ь' in st


def nominative(forms, en=''):
    """Формы имени из стихов (Counter) → именительный падеж. Склонения библейских имён словарь не знает, поэтому по окончаниям:
    «Давид, Давида, Давиду» → Давид; «Иеремии, Иеремию, Иеремия» → Иеремия; «Иуды, Иуде, Иуда» → Иуда.
    Одна форма — подсказкой служит английское имя: «Bakbuk» и «Бакбука» → Бакбук, «Baana» и «Бааны» → Баана."""
    st = {f for f in forms if not ADJ.search(f)}
    st = {f for f in st if not possessive(f, st)} or st or set(forms)
    if not st:
        return ''
    best = max(st, key=lambda f: (len(paradigm(f) & st) * 1000 + forms[f], -len(f), f))   # f — чтобы при равенстве выбор не зависел от порядка множества
    if len(paradigm(best) & st) or len(st) > 1 and forms[best] > 1:
        return best
    return single_form(best, en)


def single_form(f, en):
    """Одна форма имени (часто косвенный падеж или притяжательное «Мелхиев» из родословия Луки) → именительный по английскому имени"""
    e = en.lower().replace('-', '').replace(' ', '')
    for a, b, ends in (('аев', 'ай', ('ai',)), ('еев', 'ей', ('ei', 'ai')), ('иев', 'ий', ('i', 'y')), ('иин', 'ий', ('i',)),
                       ('ов', '', None), ('ин', 'а', ('a', 'ah')), ('ев', 'я', ('ah', 'a'))):
        if f.endswith(a) and len(f) > len(a) + 2 and (ends is None and re.search(r'[bcdfgjklmnpqrstvwxz]$|[cstp]h$', e) or ends and e.endswith(ends)):
            return f[:-len(a)] + b
    if e.endswith(('ius', 'ias', 'eus', 'ios')):
        for a in ('ия', 'ию', 'ием', 'ие'):
            if f.endswith(a) and len(f) > len(a) + 2:
                return f[:-len(a)] + 'ий'
    if re.search(r'[bcdfgjklmnpqrstvwxz]$|[cstp]h$', e):
        m = re.match(r'(.{3,}?[бвгджзклмнпрстфхцчшщ])(а|у|ом|е)$', f)
        return m.group(1) if m else f
    if e.endswith(('iah', 'ia', 'ijah', 'ah', 'a', 'eah', 'ea')):
        for a, b in (('ией', 'ия'), ('ии', 'ия'), ('ию', 'ия'), ('еи', 'ея'), ('ею', 'ея'), ('ою', 'а'), ('ой', 'а'), ('ы', 'а'), ('у', 'а'), ('е', 'а')):
            if f.endswith(a) and len(f) > len(a) + 2:
                return f[:-len(a)] + b
        if f.endswith('и') and len(f) > 3:
            return f[:-1] + ('а' if f[-2] in 'гкхжшчщ' else 'я')
    if e.endswith(('i', 'ai', 'ei', 'y')):
        for a, b in (('ия', 'ий'), ('ию', 'ий'), ('ием', 'ий'), ('ая', 'ай'), ('аю', 'ай'), ('ея', 'ей'), ('ею', 'ей')):
            if f.endswith(a) and len(f) > len(a) + 2:
                return f[:-len(a)] + b
    return f


def name_forms(rst):
    """Все формы с заглавной буквы у каждого номера Стронга по всему Синодальному: 'G4074' → Counter"""
    glob = collections.defaultdict(collections.Counter)
    for b, vs in rst.items():
        L = 'G' if b >= NT_FIRST else 'H'
        for ws in vs.values():
            for w, nums in ws:
                if len(nums) == 1:
                    for part in re.findall(r'[А-ЯЁ][а-яё]+(?:-[А-ЯЁа-яё][а-яё]+)*', w):
                        glob[L + str(nums[0])][part] += 1
    return glob


def ru_names(people, rst, vf):
    """Имя человека по-русски — как в Синодальном: формы из его мест по номерам Стронга; одна форма — сверяем с формами того же
    номера во всей Библии (там больше падежей), иначе — по окончанию и английскому имени"""
    glob = name_forms(rst)
    out = []
    for p in people:
        if 'Unnamed' in p['key'] or '_of_' in p['key'].split('@')[0]:
            out.append('')
            continue
        want = {snum(s) for s in p['strongs'] + [p['strong']]}
        forms = collections.Counter()
        for r in vf.run(p['refs']):
            if r:
                for w, nums in rst.get(r[0], {}).get((r[1], r[2]), []):
                    if want & set(nums):
                        for part in re.findall(r'[А-ЯЁ][а-яё]+(?:-[А-ЯЁа-яё][а-яё]+)*', w):
                            forms[part] += 1
        name = nominative(forms, p['name'])
        if name and name not in forms or sum(forms.values()) <= 1:
            g = glob.get(base_strong(p['strong']), collections.Counter())
            gb = nominative(g, p['name']) if g else ''
            if gb and forms and paradigm(gb) & set(g) and any(f in paradigm(gb) | {gb} for f in forms):
                name = gb
        out.append(name)
    return out

# ---------- сборка ----------

ERAS = ['', 'before the Flood', 'the Patriarchs', 'Egypt and Wilderness', 'Conquest', "before Israel's Monarchy",
        'United Monarchy', 'Divided Monarchy', 'Exile and Return', 'the New Testament']
LANES = [('era', 'Эпохи'), ('ev', 'События'), ('life', 'Жизнь'), ('ju', 'Судьи'), ('ki', 'Цари Израиля'), ('kj', 'Цари Иудеи'),
         ('emp', 'Империи'), ('rome', 'Иудея при Риме'), ('hp', 'Первосвященники'), ('pr', 'Пророки'), ('book', 'Когда написаны')]
SHORT = {}   # «Лк» → 42: сокращения книг из js/refs.js (как в форме)


def show_years(h1, h2=None, approx=False):
    """Годы, как их пишут люди (−975 = 975 до н. э.) → «975–958 до н. э.», «6 до н. э. – 30 г.», «26–36 гг.»"""
    one = lambda y: f'{-y} до н. э.' if y < 0 else f'{y} г.'
    if h2 is None or h2 == h1:
        s = one(h1)
    elif h1 < 0 and h2 < 0:
        s = f'{-h1}–{-h2} до н. э.'
    elif h1 < 0:
        s = f'{-h1} до н. э. – {h2} г.'
    else:
        s = f'{h1}–{h2} гг.'
    return ('≈ ' if approx else '') + s


def human(astr):
    """Астрономический год → как пишут люди (0 → −1 = 1 до н. э.)"""
    astr = int(astr // 1)
    return astr - 1 if astr <= 0 else astr


def human_year(y):
    """Год, как его пишут люди (−4004 = 4004 до н. э.), → астрономический (−4003)"""
    return y + 1 if y < 0 else y


def load_abbr():
    js = (ROOT / 'js' / 'refs.js').read_text('utf-8')
    m = re.search(r"const ABBR = '([^']+)'", js)
    for i, a in enumerate(m.group(1).split('|')):
        SHORT[a.replace(' ', '').rstrip('.')] = i + 1


def src_ref(s, vf, where):
    """«Лк 3:1» (Синодальная нумерация) → [книга, гл, ст, гл, ст]"""
    m = re.match(r'(\d?\s?[А-ЯЁа-яё]+)\s*(\d+):(\d+)(?:[–-](\d+))?$', s.strip())
    if not m or m.group(1).replace(' ', '') not in SHORT:
        raise SystemExit(f'{where}: не понимаю место «{s}»')
    b, c, v = SHORT[m.group(1).replace(' ', '')], int(m.group(2)), int(m.group(3))
    v2 = int(m.group(4) or v)
    if c not in vf.counts.get(b, {}) or not 1 <= v <= v2 <= vf.counts[b][c]:
        raise SystemExit(f'{where}: места «{s}» нет в Синодальном')
    return [b, c, v, c, v2]


def role_era(desc):
    """«Levite living at the time of Divided Monarchy» → ('Levite', 7)"""
    m = re.match(r'(.*?) (?:of )?(?:living |or town )?(?:at the time of |before |of )', desc)
    if not m:
        return '', 0
    era = 0
    for i, e in enumerate(ERAS):
        if e and e in desc:
            era = i
    if 'before the Flood' in desc:
        era = 1
    return m.group(1).strip(), era


def theo_people_map(theo_people, verse_ref, people):
    """Theographic → номер человека TIPNR: то же имя и больше всего общих стихов"""
    by_name = collections.defaultdict(list)
    for i, p in enumerate(people):
        by_name[p['name'].lower()].append(i)
    refsets = [set(p['refs']) for p in people]
    out = {}
    for x in theo_people:
        f = x['fields']
        vs = {verse_ref[v] for v in f.get('verses', []) if v in verse_ref}
        cands = by_name.get(f['name'].lower(), [])
        best = max(cands, key=lambda i: len(refsets[i] & vs), default=None)
        if best is not None and len(refsets[best] & vs) >= max(1, len(vs) // 3):
            out[x['id']] = best
    return out


def build(paths, out: Path):
    load_abbr()
    vf = Versif()
    src = json.loads((SRC_DIR / 'time.json').read_text('utf-8'))
    ev_ru = read_tsv('events-ru.tsv', 2)
    ppl_ru = read_tsv('people-ru.tsv', 3)
    roles = read_tsv('roles-ru.tsv', 1)

    # --- люди ---
    tip = read_tipnr(paths['tipnr'])
    known = {p['key'] for p in tip}
    for k in ppl_ru:
        if k not in known:
            raise SystemExit(f'people-ru.tsv: человека {k} нет в TIPNR')
    rst = read_rst(paths['rst'])
    auto = ru_names(tip, rst, vf)
    keep = [i for i, p in enumerate(tip) if ppl_ru.get(p['key'], ['x'])[0] != '-' and (ppl_ru.get(p['key'], [''])[0] or auto[i])]
    people = [tip[i] for i in keep]
    names = [ppl_ru.get(p['key'], [''])[0] or auto[i] for i, p in zip(keep, people)]
    pid = {p['key']: n for n, p in enumerate(people)}
    syn = [[r for r in vf.run(p['refs']) if r] for p in people]

    # --- Theographic: стихи, события, годы жизни ---
    verses = json.loads(paths['verses'].read_text('utf-8'))
    verse_ref, year_num = {}, {}
    for x in verses:
        f = x['fields']
        r = parse_ref(f['osisRef'])
        if r:
            verse_ref[x['id']] = r
            if f.get('yearNum') is not None:
                year_num[r] = f['yearNum']
    theo_people = json.loads(paths['people'].read_text('utf-8'))
    t2p = theo_people_map(theo_people, verse_ref, people)
    life = {}
    for x in theo_people:
        f = x['fields']
        if x['id'] in t2p and f.get('birthYear') and f.get('deathYear'):
            life[t2p[x['id']]] = [int(f['birthYear']), int(f['deathYear'])]

    raw = json.loads(paths['events'].read_text('utf-8'))
    raw.sort(key=lambda x: x['fields']['sortKey'])
    missing = [str(x['fields']['eventID']) for x in raw if str(x['fields']['eventID']) not in ev_ru]
    if missing:
        raise SystemExit('events-ru.tsv: нет перевода событий ' + ', '.join(missing))
    events, ev_index = [], {}
    for x in raw:
        f = x['fields']
        eid = str(f['eventID'])
        title, lane = ev_ru[eid]
        y1 = year_of(f['startDate'])
        d = dur_of(f.get('duration'))
        fix = src['fix'].get(eid, {})
        e = {'id': int(eid), 'l': title, 'k': lane or 'ev', 'f': rnd(y1), 't': rnd(y1 + max(d, 1 / 365))}
        if '-' not in f['startDate'].lstrip('-'):
            e['y'] = 1                                   # известен только год
        if 'from' in fix:
            e['f'] = human_year(fix['from'])
            e['t'] = rnd(human_year(fix.get('to', fix['from'])) + max(d, 1 / 365))
            e['y'] = 1
        if fix.get('approx') or f.get('rangeFlag'):
            e['a'] = 1
        if 'from' in fix:
            e['d'] = show_years(fix['from'], fix.get('to'), e.get('a'))
        else:
            e['d'] = show_years(human(y1), human(y1 + d) if d >= 1 else None, e.get('a'))
        notes = [fix['n']] if fix.get('n') else []
        if eid in src['thiele']:
            notes.append('По Тиле: ' + src['thiele'][eid] + ' до н. э.')
        if notes:
            e['n'] = ' '.join(notes)
        vs = [verse_ref[v] for v in f.get('verses', []) if v in verse_ref]
        e['r'] = ranges([r for r in vf.run(vs) if r], vf)
        ps = sorted({t2p[p] for p in f.get('participants', []) if p in t2p})
        if ps:
            e['p'] = ps
        ev_index[x['id']] = len(events)
        events.append(e)
    for x, e in zip(raw, events):
        up = x['fields'].get('partOf')
        if up and up[0] in ev_index:
            e['up'] = ev_index[up[0]]
        who = [p for p in e.get('p', []) if names[p] == e['l']]
        if e['k'] == 'life' and who:
            life.setdefault(who[0], [int(e['f']), int(e['t'])])
    for n, e in enumerate(src.get('events', [])):
        it = {'id': -1 - n, 'l': e['l'], 'k': 'ev', 'f': human_year(e['f']), 't': rnd(human_year(e.get('t', e['f'])) + (1 if 't' in e else 1 / 365)), 'y': 1,
              'd': show_years(e['f'], e.get('t'), e.get('approx'))}
        if e.get('approx'):
            it['a'] = 1
        if e.get('r'):
            it['r'] = [src_ref(e['r'], vf, 'time.json, ' + e['l'])]
        events.append(it)

    # --- дорожки ---
    lanes = {k: {'id': k, 'name': name, 'items': []} for k, name in LANES}
    era_notes = src.get('eraNotes', {})
    for name, f, t in src['eras']:
        it = {'l': name, 'f': human_year(f), 't': human_year(t) if t < 0 else t, 'd': show_years(int(f), int(t))}
        if name in era_notes:
            it['n'] = era_notes[name]
        lanes['era']['items'].append(it)
    for i, e in enumerate(events):
        if e['k'] == 'h':
            continue
        it = {'e': i}
        who = [p for p in e.get('p', []) if names[p] == e['l'] or e['l'].startswith(names[p] + ' ')]
        if e['k'] in ('life', 'ki', 'kj', 'emp', 'pr', 'ju', 'op') and who:
            it['p'] = who[0]
        lanes[e['k'] if e['k'] in lanes else 'ev']['items'].append(it)
    lanes['ju']['items'] = [dict(it, dim=1) if events[it['e']]['k'] == 'op' else it for it in lanes['ju']['items']]
    for e in events:
        if e['k'] == 'op':
            e['k'] = 'ju'
    ev_by_id = {e['id']: i for i, e in enumerate(events)}
    for lane in src['lanes']:
        L = lanes[lane['id']]
        if lane.get('name'):
            L['name'] = lane['name']
        for it in lane['items']:
            where = f'time.json, {L["name"]}, «{it["l"]}»'
            o = {'l': it['l']}
            if 'ev' in it:
                e = events[ev_by_id[it['ev']]]
                o.update(f=e['f'], t=e['t'], e=ev_by_id[it['ev']], d=e['d'])
                if e.get('a'):
                    o['a'] = 1
            else:
                o['f'], o['t'] = human_year(it['f']), human_year(it['t']) + 1      # конец включительно → до начала следующего года
                o['d'] = show_years(it['f'], it['t'], it.get('approx'))
            for k in ('n', 'b'):
                if it.get(k):
                    o[k] = it[k]
            if it.get('approx'):
                o['a'] = 1
            if it.get('r'):
                o['r'] = [src_ref(it['r'], vf, where)]
            if it.get('p'):
                if it['p'] not in pid:
                    raise SystemExit(f'{where}: человека {it["p"]} нет')
                o['p'] = pid[it['p']]
            L['items'].append(o)

    # --- «вы здесь»: стих → время ---
    best = {}
    for i, e in enumerate(events):
        for b, c1, v1, c2, v2 in e.get('r', []):
            for c in range(c1, c2 + 1):
                for v in range(v1 if c == c1 else 1, (v2 if c == c2 else vf.counts[b].get(c, 0)) + 1):
                    k = (b, c, v)
                    if k not in best or e['t'] - e['f'] < events[best[k]]['t'] - events[best[k]]['f']:
                        best[k] = i
    book_time = {}
    for n, it in enumerate(lanes['book']['items']):
        for b in it.get('b', []):
            book_time[b] = (it['f'], it['t'], -2 - n)
    yr = list(year_num)
    ysyn = {s: year_num[r] for r, s in zip(yr, vf.run(yr)) if s}
    here = {}
    for b, chs in sorted(vf.counts.items()):
        runs = []
        for c in sorted(chs):
            for v in range(1, chs[c] + 1):
                k = (b, c, v)
                if k in best:
                    e = events[best[k]]
                    val = (e['f'], e['t'], best[k])
                elif b >= 45 and b in book_time or k not in ysyn and b in book_time:
                    val = book_time[b]
                elif k in ysyn:
                    val = (ysyn[k], ysyn[k] + 1, -1)
                else:
                    continue
                if runs and runs[-1][4:] == list(val) and vf.next(b, runs[-1][2], runs[-1][3]) == (b, c, v):
                    runs[-1][2], runs[-1][3] = c, v
                else:
                    runs.append([c, v, c, v, *val])
        here[b] = [[r[0], r[1], r[2], r[3], r[4], r[5], r[6]] for r in runs]

    # --- запись ---
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob('*.json'):
        f.unlink()
    dump = lambda name, obj: (out / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    dump('time.json', {'note': src['note'], 'events': events, 'lanes': [lanes[k] for k, _ in LANES]})
    for b, runs in here.items():
        dump(f'h{b}.json', runs)
    rows = []
    for n, p in enumerate(people):
        role, era = role_era(p['desc'])
        mine = ppl_ru.get(p['key'])
        brief = mine[1] if mine and mine[1] else (roles.get(role, [''])[0] if role not in ('Man', 'Woman', 'Man or town', 'Woman or town') else '')
        row = [names[n], brief, ('f' if p['sex'] == 'Female' else 'm') + str(era), len(set(syn[n]))]
        if n in life:
            row.append(life[n])
        rows.append(row)
    dump('people.json', rows)
    pv = collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(set)))
    for n, refs in enumerate(syn):
        for b, c, v in refs:
            pv[b][c][v].add(n)
    for b, chs in pv.items():
        dump(f'pv{b}.json', {str(c): [[v, sorted(ids)] for v, ids in sorted(vs.items())] for c, vs in sorted(chs.items())})
    shards = collections.defaultdict(dict)
    part = collections.defaultdict(list)
    for i, e in enumerate(events):
        for p in e.get('p', []):
            part[p].append(i)
    for n, p in enumerate(people):
        rel = {}
        for key, field in (('f', 'parents'), ('s', 'siblings'), ('w', 'partners'), ('c', 'offspring')):
            ids = [pid[x] for x in split_names(p[field]) if x in pid and pid[x] != n]
            if key == 'f':
                par = [x.strip() for x in (p['parents'] or '').split('+')]
                fa = pid.get(par[0]) if par and par[0] in pid else None
                mo = pid.get(par[1]) if len(par) > 1 and par[1] in pid else None
                if fa is not None:
                    rel['f'] = [fa]
                if mo is not None:
                    rel['m'] = [mo]
                continue
            if ids:
                rel[key] = sorted(set(ids), key=ids.index)
        d = {'en': p['name']}
        if rel:
            d['rel'] = rel
        d['at'] = sorted(set(syn[n]))
        mine = ppl_ru.get(p['key'])
        if mine and mine[2]:
            d['note'] = mine[2]
        if part.get(n):
            d['ev'] = part[n]
        shards[n % SHARDS][str(n)] = d
    for k in range(SHARDS):
        dump(f'pd{k}.json', shards.get(k, {}))
    return {'people': len(people), 'events': len(events), 'here': sum(len(x) for x in here.values()), 'life': len(life)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(Path.home() / '.cache' / 'crosspect-chron'))
    a = ap.parse_args()
    SOURCES['rst'] = ('https://raw.githubusercontent.com/swmail/RST/78d6bbf343de07e06d07cf8bd32b7a38d85aea36/RSTE_verse_words.xml', 'RSTE_verse_words.xml')
    paths = fetch(Path(a.src))
    print(build(paths, OUT))


if __name__ == '__main__':
    main()
