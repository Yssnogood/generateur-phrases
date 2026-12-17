# Générateur de phrases absurdes

A small, 100% static website that generates absurd French sentences by combining
tagged word banks (subject + verb + complement + circumstance + reason, and
fifteen banks in all) with templates, while taking care of French grammar: agreement, elision, contractions
and typography. Three visual themes, switchable at any time.

**Live site:** https://yssnogood.github.io/generateur-phrases/

Vanilla HTML / CSS / JavaScript (ES modules). No framework, no build step, no npm.

## Features

- **Seven modes**: free sentence, lame excuse, twisted proverb, absurd horoscope,
  B-movie title, local news brief, scientific study. A theme can give a mode
  its own name (the scientific study is « Sciences » in the journal).
- **Fake statistics**: `{stat}` gives a percentage between 2 and 98, now and
  then a ridiculously precise one ("73,4 %"), with French typography.
- **Locking**: every piece of the sentence is a real button. Click a piece to
  lock it (SVG padlock): the next generation only redraws the others. A locked
  verb still agrees with a new subject.
- **Absurdity level** (1 = realistic, 2 = weird, 3 = nonsense), filtering entries
  by their `absurdite` tag.
- **Archives** side panel (opens with a button, closes with <kbd>Esc</kbd>):
  sentence of the day, favorites, and the last 20 sentences with a "clear"
  button. Everything is saved in `localStorage`.
- **Copy** to clipboard with visual feedback, **read aloud** with the Web Speech
  API (a `fr-FR` voice when available).
- **Image export**: the sentence as a PNG, portrait 1080×1350 (4:5) or square
  1080×1080, drawn on a `<canvas>` in the style of the active theme (a front
  page, colored labels on a card, giant type on the current background). On a
  phone the button opens the share sheet; elsewhere, or when sharing is not
  possible, the image is downloaded.
- **Sentence of the day**: a seeded generator (mulberry32) keyed on the calendar
  date, so everyone gets the same sentence on the same day.
- **Three themes**, each with its own layout, wording and generation animation:
  - `journal`: the front page of a satirical daily, the sentence as the headline;
    it prints line by line.
  - `stickers`: neo-brutalism, each piece a colored label that drops and sticks.
  - `minimal`: giant type, a background color that changes on every generation,
    words that spin like a slot machine.
- **Keyboard**: <kbd>Space</kbd> or <kbd>Enter</kbd> generates, <kbd>T</kbd>
  switches to the next theme (both ignored while typing in a field).
- Mobile first, contrast of 4.5:1 or more everywhere, visible focus, screen
  reader friendly, `prefers-reduced-motion` respected (no animation at all).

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

### Tests

With the local server running, open http://localhost:8000/tests/: a small,
dependency-free test page checks the grammar engine, the generator, the
animations helpers and the integrity of every JSON file (bank sizes, tags,
placeholders, theme labels).

It also runs a **stress check**: 200 sentences per mode and per absurdity
level, each one scanned for a leftover placeholder, a double space, an
uncontracted "de le", "à le", "de les" or "à les", a missed elision after
le/la/de/que (and a few more), a missing capital or a straight apostrophe.
For the full report, open http://localhost:8000/tests/check.html (one table per
mode, the first problems and a few samples); `?count=500&seed=7` changes the
size and the seed. On either page, the console also offers
`stressCheck()` or `stressCheck({ count: 500 })`.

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
├── index.html              One page shared by every theme
├── css/
│   ├── base.css            Reset, accessibility, side panel, shared logic
│   │                       (no colors, no fonts)
│   └── themes/
│       ├── journal.css     Each theme: its variables AND its layout,
│       ├── stickers.css    scoped under [data-theme="…"]
│       └── minimal.css
├── js/
│   ├── main.js             UI: events, rendering, clipboard, speech, archives
│   ├── generator.js        Template parsing, random picking, seeded PRNG
│   ├── grammar.js          Agreement, elision, contractions, typography
│   ├── themes.js           Theme switching, labels, fonts, backgrounds
│   ├── animations.js       Generation animations (print, stick, slot-machine)
│   ├── export.js           Image export: canvas drawing per style, share/download
│   └── storage.js          localStorage helpers (favorites, history, prefs)
├── data/
│   ├── words.json          Tagged word banks
│   ├── modes.json          Templates per mode
│   └── themes.json         Name, wording and options of each theme
├── tests/
│   ├── index.html          In-browser test page (tests.js)
│   ├── check.html          Stress check report, 200 sentences per mode
│   └── check.js            The text checker shared by both pages
├── .nojekyll               Serve files as is on GitHub Pages
└── README.md
```

## Adding words

`data/words.json` is an object of **banks**. The bank name is the placeholder
name used in templates (`{maladie}` draws from the `maladie` bank).

| Bank           | Holds                                                  | Example |
| -------------- | ------------------------------------------------------ | ------- |
| `sujet`        | Subjects (people, animals, things)                     | « un pigeon dépressif » |
| `archetype`    | Recognizable character types, subjects                 | « un influenceur crypto » |
| `historique`   | Historical figures, subjects                           | « Vercingétorix » |
| `metier`       | Oddly specific jobs, subjects                          | « un sommelier de soupe » |
| `verbe`        | Verbs (see the format below)                           | « manger » |
| `complement`   | Objects of the verb                                    | « le hamster du voisin » |
| `objet`        | Everyday objects, also objects of the verb             | « un tupperware sans couvercle » |
| `circonstance` | When and how                                           | « sous la pluie » |
| `raison`       | Why                                                    | « pour faire plaisir à sa mère » |
| `lieu`         | Places, preposition included                           | « dans un Ikea de Belgique » |
| `ville`        | Town names, for news datelines                         | « Brive-la-Gaillarde » |
| `maladie`      | Made-up illnesses                                      | « une crise aiguë de flemmingite » |
| `source`       | Fake sources                                           | « d’après mon kiné » |
| `liaison`      | Transitions, ending with `,` or `:`                    | « coup de théâtre : » |
| `signe`        | Zodiac signs, real and made up                         | « Scorpion ascendant Tartiflette » |

Entry formats:

```json
{ "text": "un pigeon dépressif", "genre": "m", "nombre": "sg", "absurdite": 2 }
{ "inf": "manger", "sg": "mange", "pl": "mangent", "passe": "a mangé", "absurdite": 1 }
{ "text": "sous la pluie", "absurdite": 1 }
```

The first one is for the subject banks (`sujet`, `archetype`, `historique`,
`metier`) and for `complement`, `objet` and `maladie`; the last one for every
other bank.

**Mixed placeholders.** Two placeholders draw from several banks, so new
banks show up in every old template:

- `{sujet}`: half the time the `sujet` bank, otherwise `archetype`,
  `historique` or `metier` (one sixth each).
- `{complement}`: two thirds `complement`, one third `objet`.

`{archetype}`, `{objet}` and the others still draw from their own bank only.
The mix skips a bank with nothing at the chosen absurdity level, or with
nothing of the requested number for `{sujet:pl}`. To change the weights, edit
`BANK_MIXES` in `js/generator.js`; keep an entry in only one bank of a mix
(the tests page checks it).

**Content rules.** The site is meant to be shared, so:

- `archetype` describes types, never a real living person.
- `historique` holds people dead long ago (before 1950), and none known for
  mass crimes.
- `maladie` holds invented illnesses only, never a real one.
- Countries and towns are settings (`lieu`, `ville`), never a target: no entry
  and no template generalizes about a people or a nationality.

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
- **An entry that depends on who acts uses variants**, the same syntax as in
  templates: `"pour faire plaisir à {sa|leur} mère"`,
  `"déclarer {sa|leur} flamme à"`, `"{seul|seule|seuls|seules} dans le noir"`.
  They agree with the subject of the sentence (a subject entry agrees with
  itself), in every bank and every verb form, before elision and contractions.
  Never write a bare `son`, `sa` or `ses` in a reason or a verb: the tests page
  checks it, since "les voisins … pour venger l'honneur de sa famille" would
  read wrong.
- Plural subjects start with "les" ("les huîtres du réveillon"), so that
  "{stat} de {sujet:pl}" reads "48 % des huîtres…". The tests page checks it.
- A new bank is just a new key, e.g. `"animal": [...]`, then use `{animal}` in a
  template. Bank names must not contain `_`. Entries of simple banks may also be
  plain strings.
- Keep at least 30 entries per bank, and 35 in `archetype`, `historique`,
  `metier`, `objet`, `lieu`, `maladie`, `source` and `liaison`: the tests page
  checks it.

## Adding a mode

Add an object to the `modes` array of `data/modes.json`:

```json
{
  "id": "recette",
  "label": "Recette douteuse",
  "templates": [
    "Prenez {complement}, ajoutez {complement} et laissez mijoter {circonstance}."
  ]
}
```

`id` is a unique identifier, `label` is the name shown in the modes menu and
above the sentence. A theme may rename a mode with `labels.mode.<id>` in
`data/themes.json` (see [Adding a theme](#adding-a-theme)); otherwise `label`
is used.

Current modes:

| `id`         | `label`             | journal          | stickers         | minimal              |
| ------------ | ------------------- | ---------------- | ---------------- | -------------------- |
| `libre`      | Phrase libre        |                  |                  |                      |
| `excuse`     | Excuse bidon        |                  |                  |                      |
| `proverbe`   | Proverbe détourné   |                  |                  |                      |
| `horoscope`  | Horoscope absurde   |                  |                  |                      |
| `nanar`      | Titre de film nanar |                  |                  |                      |
| `faitdivers` | Fait divers         |                  |                  |                      |
| `etude`      | Étude scientifique  | Sciences         | Étude sérieuse   | étude scientifique   |

An empty cell means the theme uses `label` (minimal writes every mode in
lowercase with CSS).

### Template syntax

| Placeholder              | Meaning                                                              |
| ------------------------ | -------------------------------------------------------------------- |
| `{maladie}`              | An entry from the `maladie` bank (any bank name works)               |
| `{sujet}`, `{complement}`| A mix of several banks (see [Adding words](#adding-words))           |
| `{sujet:pl}`             | Only entries of that number (`:sg` or `:pl`), from any bank          |
| `{stat}`                 | A fake percentage: "48 %", sometimes "73,4 %"                        |
| `{verbe}`                | Verb in the present tense, agreeing with the subject                 |
| `{verbe_passe}`          | Verb in the past tense (passé composé), agreeing with the subject    |
| `{verbe_inf}`            | Verb in the infinitive                                               |
| `{verbe:sg}`             | Forces singular (or `:pl`), e.g. "Qui {verbe:sg} …"                  |
| `{a\|ont}`               | Variant by number: singular \| plural                                |
| `{vu\|vue\|vus\|vues}`   | Variant by gender and number: m. sg \| f. sg \| m. pl \| f. pl       |

Agreement uses the closest subject before the placeholder (`{sujet}`,
`{archetype}`, `{historique}` or `{metier}`), or the first one after it when
there is none before ("Interpellée ce matin, une mouette…"). Put a variant
before or right after its subject: a variant placed after an object still
agrees with the subject. Variants written inside bank entries follow the same
rule (see [Adding words](#adding-words)).

## Adding a theme

A theme is **one CSS file and one entry in `data/themes.json`**. No JavaScript
and no HTML to touch.

### 1. The entry in `data/themes.json`

```json
{
  "id": "pastel",
  "name": "Pastel",
  "fonts": "https://fonts.googleapis.com/css2?family=Fraunces:wght@700&family=DM+Mono&display=swap",
  "animation": "print",
  "export": "plain",
  "backgrounds": 4,
  "labels": {
    "titreSite": "Phrases absurdes",
    "generer": "Générer",
    "favori": "Garder",
    "absurdite": "Absurdité",
    "niveaux": ["Un peu", "Beaucoup", "À la folie"],
    "…": "…"
  }
}
```

| Key           | Required | Meaning |
| ------------- | -------- | ------- |
| `id`          | yes      | Lowercase letters, digits and `-`. Also the CSS file name: `css/themes/<id>.css`. |
| `name`        | yes      | Shown in the theme switcher. |
| `labels`      | yes      | The wording of the page in this theme (see below). |
| `fonts`       | no       | A Google Fonts `css2` URL. It is only loaded when the theme becomes active, and remembered so the next visit loads it before the first paint. |
| `animation`   | no       | `print`, `stick` or `slot-machine` (see `js/animations.js`). Without it, sentences appear without animation. `stick` needs pieces drawn as atomic boxes (`.chunk-text { display: inline-block }`). |
| `backgrounds` | no       | A number of background variants (2 or more). On every generation `<html>` gets a new `data-bg="0"`…`"n-1"`, for the stylesheet to color. |
| `export`      | no       | The style of the exported image: `plain`, `journal`, `stickers` or `minimal` (see `js/export.js`). Without it, `plain`. |

**Labels.** Every element of `index.html` with `data-label="key"` takes its text
from the active theme, and every `data-label-aria="key"` its `aria-label`.
Give every key (copy the list of an existing theme): the tests page fails
when one is missing. A key whose value is `""` hides its element in that theme
(the minimal theme has no tagline this way). `niveaux` is the list of the three
absurdity level names. The optional `mode` object renames modes in this theme,
e.g. `"mode": { "etude": "Sciences" }`; the tests page checks that each key is
an existing mode id.

**The exported image** uses the theme's own colors and fonts: `js/export.js`
reads the CSS variables of `<html>` (`--page-bg`, `--ink`, `--muted`,
`--accent`, `--font-title`, `--font-text`, `--font-label`; the stickers style
also `--card`, `--pink`, `--cyan`, `--green`, `--grey`). The `plain` style
draws the mode name and the sentence, centered on `--page-bg`, so a new theme
gets a matching image without any code. Its labels `image`, `imageFormat`,
`imagePortrait`, `imageCarre`, `imageOk` and `imageEchec` name the button, its
format menu and its feedback. A new image style is an entry of `STYLES` in
`js/export.js` (`fonts` to load, `paint` to draw); the tests page checks that
every `export` value is one of them.

`"default"` at the top of the file is the theme of a first visit. If you change
it, also change the two variables under the "Keep in sync" comment (theme id
and fonts URL) in the small script in the `<head>` of `index.html`: there is
no build step to share the value.

### 2. The stylesheet `css/themes/<id>.css`

Scope every rule under `[data-theme="<id>"]`. A theme defines both its look
and its layout:

```css
[data-theme="pastel"] {
  /* Variables read by base.css */
  --page-bg: #fdf6ec;
  --ink: #2a2a2a;
  --muted: #5a5550;
  --accent: #2a2a2a;
  --accent-ink: #fdf6ec;
  --focus: #2a2a2a;
  --panel-bg: #fdf6ec;
  --panel-width: 28rem;
  --backdrop: rgb(0 0 0 / 0.4);
}

[data-theme="pastel"] .stage {
  grid-template-areas: "headline" "controls" "daily";
}
```

What is useful to know:

- `base.css` only gives a plain single column, the side panel and the
  accessibility helpers; it holds no colors and no fonts.
- The page structure is shared: `.masthead`, `.modes` (radio buttons),
  `.stage` with `.headline`, `.controls` and `.daily`, `.colophon`, and the
  `dialog.archives` panel. Hide what the theme does not need (`display: none`):
  the archives panel always holds the sentence of the day too.
- A piece of the sentence is
  `span.chunk > button.chunk-toggle + span.chunk-text`. The button is visually
  hidden (keyboard and screen readers use it); style `.chunk-text`, and
  `.chunk.is-locked .chunk-text` for a locked piece. Fixed words are
  `span.word`, words inside a piece `span.piece-word`, and a piece with the
  punctuation glued to it shares a `span.glue`.
- Each piece gets a random `--tilt` (between -2deg and 2deg), kept while it is
  locked, if the theme wants to use it.
- Keep a contrast of at least 4.5:1, a visible focus ring and buttons of at
  least 44px. Respect `prefers-reduced-motion` for any transition the theme adds.

The theme then appears in the switcher, <kbd>T</kbd> cycles through it, and the
choice is remembered.

## How the themes work

- The active theme is the `data-theme` attribute of `<html>`, and only its
  stylesheet and fonts are loaded.
- A small inline script in `<head>` reads the saved choice before the first
  paint and writes the right stylesheet and fonts links, so there is no flash
  of the wrong theme. A first visit gets the default theme.
- `js/themes.js` builds the switcher, applies the labels and, on a switch,
  waits for the new stylesheet and fonts before swapping, with a 200 ms fade
  (View Transitions API when available; instant with reduced motion).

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
   before `:` and `%` and inside `« »`, no space before `,` and `.`; straight
   apostrophes become `’`. A sentence that opens with a number ("48 % des…")
   is left as is.

To add an h aspiré word, append its stem to `H_ASPIRE` in `js/grammar.js`.

## Roadmap

The architecture already prepares these features:

- **Custom word banks**: `generateSentence()` receives the banks as an argument.
  User banks stored with `storage.js` (`loadData('customWords')`) only need to be
  merged into `state.words` before generating; import/export is a
  `JSON.stringify` download and a file input + `JSON.parse` with validation.
- **Share link (`?s=...`)**: a generated sentence is a serializable object
  (`modeId`, `templateIndex`, `picks`). Encoding the mode, template index and the
  index of each pick in its bank as base64url in the URL lets `main.js` rebuild
  the exact sentence on load (and still re-run the grammar).
