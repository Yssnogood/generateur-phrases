/**
 * check.js — stress check of the generated French.
 *
 * Generates many sentences per mode and per absurdity level and flags the
 * mistakes the grammar engine must never let through. Used by the test
 * page (tests/), by the report page (tests/check.html) and from the
 * browser console on those pages: stressCheck() or stressCheck({ count: 500 }).
 */
import { realize, chunksToText, startsWithVowelSound } from '../js/grammar.js';
import { generateSentence, mulberry32 } from '../js/generator.js';

// Escapes, not literal characters: an editor or a copy cannot turn them into plain spaces.
const NBSP = '\u00A0';
const NNBSP = '\u202F';

/** Words that must elide before a vowel sound (le ornithorynque → l’ornithorynque). */
const ELIDABLE = new Set(['le', 'la', 'de', 'que', 'ne', 'je', 'me', 'te', 'se']);

/**
 * The first typographic or grammar problem of a sentence, or null.
 * @param {string} text
 */
export function findTextIssue(text) {
  const plain = text.replaceAll(NBSP, ' ').replaceAll(NNBSP, ' ');
  if (/[{}[\]]/.test(text)) return 'leftover placeholder';
  if (text.includes("'")) return 'straight apostrophe';
  if (/ {2}/.test(plain)) return 'double space';
  if (/ [,.]/.test(plain)) return 'space before , or .';
  if (/^\s|\s$/.test(text)) return 'space at an end';
  if (!/^[\p{Lu}\d«]/u.test(text)) return 'no capital letter';
  const contraction = /(?:^|[^\p{L}])((?:de|à) les?|de des)(?![\p{L}])/iu.exec(plain);
  if (contraction) return `missed contraction "${contraction[1]}"`;
  if (/(?:^|[^\p{L}])si il/iu.test(plain)) return 'missed elision "si il"';
  const tokens = plain.split(' ');
  for (let i = 0; i < tokens.length - 1; i++) {
    if (ELIDABLE.has(tokens[i].toLowerCase()) && startsWithVowelSound(tokens[i + 1])) {
      return `missed elision "${tokens[i]} ${tokens[i + 1]}"`;
    }
  }
  return null;
}

/** Plain text of a generated sentence. */
export function sentenceText(sentence) {
  return chunksToText(realize(sentence.parts, sentence.picks));
}

/**
 * Generates `count` sentences per mode and per absurdity level.
 * @returns {Array<{ mode: string, total: number, problems: Array<{ issue: string, text: string }> }>}
 */
export function runStressCheck(words, modes, { count = 200, seed = 2026 } = {}) {
  const rng = mulberry32(seed); // seeded: a failure can be replayed
  return modes.map((mode) => {
    const problems = [];
    for (let level = 1; level <= 3; level++) {
      for (let i = 0; i < count; i++) {
        const text = sentenceText(generateSentence({ words, mode, level, rng }));
        const issue = findTextIssue(text);
        if (issue) problems.push({ issue, text });
      }
    }
    return { mode: mode.id, total: count * 3, problems };
  });
}

/**
 * Console helper: loads the data, runs the check and prints a table.
 * Usage on tests/ or tests/check.html: stressCheck() or stressCheck({ count: 500, seed: 7 }).
 */
export async function stressCheck(options = {}) {
  const base = new URL('../data/', import.meta.url);
  const [words, modesFile] = await Promise.all([
    fetch(new URL('words.json', base)).then((r) => r.json()),
    fetch(new URL('modes.json', base)).then((r) => r.json()),
  ]);
  const report = runStressCheck(words, modesFile.modes, options);
  console.table(report.map(({ mode, total, problems }) => ({ mode, sentences: total, problems: problems.length })));
  for (const { mode, problems } of report) {
    for (const { issue, text } of problems.slice(0, 5)) console.warn(`[${mode}] ${issue}: ${text}`);
  }
  return report;
}

globalThis.stressCheck = stressCheck;
