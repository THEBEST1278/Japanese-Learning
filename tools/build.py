#!/usr/bin/env python3
"""Build the data files for the Nihongo Dojo website.

Scans the course folder (Japanese-日本語/), converts the Word documents to HTML,
turns the Excel dictionaries into searchable data, and writes everything as
small JavaScript files under site/data/ so the site works both from a web
server and when index.html is opened straight from disk.

Usage:  python3 tools/build.py      (needs pandoc and openpyxl)
"""
import base64
import hashlib
import json
import mimetypes
import re
import subprocess
import tempfile
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
PACK = "Japanese-日本語"
BASE = ROOT / PACK
OUT = ROOT / "site" / "data"


def natkey(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", str(s))]


def rel(p: Path) -> str:
    return p.relative_to(ROOT).as_posix()


def iid(p: Path) -> str:
    return hashlib.sha1(rel(p).encode()).hexdigest()[:10]


def files(folder, pattern="*"):
    d = BASE / folder
    return sorted((f for f in d.glob(pattern) if f.is_file()), key=lambda f: natkey(f.name))


def num(name):
    m = re.search(r"(\d+)", name)
    return int(m.group(1)) if m else 0


DOCS = {}  # id -> html


def doc_html(path: Path) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        html = subprocess.run(
            ["pandoc", str(path), "-t", "html", "--wrap=none", f"--extract-media={tmp}"],
            check=True, capture_output=True, text=True,
        ).stdout

        def inline(m):
            src = m.group(1)
            f = Path(src)
            if not f.is_file():
                return m.group(0)
            mime = mimetypes.guess_type(f.name)[0] or "image/png"
            if f.suffix.lower() in (".emf", ".wmf"):
                return ""  # browsers can't show these
            data = base64.b64encode(f.read_bytes()).decode()
            return f'src="data:{mime};base64,{data}"'

        html = re.sub(r'src="([^"]+)"', inline, html)
    # tidy: drop empty paragraphs and inline styles that fight the theme
    html = re.sub(r"<p>(\s|&nbsp;| )*</p>\n?", "", html)
    html = re.sub(r' style="[^"]*"', "", html)
    return html


def item(path: Path, title, kind=None, **extra):
    ext = path.suffix.lower()
    kind = kind or {".mp3": "audio", ".pdf": "pdf", ".docx": "doc", ".gif": "image",
                    ".jpg": "image", ".xlsx": "file"}.get(ext, "file")
    it = {"id": iid(path), "title": title, "type": kind, "src": rel(path)}
    if kind == "doc":
        DOCS[it["id"]] = doc_html(path)
    xp = {"audio": 10, "pdf": 15, "doc": 15, "image": 10, "lesson": 15, "exam": 50}.get(kind, 10)
    it["xp"] = xp
    it.update(extra)
    return it


# ---------------------------------------------------------------- modules
STORIES = {
    "SarukaniGassen": ("Saru Kani Gassen", "さるかにがっせん", "The Crab and the Monkey"),
    "ShitarakiriSuzume": ("Shitakiri Suzume", "したきりすずめ", "The Tongue-Cut Sparrow"),
    "TsurunoOngaeshi": ("Tsuru no Ongaeshi", "つるのおんがえし", "The Grateful Crane"),
    "NezuminoYomeiri": ("Nezumi no Yomeiri", "ねずみのよめいり", "The Mouse's Wedding"),
    "HansakaJiisan": ("Hanasaka Jiisan", "はなさかじいさん", "The Old Man Who Made Trees Bloom"),
    "Momotaro": ("Momotarō", "ももたろう", "The Peach Boy"),
    "Issunboushi": ("Issun-bōshi", "いっすんぼうし", "The One-Inch Boy"),
    "Kaguyahime": ("Kaguya-hime", "かぐやひめ", "The Bamboo Princess"),
    "Kasazizou": ("Kasa Jizō", "かさじぞう", "The Straw-Hat Jizō"),
    "OmusubiKororin": ("Omusubi Kororin", "おむすびころりん", "The Rolling Rice Ball"),
    "Urashimatarou": ("Urashima Tarō", "うらしまたろう", "Urashima and the Sea Palace"),
}

GRAMMAR_TITLES = {
    "12 lecciones completas": "12 Complete Lessons",
    "Advervios": "Adverbs",
    "Comparaciones y superlativos": "Comparisons & Superlatives",
    "Conjunciones": "Conjunctions",
    "Contadores": "Counters",
    "Convinacion de verbos": "Combining Verbs",
    "Expreciones utiles": "Useful Expressions",
    "Forma potencial": "Potential Form",
    "Interrogativos": "Question Words",
    "Ko-So-A-Do Kotoba": "Ko-So-A-Do Words",
    "Leeme si puedes xD": "Read Me If You Can",
    "Numeros": "Numbers",
    "Particulas Japonesas": "Japanese Particles",
    "Revision de Gramatica Basica": "Basic Grammar Review",
    "Tiempo Continuo (Gerundio)": "Continuous Tense (-te iru)",
    "Vervos Complementarios": "Auxiliary Verbs",
}

GRAMMAR_ORDER = [
    "Leeme si puedes xD", "Particulas Japonesas", "Numeros", "Contadores", "Interrogativos",
    "Ko-So-A-Do Kotoba", "Advervios", "Conjunciones", "Expreciones utiles",
    "Tiempo Continuo (Gerundio)", "Forma potencial", "Vervos Complementarios",
    "Convinacion de verbos", "Comparaciones y superlativos", "12 lecciones completas",
    "Revision de Gramatica Basica",
]


def m_intro():
    d = "01-Introduccion y escritura/01-Introduccion y escritura"
    s = "01-Introduccion y escritura/02-Silabarios"
    return {
        "id": "intro", "stage": "write", "icon": "筆", "title": "Introduction to Writing",
        "jp": "はじめに", "desc": "How Japanese writing works: hiragana, katakana and kanji, plus printable charts.",
        "items": [
            item(BASE / d / "Introduccion.docx", "Introduction to Japanese"),
            item(BASE / s / "Hiragana.pdf", "Hiragana chart", note="ひらがな"),
            item(BASE / s / "Katakana.pdf", "Katakana chart", note="カタカナ"),
            item(BASE / d / "Escritura Para Imprimir.docx", "Printable writing practice"),
            {"id": "kana-quiz-h", "title": "Hiragana challenge (score 80%+)", "type": "practice",
             "route": "#/practice/kana/hiragana", "xp": 25},
            {"id": "kana-quiz-k", "title": "Katakana challenge (score 80%+)", "type": "practice",
             "route": "#/practice/kana/katakana", "xp": 25},
        ],
    }


def m_stories():
    items = []
    for f in files("01-Introduccion y escritura/03-Cuentos para aprender Kana", "*.pdf"):
        key = re.sub(r"^\d+_|-$", "", f.stem)
        name, kana, en = STORIES.get(key, (key, "", ""))
        items.append(item(f, name, note=f"{kana} · {en}"))
    return {"id": "stories", "stage": "write", "icon": "話", "title": "Folk Tales in Kana",
            "jp": "むかしばなし", "desc": "Classic Japanese folk tales written in kana. Read them aloud to make kana stick.",
            "items": items}


def m_anna():
    items = [item(f, f"Lesson {num(f.name)}") for f in files("02-Cursos NHK/01-Hablemos en japones - Anna/Lecciones", "*.mp3")]
    book = item(BASE / "02-Cursos NHK/01-Hablemos en japones - Anna/Libro de ayuda.pdf", "Companion book")
    return {"id": "anna", "stage": "listen", "icon": "耳", "title": "Let's Speak Japanese — Anna",
            "jp": "アンナの日本語", "desc": "NHK audio course following Anna in Japan. 48 short lessons with Spanish explanations.",
            "book": book, "items": items}


def m_cuong():
    d = "02-Cursos NHK/02-Hablemos en Japonès con la NHK/Hablemos en Japones con la NHK audio"
    items = []
    for f in files(d, "*.mp3"):
        items.append(item(f, "Skills test" if "Skills" in f.name else f"Lesson {num(f.name)}"))
    book = item(BASE / "02-Cursos NHK/02-Hablemos en Japonès con la NHK/Hablemos en Japones con la NHK.pdf", "Course textbook")
    return {"id": "cuong", "stage": "listen", "icon": "声", "title": "Let's Speak Japanese with NHK — Cuong",
            "jp": "クォンの日本語", "desc": "NHK's 50-lesson course with Cuong, a student in Japan. Ends with a skills test.",
            "book": book, "items": items}


def m_yasashii():
    d = "02-Cursos NHK/Nhk Yasashii Nihongo"
    audio = {num(f.name): f for f in files(d + "/audio", "*.mp3")}
    items = []
    for g in files(d + "/lecciones", "*.gif"):
        n = num(g.name)
        extra = {"image": rel(g)}
        a = audio.get(n)
        if a:
            it = item(a, f"Lesson {n}", kind="lesson", **extra)
        else:
            it = item(g, f"Lesson {n}", kind="lesson", **extra)
            it["src"] = None
        items.append(it)
    return {"id": "yasashii", "stage": "listen", "icon": "優", "title": "Yasashii Nihongo",
            "jp": "やさしい日本語", "desc": "126 NHK lessons — each with an illustrated lesson card and its audio.",
            "items": items}


def m_miamor():
    d = "02-Cursos NHK/04-NHK Japón Mi Amor (2008)"
    items = [item(f, f"Lesson {num(f.name)}") for f in files(d + "/Audio", "*.mp3")]
    book = item(BASE / d / "NHK Japón Mi Amor - Libro de Texto.pdf", "Textbook")
    return {"id": "miamor", "stage": "listen", "icon": "愛", "title": "Japan, My Love",
            "jp": "ニッポンへようこそ", "desc": "100 NHK lessons with fewer explanations — use it as a test of everything you've heard so far.",
            "book": book, "items": items}


def m_grammar():
    d = "03-Material de Estudio/Gramatica/Gramatica basica"
    fs = {f.stem: f for f in files(d, "*.docx")}
    order = GRAMMAR_ORDER + [k for k in sorted(fs) if k not in GRAMMAR_ORDER]
    items = [item(fs[k], GRAMMAR_TITLES.get(k, k)) for k in order if k in fs]
    return {"id": "grammar", "stage": "study", "icon": "文", "title": "Basic Grammar",
            "jp": "ぶんぽう", "desc": "Particles, numbers, counters, verb forms and more — readable right here.",
            "items": items}


def m_marugoto():
    levels = {"1": "A1", "2": "A2-1", "3": "A2-2", "4": "A2-B1", "5": "B1-1"}
    items = []
    for f in files("03-Material de Estudio/Gramatica/Lecciones completas", "*.pdf"):
        items.append(item(f, f"Marugoto Grammar {levels.get(f.name[0], f.stem)}"))
    return {"id": "marugoto", "stage": "study", "icon": "丸", "title": "Marugoto Grammar Books",
            "jp": "まるごと", "desc": "Full grammar books from the Marugoto series, from A1 to B1.",
            "items": items}


def m_vocab():
    d = "03-Material de Estudio/Vocabulario"
    return {"id": "vocab", "stage": "study", "icon": "語", "title": "Vocabulary",
            "jp": "ごい", "desc": "Core vocabulary lists. Then drill words with flashcards in Practice.",
            "items": [
                item(BASE / d / "Lista de Vocavulario.docx", "Vocabulary list"),
                item(BASE / d / "Lista de Nombres de Paises.docx", "Country names"),
                {"id": "flash-words", "title": "Flashcards: finish a 20-card deck", "type": "practice",
                 "route": "#/practice/cards/words", "xp": 25},
            ]}


def kanji_book(n):
    d = f"03-Material de Estudio/Kanji/01- Kanjis Basicos/Mi Amigo Kanji - {n}"
    items = []
    names = {"1": "About this book", "2": "Study material", "3": "Kanji translations", "4": None}
    for f in files(d, "*.pdf"):
        k = f.name.strip()[0]
        t = names.get(k)
        if t is None:
            t = "Kanji cards" if "Cartas" in f.name else "Exercises"
        items.append(item(f, t))
    for f in files(d + "/Cartas - Elaboradas para contribuir al estudio de este material", "*.pdf"):
        items.append(item(f, "Kanji card index"))
    for f in files(d + "/Repaso", "*.pdf"):
        m = re.search(r"Ud?n?i?d?\.?\s*1 a la (?:Ud|Uni)\.\s*(\d+)", f.name)
        upto = m.group(1) if m else num(f.name)
        items.append(item(f, f"Review: units 1–{upto}", note="Do this after finishing unit " + str(upto)))
    return {"id": f"kanji{n}", "stage": "study", "icon": ["一", "二", "三"][int(n) - 1],
            "title": f"My Friend Kanji {n}", "jp": f"かんじ {n}",
            "desc": "Basic kanji workbook. Print the study pages if you can and fill them in by hand.",
            "items": items}


def m_kanji_more():
    r = "03-Material de Estudio/Kanji/02- Kanjis Radicales"
    return {"id": "radicals", "stage": "study", "icon": "部", "title": "Radicals & Complete Kanji",
            "jp": "ぶしゅ", "desc": "Learn the building blocks of kanji, then work through the complete kanji book (2,000+).",
            "items": [
                item(BASE / r / "Explicacion de los Radicales .docx", "What are radicals?"),
                item(BASE / r / "Lista de Radicales.docx", "List of radicals"),
                item(BASE / r / "Lista de Radicales.pdf", "List of radicals (PDF)"),
                item(BASE / "03-Material de Estudio/Kanji/03- Kanjis Todos Los Niveles/Kanji al completo.pdf",
                     "Complete kanji book", note="The most important book in the pack"),
            ]}


def m_dicts():
    d = "03-Material de Estudio/Diccionarios"
    items = [item(f, re.sub(r"\.+$", "", f.stem).strip()) for f in files(d, "*.pdf")]
    return {"id": "dicts", "stage": "study", "icon": "辞", "title": "Dictionaries (PDF)",
            "jp": "じしょ", "desc": "Reference dictionaries. For quick lookups use the built-in Dictionary tab.",
            "items": items, "optional": True}


def m_jlpt():
    g = "06-Noken (JLPT)/Guias Noken"
    guide = [
        item(BASE / g / "Guia del nuevo examen.pdf", "Guide to the new JLPT"),
        item(BASE / g / "Contenido del examen.pdf", "What the exam covers"),
        item(BASE / g / "Composicion del examen.pdf", "Exam structure"),
        item(BASE / g / "Cover del examen.pdf", "Exam cover page"),
    ]
    mods = [{"id": "jlpt-guide", "stage": "test", "icon": "案", "title": "About the JLPT",
             "jp": "のうけん", "desc": "The Japanese-Language Proficiency Test runs from N5 (easiest) to N1. Held in July and December.",
             "items": guide}]
    info = {
        "N5": "The basics: ~800 words and ~100 kanji. Reading has furigana.",
        "N4": "~1,500 words and ~300 kanji. No more furigana.",
        "N3": "Intermediate: ~4,000 words and ~600 kanji. Enough to get by and work.",
        "N2": "Advanced: ~6,000 words and 1,000+ kanji. Anime without subs!",
        "N1": "Master level: ~10,000 words and 2,000+ kanji.",
    }
    for lv in ["N5", "N4", "N3", "N2", "N1"]:
        mods.append({
            "id": f"jlpt-{lv.lower()}", "stage": "test", "icon": lv, "title": f"JLPT {lv} Sample Exam",
            "jp": f"日本語能力試験 {lv}", "desc": info[lv], "exam": True,
            "items": [
                item(BASE / g / f"03.-Hoja de respuestas/{lv}-kaitou.pdf", "Answer sheet (print first)"),
                item(BASE / g / f"01.- Preguntas del examen/{lv}-mondai.pdf", "Exam questions", kind="pdf", xp=30),
                item(BASE / g / f"02.-Audio preguntas/{lv}Sample.mp3", "Listening section", xp=30),
                item(BASE / g / f"Respuestas del examen escrito (Prohibido)/{lv}-seikai.pdf", "Answer key", locked=True, xp=20),
                item(BASE / g / f"Respuestas del listening (Prohibido)/{lv}-script.pdf", "Listening transcript", locked=True, xp=20),
            ]})
    return mods


def build_library():
    modules = [m_intro(), m_stories(), m_anna(), m_cuong(), m_yasashii(), m_miamor(),
               m_grammar(), m_vocab(), kanji_book("1"), kanji_book("2"), kanji_book("3"),
               m_kanji_more(), m_marugoto(), m_dicts(), *m_jlpt()]
    stages = [
        {"id": "write", "num": "一", "title": "Write", "jp": "書く", "kana": "かく",
         "desc": "Learn hiragana and katakana first. Don't lean on romaji — it slows you down."},
        {"id": "listen", "num": "二", "title": "Listen", "jp": "聞く", "kana": "きく",
         "desc": "The NHK courses, in order: Anna or Cuong, then the other, Yasashii Nihongo, and finally Japan, My Love. Listen until you know the dialogues by heart."},
        {"id": "study", "num": "三", "title": "Study", "jp": "学ぶ", "kana": "まなぶ",
         "desc": "Grammar, vocabulary and kanji. Basic kanji first, then radicals, then the complete kanji book."},
        {"id": "test", "num": "四", "title": "Test", "jp": "試す", "kana": "ためす",
         "desc": "Sit real JLPT sample exams. The answer keys stay locked until you finish."},
    ]
    return {"pack": PACK, "stages": stages, "modules": modules}


# ---------------------------------------------------------------- dictionaries
def clean(s):
    return re.sub(r"\s+", " ", str(s)).strip() if s is not None else ""


def build_words():
    d = BASE / "03-Material de Estudio/Diccionarios/Diccionario- Frases utiles"
    words = []
    wb = openpyxl.load_workbook(d / "diccionario español - japones 2.xlsx", read_only=True)
    for row in wb.worksheets[0].iter_rows(values_only=True):
        line = " ".join(clean(c) for c in row if c and clean(c))
        m = re.match(r"^(.+?):\s*(.+)$", line)
        if not m:
            continue
        es, rest = m.group(1).strip(), m.group(2).strip()
        pair = re.search(r"([^,「」◆()]+?)\s*「([^」]+)」", rest)
        romaji = pair.group(1).strip() if pair else rest.split(",")[0].strip()
        jp = pair.group(2).strip() if pair else ""
        words.append([es, romaji, jp, rest])
    seen = {w[0].lower() for w in words}
    wb = openpyxl.load_workbook(d / "diccionario español - japones 3.xlsx", read_only=True)
    for row in wb.worksheets[0].iter_rows(values_only=True):
        es, ro = clean(row[0]), clean(row[1]) if len(row) > 1 else ""
        if not es or not ro or es.upper().startswith("ESPAÑOL") or es.lower() in seen:
            continue
        words.append([es, ro, "", ""])
    return words


def build_phrases():
    d = BASE / "03-Material de Estudio/Diccionarios/Diccionario- Frases utiles"
    wb = openpyxl.load_workbook(d / "diccionario español - japones 1.xlsx", read_only=True)
    out = []
    for row in wb.worksheets[0].iter_rows(values_only=True):
        if len(row) < 3:
            continue
        es, ro, jp = clean(row[0]), clean(row[1]), clean(row[2])
        if es and jp and es != "palabras":
            out.append([es, ro, jp])
    return out


def write_js(name, var, data):
    OUT.mkdir(parents=True, exist_ok=True)
    js = f"window.{var}=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (OUT / name).write_text(js, encoding="utf-8")
    print(f"  {name}: {len(js) / 1024:.0f} KB")


def main():
    print("Building site data…")
    lib = build_library()
    n = sum(len(m["items"]) for m in lib["modules"])
    write_js("library.js", "LIBRARY", lib)
    write_js("docs.js", "DOCS", DOCS)
    words = build_words()
    write_js("words.js", "WORDS", words)
    phrases = build_phrases()
    write_js("phrases.js", "PHRASES", phrases)
    print(f"Done: {len(lib['modules'])} modules, {n} items, {len(DOCS)} documents, "
          f"{len(words)} words, {len(phrases)} phrases.")


if __name__ == "__main__":
    main()
