# Nihongo Dōjō · 日本語道場

A Japanese-themed, mobile-friendly study website that organizes everything in
`Japanese-日本語/` into one learning path, with XP, levels, streaks, daily
quests, a stamp book (御朱印帳) and badges (お守り).

## Open it

- **Easiest:** open `index.html` in your browser. It works straight from disk.
- **Local server (best for audio/PDFs on some browsers):**
  ```bash
  python3 -m http.server 8000
  ```
  then visit http://localhost:8000

Progress is saved in your browser (localStorage). Use **Me → Backup** to move it to another device.

## What's inside

| Tab | What it does |
| --- | --- |
| **Home 家** | Greeting, rank, streak, daily goal ring, "continue" card, 3 daily quests, word of the day |
| **Path 道** | 4 stages (Write → Listen → Study → Test) and 20 modules covering every file in the pack |
| **Practice 練** | Hiragana/katakana challenges, word flashcards, a phrase quiz and kana charts with audio |
| **Dictionary 辞** | Search ~4,700 words and ~20,000 example sentences (Spanish / rōmaji / Japanese) |
| **Me 私** | Study calendar, stamp book, badges and settings (daily goal, theme, sound) |

- Audio lessons use a built-in player that keeps playing while you browse, and
  marks the lesson done when it finishes.
- The Word documents are converted so you can read them on the page.
- JLPT answer keys stay locked until you've finished the exam.

## Rebuilding the data

If you add or rename files in `Japanese-日本語/`, regenerate `site/data/`:

```bash
python3 tools/build.py
```

It needs `pandoc` and the Python package `openpyxl`.
