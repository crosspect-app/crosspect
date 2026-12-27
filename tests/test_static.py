"""Проверки исходников: синтаксис и «сырые» невидимые символы."""
import pathlib
import re
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = sorted((ROOT / "js").glob("*.js")) + sorted((ROOT / "js").glob("*.mjs")) + [ROOT / "css" / "style.css", ROOT / "css" / "calendar.css", ROOT / "index.html"]
FILES += sorted((ROOT / "bible").glob("*.*"))   # страница Библии (этап 20.7.1)
FILES += sorted((ROOT / "outlines").glob("*.*"))   # «Конспекты» (этап 11.2)
BAD = {" ": "U+00A0", "­": "U+00AD", " ": "U+2028", " ": "U+2029"}


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.name)
def test_no_raw_invisible_chars(path):
    text = path.read_text(encoding="utf-8")
    found = [name for ch, name in BAD.items() if ch in text]
    assert not found, f"в {path.name} «сырые» символы {found}: писать их нужно экранированными"


@pytest.mark.skipif(shutil.which("node") is None, reason="нет node")
@pytest.mark.parametrize("path", sorted((ROOT / "js").glob("*.js")) + sorted((ROOT / "js").glob("*.mjs")) + sorted((ROOT / "bible").glob("*.js")) + sorted((ROOT / "outlines").glob("*.js")), ids=lambda p: p.name)
def test_js_syntax(path):
    r = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


def test_index_lists_every_script_once():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    for f in (ROOT / "js").glob("*.js"):
        assert index.count(f'src="js/{f.name}?v=') == 1, f"{f.name} должен подключаться ровно один раз"


def test_function_names_are_unique():
    """Модули делят одну область видимости: вторая функция с тем же именем молча заменяет первую (25 декабря 2026 так сломались часы `fmtTime`)."""
    seen, dup = {}, []
    for f in sorted((ROOT / "js").glob("*.js")):
        for name in re.findall(r"^(?:async )?function (\w+)", f.read_text(encoding="utf-8"), re.M):
            if name in seen:
                dup.append((name, seen[name], f.name))
            seen[name] = f.name
    assert not dup, dup


def test_cloud_api_has_everything_the_form_calls():
    """Подмена облака в тестах может уметь больше настоящего: каждая функция, которую зовёт форма, должна быть в cloud-api.mjs (этап 11.8)."""
    api = (ROOT / "js" / "cloud-api.mjs").read_text("utf-8")
    body = api[api.index("export function createCloudAPI"):]
    have = set(re.findall(r"^    (?:async )?(\w+)\(", body, re.M)) | set(re.findall(r"^    (\w+)(?:,|:)", body, re.M))
    calls = set()
    for f in (ROOT / "js").glob("*.js"):
        src = re.sub(r"/\*.*?\*/|//[^\n]*", "", f.read_text("utf-8"), flags=re.S)
        calls |= set(re.findall(r"cloud\.api\.(\w+)\(", src))
        if "const api = cloud.api" in src:
            calls |= set(re.findall(r"(?<![\w.])api\.(\w+)\(", src))
    missing = calls - have - {"explain"}
    assert "myOutlines" in calls and not missing, missing
