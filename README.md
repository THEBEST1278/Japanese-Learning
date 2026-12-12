# Nihongo Dōjō · 日本語道場

Sitio web de estudio con temática japonesa, adaptado a celulares, que organiza
todo el contenido de `Japanese-日本語/` en una sola ruta de aprendizaje, con XP,
niveles, rachas, misiones diarias, un libro de sellos (御朱印帳) y amuletos (お守り).

## Tus apps: Mebae y Mebae Kanji

El sitio enlaza las dos apps compañeras, que se usan en línea:

- **[Mebae](https://mebae.netlify.app)** (芽) — el jardín de kana: cada hiragana y katakana es una planta que crece mientras lo aprendes. Se muestra en español si tu navegador está en español.
- **[Mebae Kanji](https://mebeakanji.netlify.app)** (字) — el jardín de kanji: 1,000 kanji con lecciones cortas, ejemplos y repaso espaciado (en inglés).

Cada app tiene un módulo en la ruta (Mebae en **Escribir**, Mebae Kanji en **Estudiar**) con metas que marcas al alcanzarlas, y tarjetas en **Inicio** y **Práctica**. Cada app guarda su propio progreso; si cambian de dirección, actualiza `APPS` en `tools/build.py` y vuelve a generar los datos.

## Cómo abrirlo

- **Lo más fácil:** abre `index.html` en tu navegador. Funciona directamente desde la carpeta.
- **Servidor local (mejor para audios y PDF en algunos navegadores):**
  ```bash
  python3 -m http.server 8000
  ```
  y entra a http://localhost:8000

Tu progreso se guarda en el navegador (localStorage). Usa **Perfil → Copia de seguridad** para pasarlo a otro dispositivo.

## Qué incluye

| Pestaña | Qué hace |
| --- | --- |
| **Inicio 家** | Saludo, rango, racha, anillo de meta diaria, tarjeta para continuar, 3 misiones diarias, palabra del día |
| **Ruta 道** | 4 etapas (Escribir → Escuchar → Estudiar → Examen) y 20 módulos con todos los archivos del paquete |
| **Práctica 練** | Retos de hiragana/katakana, tarjetas de palabras, quiz de frases y tablas de kana con audio |
| **Diccionario 辞** | Busca entre ~4,700 palabras y ~20,000 frases de ejemplo (español / rōmaji / japonés) |
| **Perfil 私** | Calendario de estudio, libro de sellos, amuletos y ajustes (meta diaria, tema, sonido) |

- Las lecciones de audio usan un reproductor que sigue sonando mientras navegas
  y marca la lección como hecha al terminar.
- Los documentos de Word están convertidos para leerlos en la página.
- Las respuestas del Noken (JLPT) quedan selladas hasta que termines el examen.

## Regenerar los datos

Si agregas o renombras archivos en `Japanese-日本語/`, vuelve a generar `site/data/`:

```bash
python3 tools/build.py
```

Necesita `pandoc` y el paquete de Python `openpyxl`.
