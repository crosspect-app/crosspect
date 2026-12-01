#!/usr/bin/env python3
"""Язык оригинала для Библии (этап 20.7.5): греческий и еврейский текст, Стронг, форма, роли,
сопоставление со словами Синодального перевода по номерам Стронга.

Источники (лицензии — docs/LICENSES.md), версии закреплены в SOURCES:
  - Clear Bible MACULA Greek (Nestle 1904) и MACULA Hebrew (WLC) — CC BY 4.0;
  - Синодальный перевод с номерами Стронга, разметка В. Столярского (swmail/RST) — общественное достояние;
  - STEPBible TBESG / TBESH — краткие значения (CC BY 4.0), русский перевод — data/orig-src/gloss-ru-*.tsv.

Запуск: python3 tools/orig_data.py [--src ~/.cache/crosspect-orig] [--out data/orig]
Скачивает источники в --src (если их там нет), пишет data/orig/ — эти файлы лежат в репозитории.
Устройство — docs/arch/bible.md, раздел «Язык оригинала».
"""
import argparse, collections, csv, json, os, re, subprocess, sys, unicodedata, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
csv.field_size_limit(10 ** 9)

SOURCES = {
    'greek':  ('https://raw.githubusercontent.com/Clear-Bible/macula-greek/8423afe47b9e8f24b7772e808af45c7159a6fe7e/Nestle1904/tsv/macula-greek-Nestle1904.tsv', 'macula-greek-Nestle1904.tsv'),
    'hebrew': ('https://media.githubusercontent.com/media/Clear-Bible/macula-hebrew/47db250bd55d0d8577f2a94fba114ef16c35b23c/WLC/tsv/macula-hebrew.tsv', 'macula-hebrew.tsv'),
    'rst':    ('https://raw.githubusercontent.com/swmail/RST/78d6bbf343de07e06d07cf8bd32b7a38d85aea36/RSTE_verse_words.xml', 'RSTE_verse_words.xml'),
    'tbesg':  ('https://raw.githubusercontent.com/STEPBible/STEPBible-Data/5de0a47f35f0fc13dfe1430d104e5db8a4285f9c/Lexicons/TBESG%20-%20Translators%20Brief%20lexicon%20of%20Extended%20Strongs%20for%20Greek%20-%20STEPBible.org%20CC%20BY.txt', 'TBESG.txt'),
    'tbesh':  ('https://raw.githubusercontent.com/STEPBible/STEPBible-Data/5de0a47f35f0fc13dfe1430d104e5db8a4285f9c/Lexicons/TBESH%20-%20Translators%20Brief%20lexicon%20of%20Extended%20Strongs%20for%20Hebrew%20-%20STEPBible.org%20CC%20BY.txt', 'TBESH.txt'),
}

USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN '
        'HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI '
        'TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV').split()
OSIS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam '
        'Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil '
        'Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split()
BOOK_USFM = {c: i + 1 for i, c in enumerate(USFM)}
BOOK_OSIS = {c: i + 1 for i, c in enumerate(OSIS)}

# Стронг у Синодального размечен по KJV: у формы εἰμί и некоторых слов свои номера. Сводим к номеру леммы MACULA.
G_SAME = {n: 1510 for n in (1488, 1498, 1510, 1511, 1526, 2070, 2071, 2075, 2076, 2077, 2252, 2258, 2277, 2468, 5600, 5607)}
G_SAME.update({1473: 1473, 2248: 1473, 2249: 1473, 2254: 1473, 2257: 1473, 3165: 1473, 3427: 1473, 3450: 1473,
               4771: 4771, 4571: 4771, 4671: 4771, 4675: 4771, 5209: 4771, 5210: 4771, 5213: 4771, 5216: 4771,
               846: 846, 848: 846, 1438: 1438, 3588: 3588, 3739: 3739, 3757: 3739, 3748: 3748})


def fetch(src: Path):
    src.mkdir(parents=True, exist_ok=True)
    for url, name in SOURCES.values():
        p = src / name
        if not p.exists() or p.stat().st_size < 1000:
            print('скачиваю', name, file=sys.stderr)
            urllib.request.urlretrieve(url, p)
    return {k: src / n for k, (u, n) in SOURCES.items()}


def read_tsv(p):
    with open(p, encoding='utf-8') as f:
        return list(csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE))


def snum(s):
    """'G5055', '5055', '0871a', 'H1254A' → 5055 / 871 / 1254 (без буквы расширенного Стронга)."""
    m = re.search(r'(\d+)', s or '')
    return int(m.group(1)) if m else 0


# ---------- Синодальный со Стронгом ----------

def read_rst(path):
    """{книга: {(глава, стих): [[слово, [номера Стронга]], …]}}; текст вне <w> — тоже слова, без номеров."""
    x = open(path, encoding='utf-8').read()
    out = collections.defaultdict(dict)
    for m in re.finditer(r'<verse osisID="([^"]+)">(.*?)</verse>', x, re.S):
        bk, c, v = m.group(1).split('.')
        body = re.sub(r'<note\b.*?</note>|<title\b.*?</title>', '', m.group(2), flags=re.S)
        body = re.sub(r'</?hi\b[^>]*>', '', body)
        segs = []
        pos = 0
        for w in re.finditer(r'<w lemma="([^"]*)"[^>]*>(.*?)</w>', body, re.S):
            if w.start() > pos:
                segs.append([body[pos:w.start()], []])
            nums = [snum(s) for s in w.group(1).split() if s.startswith('strong:')]
            t = w.group(2)
            lead = re.match(r'^([,.;:!?)]+)\s*', t)          # «Исаии</w><w>,сына» → «Исаии, сына»
            if lead and segs:
                segs.append([lead.group(1), []])
                t = t[lead.end():]
            if segs and segs[-1][0] and not segs[-1][0][-1].isspace() and segs[-1][0][-1] not in '(«-':
                segs.append([' ', []])                       # в разметке слова местами склеены: «…ю</w><w>моему»
            segs.append([t, nums])
            pos = w.end()
        if pos < len(body):
            segs.append([body[pos:], []])
        segs = [[re.sub(r'<[^>]+>', '', t), n] for t, n in segs]
        out[BOOK_OSIS[bk]][(int(c), int(v))] = segs
    return out


def rst_words(segs):
    """Разбить сегменты на слова: [[текст, номера]] → слова с номерами; пунктуацию и пробелы оставить в тексте."""
    words = []
    for t, nums in segs:
        if nums:
            words.append([t, nums])
        else:
            for part in re.split(r'(\s+)', t):
                if part:
                    words.append([part, []])
    return words


# ---------- MACULA ----------

def canon(lang, n):
    return G_SAME.get(n, n) if lang == 'g' else n


# Номер Синодального → номер леммы MACULA, где MACULA ведёт форму под другой леммой (εἶπον → λέγω, לִפְנֵי → פָּנֶה)
G_ALT = {2036: [3004], 2046: [3004], 4483: [3004], 1492: [3708], 2400: [3708], 3700: [3708], 3391: [1520], 2112: [2117],
         3187: [3173], 1700: [1473], 1698: [1473], 1691: [1473], 3364: [3756, 3361], 5124: [3778], 5023: [3778],
         5026: [3778], 5129: [3778], 5127: [3778], 5130: [3778], 5126: [3778], 5025: [3778], 5128: [3778], 5108: [5104]}
H_ALT = {3942: [6440], 3212: [1980], 582: [376], 7125: [7122], 3240: [5117], 2425: [2421], 7462: [7473, 7489]}

G_CONTENT = {'noun', 'verb', 'adj', 'adv', 'num', 'pron', 'intj'}
H_CONTENT = {'noun', 'verb', 'adjective', 'adverb', 'pronoun'}


def macula(rows, lang):
    """{книга: OrderedDict((глава, стих): [строки])} в порядке текста."""
    out = collections.defaultdict(lambda: collections.OrderedDict())
    for r in rows:
        bk, rest = r['ref'].split(' ')
        c, v = map(int, rest.split('!')[0].split(':'))
        out[BOOK_USFM[bk]].setdefault((c, v), []).append(r)
    return out


def tok_num(r, lang):
    return canon(lang, snum(r['strong'] if lang == 'g' else r['strongnumberx']))


def is_content(r, lang):
    return (r['class'] in G_CONTENT) if lang == 'g' else (r['pos'] in H_CONTENT)


# ---------- стихи: оригинал ↔ Синодальный ----------

def _sim(a, b):
    if not a or not b:
        return 0.0
    A, B = collections.Counter(a), collections.Counter(b)
    return 2 * sum((A & B).values()) / (len(a) + len(b))


def align_verses(ok, os_, rk, rs, band=80):
    """Монотонное выравнивание стихов по совпадению номеров Стронга (как выравнивают предложения двух переводов).
    Ходы: 1–1, 1–0, 0–1, 1–2, 2–1. Возвращает [([ключи оригинала], [ключи Синодального], оценка)]."""
    n, m = len(ok), len(rk)
    dp = {(0, 0): 0.0}
    bp = {}
    for i in range(n + 1):
        c = i * m / max(n, 1)
        for j in range(max(0, int(c) - band), min(m, int(c) + band) + 1):
            if i == 0 and j == 0:
                continue
            best, arg = None, None
            cands = []
            if i and j:
                cands.append((1, 1, _sim(os_[i - 1], rs[j - 1])))
            if i:
                cands.append((1, 0, -0.05))
            if j:
                cands.append((0, 1, -0.05))
            if i and j >= 2:
                cands.append((1, 2, _sim(os_[i - 1], rs[j - 2] + rs[j - 1]) - 0.15))
            if i >= 2 and j:
                cands.append((2, 1, _sim(os_[i - 2] + os_[i - 1], rs[j - 1]) - 0.15))
            for di, dj, s in cands:
                p = dp.get((i - di, j - dj))
                if p is not None and (best is None or p + s > best):
                    best, arg = p + s, (di, dj, s)
            if arg:
                dp[(i, j)], bp[(i, j)] = best, arg
    i, j, out = n, m, []
    while i or j:
        di, dj, s = bp[(i, j)]
        out.append(([ok[x] for x in range(i - di, i)], [rk[y] for y in range(j - dj, j)], s))
        i, j = i - di, j - dj
    out.reverse()
    # второй проход: стихи, переставленные в Синодальном (Рим 16:25–27 → 14:24–26)
    lone_o = [k for k, (o, r, s) in enumerate(out) if o and not r]
    lone_r = {k: out[k][1][0] for k, (o, r, s) in enumerate(out) if r and not o}
    oi = {k: i for i, k in enumerate(ok)}
    ri = {k: i for i, k in enumerate(rk)}
    weak = [k for k, (o, r, s) in enumerate(out) if len(o) == 1 and len(r) == 1 and s < 0.3]
    for k in lone_o + weak:
        o = out[k][0][0]
        best = max(lone_r.items(), key=lambda kv: _sim(os_[oi[o]], rs[ri[kv[1]]]), default=None)
        if not best:
            break
        sc = _sim(os_[oi[o]], rs[ri[best[1]]])
        if sc >= 0.35 and (not out[k][1] or (sc >= 0.5 and sc > out[k][2] + 0.2)):
            if out[k][1]:
                out.append(([], out[k][1], 0))       # прежняя пара освободилась
            out[k] = ([o], [best[1]], sc)
            out[best[0]] = ([], [], 0)
            del lone_r[best[0]]
    return [p for p in out if p[0] or p[1]]


# ---------- слова: оригинал ↔ Синодальный ----------

def align_words(O, W, lang):
    """O — строки MACULA группы стихов, W — слова Синодального. → {индекс в O: [индексы в W]}."""
    alt = G_ALT if lang == 'g' else H_ALT
    avail = collections.defaultdict(list)       # номер → индексы слов W
    for wi, (t, nums) in enumerate(W):
        for n in nums:
            n = canon(lang, n)
            avail[n].append(wi)
            for a in alt.get(n, []):
                avail[('alt', a)].append(wi)
    content = [is_content(r, lang) for r in O]
    nums = [tok_num(r, lang) for r in O]
    link = {}
    taken = set()
    lw = max(len(W) - 1, 1)
    lo = max(len(O) - 1, 1)

    def assign(idxs, key):
        cands = [w for w in avail.get(key, []) if (w, key) not in taken]
        if not cands:
            return idxs
        if len(cands) == len(idxs):
            pairs = list(zip(idxs, cands))
        else:
            pairs, used = [], set()
            for i in idxs:
                free = [w for w in cands if w not in used]
                if not free:
                    break
                w = min(free, key=lambda w: abs(w / lw - i / lo))
                used.add(w)
                pairs.append((i, w))
        left = [i for i in idxs if i not in {p[0] for p in pairs}]
        for i, w in pairs:
            if len(W[w][1]) > 1 and not content[i]:
                continue            # «сотворил» размечено H1254 и H853 — частице את слово не отдаём
            link.setdefault(i, []).append(w)
            taken.add((w, key))
        return left

    by_num = collections.defaultdict(list)
    for i, n in enumerate(nums):
        if n:
            by_num[n].append(i)
    rest = {}
    for n, idxs in by_num.items():
        left = assign(idxs, n)
        if left:
            rest[n] = left
    for n, idxs in rest.items():
        assign(idxs, ('alt', n))
    return link


# ---------- транслитерация русскими буквами ----------

STRESS = '́'
GR_VOW = set('αεηιουω')
GR_DI = {'αι': 'ай', 'ει': 'эй', 'οι': 'ой', 'υι': 'юй', 'αυ': 'ау', 'ευ': 'эу', 'ηυ': 'эу', 'ου': 'у'}
GR_1 = {'α': 'а', 'β': 'б', 'γ': 'г', 'δ': 'д', 'ε': 'е', 'ζ': 'дз', 'η': 'э', 'θ': 'т', 'ι': 'и', 'κ': 'к', 'λ': 'л',
        'μ': 'м', 'ν': 'н', 'ξ': 'кс', 'ο': 'о', 'π': 'п', 'ρ': 'р', 'σ': 'с', 'ς': 'с', 'τ': 'т', 'υ': 'ю', 'φ': 'ф',
        'χ': 'х', 'ψ': 'пс', 'ω': 'о'}


def translit_greek(word):
    """λόγος → ло́гос, Τετέλεσται → тете́лестай, ὑπέρ → хюпе́р (эразмово чтение, ударение — знаком над гласной)."""
    d = unicodedata.normalize('NFD', word.lower())
    units = []          # [буквы, ударение, придыхание]
    for ch in d:
        if ch in '́̀͂':
            if units:
                units[-1][1] = True
        elif ch == '̔':
            if units:
                units[-1][2] = True
        elif ch in '̓̈ͅ':
            continue
        elif ch in GR_1:
            units.append([ch, False, False])
    out = []
    i = 0
    while i < len(units):
        a = units[i]
        pair = a[0] + units[i + 1][0] if i + 1 < len(units) else ''
        if pair in GR_DI:
            b = units[i + 1]
            s = GR_DI[pair]
            rough = a[2] or b[2]
            stress = a[1] or b[1]
            i += 2
        else:
            s = GR_1[a[0]]
            rough, stress = a[2], a[1]
            nxt = units[i + 1][0] if i + 1 < len(units) else ''
            if a[0] == 'γ' and nxt in 'γκξχ':
                s = 'н'
            i += 1
        if s[0] == 'е' and (not out or out[-1][-1:] in 'аеиоуэюяй' + STRESS):
            s = 'э' + s[1:]
        if rough:
            s = ('р' if s == 'р' else 'х' + s)
        if stress:
            k = next((j for j, c in enumerate(s) if c in 'аеиоуэюя'), None)
            if k is not None:
                s = s[:k + 1] + STRESS + s[k + 1:]
        out.append(s)
    res = ''.join(out)
    if sum(1 for u in out if any(c in 'аеиоуэюя' for c in u)) <= 1:
        res = res.replace(STRESS, '')        # в односложном слове ударение не ставим
    return res


HE_MAP = [('p̄', 'ф'), ('āyw', 'ав'), ('âyw', 'ав'), ('ayi', 'аи'), ('āyi', 'аи'), ('iy', 'и'), ('îy', 'и'), ('ay', 'ай'), ('āy', 'ай'), ('ey', 'ей'), ('êy', 'ей'), ('ōy', 'ой'), ('ûy', 'уй'),
          ('ʾ', ''), ('ʿ', ''), ('ə', 'е'), ('ĕ', 'е'), ('ă', 'а'), ('ŏ', 'о'), ('ā', 'а'), ('ē', 'е'), ('ī', 'и'), ('ō', 'о'),
          ('ū', 'у'), ('ê', 'е'), ('î', 'и'), ('ô', 'о'), ('û', 'у'), ('â', 'а'), ('ᵃ', 'а'), ('ệ', 'е'),
          ('b', 'б'), ('ḇ', 'в'), ('g', 'г'), ('ḡ', 'г'), ('d', 'д'), ('ḏ', 'д'), ('h', 'х'), ('w', 'в'), ('z', 'з'),
          ('ḥ', 'х'), ('ṭ', 'т'), ('y', 'й'), ('k', 'к'), ('ḵ', 'х'), ('l', 'л'), ('m', 'м'), ('n', 'н'), ('s', 'с'),
          ('p', 'п'), ('ṣ', 'ц'), ('q', 'к'), ('r', 'р'), ('ś', 'с'), ('š', 'ш'), ('t', 'т'), ('ṯ', 'т'),
          ('a', 'а'), ('e', 'е'), ('i', 'и'), ('o', 'о'), ('u', 'у'), ('–', '-'), ('̱', ''), ('̄', '')]


def translit_hebrew(lat):
    """Латинская транслитерация MACULA → русские буквы: bərēʾšiyṯ → берешит, ʾĕlōhiym → элохим."""
    s = unicodedata.normalize('NFC', lat.lower())
    s = re.sub(r'([aeiouāēīōūêîôûâ])h(?=$|[\s–-])', r'\1', s)     # конечное h не читается: yahweh → яхве
    out = ''
    i = 0
    while i < len(s):
        for a, b in HE_MAP:
            if s.startswith(a, i):
                out += b
                i += len(a)
                break
        else:
            out += s[i] if not s[i].isascii() or s[i] in "-' " else ''
            i += 1
    out = re.sub(r'(^|[\s-])е', r'\1э', out)
    out = re.sub(r'([аеиоуэ])е', r'\1э', out)
    out = re.sub(r'(^|[\s-])йи', r'\1и', out)
    out = re.sub(r'й([ау])', lambda m: {'а': 'я', 'у': 'ю'}[m.group(1)], out)
    return out


# ---------- форма слова ----------

G_FEATS = ('class', 'tense', 'voice', 'mood', 'person', 'number', 'gender', 'case', 'degree')
H_FEATS = ('pos', 'stem', 'type', 'person', 'gender', 'number', 'state')


def morph_key(r, lang):
    feats = G_FEATS if lang == 'g' else H_FEATS
    return (r['morph'],) + tuple(r[f] for f in feats)


# ---------- краткие значения ----------

def read_brief(path):
    """TBESG / TBESH: {номер без нуля и буквы: [(полный номер, лемма, глосса, первичная?)]}."""
    out = collections.defaultdict(list)
    for line in open(path, encoding='utf-8'):
        p = line.rstrip('\n').split('\t')
        if len(p) > 6 and re.match(r'^[GH]\d{4}[a-zA-Z]?$', p[0]):
            primary = bool(re.match(r'^[GH]\d{4}[A-Za-z]? =$', p[1].strip()))
            out[snum(p[0])].append((p[0], p[3], p[6].strip(), primary))
    return out


def form_key(s):
    """Одна форма — без различия заглавной буквы и тяжёлого/острого ударения (ἐστὶν = ἐστίν)."""
    s = unicodedata.normalize('NFD', s.lower()).replace('\u0300', '\u0301')
    return unicodedata.normalize('NFC', s)


def plain(s):
    """Сравнение лемм без огласовок и знаков ударения."""
    return ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))


def brief_gloss(brief, lang, strong, lemma, fallback):
    """Краткое английское значение для перевода на русский: точный номер → основная статья → та же лемма → глосса MACULA."""
    n = snum(strong)
    cands = brief.get(n, [])
    letter = re.sub(r'^\d+', '', strong or '').lower()
    pref = [c for c in cands if letter and c[0][-1:].lower() == letter] or cands
    same = [c for c in pref if plain(c[1]) == plain(lemma)] or [c for c in cands if plain(c[1]) == plain(lemma)]
    prim = [c for c in same if c[3]] or same
    if prim and n:
        return prim[0][2]
    return fallback


def read_ru(path):
    """data/orig-src/gloss-ru-<g|h>.tsv: ключ \\t английская глосса \\t русское значение."""
    out = {}
    if path.exists():
        for line in open(path, encoding='utf-8'):
            p = line.rstrip('\n').split('\t')
            if len(p) >= 3 and p[2].strip():
                out[p[0]] = p[2].strip()
    return out


# ---------- сборка ----------

# Слова Синодального, которые словарь разбирает не так, как они стоят в Библии
RU_FIX = {'господа': 'господь', 'господу': 'господь', 'господом': 'господь', 'господе': 'господь', 'господень': 'господний'}
RU_FUNC = {'NPRO', 'PREP', 'CONJ', 'PRCL'}
RU_WORD = re.compile(r'[А-Яа-яЁё]+(?:-[А-Яа-яЁё]+)*')
PLACES_MAX = 7000      # чаще — служебное слово: число есть, списка мест нет


def lex_key(r, lang):
    return (r['strong'] if lang == 'g' else r['strongnumberx'], r['lemma'])


def wid(xmlid, lang):
    """Номер слова MACULA → (книга, глава, стих, слово с 0). Греческий n40001002014, еврейский 010010110091 (+ морфема)."""
    s = xmlid.lstrip('no')
    if len(s) < 11:
        return None
    return int(s[0:2]), int(s[2:5]), int(s[5:8]), int(s[8:11]) - 1


def build(paths, out: Path):
    import pymorphy3
    morph_ru = pymorphy3.MorphAnalyzer()
    norm_cache = {}

    def ru_norm(text):
        """«Господа» → «господь», «ты Господь» → «господь»: начальная форма, без служебных слов рядом со значимым."""
        words = RU_WORD.findall(text)
        if not words:
            return ''
        res = []
        for w in words:
            k = w.lower()
            if k not in norm_cache:
                p = morph_ru.parse(k)[0]
                norm_cache[k] = (RU_FIX.get(k) or RU_FIX.get(p.normal_form) or p.normal_form, p.tag.POS in RU_FUNC)
            res.append(norm_cache[k])
        main = [n for n, f in res if not f]
        return ' '.join(main or [n for n, f in res])

    rst = read_rst(paths['rst'])
    sys.path.insert(0, str(ROOT / 'tools'))
    import bible_data
    reader = bible_data.parse(ROOT / 'data' / 'bibles' / 'RussianSynodalBible.xml')
    src = {'g': macula(read_tsv(paths['greek']), 'g'), 'h': macula(read_tsv(paths['hebrew']), 'h')}
    brief = {'g': read_brief(paths['tbesg']), 'h': read_brief(paths['tbesh'])}
    gl_ru = {l: read_ru(ROOT / 'data' / 'orig-src' / f'gloss-ru-{l}.tsv') for l in 'gh'}

    out.mkdir(parents=True, exist_ok=True)
    report = {'books': {}, 'gloss_missing': {}}
    lex = {'g': {}, 'h': {}}          # ключ → индекс
    lexrows = {'g': [], 'h': []}
    lexen = {'g': collections.defaultdict(collections.Counter), 'h': collections.defaultdict(collections.Counter)}
    morphs = {'g': {}, 'h': {}}
    places = {'g': collections.defaultdict(list), 'h': collections.defaultdict(list)}
    fidx = {'g': collections.defaultdict(dict), 'h': collections.defaultdict(dict)}   # формы слова: ключ → номер
    ftab = {'g': collections.defaultdict(list), 'h': collections.defaultdict(list)}   # [написание, чтение]
    renders = {'g': collections.defaultdict(collections.Counter), 'h': collections.defaultdict(collections.Counter)}
    caps = {'g': collections.defaultdict(collections.Counter), 'h': collections.defaultdict(collections.Counter)}

    def lex_id(r, lang):
        k = lex_key(r, lang)
        if k not in lex[lang]:
            lex[lang][k] = len(lexrows[lang])
            tr = translit_greek(r['lemma']) if lang == 'g' else ''
            lexrows[lang].append({'lemma': r['lemma'], 'strong': k[0], 'tr': tr, 'n': 0, 'pos': r['class'] if lang == 'g' else r['pos'],
                                  'proper': r['type'] == 'proper'})
        i = lex[lang][k]
        lexrows[lang][i]['n'] += 1
        lexen[lang][i][(r['gloss'] if lang == 'g' else r['english']) or r['gloss']] += 1
        if lang == 'h' and r['transliteration']:
            lexrows[lang][i].setdefault('tr_src', collections.Counter())[r['transliteration']] += 1
        return i

    def morph_id(r, lang):
        k = morph_key(r, lang)
        if k not in morphs[lang]:
            morphs[lang][k] = len(morphs[lang])
        return morphs[lang][k]

    for lang in 'gh':
        for b, verses in src[lang].items():
            okeys = list(verses.keys())
            rkeys = sorted(rst[b].keys())
            os_ = [[tok_num(r, lang) for r in verses[k]] for k in okeys]
            rs_ = [[canon(lang, n) for _, ns in rst[b][k] for n in ns] for k in rkeys]
            groups = align_verses(okeys, os_, rkeys, rs_)
            vout, syn = {}, {}
            rmap, rtext = reader_map(rst[b], reader.get(b, {}))
            refmap = {}
            stat = collections.Counter()
            for ok, rk, score in groups:
                rk_ru = list(dict.fromkeys(rmap[x][0] for x in rk if x in rmap))
                for k in ok:
                    if ['%d:%d' % k] != rk_ru:
                        syn['%d:%d' % k] = rk_ru
                O = [(k, r) for k in ok for r in verses[k]]
                W, wkey = [], []
                for k in rk:
                    ws = rst_words(rst[b][k])
                    W += ws
                    rkey, off = rmap.get(k, ('', 0))
                    wkey += [(rkey, i + off) for i in range(len(ws))]
                link = align_words([r for _, r in O], W, lang) if W else {}
                # слова оригинала: греческое слово — одна строка, еврейское — морфемы с одним номером слова
                per_verse = collections.OrderedDict()
                for oi, (k, r) in enumerate(O):
                    wno = int(r['ref'].split('!')[1].rstrip('ab') or 0) if lang == 'h' else len(per_verse.get(k, {}))
                    per_verse.setdefault(k, collections.OrderedDict()).setdefault(wno, []).append((oi, r))
                for k, words in per_verse.items():
                    vk = '%d:%d' % k
                    arr = []
                    for wi, (wno, parts) in enumerate(words.items()):
                        text = ''.join(r['text'] for _, r in parts)
                        after = parts[-1][1]['after']
                        if lang == 'g':
                            tr = translit_greek(text)
                        else:
                            tr = translit_hebrew(''.join(r['transliteration'] for _, r in parts))
                        linked = sorted({w for oi, _ in parts for w in link.get(oi, [])})
                        ru = ' '.join(W[w][0] for w in linked)
                        prt = []
                        for oi, r in parts:
                            li = lex_id(r, lang)
                            mi = morph_id(r, lang)
                            role = r['role'] if lang == 'g' else ''
                            refs = (r['referent'] or r['subjref']) if lang == 'g' else r['participantref']
                            prt.append([li, mi, role, refs, r['text'] if lang == 'h' else ''])
                            refmap[r['xml:id']] = (vk, wi)
                            stat['content' if is_content(r, lang) else 'func'] += 1
                            if is_content(r, lang) and link.get(oi):
                                stat['content_linked'] += 1
                            # место слова и как переведено
                            lw = link.get(oi, [])
                            rtx = ' '.join(W[w][0] for w in lw)
                            rn = ru_norm(rtx)
                            if rn:
                                renders[lang][li][rn] += 1
                                for w in lw:
                                    t = W[w][0]
                                    first = wkey[w][1] == 0 or not any(RU_WORD.search(W[x][0]) for x in range(w) if wkey[x][0] == wkey[w][0])
                                    if t[:1].isupper() and not first:
                                        caps[lang][li][rn] += 1
                            sk = wkey[lw[0]][0] if lw else (rk_ru[0] if rk_ru else '')
                            # форма слова, как написана здесь (20.7.6: «Места по форме»): греческое — всё слово, еврейское — эта часть
                            ftext = text if lang == 'g' else r['text']
                            ftr = tr if lang == 'g' else translit_hebrew(r['transliteration'])
                            fkey = form_key(ftext)
                            fi = fidx[lang][li].setdefault(fkey, len(fidx[lang][li]))
                            if fi == len(ftab[lang][li]):
                                ftab[lang][li].append([ftext, ftr])
                            places[lang][li].append([b, k[0], k[1], wi, mi, rn, sk, [wkey[w][1] for w in lw if wkey[w][0] == sk], fi])
                        arr.append([text, tr, ru, prt, after if after not in (' ', '') else ''])
                    vout[vk] = arr
            # ссылки «кого обозначает» → «глава:стих:слово»
            for vk, arr in vout.items():
                for w in arr:
                    for p in w[3]:
                        if p[3]:
                            keys = []
                            for x in p[3].replace(';', ' ').split():
                                x = x.split(':')[-1]
                                hit = refmap.get(('n' if lang == 'g' else 'o') + x) or refmap.get(x)
                                if not hit and lang == 'h':
                                    hit = refmap.get('o' + x[:11] + '1')
                                if hit:
                                    keys.append('%s:%d' % hit)
                            p[3] = ' '.join(dict.fromkeys(keys))
            for vk, arr in vout.items():
                for w in arr:
                    for p in w[3]:
                        while p and p[-1] in ('', None) and len(p) > 2:
                            p.pop()
                    while w[-1] == '':
                        w.pop()
            data = {'l': lang, 'v': vout}
            if syn:
                data['s'] = syn
            write(out / f'b{b}.json', data)
            write(out / f'r{b}.json', rtext)
            report['books'][USFM[b - 1]] = {'verses': len(vout), 'moved': len(syn),
                                             'content_linked': round(stat['content_linked'] / max(1, stat['content']), 3)}

    # словари и места
    for lang in 'gh':
        rows = []
        ru = gl_ru[lang]
        missing = []
        for i, x in enumerate(lexrows[lang]):
            fb = lexen[lang][i].most_common(1)[0][0] if lexen[lang][i] else ''
            en = brief_gloss(brief[lang], lang, x['strong'], x['lemma'], fb)
            key = '%s|%s' % (x['strong'], x['lemma'])
            x['en'] = en
            top = renders[lang][i].most_common(12)
            x['ru'] = ru.get(key, '')
            if not x['ru'] and x['proper'] and top:
                x['ru'] = top[0][0][:1].upper() + top[0][0][1:]       # имя — как в Синодальном
            if not x['ru']:
                missing.append([key, en, fb])
            if lang == 'h':
                x['tr'] = translit_hebrew(x['tr_src'].most_common(1)[0][0] if x.get('tr_src') else '')
            tops = [[(f[:1].upper() + f[1:]) if caps[lang][i][f] * 2 > c else f, c] for f, c in top]
            rows.append([x['lemma'], x['tr'], strong_label(lang, x['strong']), x['ru'], x['n'], x['pos'], tops,
                         sum(renders[lang][i].values())])
            # места: «как переведено» — номер в tops
            idx = {f: k for k, (f, _) in enumerate(top)}
            for p in places[lang][i]:
                p[5] = idx.get(p[5], -1 if p[5] else -2)
        write(out / f'lex-{lang}.json', rows)
        report['gloss_missing'][lang] = len(missing)
        miss_path = ROOT / 'data' / 'orig-src' / f'gloss-todo-{lang}.tsv'
        if missing:
            miss_path.parent.mkdir(parents=True, exist_ok=True)
            miss_path.write_text(''.join('\t'.join(m) + '\n' for m in missing), encoding='utf-8')
        elif miss_path.exists():
            miss_path.unlink()
        mlist = [list(k) for k, _ in sorted(morphs[lang].items(), key=lambda kv: kv[1])]
        write(out / f'morph-{lang}.json', mlist)
        shards = collections.defaultdict(dict)
        for li, pl in places[lang].items():
            if len(pl) <= PLACES_MAX:
                shards[li % 64][str(li)] = [p[:9] for p in pl]
                shards[li % 64]['f' + str(li)] = ftab[lang][li]
        for k in range(64):
            write(out / f'c-{lang}-{k}.json', shards.get(k, {}))
    write(out / 'report.json', report, indent=1)
    return report


def _ru_words(t):
    return RU_WORD.findall(t.lower().replace('ё', 'е'))


def reader_map(rst_b, ru_b):
    """Синодальный со Стронгом ↔ Синодальный формы (data/bibles/RussianSynodalBible.xml): номера местами расходятся
    (Быт 31:55, Исх 8:29–32…). Стихи сопоставляются по словам. → ({стих RST: (стих формы, сдвиг слова)}, {стих формы: слова})"""
    rk = sorted(rst_b)
    uk = sorted((c, v) for c, vs in ru_b.items() for v in vs)
    if not uk:
        return {k: ('%d:%d' % k, 0) for k in rk}, {'%d:%d' % k: [t for t, _ in rst_words(rst_b[k])] for k in rk}
    rw = [_ru_words(''.join(t for t, _ in rst_b[k])) for k in rk]
    uw = [_ru_words(ru_b[c][v]) for c, v in uk]
    rmap, text = {}, {}
    for a, u, _ in align_verses(rk, rw, uk, uw, band=40):
        if not a or not u:
            continue
        key = '%d:%d' % u[0]
        for k in a:
            words = [t for t, _ in rst_words(rst_b[k])]
            seq = text.setdefault(key, [])
            if seq:
                seq.append(' ')
            rmap[k] = (key, len(seq))
            seq += words
    return rmap, text


def strong_label(lang, s):
    m = re.match(r'(\d+)([a-zA-Z]?)', s or '')
    return '%s%d%s' % ('G' if lang == 'g' else 'H', int(m.group(1)), m.group(2).lower()) if m and int(m.group(1)) else ''


def write(path, data, indent=None):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':') if indent is None else None, indent=indent)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.expanduser('~/.cache/crosspect-orig'))
    ap.add_argument('--out', default=str(ROOT / 'data' / 'orig'))
    a = ap.parse_args()
    rep = build(fetch(Path(a.src)), Path(a.out))
    print(json.dumps(rep['gloss_missing']), file=sys.stderr)


if __name__ == '__main__':
    main()
