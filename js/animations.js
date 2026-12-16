/**
 * animations.js — how a new sentence makes its entrance.
 *
 * A theme picks one style by name with "animation" in data/themes.json;
 * a theme without one shows sentences without animation. Only what is
 * new moves: unlocked pieces, plus the fixed words when the template
 * changed. Nothing moves when the user prefers reduced motion.
 *
 *   print         lines appear one after the other (fade and short slide)
 *   stick         labels drop, bounce and stick at their tilt; needs
 *                 pieces drawn as atomic boxes (display: inline-block)
 *   slot-machine  every word spins like a reel, then they stop one by one
 *
 * The Web Animations API drives everything: no keyframes to copy into a
 * new theme's stylesheet. Only the slot machine has a few base.css rules
 * (.is-spinning, .reel).
 */
import { prefersReducedMotion } from './themes.js';

const EASE_OUT = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

const STYLES = {
  print,
  stick,
  'slot-machine': slotMachine,
};

/** Names a theme can use in themes.json ("animation"). */
export const ANIMATION_NAMES = Object.keys(STYLES);

/**
 * Animates the sentence that was just rendered.
 * @param {string|undefined} name  the theme's "animation"
 * @param {Element} sentence       #sentence
 * @param {object} fresh
 * @param {Set<number>} fresh.slots   slots drawn again (not locked)
 * @param {boolean} fresh.template    true when the template changed
 * @param {string[]} pool             words the slot machine spins through
 */
export function animateSentence(name, sentence, { slots, template }, pool = []) {
  const style = STYLES[name];
  if (!style || prefersReducedMotion()) return;
  const pieces = [...sentence.querySelectorAll('.chunk')]
    .filter((piece) => slots.has(Number(piece.dataset.slot)));
  const words = template ? [...sentence.querySelectorAll('.word')] : [];
  style({ pieces, words, pool });
}

/** A random tilt for a sticker, in degrees, between -2 and 2. */
export function randomTilt() {
  return Math.round((Math.random() * 4 - 2) * 10) / 10;
}

/**
 * Every word of the banks, once, for the slot machine's reels.
 * @param {object} banks  data/words.json
 */
export function buildWordPool(banks) {
  const words = new Set();
  for (const entries of Object.values(banks)) {
    for (const entry of entries) {
      for (const value of Object.values(entry)) {
        if (typeof value !== 'string') continue;
        for (const word of value.split(' ')) {
          if (/^[\p{L}’'-]{3,}$/u.test(word)) words.add(word);
        }
      }
    }
  }
  return [...words];
}

/* ------------------------------------------------------------------ */
/* print: line by line                                                 */
/* ------------------------------------------------------------------ */

function print({ pieces, words }) {
  const targets = inReadingOrder([...words, ...pieceWords(pieces)]);
  const lines = lineIndexes(targets);
  for (const target of targets) {
    // top, not transform: transforms do not apply to inline text.
    target.style.position = 'relative';
    const animation = target.animate(
      [{ opacity: 0, top: '0.3em' }, { opacity: 1, top: '0' }],
      { duration: 420, delay: lines.get(target) * 130, easing: EASE_OUT, fill: 'backwards' },
    );
    whenDone(animation, () => target.style.removeProperty('position'));
  }
}

/**
 * Line number of each element (0 for the first line holding one of
 * them), from their position on screen.
 */
function lineIndexes(elements) {
  const tops = elements.map((element) => element.getBoundingClientRect().top);
  const lineTops = [];
  for (const top of [...tops].sort((a, b) => a - b)) {
    if (lineTops.length === 0 || top - lineTops.at(-1) > 8) lineTops.push(top);
  }
  return new Map(elements.map((element, i) => [
    element,
    lineTops.filter((lineTop) => lineTop <= tops[i] + 8).length - 1,
  ]));
}

/* ------------------------------------------------------------------ */
/* stick: labels drop and stick                                        */
/* ------------------------------------------------------------------ */

function stick({ pieces, words }) {
  for (const word of words) {
    word.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out', fill: 'backwards' });
  }
  pieces.forEach((piece, i) => {
    const label = piece.querySelector('.chunk-text');
    const tilt = parseFloat(label.style.getPropertyValue('--tilt')) || 0;
    // The last frame matches the stylesheet (rotate(var(--tilt))): no jump at the end.
    label.animate([
      { offset: 0, opacity: 0, transform: `translateY(-1.1em) rotate(${tilt * 4}deg)` },
      { offset: 0.55, opacity: 1, transform: `translateY(0.08em) rotate(${tilt}deg) scale(1.03, 0.95)` },
      { offset: 0.78, transform: `translateY(-0.04em) rotate(${tilt}deg)` },
      { offset: 1, transform: `rotate(${tilt}deg)` },
    ], { duration: 560, delay: i * 90, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'backwards' });
  });
}

/* ------------------------------------------------------------------ */
/* slot-machine: reels that stop one by one                            */
/* ------------------------------------------------------------------ */

function slotMachine({ pieces, words, pool }) {
  if (pool.length === 0) return;
  const targets = inReadingOrder([...words, ...pieceWords(pieces)]);
  // All reels start together and stop one after the other, within ~1.5 s.
  const step = Math.min(110, 1200 / targets.length);
  targets.forEach((target, i) => spin(target, 300 + i * step, pool));
}

/**
 * Lays a reel over the word: the word itself turns transparent (so the
 * layout never moves) and a strip of random words scrolls in a window
 * one line high, ending on the real word at the exact same place.
 */
function spin(word, duration, pool) {
  // The word's box is the font's full height; with tight leading it is
  // taller than a line. The window is one line, centered on that box,
  // so neighboring reels never overlap.
  const box = word.getBoundingClientRect().height;
  const line = parseFloat(getComputedStyle(word).lineHeight) || box;
  const inset = (box - line) / 2;
  const count = 3 + Math.round(duration / 110);

  const strip = document.createElement('span');
  strip.className = 'reel-strip';
  for (let i = 0; i < count; i++) strip.append(reelLine(pick(pool), line));
  strip.append(reelLine(word.textContent, line));

  const reel = document.createElement('span');
  reel.className = 'reel';
  reel.setAttribute('aria-hidden', 'true');
  reel.style.top = `${inset}px`;
  reel.style.bottom = `${inset}px`;
  reel.append(strip);

  word.classList.add('is-spinning');
  word.append(reel);
  const animation = strip.animate(
    [{ transform: 'translateY(0)' }, { transform: `translateY(${-count * line}px)` }],
    { duration, easing: 'cubic-bezier(0.3, 0.6, 0.35, 1.04)' },
  );
  whenDone(animation, () => {
    reel.remove();
    word.classList.remove('is-spinning');
  });
}

/** One line of the strip: same line height as the sentence, same baseline. */
function reelLine(text, height) {
  const line = document.createElement('span');
  line.textContent = text;
  line.style.height = `${height}px`;
  line.style.lineHeight = `${height}px`;
  return line;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function pieceWords(pieces) {
  return pieces.flatMap((piece) => [...piece.querySelectorAll('.piece-word')]);
}

function inReadingOrder(elements) {
  return elements.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** Runs cleanup when the animation ends or is cancelled. */
function whenDone(animation, cleanup) {
  animation.finished.then(cleanup, cleanup);
}
