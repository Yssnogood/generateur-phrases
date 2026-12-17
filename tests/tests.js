/**
 * tests.js — tiny in-browser test runner, no dependencies.
 * Checks the grammar engine, the generator and the integrity of the data.
 */
import { realize, chunksToText, startsWithVowelSound, SUBJECT_BANKS, entryText } from '../js/grammar.js';
import {
  parseTemplate, generateSentence, generateDailySentence, pickEntry,
  absurdityOf, mulberry32, slotsOf, dateKey, fakeStat, GENERATED_BANKS,
} from '../js/generator.js';
import { ANIMATION_NAMES, buildWordPool, randomTilt } from '../js/animations.js';
import { findTextIssue, sentenceText, runStressCheck } from './check.js';
import { wrapWords, fitText, IMAGE_FORMATS, EXPORT_STYLES, stickerGroups, layoutStickers, pickStickerSize, avoidOrphan } from '../js/export.js';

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
    ['4-way variant agrees with a following subject', '{ville} : {vu|vue|vus|vues} hier, {sujet} {a|ont} ri.',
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
    ['entry variant agrees with a plural subject', '{sujet} {verbe} {complement} {raison}.',
      { 0: subject('les voisins', 'm', 'pl'), 1: verb('parler à'), 2: subject('le hibou'), 3: 'pour faire plaisir à {sa|leur} mère' },
      'Les voisins parlent au hibou pour faire plaisir à leur mère.'],
    ['entry variant agrees with a singular subject', '{sujet} dort {raison}.',
      { 0: subject('le chat'), 1: { text: 'pour obtenir {son|leur} badge', absurdite: 1 } },
      'Le chat dort pour obtenir son badge.'],
    ['4-way entry variant', '{sujet} {a|ont} ri {circonstance}.',
      { 0: subject('les huîtres', 'f', 'pl'), 1: '{seul|seule|seuls|seules} dans le noir' },
      'Les huîtres ont ri seules dans le noir.'],
    ['entry variants are resolved before elision', '{sujet} dort {raison}.',
      { 0: subject('le chat'), 1: 'à cause de {le orage|les orages}' }, 'Le chat dort à cause de l’orage.'],
    ['entry variants are resolved before contractions', '{sujet} dorment {raison}.',
      { 0: subject('les chats', 'm', 'pl'), 1: 'à cause de {le orage|les orages}' }, 'Les chats dorment à cause des orages.'],
    ['a subject entry agrees with itself', '{sujet} dort.', { 0: subject('la reine {fatigué|fatiguée|fatigués|fatiguées}', 'f') },
      'La reine fatiguée dort.'],
    ['verb entry variants agree too, in every tense', '{sujet} {verbe} et {verbe_passe}.',
      { 0: subject('les voisins', 'm', 'pl'),
        1: { inf: 'parler à {son|leur} chef', sg: 'parle à {son|leur} chef', pl: 'parlent à {son|leur} chef', passe: 'a parlé à {son|leur} chef' },
        2: { inf: 'saluer {sa|leur} mère', sg: 'salue {sa|leur} mère', pl: 'saluent {sa|leur} mère', passe: 'a salué {sa|leur} mère' } },
      'Les voisins parlent à leur chef et ont salué leur mère.'],
    ['entry variant without a subject is singular', 'Voici {raison}.', { 0: '{sa|leur} mère' }, 'Voici sa mère.'],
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
      'pas de majuscule.', 'Un  espace.', 'Une {fuite}.', 'Il rêve de des chaussettes.',
      'Il pense à les impôts.', 'On verra si il pleut.', 'Je ne aime pas ça.', "L'apostrophe.",
      'Un [inconnu].', 'Une virgule , mal placée.',
      `Bref${NBSP}, il dort.`, `Il rêve «${NBSP}de${NBSP}un pigeon${NBSP}».`];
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
      // A plain string, or an object without "absurdite", is level 1 (see the README).
      for (const e of entries) {
        if (typeof e === 'string' || !('absurdite' in e)) continue;
        assert([1, 2, 3].includes(e.absurdite), `absurdite of ${JSON.stringify(e)}`);
      }
    }
  });

  const NEW_BANKS = ['archetype', 'historique', 'maladie', 'lieu', 'source', 'objet', 'metier', 'liaison'];

  test('data: the new banks exist with at least 35 entries', () => {
    for (const bank of NEW_BANKS) assert(words[bank]?.length >= 35, `${bank}: ${words[bank]?.length ?? 0} entries`);
  });

  test('data: subjects and objects carry gender and number', () => {
    for (const bank of [...SUBJECT_BANKS, 'objet', 'maladie']) {
      for (const e of words[bank] ?? []) {
        assert(['m', 'f'].includes(e.genre) && ['sg', 'pl'].includes(e.nombre), `${bank}: "${e.text}"`);
      }
    }
    for (const e of words.historique) assertEqual(e.nombre, 'sg', `historique "${e.text}"`);
  });

  test('data: every bank has realistic entries, and plural subjects exist for {sujet:pl}', () => {
    for (const [bank, entries] of Object.entries(words)) {
      assert(entries.some((e) => absurdityOf(e) === 1), `${bank}: no entry at level 1`);
    }
    const plural = [...SUBJECT_BANKS].flatMap((bank) => words[bank] ?? []).filter((e) => e.nombre === 'pl');
    assert(plural.length >= 25, `${plural.length} plural subjects`);
    // "{stat} de {sujet:pl}" must contract: "48 % des voisins", never "de deux pingouins".
    for (const e of plural) assert(/^les /i.test(e.text), `plural subject "${e.text}"`);
  });

  test('data: variants inside entries are well formed', () => {
    for (const [bank, entries] of Object.entries(words)) {
      for (const entry of entries) {
        const values = typeof entry === 'string' ? [entry] : Object.values(entry).filter((v) => typeof v === 'string');
        for (const value of values) {
          for (const [, inner] of value.matchAll(/\{([^{}]*)\}/g)) {
            const options = inner.split('|');
            assert([2, 4].includes(options.length) && options.every((o) => o.trim() !== ''),
              `${bank}: variant {${inner}} in "${value}"`);
          }
          assert(!/[{}]/.test(value.replace(/\{[^{}]*\}/g, '')), `${bank}: stray brace in "${value}"`);
        }
      }
    }
  });

  test('data: reasons and verbs agree with the subject (no bare son, sa, ses)', () => {
    const plain = (text) => text.replace(/\{[^{}]*\}/g, '');
    const verbForms = words.verbe.flatMap((v) => [v.inf, v.sg, v.pl, v.passe, v.passe_pl].filter(Boolean));
    for (const text of [...words.raison.map(entryText), ...verbForms]) {
      assert(!/(^|\s)(son|sa|ses)\s/i.test(plain(text)), `"${text}": write {sa|leur}`);
    }
    const declare = words.verbe.find((v) => v.inf.startsWith('déclarer'));
    assertEqual(render('{sujet} {verbe_passe} {complement}.', { 0: subject('les voisins', 'm', 'pl'), 1: declare, 2: subject('la Lune', 'f') }),
      'Les voisins ont déclaré leur flamme à la Lune.', 'plural verb with a possessive');
    // Rendered with a real subject: the possessive follows its number.
    const sentence = (who, reason) => render('{sujet} dort {raison}', { 0: who, 1: reason });
    for (const reason of words.raison) {
      const singular = sentence(subject('le chat'), reason);
      const plural = sentence(subject('les chats', 'm', 'pl'), reason);
      assert(!/\bleurs?\b/.test(singular) || /\bleurs?\b/.test(entryText(reason).replace(/\{[^{}]*\}/g, '')), `singular: ${singular}`);
      assert(!/(^|\s)(son|sa|ses)\s/.test(plural), `plural: ${plural}`);
    }
  });

  test('data: places come with their preposition, transitions end with , or :', () => {
    // Simple banks may hold plain strings (see the README): read them with entryText.
    for (const text of words.lieu.map(entryText)) assert(/^(à|au|aux|en|dans|sur|sous|près|chez|devant|derrière|par) /.test(text), `lieu "${text}"`);
    for (const text of words.liaison.map(entryText)) assert(/[,:]$/.test(text), `liaison "${text}"`);
  });

  test('data: banks mixed into one placeholder share no entry', () => {
    for (const group of [[...SUBJECT_BANKS], ['complement', 'objet']]) {
      const texts = group.flatMap((bank) => (words[bank] ?? []).map((e) => entryText(e).toLowerCase()));
      const dupes = texts.filter((text, i) => texts.indexOf(text) !== i);
      assertEqual(dupes.join(', '), '', `duplicates across ${group.join(', ')}`);
    }
  });

  test('data: entry texts are clean and unique within their bank', () => {
    for (const [bank, entries] of Object.entries(words)) {
      const texts = entries.map((e) => e.inf ?? entryText(e));
      for (const [i, text] of texts.entries()) {
        // Empty: an object without "text" (or "inf"), e.g. a typo in the key.
        assert(text !== '', `${bank}: entry without text ${JSON.stringify(entries[i])}`);
        assert(text === text.trim() && !/ {2}|[.]$/.test(text), `${bank}: "${text}"`);
      }
      assertEqual(new Set(texts).size, texts.length, `${bank}: duplicate`);
    }
  });

  test('data: every placeholder points to an existing bank', () => {
    for (const mode of modes) {
      for (const template of mode.templates) {
        for (const slot of slotsOf(parseTemplate(template))) {
          assert(words[slot.bank] || GENERATED_BANKS.includes(slot.bank), `${mode.id}: unknown bank "${slot.bank}" in "${template}"`);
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

  test('data: per-theme mode names point to existing modes', () => {
    const ids = new Set(modes.map((mode) => mode.id));
    for (const theme of themes.themes) {
      for (const [id, name] of Object.entries(theme.labels.mode ?? {})) {
        assert(ids.has(id), `${theme.id}: label for unknown mode "${id}"`);
        assert(typeof name === 'string' && name.trim() !== '', `${theme.id}: empty name for mode "${id}"`);
      }
    }
  });

  test('data: the scientific study mode has its templates and theme names', () => {
    const etude = modes.find((mode) => mode.id === 'etude');
    assert(etude, 'mode "etude" is missing');
    assert(etude.templates.length >= 10, `only ${etude.templates.length} templates`);
    const expected = { journal: 'Sciences', stickers: 'Étude sérieuse', minimal: 'étude scientifique' };
    for (const theme of themes.themes) {
      if (theme.id in expected) assertEqual(theme.labels.mode?.etude, expected[theme.id], `${theme.id}: mode name`);
    }
  });

  test('data: theme animations and backgrounds are valid', () => {
    for (const theme of themes.themes) {
      if ('animation' in theme) {
        assert(ANIMATION_NAMES.includes(theme.animation), `${theme.id}: unknown animation "${theme.animation}"`);
      }
      if ('export' in theme) {
        assert(EXPORT_STYLES.includes(theme.export), `${theme.id}: unknown export style "${theme.export}"`);
      }
      if ('backgrounds' in theme) {
        assert(Number.isInteger(theme.backgrounds) && theme.backgrounds >= 2, `${theme.id}: backgrounds`);
      }
    }
  });
}

function engineTests(words) {
  const verb = (inf) => words.verbe.find((v) => v.inf === inf);
  const generate = (template, banks, rng = Math.random, level = 3) =>
    generateSentence({ words: { verbe: words.verbe, ...banks }, mode: { id: 't', templates: [template] }, level, rng });

  test('engine: {stat} is a French percentage between 2 and 98', () => {
    const rng = mulberry32(7);
    let precise = 0;
    for (let i = 0; i < 2000; i++) {
      const { text } = fakeStat(rng);
      const match = /^(\d{1,2})(?:,([1-9]))? %$/.exec(text);
      assert(match, `bad format "${text}"`);
      const value = Number(match[1]) + (match[2] ? Number(match[2]) / 10 : 0);
      assert(value >= 2 && value <= 98, `out of range: ${text}`);
      if (match[2]) precise++;
    }
    assert(precise > 400 && precise < 800, `${precise} precise values out of 2000`);
  });

  test('engine: {stat} renders with a no-break space and keeps the next word lowercase', () => {
    assertEqual(render('{stat} de {sujet:pl} {verbe}.', { 0: { text: '73,4 %' }, 1: subject('les voisins', 'm', 'pl'), 2: verb('manger') }),
      `73,4${NBSP}% des voisins mangent.`);
    assertEqual(render('Selon un sondage, {stat} de {sujet} rit.', { 0: { text: '42 %' }, 1: subject('la population', 'f') }),
      `Selon un sondage, 42${NBSP}% de la population rit.`);
  });

  test('engine: {stat} is a lockable slot, the same for a given seed', () => {
    const a = generate('{stat} de rien.', {}, mulberry32(3));
    const b = generate('{stat} de rien.', {}, mulberry32(3));
    assertEqual(sentenceText(a), sentenceText(b), 'seeded');
    const again = generateSentence({ words, mode: { id: 't', templates: ['{stat} de rien.'] }, previous: a, locked: new Set([0]) });
    assert(again.picks[0] === a.picks[0], 'a locked stat changed');
  });

  test('engine: archetypes, historical figures and jobs are subjects', () => {
    const banks = {
      historique: [{ text: 'Napoléon', genre: 'm', nombre: 'sg' }],
      archetype: [{ text: 'les influenceurs crypto', genre: 'm', nombre: 'pl' }],
      metier: [{ text: 'une sommelière de soupe', genre: 'f', nombre: 'sg' }],
    };
    assertEqual(sentenceText(generate('{historique} {verbe_passe} hier.', banks)).split(' ')[1], 'a', 'historique singular');
    assertEqual(sentenceText(generate('{archetype} {a|ont} ri.', banks)), 'Les influenceurs crypto ont ri.');
    assertEqual(sentenceText(generate('{vu|vue|vus|vues} hier, {metier} dort.', banks)), 'Vue hier, une sommelière de soupe dort.');
  });

  test('engine: {bank:pl} and {bank:sg} draw entries of that number only', () => {
    const banks = { sujet: [subject('le chat'), subject('les chats', 'm', 'pl'), subject('la poule', 'f')] };
    for (let i = 0; i < 100; i++) {
      assertEqual(generate('{sujet:pl}', banks).picks[0].nombre, 'pl', ':pl');
      assertEqual(generate('{sujet:sg}', banks).picks[0].nombre, 'sg', ':sg');
    }
    // A verb keeps the forced number ({verbe:sg}), it has no "nombre" tag.
    assert(generate('Qui {verbe:sg}', banks).picks[0].inf, 'verb with :sg');
  });

  test('engine: {sujet} mixes in the new subject banks, half the time the original', () => {
    const banks = {
      sujet: [subject('le chat')],
      archetype: [subject('un influenceur crypto')],
      historique: [subject('Napoléon')],
      metier: [subject('un sommelier de soupe')],
      complement: [subject('le maire')],
      objet: [subject('un rond-point')],
    };
    const rng = mulberry32(11);
    const counts = {};
    let objects = 0;
    for (let i = 0; i < 3000; i++) {
      const sentence = generate('{sujet} voit {complement}.', banks, rng);
      counts[sentence.picks[0].text] = (counts[sentence.picks[0].text] ?? 0) + 1;
      if (sentence.picks[1].text === 'un rond-point') objects++;
    }
    assert(counts['le chat'] > 1300 && counts['le chat'] < 1700, `original subjects: ${counts['le chat']} / 3000`);
    for (const text of ['un influenceur crypto', 'Napoléon', 'un sommelier de soupe']) {
      assert(counts[text] > 300, `${text}: ${counts[text]}`);
    }
    assert(objects > 800 && objects < 1200, `objects as complements: ${objects} / 3000`);
  });

  test('engine: a missing bank of a mix is ignored', () => {
    const banks = { sujet: [subject('le chat')], complement: [subject('le maire')] };
    for (let i = 0; i < 50; i++) assertEqual(sentenceText(generate('{sujet} voit {complement}.', banks)), 'Le chat voit le maire.');
  });

  test('engine: a mix leaves out banks with nothing at the level', () => {
    const banks = { sujet: [{ ...subject('le chat'), absurdite: 1 }], historique: [{ ...subject('Napoléon'), absurdite: 3 }] };
    for (let i = 0; i < 100; i++) assertEqual(generate('{sujet}', banks, Math.random, 1).picks[0].text, 'le chat', 'level 1');
    const seen = new Set();
    for (let i = 0; i < 100; i++) seen.add(generate('{sujet}', banks, Math.random, 3).picks[0].text);
    assert(seen.has('Napoléon'), 'level 3 should still use it');
  });

  test('engine: {sujet:pl} never draws from a bank without plurals', () => {
    const banks = { sujet: [subject('les chats', 'm', 'pl')], historique: [subject('Napoléon')] };
    for (let i = 0; i < 100; i++) assertEqual(generate('{sujet:pl}', banks).picks[0].text, 'les chats');
  });
}

function stressTests(words, modes) {
  test('stress: 200 sentences per mode and level read as clean French', () => {
    const report = runStressCheck(words, modes, { count: 200 });
    const failures = report.flatMap(({ mode, problems }) => problems.map((p) => `[${mode}] ${p.issue}: ${p.text}`));
    assert(failures.length === 0, `${failures.length} problems (details: tests/check.html)\n${failures.slice(0, 5).join('\n')}`);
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

function exportTests() {
  // One unit per character: easy to reason about.
  const measure = (text) => text.length;

  test('export: formats are portrait 4:5 and square', () => {
    assertEqual(JSON.stringify(IMAGE_FORMATS), JSON.stringify({
      portrait: { width: 1080, height: 1350 }, square: { width: 1080, height: 1080 },
    }));
  });

  test('export: lines break at plain spaces only', () => {
    const text = `Selon mon kiné, 48${NBSP}% des voisins${NNBSP}! Vesoul${NBSP}: ok.`;
    const lines = wrapWords(text, 12, measure);
    assertEqual(lines.join(' '), text, 'no text lost');
    assert(lines.some((line) => line.includes(`48${NBSP}%`)), `48 % split: ${JSON.stringify(lines)}`);
    assert(lines.every((line) => !line.startsWith(NBSP) && !line.startsWith(NNBSP) && !/^[%!:]/.test(line)),
      `a line starts with punctuation: ${JSON.stringify(lines)}`);
  });

  test('export: a word wider than the line gets a line of its own', () => {
    assertEqual(JSON.stringify(wrapWords('un anticonstitutionnellement bref', 8, measure)),
      JSON.stringify(['un', 'anticonstitutionnellement', 'bref']));
  });

  test('export: stickers keep glued text with its label', () => {
    const chunks = realize(parseTemplate('Exclusif : {stat} de {sujet:pl}, {lieu}.'),
      { 0: '48 %', 1: subject('les voisins', 'm', 'pl'), 2: 'à Vesoul' });
    const groups = stickerGroups(chunks).map((group) => group.map((item) => (item.label ? `[${item.text}]` : item.text)).join(''));
    // No-break spaces glue too: "Exclusif :" is one block, as on the page.
    assertEqual(JSON.stringify(groups), JSON.stringify([`Exclusif${NBSP}:`, `[48${NBSP}%]`, '[des voisins],', '[à Vesoul].']));
  });

  test('export: a sticker row never gets wider than the card', () => {
    const groups = stickerGroups([{ slot: 0, sep: '', text: 'une très longue étiquette qui ne tient pas sur une ligne' }, { slot: null, sep: '', text: '.' }]);
    const layout = layoutStickers(groups, { maxWidth: 400, size: 20, measure: (t) => t.length * 10 });
    assert(layout.width <= 400, `row of ${layout.width}`);
    const label = layout.rows[0].items[0];
    assert(label.lines.length > 1, 'the label should wrap');
    assertEqual(layout.rows[0].items[1].lineOffset, (label.lines.length - 1) * label.lineHeight, 'the period follows the last line');
  });

  test('export: sticker size prefers large text, then labels in one piece', () => {
    // Fake layouts: one label, wrapping into more lines as the size grows.
    const layoutAt = (size) => ({ width: 100, height: size * 4, rows: [{ items: [{ label: true, lines: Array(Math.ceil(size / 40)).fill('x') }] }] });
    // Fits up to 200 (height 800); 3 lines or fewer up to 120; one line up to 40.
    assertEqual(pickStickerSize(layoutAt, { w: 100, h: 800 }, 200), 120, 'largest size with 3 lines at most');
    assertEqual(pickStickerSize(layoutAt, { w: 100, h: 800 }, 48), 40, 'one line when it costs 20% or less');
  });

  test('export: no single word alone on the last line', () => {
    assertEqual(JSON.stringify(avoidOrphan(['un pigeon mange', 'tout'], 20, measure)), JSON.stringify(['un pigeon', 'mange tout']));
    assertEqual(JSON.stringify(avoidOrphan(['un pigeon mange', 'tout'], 8, measure)), JSON.stringify(['un pigeon mange', 'tout']), 'kept when it would not fit');
    assertEqual(JSON.stringify(avoidOrphan(['le chat', 'dort'], 20, measure)), JSON.stringify(['le chat', 'dort']), 'kept when the line above would keep one word');
  });

  test('export: fitText picks the largest size that fits', () => {
    const measureAt = (text, size) => text.length * size * 0.5;
    const text = 'Le hamster du voisin a repeint la tour Eiffel en pleine assemblée générale.';
    const fit = fitText(text, { maxWidth: 1000, maxHeight: 600, maxSize: 120, measureAt });
    assert(fit.lines.length * fit.lineHeight <= 600, 'too tall');
    assert(fit.lines.every((line) => measureAt(line, fit.size) <= 1000), 'too wide');
    const bigger = fitText(text, { maxWidth: 1000, maxHeight: 600, maxSize: fit.size + 2, minSize: fit.size + 2, measureAt });
    assert(bigger.lines.length * bigger.lineHeight > 600 || bigger.lines.some((line) => measureAt(line, bigger.size) > 1000),
      `size ${fit.size} is not the largest`);
    assertEqual(fitText('Court.', { maxWidth: 1000, maxHeight: 600, maxSize: 120, measureAt }).size, 120, 'short text stays at the maximum');
  });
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
    suite('engine', () => engineTests(data.words));
    suite('stress', () => stressTests(data.words, data.modes));
    suite('export', () => exportTests());
  }
  report();
}

run();
