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
    "SarukaniGassen": ("Saru Kani Gassen", "さるかにがっせん", "El cangrejo y el mono"),
    "ShitarakiriSuzume": ("Shitakiri Suzume", "したきりすずめ", "El gorrión de la lengua cortada"),
    "TsurunoOngaeshi": ("Tsuru no Ongaeshi", "つるのおんがえし", "La grulla agradecida"),
    "NezuminoYomeiri": ("Nezumi no Yomeiri", "ねずみのよめいり", "La boda del ratón"),
    "HansakaJiisan": ("Hanasaka Jiisan", "はなさかじいさん", "El anciano que hacía florecer los árboles"),
    "Momotaro": ("Momotarō", "ももたろう", "El niño del melocotón"),
    "Issunboushi": ("Issun-bōshi", "いっすんぼうし", "El niño de una pulgada"),
    "Kaguyahime": ("Kaguya-hime", "かぐやひめ", "La princesa del bambú"),
    "Kasazizou": ("Kasa Jizō", "かさじぞう", "Los Jizō con sombrero de paja"),
    "OmusubiKororin": ("Omusubi Kororin", "おむすびころりん", "La bola de arroz que rodó"),
    "Urashimatarou": ("Urashima Tarō", "うらしまたろう", "Urashima y el palacio del mar"),
}

GRAMMAR_TITLES = {
    "12 lecciones completas": "12 lecciones completas",
    "Advervios": "Adverbios",
    "Comparaciones y superlativos": "Comparaciones y superlativos",
    "Conjunciones": "Conjunciones",
    "Contadores": "Contadores",
    "Convinacion de verbos": "Combinación de verbos",
    "Expreciones utiles": "Expresiones útiles",
    "Forma potencial": "Forma potencial",
    "Interrogativos": "Interrogativos",
    "Ko-So-A-Do Kotoba": "Palabras Ko-So-A-Do",
    "Leeme si puedes xD": "Léeme si puedes",
    "Numeros": "Números",
    "Particulas Japonesas": "Partículas japonesas",
    "Revision de Gramatica Basica": "Repaso de gramática básica",
    "Tiempo Continuo (Gerundio)": "Tiempo continuo (-te iru)",
    "Vervos Complementarios": "Verbos complementarios",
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
        "id": "intro", "stage": "write", "icon": "筆", "title": "Introducción a la escritura",
        "jp": "はじめに", "desc": "Cómo funciona la escritura japonesa: hiragana, katakana y kanji, más tablas para imprimir.",
        "items": [
            item(BASE / d / "Introduccion.docx", "Introducción al japonés"),
            item(BASE / s / "Hiragana.pdf", "Tabla de hiragana", note="ひらがな"),
            item(BASE / s / "Katakana.pdf", "Tabla de katakana", note="カタカナ"),
            item(BASE / d / "Escritura Para Imprimir.docx", "Práctica de escritura para imprimir"),
            {"id": "kana-quiz-h", "title": "Reto de hiragana (80% o más)", "type": "practice",
             "route": "#/practice/kana/hiragana", "xp": 25},
            {"id": "kana-quiz-k", "title": "Reto de katakana (80% o más)", "type": "practice",
             "route": "#/practice/kana/katakana", "xp": 25},
        ],
    }


def m_stories():
    items = []
    for f in files("01-Introduccion y escritura/03-Cuentos para aprender Kana", "*.pdf"):
        key = re.sub(r"^\d+_|-$", "", f.stem)
        name, kana, en = STORIES.get(key, (key, "", ""))
        items.append(item(f, name, note=f"{kana} · {en}"))
    return {"id": "stories", "stage": "write", "icon": "話", "title": "Cuentos en kana",
            "jp": "むかしばなし", "desc": "Cuentos populares japoneses escritos en kana. Léelos en voz alta para que los kana se te queden.",
            "items": items}


def m_anna():
    items = [item(f, f"Lección {num(f.name)}") for f in files("02-Cursos NHK/01-Hablemos en japones - Anna/Lecciones", "*.mp3")]
    book = item(BASE / "02-Cursos NHK/01-Hablemos en japones - Anna/Libro de ayuda.pdf", "Libro de apoyo")
    return {"id": "anna", "stage": "listen", "icon": "耳", "title": "Hablemos en japonés — Anna",
            "jp": "アンナの日本語", "desc": "Curso de audio de la NHK que sigue a Anna en Japón. 48 lecciones cortas con explicaciones en español.",
            "book": book, "items": items}


def m_cuong():
    d = "02-Cursos NHK/02-Hablemos en Japonès con la NHK/Hablemos en Japones con la NHK audio"
    items = []
    for f in files(d, "*.mp3"):
        items.append(item(f, "Prueba de habilidades" if "Skills" in f.name else f"Lección {num(f.name)}"))
    book = item(BASE / "02-Cursos NHK/02-Hablemos en Japonès con la NHK/Hablemos en Japones con la NHK.pdf", "Libro del curso")
    return {"id": "cuong", "stage": "listen", "icon": "声", "title": "Hablemos en japonés con la NHK — Cuong",
            "jp": "クォンの日本語", "desc": "Curso de 50 lecciones de la NHK con Cuong, un estudiante en Japón. Termina con una prueba de habilidades.",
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
            it = item(a, f"Lección {n}", kind="lesson", **extra)
        else:
            it = item(g, f"Lección {n}", kind="lesson", **extra)
            it["src"] = None
        items.append(it)
    return {"id": "yasashii", "stage": "listen", "icon": "優", "title": "Yasashii Nihongo",
            "jp": "やさしい日本語", "desc": "126 lecciones de la NHK, cada una con su tarjeta ilustrada y su audio.",
            "items": items}


def m_miamor():
    d = "02-Cursos NHK/04-NHK Japón Mi Amor (2008)"
    items = [item(f, f"Lección {num(f.name)}") for f in files(d + "/Audio", "*.mp3")]
    book = item(BASE / d / "NHK Japón Mi Amor - Libro de Texto.pdf", "Libro de texto")
    return {"id": "miamor", "stage": "listen", "icon": "愛", "title": "Japón, mi amor",
            "jp": "ニッポンへようこそ", "desc": "100 lecciones de la NHK con menos explicaciones: úsalo como examen de todo lo que has escuchado.",
            "book": book, "items": items}


def m_grammar():
    d = "03-Material de Estudio/Gramatica/Gramatica basica"
    fs = {f.stem: f for f in files(d, "*.docx")}
    order = GRAMMAR_ORDER + [k for k in sorted(fs) if k not in GRAMMAR_ORDER]
    items = [item(fs[k], GRAMMAR_TITLES.get(k, k)) for k in order if k in fs]
    return {"id": "grammar", "stage": "study", "icon": "文", "title": "Gramática básica",
            "jp": "ぶんぽう", "desc": "Partículas, números, contadores, formas verbales y más, para leer aquí mismo.",
            "items": items}


def m_marugoto():
    levels = {"1": "A1", "2": "A2-1", "3": "A2-2", "4": "A2-B1", "5": "B1-1"}
    items = []
    for f in files("03-Material de Estudio/Gramatica/Lecciones completas", "*.pdf"):
        items.append(item(f, f"Gramática Marugoto {levels.get(f.name[0], f.stem)}"))
    return {"id": "marugoto", "stage": "study", "icon": "丸", "title": "Libros de gramática Marugoto",
            "jp": "まるごと", "desc": "Libros de gramática completos de la serie Marugoto, de A1 a B1.",
            "items": items}


def m_vocab():
    d = "03-Material de Estudio/Vocabulario"
    return {"id": "vocab", "stage": "study", "icon": "語", "title": "Vocabulario",
            "jp": "ごい", "desc": "Listas de vocabulario básico. Después repasa las palabras con las tarjetas de Práctica.",
            "items": [
                item(BASE / d / "Lista de Vocavulario.docx", "Lista de vocabulario"),
                item(BASE / d / "Lista de Nombres de Paises.docx", "Nombres de países"),
                {"id": "flash-words", "title": "Tarjetas: completa un mazo de 20", "type": "practice",
                 "route": "#/practice/cards/words", "xp": 25},
            ]}


def kanji_book(n):
    d = f"03-Material de Estudio/Kanji/01- Kanjis Basicos/Mi Amigo Kanji - {n}"
    items = []
    names = {"1": "Características del material", "2": "Material de estudio", "3": "Traducción de los kanji", "4": None}
    for f in files(d, "*.pdf"):
        k = f.name.strip()[0]
        t = names.get(k)
        if t is None:
            t = "Cartas de kanji" if "Cartas" in f.name else "Ejercicios"
        items.append(item(f, t))
    for f in files(d + "/Cartas - Elaboradas para contribuir al estudio de este material", "*.pdf"):
        items.append(item(f, "Índice de las cartas"))
    for f in files(d + "/Repaso", "*.pdf"):
        m = re.search(r"Ud?n?i?d?\.?\s*1 a la (?:Ud|Uni)\.\s*(\d+)", f.name)
        upto = m.group(1) if m else num(f.name)
        items.append(item(f, f"Repaso: unidades 1–{upto}", note="Hazlo después de terminar la unidad " + str(upto)))
    return {"id": f"kanji{n}", "stage": "study", "icon": ["一", "二", "三"][int(n) - 1],
            "title": f"Mi amigo Kanji {n}", "jp": f"かんじ {n}",
            "desc": "Cuaderno de kanji básicos. Si puedes, imprime las páginas de estudio y complétalas a mano.",
            "items": items}


def m_kanji_more():
    r = "03-Material de Estudio/Kanji/02- Kanjis Radicales"
    return {"id": "radicals", "stage": "study", "icon": "部", "title": "Radicales y kanji al completo",
            "jp": "ぶしゅ", "desc": "Aprende las piezas que forman los kanji y luego estudia el libro de kanji al completo (más de 2,000).",
            "items": [
                item(BASE / r / "Explicacion de los Radicales .docx", "¿Qué son los radicales?"),
                item(BASE / r / "Lista de Radicales.docx", "Lista de radicales"),
                item(BASE / r / "Lista de Radicales.pdf", "Lista de radicales (PDF)"),
                item(BASE / "03-Material de Estudio/Kanji/03- Kanjis Todos Los Niveles/Kanji al completo.pdf",
                     "Kanji al completo", note="El libro más importante del paquete"),
            ]}


def m_dicts():
    d = "03-Material de Estudio/Diccionarios"
    items = [item(f, re.sub(r"\.+$", "", f.stem).strip()) for f in files(d, "*.pdf")]
    return {"id": "dicts", "stage": "study", "icon": "辞", "title": "Diccionarios (PDF)",
            "jp": "じしょ", "desc": "Diccionarios de consulta. Para búsquedas rápidas usa la pestaña Diccionario.",
            "items": items, "optional": True}


def m_jlpt():
    g = "06-Noken (JLPT)/Guias Noken"
    guide = [
        item(BASE / g / "Guia del nuevo examen.pdf", "Guía del nuevo examen"),
        item(BASE / g / "Contenido del examen.pdf", "Contenido del examen"),
        item(BASE / g / "Composicion del examen.pdf", "Composición del examen"),
        item(BASE / g / "Cover del examen.pdf", "Portada del examen"),
    ]
    mods = [{"id": "jlpt-guide", "stage": "test", "icon": "案", "title": "Sobre el Noken (JLPT)",
             "jp": "のうけん", "desc": "El examen de aptitud del idioma japonés va del N5 (el más fácil) al N1. Se presenta en julio y diciembre.",
             "items": guide}]
    info = {
        "N5": "Lo básico: ~800 palabras y ~100 kanji. La lectura lleva furigana.",
        "N4": "~1,500 palabras y ~300 kanji. Ya no hay furigana.",
        "N3": "Intermedio: ~4,000 palabras y ~600 kanji. Suficiente para comunicarte y trabajar.",
        "N2": "Avanzado: ~6,000 palabras y más de 1,000 kanji. ¡Anime sin subtítulos!",
        "N1": "Nivel maestro: ~10,000 palabras y más de 2,000 kanji.",
    }
    for lv in ["N5", "N4", "N3", "N2", "N1"]:
        mods.append({
            "id": f"jlpt-{lv.lower()}", "stage": "test", "icon": lv, "title": f"Examen de muestra {lv}",
            "jp": f"日本語能力試験 {lv}", "desc": info[lv], "exam": True,
            "items": [
                item(BASE / g / f"03.-Hoja de respuestas/{lv}-kaitou.pdf", "Hoja de respuestas (imprímela primero)"),
                item(BASE / g / f"01.- Preguntas del examen/{lv}-mondai.pdf", "Preguntas del examen", kind="pdf", xp=30),
                item(BASE / g / f"02.-Audio preguntas/{lv}Sample.mp3", "Sección de audio (listening)", xp=30),
                item(BASE / g / f"Respuestas del examen escrito (Prohibido)/{lv}-seikai.pdf", "Respuestas del examen", locked=True, xp=20),
                item(BASE / g / f"Respuestas del listening (Prohibido)/{lv}-script.pdf", "Transcripción del audio", locked=True, xp=20),
            ]})
    return mods



# ---------------------------------------------------------------- companion apps
# The two Mebae apps live in their own repositories and are published online.
# The site links to them; each app keeps its own progress, so these modules are
# milestones the learner checks off here.
APPS = {
    "mebae": {
        "name": "Mebae", "jp": "芽", "icon": "芽", "url": "https://mebae.netlify.app",
        "tagline": "El jardín de kana",
        "desc": "Cada hiragana y katakana es una planta que crece mientras lo aprendes: repaso espaciado, orden de trazos, escritura a mano y palabras. Se muestra en español si tu navegador está en español.",
    },
    "kanji": {
        "name": "Mebae Kanji", "jp": "漢字の庭", "icon": "字", "url": "https://mebeakanji.netlify.app",
        "tagline": "El jardín de kanji",
        "desc": "1,000 kanji de la guía de estudio, con lecciones cortas, oraciones de ejemplo con furigana y repaso espaciado. La aplicación está en inglés.",
    },
}


def app_item(app, n, title, xp=25, note=None):
    it = {"id": f"app-{app}-{n}", "title": title, "type": "app", "app": app, "xp": xp}
    if note:
        it["note"] = note
    return it


def m_mebae():
    return {"id": "mebae", "stage": "write", "icon": "芽", "title": "Mebae · el jardín de kana",
            "jp": "かなの庭", "app": "mebae", "desc": APPS["mebae"]["desc"],
            "items": [
                app_item("mebae", 1, "Abre Mebae y planta tus primeras semillas", 15, "Empieza con あいうえお"),
                app_item("mebae", 2, "Los 46 hiragana básicos plantados", 30),
                app_item("mebae", 3, "Practica el orden de trazos (書き順)", 20, "Ejercicio «Escribir» de Mebae"),
                app_item("mebae", 4, "Los 46 katakana básicos plantados", 30),
                app_item("mebae", 5, "Lee tus primeras palabras en Mebae", 20),
                app_item("mebae", 6, "Dakuten y combinaciones (きゃ, しゅ…) plantados", 30),
                app_item("mebae", 7, "Todo tu jardín de hiragana en flor", 50, "Todas las plantas en plena floración"),
            ]}


def m_mebae_kanji():
    return {"id": "mebae-kanji", "stage": "study", "icon": "字", "title": "Mebae Kanji · el jardín de kanji",
            "jp": "漢字の庭", "app": "kanji", "desc": APPS["kanji"]["desc"],
            "items": [
                app_item("kanji", 1, "Abre Mebae Kanji y haz tu primera lección", 15),
                app_item("kanji", 2, "Riega tus kanji (水やり) 7 días seguidos", 30, "Haz los repasos pendientes cada día"),
                app_item("kanji", 3, "50 kanji plantados", 30),
                app_item("kanji", 4, "100 kanji plantados", 40),
                app_item("kanji", 5, "250 kanji plantados", 60, "Más o menos el nivel N4"),
                app_item("kanji", 6, "500 kanji plantados", 80),
                app_item("kanji", 7, "Los 1,000 kanji plantados", 150, "El jardín completo"),
            ]}


def build_library():
    modules = [m_intro(), m_mebae(), m_stories(), m_anna(), m_cuong(), m_yasashii(), m_miamor(),
               m_grammar(), m_vocab(), m_mebae_kanji(), kanji_book("1"), kanji_book("2"), kanji_book("3"),
               m_kanji_more(), m_marugoto(), m_dicts(), *m_jlpt()]
    stages = [
        {"id": "write", "num": "一", "title": "Escribir", "jp": "書く", "kana": "かく",
         "desc": "Aprende primero hiragana y katakana, con Mebae como tu jardín de kana. No te apoyes en el romaji: te retrasa."},
        {"id": "listen", "num": "二", "title": "Escuchar", "jp": "聞く", "kana": "きく",
         "desc": "Los cursos de la NHK, en orden: Anna o Cuong, luego el otro, Yasashii Nihongo y al final Japón, mi amor. Escúchalos hasta saberte los diálogos de memoria."},
        {"id": "study", "num": "三", "title": "Estudiar", "jp": "学ぶ", "kana": "まなぶ",
         "desc": "Gramática, vocabulario y kanji. Cultiva los kanji a diario en Mebae Kanji; con los libros, primero los kanji básicos, luego los radicales y después el libro de kanji al completo."},
        {"id": "test", "num": "四", "title": "Examen", "jp": "試す", "kana": "ためす",
         "desc": "Haz exámenes de muestra reales del Noken. Las respuestas quedan selladas hasta que termines."},
    ]
    return {"pack": PACK, "apps": APPS, "stages": stages, "modules": modules}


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
