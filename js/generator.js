/**
 * generator.js — sentence generation (no DOM here).
 *
 * A template such as "{sujet} {verbe} {complement}." is parsed into parts.
 * Each placeholder becomes a numbered "slot" filled with an entry from a
 * word bank. A generated sentence is a plain, serializable object:
 *
 *   { modeId, templateIndex, parts, picks: { [slotIndex]: entry }, keptTemplate }
 *
 * Text is produced later by grammar.js (realize), so a locked verb can still
 * agree with a newly drawn subject.
 */

/* ------------------------------------------------------------------ */
/* Template parsing                                                    */
/* ------------------------------------------------------------------ */

/**
 * Parses a template into parts:
 *   { kind: 'text', value }
 *   { kind: 'variant', options }                 from {a|ont}
 *   { kind: 'slot', name, bank, form, mod, index } from {verbe_passe:sg}
 *
 * Placeholder syntax: {bank}, {bank_form}, {bank:sg} or {bank_form:pl}.
 * Bank names therefore must not contain "_". On a verb, :sg / :pl forces
 * the number; on a bank whose entries have "nombre", it only draws
 * entries of that number ({sujet:pl} → a plural subject).
 */
export function parseTemplate(template) {
  const parts = [];
  const placeholder = /\{([^{}]+)\}/g;
  let slotCount = 0;
  let last = 0;

  for (const match of template.matchAll(placeholder)) {
    if (match.index > last) parts.push({ kind: 'text', value: template.slice(last, match.index) });
    const part = parsePlaceholder(match[1]);
    if (part.kind === 'slot') part.index = slotCount++;
    parts.push(part);
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push({ kind: 'text', value: template.slice(last) });
  return parts;
}

function parsePlaceholder(inner) {
  if (inner.includes('|')) return { kind: 'variant', options: inner.split('|') };
  const [name, mod = null] = inner.split(':');
  const [bank, form = null] = name.split('_');
  return { kind: 'slot', name, bank, form, mod };
}

/** Only the slot parts of a parsed template. */
export function slotsOf(parts) {
  return parts.filter((part) => part.kind === 'slot');
}

/* ------------------------------------------------------------------ */
/* Random picking                                                      */
/* ------------------------------------------------------------------ */

/**
 * Placeholders that draw from several banks, with a weight per bank.
 * {sujet} takes its original bank half the time, otherwise an archetype,
 * a historical figure or a job; {complement} sometimes takes an object.
 * A bank missing from words.json is simply left out.
 */
const BANK_MIXES = {
  sujet: [['sujet', 3], ['archetype', 1], ['historique', 1], ['metier', 1]],
  complement: [['complement', 2], ['objet', 1]],
};

/** Placeholders whose value is generated, not drawn from a bank. */
const GENERATED = {
  stat: fakeStat,
};

/** Names of the generated placeholders ({stat}): valid without a bank. */
export const GENERATED_BANKS = Object.keys(GENERATED);

/**
 * A fake statistic, French style: "42 %" or, 3 times out of 10, a
 * ridiculously precise "73,4 %". Between 2 and 98. The space before "%"
 * becomes a no-break space in grammar.js.
 */
export function fakeStat(rng = Math.random) {
  if (rng() < 0.3) {
    let tenths = 21 + Math.floor(rng() * 959); // 2,1 … 97,9
    if (tenths % 10 === 0) tenths += 1;         // never "45,0"
    return { text: `${Math.floor(tenths / 10)},${tenths % 10} %` };
  }
  return { text: `${2 + Math.floor(rng() * 97)} %` };
}

/**
 * Entries of the given number ("sg" or "pl") when the bank tags its
 * entries with "nombre"; banks without that tag (verbs…) are kept whole.
 */
function filterByNumber(entries, number) {
  if (!number || !entries?.some((entry) => entry?.nombre)) return entries;
  return entries.filter((entry) => entry?.nombre === number);
}

/** The entry of one slot: generated, or drawn from its bank (or mix of banks). */
function pickForSlot(words, slot, level, rng, used) {
  if (GENERATED[slot.bank]) return GENERATED[slot.bank](rng);
  const number = slot.mod === 'sg' || slot.mod === 'pl' ? slot.mod : null;
  const banks = (BANK_MIXES[slot.bank] ?? [[slot.bank, 1]])
    .map(([bank, weight]) => [filterByNumber(words[bank], number), weight])
    .filter(([entries]) => entries?.length);
  if (banks.length === 0) return null;
  // In a mix, a bank with nothing at or below the level would bring
  // nonsense into a realistic sentence: leave it out when another can serve.
  const fitting = banks.filter(([entries]) => entries.some((entry) => absurdityOf(entry) <= level));
  const candidates = fitting.length ? fitting : banks;
  const [entries] = candidates.length === 1
    ? candidates[0]
    : candidates[weightedIndex(candidates.map(([, weight]) => weight), rng)];
  return pickEntry(entries, level, rng, used);
}

/** Absurdity level of an entry (1 = realistic … 3 = nonsense). */
export function absurdityOf(entry) {
  return (typeof entry === 'object' && entry?.absurdite) || 1;
}

/**
 * Picks an entry whose absurdity is <= level. Entries matching the level
 * exactly are 3× more likely, so each level keeps its own flavour.
 * Entries in `avoid` are skipped when possible (no duplicate in a sentence).
 */
export function pickEntry(entries, level, rng, avoid = new Set()) {
  if (!entries?.length) return null;
  const fresh = entries.filter((entry) => !avoid.has(entry));
  const base = fresh.length ? fresh : entries;
  const allowed = base.filter((entry) => absurdityOf(entry) <= level);
  const pool = allowed.length ? allowed : base;
  const weights = pool.map((entry) => (absurdityOf(entry) === level ? 3 : 1));
  return pool[weightedIndex(weights, rng)];
}

function weightedIndex(weights, rng) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let target = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i];
    if (target < 0) return i;
  }
  return weights.length - 1;
}

/** Random template index, different from the previous one when possible. */
function pickTemplateIndex(mode, rng, previous) {
  const count = mode.templates.length;
  const avoid = previous?.modeId === mode.id && count > 1 ? previous.templateIndex : -1;
  let index;
  do {
    index = Math.floor(rng() * count);
  } while (index === avoid);
  return index;
}

/* ------------------------------------------------------------------ */
/* Generation                                                          */
/* ------------------------------------------------------------------ */

/**
 * Generates a sentence.
 * @param {object} options
 * @param {object} options.words    banks, keyed by bank name (see data/words.json)
 * @param {object} options.mode     a mode from data/modes.json
 * @param {number} [options.level]  absurdity level, 1 to 3
 * @param {function} [options.rng]  random function returning [0, 1)
 * @param {object} [options.previous] previous sentence (to keep locked slots)
 * @param {Set<number>} [options.locked] indexes of locked slots
 */
export function generateSentence({ words, mode, level = 2, rng = Math.random, previous = null, locked = new Set() }) {
  // With locked slots, keep the same template so the locks still make sense.
  const keepTemplate = previous?.modeId === mode.id && locked.size > 0;
  const templateIndex = keepTemplate ? previous.templateIndex : pickTemplateIndex(mode, rng, previous);
  const parts = parseTemplate(mode.templates[templateIndex]);

  const picks = {};
  const used = new Set();

  if (keepTemplate) {
    for (const slot of slotsOf(parts)) {
      if (locked.has(slot.index)) {
        picks[slot.index] = previous.picks[slot.index];
        used.add(picks[slot.index]);
      }
    }
  }

  for (const slot of slotsOf(parts)) {
    if (slot.index in picks) continue;
    const entry = pickForSlot(words, slot, level, rng, used);
    if (entry == null) console.warn(`Unknown or empty word bank: "${slot.bank}"`);
    picks[slot.index] = entry;
    used.add(entry);
  }

  // keptTemplate tells the UI that the fixed words did not change
  // (only unlocked slots need an entry animation).
  return { modeId: mode.id, templateIndex, parts, picks, keptTemplate: keepTemplate };
}

/* ------------------------------------------------------------------ */
/* Seeded randomness (sentence of the day)                             */
/* ------------------------------------------------------------------ */

/** mulberry32: tiny deterministic PRNG. Same seed → same sequence. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, as an unsigned 32-bit integer. */
export function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Local calendar date key ("2026-12-16"). Everyone who sees the date
 * 16 December gets the same seed, whatever their time zone.
 */
export function dateKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Sentence of the day: same for everybody on a given calendar date. */
export function generateDailySentence(words, modes, date = new Date()) {
  const rng = mulberry32(hashString(`phrase-du-jour:${dateKey(date)}`));
  const mode = modes[Math.floor(rng() * modes.length)];
  return generateSentence({ words, mode, level: 3, rng });
}
