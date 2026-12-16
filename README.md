# Générateur de phrases absurdes

A small, 100% static website that generates absurd French sentences by combining
tagged word banks (subject + verb + complement + circumstance + reason) with
templates, while taking care of French grammar: agreement, elision, contractions
and typography.

**Live site:** https://yssnogood.github.io/generateur-phrases/

Vanilla HTML / CSS / JavaScript (ES modules). No framework, no build step, no npm.

## Features

- **Six modes**: free sentence, lame excuse, twisted proverb, absurd horoscope,
  B-movie title, local news brief.
- **Locking**: every piece of the sentence is a clickable block. Lock one 🔒 and
  "Générer" only redraws the others. A locked verb still agrees with a new subject.
- **Absurdity slider** (1 = realistic, 2 = weird, 3 = nonsense), filtering entries
  by their `absurdite` tag.
- **Favorites** ⭐ and **history** (last 20 sentences), saved in `localStorage`.
- **Copy** to clipboard with visual feedback.
- **Read aloud** with the Web Speech API (a `fr-FR` voice when available).
- **Sentence of the day**: seeded with the UTC date (mulberry32), identical for
  everyone.
- Keyboard shortcut: <kbd>Space</kbd> or <kbd>Enter</kbd> to generate.
- Mobile first, automatic dark mode, per-mode color theme, reduced-motion support,
  keyboard and screen reader friendly.

## Run locally

`fetch()` cannot load the JSON files when `index.html` is opened directly
(`file://`), so serve the folder over HTTP:

```bash
# from the project root
python -m http.server 8000
# then open http://localhost:8000/
```

Alternatively, use the **Live Server** extension in VS Code
(right-click `index.html` → "Open with Live Server").

## Deploy on GitHub Pages

1. Push the repository to GitHub (branch `main`).
2. In the repository: **Settings → Pages**.
3. Under "Build and deployment", choose **Deploy from a branch**, branch **`main`**,
   folder **`/ (root)`**, then save.
4. After a minute the site is available at
   `https://<username>.github.io/<repository>/`.

All paths are relative, and the empty `.nojekyll` file tells GitHub Pages to
serve the files as they are.

With the GitHub CLI, the same can be done from the terminal:

```bash
gh repo create generateur-phrases --public --source=. --push
gh api -X POST repos/{owner}/generateur-phrases/pages -f "source[branch]=main" -f "source[path]=/"
```

## Project structure

```
/
├── index.html          Page markup
├── css/style.css       Styles (mobile first, dark mode, animations)
├── js/
│   ├── main.js         UI: events, rendering, clipboard, speech, panels
│   ├── generator.js    Template parsing, random picking, seeded PRNG
│   ├── grammar.js      Agreement, elision, contractions, typography
│   └── storage.js      localStorage helpers (favorites, history, prefs)
├── data/
│   ├── words.json      Tagged word banks
│   └── modes.json      Templates per mode
├── .nojekyll           Serve files as is on GitHub Pages
└── README.md
```

## Adding words

`data/words.json` is an object of **banks**. The bank name is the placeholder
name used in templates (`{sujet}` draws from the `sujet` bank).

| Bank           | Entry format                                                                 |
| -------------- | ---------------------------------------------------------------------------- |
| `sujet`        | `{ "text": "un pigeon dépressif", "genre": "m", "nombre": "sg", "absurdite": 2 }` |
| `verbe`        | `{ "inf": "manger", "sg": "mange", "pl": "mangent", "passe": "a mangé", "absurdite": 1 }` |
| `complement`   | `{ "text": "le hamster du voisin", "genre": "m", "nombre": "sg", "absurdite": 2 }` |
| `circonstance`, `raison`, `signe`, `lieu` | `{ "text": "sous la pluie", "absurdite": 1 }`     |

Tips:

- `absurdite` goes from `1` (realistic) to `3` (nonsense). Missing means `1`.
- Write noun phrases **with their article**, naturally: `"le hibou"`,
  `"les impôts"`, `"un ornithorynque"`. The grammar engine produces
  "du hibou", "aux impôts", "d’un ornithorynque" on its own.
- Verbs may end with a preposition (`"parle à"`, `"rêve de"`): the
  contraction with the next word is automatic ("parle au maire").
- Use verbs conjugated with *avoir*: the plural past tense is derived from
  `passe` ("a mangé" → "ont mangé"). For anything irregular, add `"passe_pl"`.
- `genre` (`m`/`f`) and `nombre` (`sg`/`pl`) are needed on subjects, since
  verbs and variants agree with them.
- A new bank is just a new key, e.g. `"animal": [...]`, then use `{animal}` in a
  template. Bank names must not contain `_`. Entries of simple banks may also be
  plain strings.

## Adding a mode

Add an object to the `modes` array of `data/modes.json`:

```json
{
  "id": "recette",
  "label": "Recette douteuse",
  "emoji": "🍲",
  "hue": 30,
  "templates": [
    "Prenez {complement}, ajoutez {complement} et laissez mijoter {circonstance}."
  ]
}
```

- `id`: unique identifier, `label` and `emoji`: shown on the mode button.
- `hue`: 0–360, the color theme of the page in this mode. Prefer reds, oranges,
  blues, purples and pinks (yellow-green hues give poor contrast with white text).

### Template syntax

| Placeholder              | Meaning                                                              |
| ------------------------ | -------------------------------------------------------------------- |
| `{sujet}`                | An entry from the `sujet` bank (any bank name works)                 |
| `{verbe}`                | Verb in the present tense, agreeing with the subject                 |
| `{verbe_passe}`          | Verb in the past tense (passé composé), agreeing with the subject    |
| `{verbe_inf}`            | Verb in the infinitive                                               |
| `{verbe:sg}`             | Forces singular (or `:pl`), e.g. "Qui {verbe:sg} …"                  |
| `{a\|ont}`               | Variant by number: singular \| plural                                |
| `{vu\|vue\|vus\|vues}`   | Variant by gender and number: m. sg \| f. sg \| m. pl \| f. pl       |

Agreement uses the closest `{sujet}` before the placeholder, or the first one
after it when there is none before ("Interpellée ce matin, une mouette…").

## How the grammar works

`grammar.js` turns the template and the picked entries into word tokens that
remember which slot they come from, then applies, in order:

1. **Elision**: `le, la, de, que, je, me, te, se, ne, jusque, lorsque, puisque`
   before a vowel or a silent h ("l’ornithorynque", "qu’un", "d’avaler"), plus
   "si il" → "s’il". An **h aspiré** list prevents "l’hibou" (`le hibou`,
   `le hamster`, `le homard`…), and a few vowel exceptions keep "le onze".
2. **Contractions**: de + le → du, de + les → des, à + le → au, à + les → aux,
   de + des → de.
3. **Capitalization** at the start of the text and after `. ! ?`.
4. **French typography**: narrow no-break space before `! ? ;`, no-break space
   before `:` and inside `« »`, no space before `,` and `.`; straight
   apostrophes become `’`.

To add an h aspiré word, append its stem to `H_ASPIRE` in `js/grammar.js`.

## Roadmap (V2)

The architecture already prepares these features:

- **Image export (meme style)**: a sentence is realized as plain `chunks`
  (`grammar.realize`), so a future `js/export.js` can draw `chunksToText(chunks)`
  on a `<canvas>` (`fillText` with word wrapping) and download it with
  `canvas.toBlob()` → PNG. No DOM dependency in the generator.
- **Custom word banks**: `generateSentence()` receives the banks as an argument.
  User banks stored with `storage.js` (`loadData('customWords')`) only need to be
  merged into `state.words` before generating; import/export is a
  `JSON.stringify` download and a file input + `JSON.parse` with validation.
- **Share link (`?s=...`)**: a generated sentence is a serializable object
  (`modeId`, `templateIndex`, `picks`). Encoding the mode, template index and the
  index of each pick in its bank as base64url in the URL lets `main.js` rebuild
  the exact sentence on load (and still re-run the grammar).

