/**
 * grammar.js — French grammar helpers.
 *
 * Turns a parsed template + picked entries into clean French text:
 *   - subject/verb agreement (singular/plural) and gender/number variants,
 *     in templates and inside bank entries ("à {sa|leur} mère"),
 *   - elision (le → l’, de → d’, que → qu’…) with an "h aspiré" exception list,
 *   - contractions (de le → du, à le → au, de les → des, à les → aux),
 *   - capitalization and French typography (narrow no-break space before ! ? ;
 *     and no-break space before : and %).
 *
 * The result is a list of "chunks": runs of text that belong either to a slot
 * of the template (lockable in the UI) or to the template's fixed text.
 */

const NBSP = ' ';   // no-break space, before ":" and inside « »
const NNBSP = ' ';  // narrow no-break space, before ! ? ;
const APOSTROPHE = '’';

/**
 * Banks whose entries can be the subject of a sentence: verbs and
 * variants agree with the closest one (see findSubject).
 */
export const SUBJECT_BANKS = new Set(['sujet', 'archetype', 'historique', 'metier']);

/** Words that lose their last vowel before a vowel sound. */
const ELIDABLE = new Set([
  'le', 'la', 'de', 'que', 'je', 'me', 'te', 'se', 'ne',
  'jusque', 'lorsque', 'puisque', 'quoique',
]);

/** Pairs merged into a single word. "de des" → "de" (indefinite plural after "de"). */
const CONTRACTIONS = {
  'de le': 'du',
  'de les': 'des',
  'à le': 'au',
  'à les': 'aux',
  'de des': 'de',
};

/**
 * Word stems starting with an "h aspiré": no elision before them
 * ("le hibou", not "l’hibou"). Matched as prefixes, lowercase.
 */
const H_ASPIRE = [
  'hache', 'hachis', 'haie', 'haine', 'halte', 'hamac', 'hamburger', 'hamster',
  'hanche', 'hand', 'hangar', 'hareng', 'hargne', 'haricot', 'harnais', 'harp',
  'hasard', 'hausse', 'haut', 'havre', 'hennir', 'hérisson', 'hernie', 'héron',
  'héros', 'hêtre', 'hibou', 'hiérarchie', 'hippie', 'hockey', 'hold-up',
  'hollandais', 'homard', 'hongr', 'honte', 'hoquet', 'hors', 'hot-dog', 'hotte',
  'houle', 'housse', 'houx', 'hublot', 'huée', 'huit', 'hurl', 'hutte',
];

/** Words that start with a vowel but do not trigger elision ("le onze"). */
const VOWEL_EXCEPTIONS = ['onze', 'onzième', 'ouistiti', 'oui'];

const VOWEL_START = /^[aeiouàâäéèêëîïôöùûüœæ]/;

/* ------------------------------------------------------------------ */
/* Agreement                                                           */
/* ------------------------------------------------------------------ */

/**
 * Returns the text form of a verb entry.
 * @param {object} verb  { inf, sg, pl, passe, passe_pl? }
 * @param {'present'|'passe'|'inf'} form
 * @param {'sg'|'pl'} number
 */
export function conjugate(verb, form, number) {
  if (form === 'inf') return verb.inf;
  if (form === 'passe') {
    if (number !== 'pl') return verb.passe;
    return verb.passe_pl ?? pluralizePast(verb.passe);
  }
  return verb[number] ?? verb.sg;
}

/** "a mangé" → "ont mangé" (only "avoir" verbs are expected). */
function pluralizePast(passe) {
  return passe.replace(/^a\s/, 'ont ').replace(/^est\s/, 'sont ');
}

/**
 * Picks the right option of a variant placeholder.
 *   2 options: [singular, plural]                       e.g. {a|ont}
 *   4 options: [m. sg, f. sg, m. pl, f. pl]             e.g. {vu|vue|vus|vues}
 */
export function chooseVariant(options, genre, number) {
  if (options.length === 4) {
    const index = (number === 'pl' ? 2 : 0) + (genre === 'f' ? 1 : 0);
    return options[index];
  }
  if (options.length === 2) return number === 'pl' ? options[1] : options[0];
  return options[0];
}

/** Text of a bank entry: plain strings are allowed for simple banks. */
export function entryText(entry) {
  return typeof entry === 'string' ? entry : entry?.text ?? '';
}

/* ------------------------------------------------------------------ */
/* Realization: template parts + picks → chunks                        */
/* ------------------------------------------------------------------ */

/**
 * Builds the final sentence.
 * @param {Array} parts  parsed template (see generator.js parseTemplate)
 * @param {Object} picks slot index → picked entry
 * @returns {Array<{slot: number|null, sep: string, text: string}>}
 */
export function realize(parts, picks) {
  const pieces = parts.map((part, i) => ({
    text: renderPart(part, picks, findSubject(parts, picks, i)),
    slot: part.kind === 'slot' ? part.index : null,
  }));

  let tokens = tokenize(pieces);
  tokens = applyElision(tokens);
  tokens = applyContractions(tokens);
  tokens = capitalizeSentences(tokens);
  return toChunks(tokens);
}

/** Plain text of a realized sentence. */
export function chunksToText(chunks) {
  return chunks.map((chunk) => chunk.sep + chunk.text).join('');
}

/**
 * The subject a part agrees with: the closest subject slot before it,
 * otherwise the first one after it (e.g. "Interpellés ce matin, les voisins…").
 */
function findSubject(parts, picks, index) {
  const isSubject = (part) => part.kind === 'slot' && SUBJECT_BANKS.has(part.bank);
  for (let i = index; i >= 0; i--) {
    if (isSubject(parts[i])) return picks[parts[i].index];
  }
  for (let i = index + 1; i < parts.length; i++) {
    if (isSubject(parts[i])) return picks[parts[i].index];
  }
  return null;
}

/** Text of one template part before any elision/typography. */
function renderPart(part, picks, subject) {
  const number = part.mod === 'sg' || part.mod === 'pl' ? part.mod : subject?.nombre ?? 'sg';
  const genre = subject?.genre ?? 'm';

  if (part.kind === 'text') return part.value;
  if (part.kind === 'variant') return chooseVariant(part.options, genre, number);

  const entry = picks[part.index];
  if (entry == null) return `[${part.name}]`; // unknown or empty bank: stay visible
  const text = part.bank === 'verbe' ? conjugate(entry, part.form ?? 'present', number) : entryText(entry);
  return resolveVariants(text, genre, number);
}

/**
 * Variants written inside an entry, e.g. "pour faire plaisir à {sa|leur} mère",
 * agree with the subject of the sentence like template variants, in every
 * bank, verbs included ("parle à {son|leur} chef"). A subject entry agrees
 * with itself. Braces without "|" are left as they are.
 */
export function resolveVariants(text, genre, number) {
  if (!text.includes('{')) return text;
  return text.replace(/\{([^{}|]*(?:\|[^{}|]*)+)\}/g,
    (_, inner) => chooseVariant(inner.split('|'), genre, number));
}

/* ------------------------------------------------------------------ */
/* Tokens                                                              */
/* ------------------------------------------------------------------ */

/**
 * Splits pieces into word tokens, remembering which slot each word comes from
 * and whether whitespace preceded it. Punctuation needing special spacing
 * (« » ! ? ; : %) becomes its own token.
 */
function tokenize(pieces) {
  const tokens = [];
  let space = false;
  for (const { text, slot } of pieces) {
    const normalized = text.replace(/'/g, APOSTROPHE);
    for (const [word] of normalized.matchAll(/\s+|\S+/g)) {
      if (/^\s/.test(word)) {
        space = true;
        continue;
      }
      for (const sub of word.split(/([«»!?;:%]+)/).filter(Boolean)) {
        tokens.push({ text: sub, slot, space });
        space = false;
      }
    }
  }
  return tokens;
}

/** True if the word starts with a vowel sound (h muet included). */
export function startsWithVowelSound(word) {
  const w = word.toLowerCase().replace(/^[^\p{L}]+/u, '');
  if (!w) return false;
  if (w.startsWith('h')) return !H_ASPIRE.some((stem) => w.startsWith(stem));
  if (!VOWEL_START.test(w)) return false;
  return !VOWEL_EXCEPTIONS.some((ex) => w === ex || w.startsWith(`${ex}-`));
}

function canElide(word, next) {
  const w = word.toLowerCase();
  if (w === 'si') return /^ils?$/i.test(next); // "si il" → "s’il"
  return ELIDABLE.has(w) && startsWithVowelSound(next);
}

/**
 * "le ornithorynque" → "l’ornithorynque". The merged word belongs to the
 * slot of the second word, so "de" + "un pigeon" shows as the block "d’un pigeon".
 */
function applyElision(tokens) {
  const out = [];
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    if (next && next.space && canElide(token.text, next.text)) {
      next.text = token.text.slice(0, -1) + APOSTROPHE + next.text;
      next.space = token.space;
      return;
    }
    out.push(token);
  });
  return out;
}

/** "à le maire" → "au maire", "de les impôts" → "des impôts". */
function applyContractions(tokens) {
  const out = [];
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    const key = next && next.space && `${token.text} ${next.text}`.toLowerCase();
    if (key && CONTRACTIONS[key]) {
      next.text = matchCase(CONTRACTIONS[key], token.text);
      next.space = token.space;
      return;
    }
    out.push(token);
  });
  return out;
}

/**
 * Capitalizes the first letter of the text and after . ! ?
 * A sentence may start with a number ("42 % des voisins"): then nothing
 * is capitalized.
 */
function capitalizeSentences(tokens) {
  let capitalizeNext = true;
  for (const token of tokens) {
    if (capitalizeNext && /^\d/.test(token.text)) {
      capitalizeNext = false;
    } else if (capitalizeNext && /\p{L}/u.test(token.text)) {
      token.text = capitalizeFirstLetter(token.text);
      capitalizeNext = false;
    }
    if (/[.!?]$/.test(token.text)) capitalizeNext = true;
  }
  return tokens;
}

function capitalizeFirstLetter(text) {
  return text.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/** Gives `word` the same initial case as `model` ("De" + "le" → "Du"). */
function matchCase(word, model) {
  return model[0] === model[0].toUpperCase() ? capitalizeFirstLetter(word) : word;
}

/** Space to insert before a token, following French typography. */
function separatorBefore(prev, token) {
  if (!prev) return '';
  const text = token.text;
  if (/^[!?;]/.test(text)) return NNBSP;
  if (/^[:»%]/.test(text)) return NBSP;
  if (/«$/.test(prev.text)) return NBSP;
  if (/^[.,…)]/.test(text)) return '';
  return token.space ? ' ' : '';
}

/** Groups consecutive tokens of the same slot into chunks. */
function toChunks(tokens) {
  const chunks = [];
  tokens.forEach((token, i) => {
    const sep = separatorBefore(tokens[i - 1], token);
    const last = chunks[chunks.length - 1];
    if (last && last.slot === token.slot) {
      last.text += sep + token.text;
    } else {
      chunks.push({ slot: token.slot, sep, text: token.text });
    }
  });
  return chunks;
}
