/**
 * tests.js — tiny in-browser test runner, no dependencies.
 * Checks the grammar engine, the generator and the integrity of the data.
 */
import { realize, chunksToText, startsWithVowelSound } from '../js/grammar.js';
import {
  parseTemplate, generateSentence, generateDailySentence, pickEntry,
  absurdityOf, mulberry32, slotsOf, dateKey,
} from '../js/generator.js';
import { ANIMATION_NAMES, buildWordPool, randomTilt } from '../js/animations.js';

const NBSP = ' ';
const NNBSP = ' ';
const results = [];

/* ------------------------------------------------------------------ */
/* Runner                                                              */
/* ------------------------------------------------------------------ */

function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
  }
}

function assertEqual(actual, expected, context = '') {
  if (actual !== expected) {
    throw new Error(`${context}\n  expected: ${show(expected)}\n  actual:   ${show(actual)}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Makes invisible spaces visible in failure messages. */
function show(value) {
  return JSON.stringify(value).replaceAll(NNBSP, '⍽').replaceAll(NBSP, '·');
}

function report() {
  const failures = results.filter((r) => !r.ok);
  const list = document.getElementById('results');
  for (const r of results) {
    const li = document.createElement('li');
    li.className = r.ok ? 'pass' : 'fail';
    li.textContent = `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`;
    if (r.detail) {
      const detail = document.createElement('span');
      detail.className = 'detail';
      detail.textContent = r.detail;
      li.append(detail);
    }
    list.append(li);
  }
  const summary = document.getElementById('summary');
  summary.className = failures.length ? 'fail' : 'pass';
  summary.dataset.failures = String(failures.length);
  summary.textContent = `${results.length - failures.length}/${results.length} passed`;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const subject = (text, genre = 'm', nombre = 'sg') => ({ text, genre, nombre });

function render(template, picks) {
  return chunksToText(realize(parseTemplate(template), picks));
}

function sentenceText(sentence) {
  return chunksToText(realize(sentence.parts, sentence.picks));
}

const ELIDABLE = new Set(['le', 'la', 'de', 'que']);

/** Returns a description of the first typographic/grammar problem, or null. */
function findTextIssue(text) {
  const plain = text.replaceAll(NBSP, ' ').replaceAll(NNBSP, ' ');
  if (/[{}[\]']/.test(text)) return 'leftover placeholder or straight apostrophe';
  if (/ {2}| [,.]/.test(plain)) return 'bad spacing';
  if (!/^\p{Lu}/u.test(text)) return 'no capital letter';
  if (/(^|[^\p{L}])(de|à) les?(?![\p{L}])/iu.test(plain)) return 'missed contraction';
  const tokens = plain.split(' ');
  for (let i = 0; i < tokens.length - 1; i++) {
    if (ELIDABLE.has(tokens[i].toLowerCase()) && startsWithVowelSound(tokens[i + 1])) {
      return `missed elision "${tokens[i]} ${tokens[i + 1]}"`;
    }
  }
  return null;
}

async function fetchJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

function grammarTests(words) {
  const verb = (inf) => words.verbe.find((v) => v.inf === inf);

  const cases = [
    ['plural agreement + à le → au', '{sujet} {verbe} {complement}.',
      { 0: subject('les hamsters du club', 'm', 'pl'), 1: verb('parler à'), 2: subject('le hibou') },
      'Les hamsters du club parlent au hibou.'],
    ['plural past tense + de les → des', '{sujet} {verbe_passe} {complement}.',
      { 0: subject('les voisins', 'm', 'pl'), 1: verb('rêver de'), 2: subject('les impôts') },
      'Les voisins ont rêvé des impôts.'],
    ['de un → d’un', 'La revanche de {sujet}', { 0: subject('un ornithorynque') },
      'La revanche d’un ornithorynque'],
    ['h aspiré: de le homard → du homard', 'La revanche de {sujet}', { 0: subject('le homard') },
      'La revanche du homard'],
    ['elision of le before a vowel, capitalized', '{sujet} {verbe} {complement}',
      { 0: subject('le ornithorynque'), 1: verb('rêver de'), 2: subject('le orang-outan') },
      'L’ornithorynque rêve de l’orang-outan'],
    ['que un → qu’un', 'Il paraît que {sujet} rit.', { 0: subject('un pigeon') },
      'Il paraît qu’un pigeon rit.'],
    ['que + infinitive → qu’avaler', 'Mieux vaut {verbe_inf} {complement} que {verbe_inf} {complement}.',
      { 0: verb('manger'), 1: subject('le hamster'), 2: verb('avaler'), 3: subject('les huîtres') },
      'Mieux vaut manger le hamster qu’avaler les huîtres.'],
    ['4-way variant agrees with a following subject', '{lieu} : {vu|vue|vus|vues} hier, {sujet} {a|ont} ri.',
      { 0: 'Vesoul', 1: subject('les huîtres', 'f', 'pl') },
      `Vesoul${NBSP}: vues hier, les huîtres ont ri.`],
    ['de des → de', '{sujet} {verbe} {complement}.',
      { 0: subject('ma tante', 'f'), 1: verb('rêver de'), 2: subject('des chaussettes', 'f', 'pl') },
      'Ma tante rêve de chaussettes.'],
    ['capital letter after "!"', 'Ce n\'est pas ma faute ! {sujet} dort.', { 0: subject('le chat') },
      `Ce n’est pas ma faute${NNBSP}! Le chat dort.`],
    ['forced singular {verbe:sg} + à les → aux', 'Qui {verbe:sg} {complement}.',
      { 0: verb('parler à'), 1: subject('les impôts') }, 'Qui parle aux impôts.'],
    ['si il → s’il', 'On verra si il pleut.', {}, 'On verra s’il pleut.'],
    ['French spacing before ? ; : and inside « »', '{signe} : oui ? non ; « peut-être ».', { 0: 'Lion' },
      `Lion${NBSP}: oui${NNBSP}? Non${NNBSP}; «${NBSP}peut-être${NBSP}».`],
    ['unknown bank stays visible', 'Voici {inconnu}.', {}, 'Voici [inconnu].'],
  ];

  for (const [name, template, picks, expected] of cases) {
    test(`grammar: ${name}`, () => assertEqual(render(template, picks), expected, template));
  }

  test('grammar: h aspiré and vowel exceptions', () => {
    assert(startsWithVowelSound('hippopotame'), 'h muet: hippopotame');
    assert(startsWithVowelSound('huître'), 'h muet: huître');
    for (const word of ['hibou', 'hamster', 'homard', 'haricot', 'onze', 'yaourt']) {
      assert(!startsWithVowelSound(word), `no elision before "${word}"`);
    }
  });

  test('grammar: a chunk keeps the slot of the word it ends with', () => {
    const chunks = realize(parseTemplate('{sujet} {verbe} {complement}.'),
      { 0: subject('le facteur'), 1: verb('parler à'), 2: subject('le maire') });
    assertEqual(JSON.stringify(chunks.map((c) => [c.slot, c.text])),
      JSON.stringify([[0, 'Le facteur'], [1, 'parle'], [2, 'au maire'], [null, '.']]));
  });
}

function generatorTests(words, modes) {
  test('generator: every template of every mode renders clean French', () => {
    const problems = [];
    const rng = mulberry32(2026); // seeded: a failure can be replayed
    for (const mode of modes) {
      // One single-template mode per template, so none of them can be skipped.
      for (const template of mode.templates) {
        const single = { ...mode, templates: [template] };
        for (let level = 1; level <= 3; level++) {
          for (let i = 0; i < 20; i++) {
            const text = sentenceText(generateSentence({ words, mode: single, level, rng }));
            const issue = findTextIssue(text);
            if (issue) problems.push(`${issue}: ${text}`);
          }
        }
      }
    }
    assert(problems.length === 0, problems.slice(0, 5).join('\n'));
  });

  test('generator: the text checker catches known mistakes', () => {
    const wrong = ['Il rêve de un pigeon.', 'Il parle à le maire.', 'Le portrait de hippopotame.',
      'pas de majuscule.', 'Un  espace.', 'Une {fuite}.'];
    for (const text of wrong) assert(findTextIssue(text), `not caught: ${text}`);
    assertEqual(findTextIssue('Le portrait du homard.'), null, 'false positive');
  });

  test('generator: picks respect the absurdity level', () => {
    for (const level of [1, 2]) {
      for (let i = 0; i < 200; i++) {
        const entry = pickEntry(words.sujet, level, Math.random);
        assert(absurdityOf(entry) <= level, `level ${level} picked "${entry.text}"`);
      }
    }
  });

  test('generator: no duplicate entry within a sentence', () => {
    const mode = modes.find((m) => m.id === 'proverbe');
    for (let i = 0; i < 200; i++) {
      const sentence = generateSentence({ words, mode, level: 3 });
      const entries = Object.values(sentence.picks);
      assertEqual(new Set(entries).size, entries.length, sentenceText(sentence));
    }
  });

  test('generator: locked slots keep their entry and the template', () => {
    const mode = modes[0];
    const first = generateSentence({ words, mode, level: 3 });
    const second = generateSentence({ words, mode, level: 3, previous: first, locked: new Set([0]) });
    assertEqual(second.templateIndex, first.templateIndex, 'template');
    assert(second.picks[0] === first.picks[0], 'locked subject changed');
    assert(second.keptTemplate === true && first.keptTemplate === false, 'keptTemplate flag');
  });

  test('generator: a new template is drawn without locks', () => {
    const mode = modes[0];
    const first = generateSentence({ words, mode });
    const second = generateSentence({ words, mode, previous: first });
    assert(second.templateIndex !== first.templateIndex, 'same template twice in a row');
  });

  test('generator: dateKey uses the local calendar date', () => {
    assertEqual(dateKey(new Date(2026, 2, 31, 0, 30)), '2026-03-31');
  });

  test('generator: mulberry32 is deterministic', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 5; i++) assertEqual(a(), b());
  });

  test('generator: sentence of the day is stable for a calendar day', () => {
    // Local times: the seed is the calendar date the visitor sees.
    const morning = sentenceText(generateDailySentence(words, modes, new Date(2026, 11, 16, 0, 5)));
    const night = sentenceText(generateDailySentence(words, modes, new Date(2026, 11, 16, 23, 55)));
    const nextDay = sentenceText(generateDailySentence(words, modes, new Date(2026, 11, 17, 0, 5)));
    assertEqual(night, morning, 'same day');
    assert(nextDay !== morning, 'next day should differ');
  });
}

function dataTests(words, modes, themes, page) {
  test('data: at least 30 entries per word bank', () => {
    for (const [bank, entries] of Object.entries(words)) {
      assert(entries.length >= 30, `${bank}: ${entries.length} entries`);
    }
  });

  test('data: entries carry the tags the grammar needs', () => {
    for (const s of words.sujet) {
      assert(['m', 'f'].includes(s.genre) && ['sg', 'pl'].includes(s.nombre), `subject "${s.text}"`);
    }
    for (const v of words.verbe) {
      assert(v.inf && v.sg && v.pl && v.passe, `verb "${v.inf}"`);
    }
    for (const entries of Object.values(words)) {
      for (const e of entries) assert([1, 2, 3].includes(e.absurdite), `absurdite of ${JSON.stringify(e)}`);
    }
  });

  test('data: every placeholder points to an existing bank', () => {
    for (const mode of modes) {
      for (const template of mode.templates) {
        for (const slot of slotsOf(parseTemplate(template))) {
          assert(words[slot.bank], `${mode.id}: unknown bank "${slot.bank}" in "${template}"`);
        }
      }
    }
  });

  test('data: the default theme exists and theme ids are unique', () => {
    const ids = themes.themes.map((t) => t.id);
    assert(ids.includes(themes.default), `default "${themes.default}"`);
    assertEqual(new Set(ids).size, ids.length, 'duplicate theme id');
  });

  test('data: every theme defines every label used by index.html', () => {
    const doc = new DOMParser().parseFromString(page, 'text/html');
    const keys = new Set();
    for (const el of doc.querySelectorAll('[data-label]')) keys.add(el.dataset.label.split('.')[0]);
    for (const el of doc.querySelectorAll('[data-label-aria]')) keys.add(el.dataset.labelAria);
    assert(keys.size > 10, `only ${keys.size} label keys found in index.html`);
    for (const theme of themes.themes) {
      for (const key of keys) assert(key in theme.labels, `${theme.id}: missing label "${key}"`);
      assertEqual(theme.labels.niveaux?.length, 3, `${theme.id}: niveaux`);
    }
  });

  test('data: theme animations and backgrounds are valid', () => {
    for (const theme of themes.themes) {
      if ('animation' in theme) {
        assert(ANIMATION_NAMES.includes(theme.animation), `${theme.id}: unknown animation "${theme.animation}"`);
      }
      if ('backgrounds' in theme) {
        assert(Number.isInteger(theme.backgrounds) && theme.backgrounds >= 2, `${theme.id}: backgrounds`);
      }
    }
  });
}

function animationTests(words) {
  test('animations: the word pool holds unique real words', () => {
    const pool = buildWordPool(words);
    assert(pool.length > 100, `only ${pool.length} words`);
    assertEqual(new Set(pool).size, pool.length, 'duplicates');
    for (const word of pool) assert(/^[\p{L}’'-]{3,}$/u.test(word), `odd word "${word}"`);
    assertEqual(buildWordPool({ sujet: [{ text: 'un pigeon', genre: 'm', absurdite: 2 }] }).join(','), 'pigeon', 'small bank');
  });

  test('animations: tilts stay between -2 and 2 degrees', () => {
    for (let i = 0; i < 500; i++) {
      const tilt = randomTilt();
      assert(tilt >= -2 && tilt <= 2, `tilt ${tilt}`);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.text();
}

/** Runs a suite; an error outside test() fails this suite only. */
function suite(name, fn) {
  try {
    fn();
  } catch (error) {
    results.push({ name: `${name}: suite setup`, ok: false, detail: error.message });
  }
}

async function run() {
  let data;
  try {
    const [words, modesFile, themes, page] = await Promise.all([
      fetchJSON('../data/words.json'),
      fetchJSON('../data/modes.json'),
      fetchJSON('../data/themes.json'),
      fetchText('../index.html'),
    ]);
    data = { words, modes: modesFile.modes, themes, page };
  } catch (error) {
    results.push({ name: 'loading test data', ok: false, detail: error.message });
  }
  if (data) {
    suite('grammar', () => grammarTests(data.words));
    suite('generator', () => generatorTests(data.words, data.modes));
    suite('data', () => dataTests(data.words, data.modes, data.themes, data.page));
    suite('animations', () => animationTests(data.words));
  }
  report();
}

run();
