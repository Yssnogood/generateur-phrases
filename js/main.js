/**
 * main.js — user interface: data loading, events and rendering.
 *
 * Generation lives in generator.js, French grammar in grammar.js,
 * persistence in storage.js and per-theme wording in themes.js.
 */
import { generateSentence, generateDailySentence, dateKey } from './generator.js';
import { realize, chunksToText } from './grammar.js';
import {
  loadData, saveData, createItem, pushHistory,
  isFavorite, toggleFavorite, removeFavorite, sanitizeItems,
} from './storage.js';
import { initThemes, label, modeLabel, currentTheme, nextBackground } from './themes.js';
import { animateSentence, randomTilt, buildWordPool } from './animations.js';
import { renderImage, deliverImage, IMAGE_FORMATS } from './export.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FEEDBACK_MS = 1500;

/** Icon at rest and label keys of the success / failure feedback. */
const COPY_FEEDBACK = { icon: 'i-copy', done: 'copie', failed: 'copieEchec' };
const IMAGE_FEEDBACK = { icon: 'i-image', done: 'imageOk', failed: 'imageEchec' };

/** Single source of truth for the UI. */
const state = {
  words: null,          // word banks (data/words.json)
  modes: [],            // modes (data/modes.json)
  modeId: 'libre',
  level: 2,             // absurdity, 1 to 3
  sentence: null,       // last generator output
  chunks: [],           // last grammar output
  generation: 0,        // counts generations (the exported image follows it)
  locked: new Set(),    // indexes of locked slots
  tilts: new Map(),     // slot -> tilt in degrees, drawn again with the piece
  wordPool: [],         // every word of the banks (slot-machine reels)
  dailyText: '',        // sentence of the day
  favorites: [],        // [{ id, text, modeId, date }], newest first
  history: [],          // same shape, last 20 sentences
};

/** DOM references, filled by cacheElements(). */
const els = {};

init();

/* ------------------------------------------------------------------ */
/* Startup                                                             */
/* ------------------------------------------------------------------ */

async function init() {
  cacheElements();
  try {
    const [words, modesFile] = await Promise.all([
      fetchJSON('data/words.json'),
      fetchJSON('data/modes.json'),
      // Without themes.json the page keeps its HTML wording: not fatal.
      initThemes().catch((error) => console.warn('Themes unavailable:', error)),
    ]);
    state.words = words;
    state.wordPool = buildWordPool(words);
    state.modes = modesFile.modes;
  } catch (error) {
    showLoadError(error);
    return;
  }

  restoreSavedState();
  renderModes();
  revealCheckedMode();
  // Web fonts (display=swap) and rotations change the width of the options.
  document.fonts?.ready.then(revealCheckedMode);
  window.addEventListener('resize', onWidthChange(revealCheckedMode));
  renderAbsurdity();
  renderEdition();
  bindEvents();
  setupSpeech();
  renderDaily();
  renderArchives();
  generate();
}

function cacheElements() {
  const byId = (id) => document.getElementById(id);
  Object.assign(els, {
    modeList: byId('mode-list'),
    kicker: byId('sentence-kicker'),
    sentence: byId('sentence'),
    generate: byId('generate'),
    copy: byId('copy'),
    exportButton: byId('export'),
    exportMenu: byId('export-menu'),
    favorite: byId('favorite'),
    speak: byId('speak'),
    unlockAll: byId('unlock-all'),
    status: byId('status'),
    editionDate: byId('edition-date'),
    editionNumber: byId('edition-number'),
    archivesOpen: byId('archives-open'),
    archives: byId('archives'),
    archivesClose: byId('archives-close'),
    favoritesBadge: byId('favorites-badge'),
    favoritesTitle: byId('favorites-title'),
    favoritesList: byId('favorites-list'),
    favoritesEmpty: byId('favorites-empty'),
    historyList: byId('history-list'),
    historyEmpty: byId('history-empty'),
    historyClear: byId('history-clear'),
    dailyTexts: document.querySelectorAll('.js-daily-text'),
  });
}

async function fetchJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

function showLoadError(error) {
  console.error(error);
  els.sentence.textContent =
    'Impossible de charger les données du site. Si vous avez ouvert le fichier directement, ' +
    'lancez plutôt un petit serveur local (voir le README).';
  els.sentence.classList.add('is-error');
  els.generate.disabled = true;
  els.exportButton.disabled = true;
}

/** Preferences, favorites and history from a previous visit. */
function restoreSavedState() {
  const prefs = loadData('prefs', {});
  if (state.modes.some((mode) => mode.id === prefs.modeId)) state.modeId = prefs.modeId;
  if ([1, 2, 3].includes(prefs.level)) state.level = prefs.level;
  state.favorites = sanitizeItems(loadData('favorites', []));
  state.history = sanitizeItems(loadData('history', []));
}

function savePrefs() {
  saveData('prefs', { modeId: state.modeId, level: state.level });
}

function bindEvents() {
  els.generate.addEventListener('click', generate);
  els.copy.addEventListener('click', () => copyText(currentText(), els.copy));
  els.favorite.addEventListener('click', () => toggleFavoriteText(currentText(), state.modeId));
  els.speak.addEventListener('click', () => toggleSpeech(currentText()));
  els.unlockAll.addEventListener('click', unlockAll);
  els.exportButton.addEventListener('click', toggleExportMenu);
  els.exportMenu.addEventListener('click', onExportFormatClick);
  els.exportButton.parentElement.addEventListener('keydown', onExportKeydown);
  els.exportButton.parentElement.addEventListener('focusout', onExportFocusOut);
  document.addEventListener('pointerdown', onPointerDownOutsideExport);
  els.modeList.addEventListener('change', onModeChange);
  document.querySelector('.absurdity').addEventListener('change', onAbsurdityChange);
  els.sentence.addEventListener('click', onSentenceClick);

  for (const button of document.querySelectorAll('[data-daily="copy"]')) {
    button.addEventListener('click', () => copyText(state.dailyText, button));
  }
  for (const button of document.querySelectorAll('[data-daily="favorite"]')) {
    button.addEventListener('click', () => toggleFavoriteText(state.dailyText, 'jour'));
  }

  els.archivesOpen.addEventListener('click', openArchives);
  els.archivesClose.addEventListener('click', () => els.archives.close());
  els.archives.addEventListener('close', onArchivesClose);
  els.archives.addEventListener('pointerdown', onArchivesPointerDown);
  els.archives.addEventListener('click', onArchivesBackdropClick);
  els.favoritesList.addEventListener('click', onFavoritesClick);
  els.historyList.addEventListener('click', onHistoryClick);
  els.historyClear.addEventListener('click', clearHistory);

  document.addEventListener('keydown', onGlobalKeydown);
  document.addEventListener('themechange', onThemeChange);
}

/* ------------------------------------------------------------------ */
/* Generation                                                          */
/* ------------------------------------------------------------------ */

function currentMode() {
  return state.modes.find((mode) => mode.id === state.modeId) ?? state.modes[0];
}

function currentText() {
  return chunksToText(state.chunks);
}

function generate() {
  state.sentence = generateSentence({
    words: state.words,
    mode: currentMode(),
    level: state.level,
    previous: state.sentence,
    locked: state.locked,
  });
  state.chunks = realize(state.sentence.parts, state.sentence.picks);
  state.generation += 1;
  const freshSlots = new Set(state.chunks
    .filter((chunk) => chunk.slot !== null && !state.locked.has(chunk.slot))
    .map((chunk) => chunk.slot));
  for (const slot of freshSlots) state.tilts.set(slot, randomTilt());

  nextBackground(); // themes with several background colors change it each time
  renderSentence();
  animateSentence(currentTheme()?.animation, els.sentence, {
    slots: freshSlots,
    template: !state.sentence.keptTemplate,
  }, state.wordPool);
  announce(currentText());

  state.history = pushHistory(state.history, createItem(currentText(), state.modeId));
  saveData('history', state.history);
  renderArchives();
}

/* ------------------------------------------------------------------ */
/* Sentence                                                            */
/* ------------------------------------------------------------------ */

/**
 * Draws the sentence: slot chunks become lockable pieces (see createChunk),
 * fixed template words become plain <span class="word">s.
 */
function renderSentence() {
  const fragment = document.createDocumentFragment();
  for (const group of groupGluedNodes(sentenceNodes(state.chunks))) {
    fragment.append(group.sep, wrapGlued(group.nodes));
  }
  els.sentence.replaceChildren(fragment);
  els.sentence.classList.remove('is-error');
  els.kicker.textContent = modeLabel(currentMode());
  els.unlockAll.hidden = state.locked.size === 0;
  setPressed(els.favorite, isFavorite(state.favorites, currentText()));
}

/**
 * The sentence as a flat list of nodes, each with the separator before it:
 * one span per fixed word, one element per lockable piece.
 * @returns {Array<{sep: string, node: Element}>}
 */
function sentenceNodes(chunks) {
  const nodes = [];
  for (const chunk of chunks) {
    if (chunk.slot === null) {
      chunk.text.split(' ').forEach((word, i) => nodes.push({ sep: i === 0 ? chunk.sep : ' ', node: createWord(word) }));
    } else {
      nodes.push({ sep: chunk.sep, node: createChunk(chunk, state.locked.has(chunk.slot)) });
    }
  }
  return nodes;
}

/**
 * Groups nodes that touch without a breaking space between them ("qu’" and
 * a piece, a piece and its period, a piece after « and a no-break space).
 * @returns {Array<{sep: string, nodes: Element[]}>}
 */
function groupGluedNodes(nodes) {
  const groups = [];
  for (const { sep, node } of nodes) {
    const glued = groups.length > 0 && !sep.includes(' ');
    if (glued) groups.at(-1).nodes.push(document.createTextNode(sep), node);
    else groups.push({ sep, nodes: [node] });
  }
  return groups;
}

/**
 * A piece and the words glued to it go in a span.glue, so a theme that
 * draws pieces as atomic boxes (tilted stickers) can keep them on one
 * line: otherwise a period could be pushed alone onto the next line.
 * The wrapper is outside the piece: punctuation stays plain, unclickable
 * text, out of the piece's button.
 */
function wrapGlued(nodes) {
  if (nodes.length === 1 || !nodes.some((node) => node.classList?.contains('chunk'))) {
    const fragment = document.createDocumentFragment();
    fragment.append(...nodes);
    return fragment;
  }
  const glue = document.createElement('span');
  glue.className = 'glue';
  glue.append(...nodes);
  return glue;
}

/** Fixed text, one span per word (animations work word by word or line by line). */
function createWord(text) {
  const span = document.createElement('span');
  span.className = 'word';
  span.textContent = text;
  return span;
}

/**
 * A lockable piece of the sentence:
 *
 *   <span class="chunk" data-slot="2">
 *     <button class="chunk-toggle" aria-pressed="false">un pigeon</button>
 *     <span class="chunk-text" aria-hidden="true">[padlock] un pigeon</span>
 *   </span>
 *
 * A <button> is always laid out as one unbreakable box (even with
 * display: inline), which breaks the flow of a headline: a long piece
 * takes the full width and punctuation can land alone on the next line.
 * So the real button, used by keyboard and screen readers, is visually
 * hidden, and the visible text is an inline span that wraps like text.
 * A click on that text toggles the lock; keyboard focus on the button
 * draws the focus ring around the text (see base.css).
 */
function createChunk(chunk, locked) {
  const piece = document.createElement('span');
  piece.className = locked ? 'chunk is-locked' : 'chunk';
  piece.dataset.slot = chunk.slot;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chunk-toggle';
  button.textContent = chunk.text;
  button.setAttribute('aria-pressed', String(locked));
  button.setAttribute('aria-describedby', 'lock-help');

  const text = document.createElement('span');
  text.className = 'chunk-text';
  text.setAttribute('aria-hidden', 'true');
  // Random tilt, kept while the piece is locked (used by the stickers theme).
  text.style.setProperty('--tilt', `${state.tilts.get(chunk.slot) ?? 0}deg`);
  // One span per word, for the animations. The padlock stays glued to
  // the first word (an icon is a line-break opportunity).
  const [first, ...rest] = chunk.text.split(' ').map(createPieceWord);
  const head = document.createElement('span');
  head.className = 'nobreak';
  head.append(createIcon('i-lock', 'lock-icon'), first);
  text.append(head);
  for (const word of rest) text.append(' ', word);

  piece.append(button, text);
  return piece;
}

function createPieceWord(text) {
  const span = document.createElement('span');
  span.className = 'piece-word';
  span.textContent = text;
  return span;
}

/** <svg class="icon …"><use href="#name"/></svg>, hidden from screen readers. */
function createIcon(name, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon ${extraClass}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#${name}`);
  svg.append(use);
  return svg;
}

function setIcon(button, name) {
  button.querySelector('use')?.setAttribute('href', `#${name}`);
}

function onSentenceClick(event) {
  const chunk = event.target.closest('.chunk');
  if (chunk) toggleLock(Number(chunk.dataset.slot));
}

function toggleLock(slot) {
  const wasLocked = state.locked.delete(slot);
  if (!wasLocked) state.locked.add(slot);
  renderSentence();
  // The sentence was redrawn: give focus back to the same piece.
  els.sentence.querySelector(`.chunk[data-slot="${slot}"] .chunk-toggle`)?.focus();
  announce(wasLocked ? 'Morceau libéré.' : 'Morceau verrouillé.');
}

function unlockAll() {
  state.locked.clear();
  renderSentence();
  els.generate.focus();
  announce('Tous les morceaux sont libérés.');
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

function renderModes() {
  const options = state.modes.map((mode) => {
    const option = document.createElement('label');
    option.className = 'mode-option';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'mode';
    input.value = mode.id;
    input.checked = mode.id === state.modeId;

    const text = document.createElement('span');
    text.textContent = modeLabel(mode);

    option.append(input, text);
    return option;
  });
  els.modeList.replaceChildren(...options);
}

/** Renames the modes in place (keeps focus and checked state). */
function renderModeLabels() {
  for (const input of els.modeList.querySelectorAll('input[name="mode"]')) {
    const mode = state.modes.find((item) => item.id === input.value);
    if (mode) input.nextElementSibling.textContent = modeLabel(mode);
  }
  if (state.sentence) els.kicker.textContent = modeLabel(currentMode());
}

/**
 * Calls fn when the window width changes only: on phones, the address bar
 * showing or hiding fires "resize" with a new height, and the mode menu
 * must not jump back while the user is swiping through it.
 */
function onWidthChange(fn) {
  let width = window.innerWidth;
  return () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    fn();
  };
}

/**
 * Menus that scroll sideways (journal and stickers on phones) open on the
 * chosen mode, even when it is the last one. Only the menu scrolls.
 */
function revealCheckedMode() {
  const option = els.modeList.querySelector('input:checked')?.closest('.mode-option');
  if (!option) return;
  const list = els.modeList.getBoundingClientRect();
  const box = option.getBoundingClientRect();
  if (box.left < list.left) els.modeList.scrollLeft -= list.left - box.left;
  else if (box.right > list.right) els.modeList.scrollLeft += box.right - list.right;
}

function onModeChange(event) {
  if (event.target.name !== 'mode') return;
  state.modeId = event.target.value;
  state.locked.clear(); // locks belong to a template of the previous mode
  savePrefs();
  generate();
}

function renderAbsurdity() {
  const input = document.querySelector(`input[name="absurdity"][value="${state.level}"]`);
  if (input) input.checked = true;
}

function onAbsurdityChange(event) {
  if (event.target.name !== 'absurdity') return;
  state.level = Number(event.target.value);
  savePrefs();
  generate();
}

/**
 * Space / Enter generate, unless focus is in a field or on a control
 * that already reacts to these keys. Disabled while the panel is open.
 */
function onGlobalKeydown(event) {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (els.archives.open || !state.words) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea, select, button, a, summary, [contenteditable="true"]')) return;
  event.preventDefault();
  generate();
}

/** Labels built in JS (lists, edition number) must follow the theme. */
function onThemeChange() {
  renderModeLabels();
  revealCheckedMode();
  document.fonts?.ready.then(revealCheckedMode);
  renderEdition();
  renderArchives();
  announce(`Thème : ${currentTheme().name}`);
}

/* ------------------------------------------------------------------ */
/* Edition line (date and day number)                                  */
/* ------------------------------------------------------------------ */

function renderEdition() {
  const now = new Date();
  els.editionDate.dateTime = dateKey(now);
  els.editionDate.textContent = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full' }).format(now);
  els.editionNumber.textContent = `${label('numero')} ${dayOfYear(now)}`;
}

/** 1 for 1 January. Counted in calendar days, so clock changes do not matter. */
function dayOfYear(date) {
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const firstDay = Date.UTC(date.getFullYear(), 0, 1);
  return Math.round((today - firstDay) / 86_400_000) + 1;
}

/* ------------------------------------------------------------------ */
/* Sentence of the day                                                 */
/* ------------------------------------------------------------------ */

/** Seeded with the calendar date: identical for every visitor on a given day. */
function renderDaily() {
  const daily = generateDailySentence(state.words, state.modes, new Date());
  state.dailyText = chunksToText(realize(daily.parts, daily.picks));
  for (const el of els.dailyTexts) el.textContent = state.dailyText;
}

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */

function toggleFavoriteText(text, modeId) {
  if (!text) return;
  const wasFavorite = isFavorite(state.favorites, text);
  state.favorites = toggleFavorite(state.favorites, text, modeId);
  saveData('favorites', state.favorites);
  renderArchives();
  announce(wasFavorite ? 'Retirée des favoris.' : 'Ajoutée aux favoris.');
}

function setPressed(button, pressed) {
  button.setAttribute('aria-pressed', String(pressed));
}

/** Syncs every star toggle with the favorites list. */
function updateFavoriteToggles() {
  setPressed(els.favorite, isFavorite(state.favorites, currentText()));
  for (const button of document.querySelectorAll('[data-daily="favorite"]')) {
    setPressed(button, isFavorite(state.favorites, state.dailyText));
  }
  const count = state.favorites.length;
  els.favoritesBadge.textContent = String(count);
  els.favoritesBadge.hidden = count === 0;
}

/* ------------------------------------------------------------------ */
/* Archives side panel                                                 */
/* ------------------------------------------------------------------ */

function openArchives() {
  renderArchives();
  els.archives.showModal();
  els.archivesOpen.setAttribute('aria-expanded', 'true');
}

function onArchivesClose() {
  els.archivesOpen.setAttribute('aria-expanded', 'false');
  els.archivesOpen.focus();
}

/**
 * A click on the backdrop (outside the panel content) closes the panel.
 * The press must also start there: a text selection dragged out of the
 * panel ends with a click on the dialog itself, which must not close it.
 */
let pressStartedOnBackdrop = false;

function onArchivesPointerDown(event) {
  pressStartedOnBackdrop = isOnBackdrop(event);
}

function onArchivesBackdropClick(event) {
  if (pressStartedOnBackdrop && isOnBackdrop(event)) els.archives.close();
  pressStartedOnBackdrop = false;
}

/**
 * A press on the backdrop targets the <dialog> itself, but so does a
 * press on the panel's own scrollbar: only a point outside the panel's
 * box counts as the backdrop.
 */
function isOnBackdrop(event) {
  if (event.target !== els.archives) return false;
  const box = els.archives.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right
    || event.clientY < box.top || event.clientY > box.bottom;
}

function renderArchives() {
  renderFavorites();
  renderHistory();
  updateFavoriteToggles();
}

function renderFavorites() {
  const items = state.favorites.map((item) =>
    createListItem(item, [
      iconButton('copy', 'i-copy', `${label('copier')} : ${item.text}`),
      iconButton('delete', 'i-trash', `${label('supprimer')} : ${item.text}`),
    ]),
  );
  els.favoritesList.replaceChildren(...items);
  els.favoritesEmpty.hidden = items.length > 0;
}

function renderHistory() {
  const items = state.history.map((item) => {
    const star = iconButton('favorite', 'i-star', `${label('favori')} : ${item.text}`);
    star.querySelector('svg').classList.add('icon-star');
    setPressed(star, isFavorite(state.favorites, item.text));
    return createListItem(item, [star, iconButton('copy', 'i-copy', `${label('copier')} : ${item.text}`)]);
  });
  els.historyList.replaceChildren(...items);
  els.historyEmpty.hidden = items.length > 0;
  els.historyClear.hidden = items.length === 0;
}

function onFavoritesClick(event) {
  const { action, item, button } = listAction(event, state.favorites);
  if (!item) return;
  if (action === 'copy') copyText(item.text, button);
  if (action === 'delete') deleteFavorite(item, button);
}

function deleteFavorite(item, button) {
  // Keep keyboard focus nearby: next item, previous item, or the list title.
  const li = button.closest('li');
  const neighborId = (li.nextElementSibling ?? li.previousElementSibling)?.dataset.id;

  state.favorites = removeFavorite(state.favorites, item.id);
  saveData('favorites', state.favorites);
  renderArchives();
  announce('Favori supprimé.');

  const target = neighborId && els.favoritesList.querySelector(`li[data-id="${neighborId}"] [data-action="delete"]`);
  (target || els.favoritesTitle).focus();
}

function onHistoryClick(event) {
  const { action, item, button } = listAction(event, state.history);
  if (!item) return;
  if (action === 'copy') copyText(item.text, button);
  if (action === 'favorite') {
    toggleFavoriteText(item.text, item.modeId);
    // The list was redrawn: put focus back on the same star.
    els.historyList.querySelector(`li[data-id="${item.id}"] [data-action="favorite"]`)?.focus();
  }
}

function clearHistory() {
  state.history = [];
  saveData('history', state.history);
  renderArchives();
  els.archivesClose.focus();
  announce('Historique vidé.');
}

function createListItem(item, buttons) {
  const li = document.createElement('li');
  li.className = 'item';
  li.dataset.id = item.id;

  const text = document.createElement('p');
  text.className = 'item-text';
  text.textContent = item.text;

  const actions = document.createElement('div');
  actions.className = 'item-actions';
  actions.append(...buttons);

  li.append(text, actions);
  return li;
}

function iconButton(action, icon, ariaLabel) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-icon';
  button.dataset.action = action;
  button.setAttribute('aria-label', ariaLabel);
  button.title = ariaLabel;
  button.append(createIcon(icon));
  return button;
}

/** Finds which button of which list item was clicked. */
function listAction(event, list) {
  const button = event.target.closest('button[data-action]');
  const id = button?.closest('li')?.dataset.id;
  const item = id ? list.find((entry) => entry.id === id) : null;
  return { action: button?.dataset.action, item, button };
}

/* ------------------------------------------------------------------ */
/* Clipboard                                                           */
/* ------------------------------------------------------------------ */

async function copyText(text, button) {
  if (!text) return;
  const copied = await writeClipboard(text);
  showFeedback(button, copied, COPY_FEEDBACK);
  announce(copied ? 'Phrase copiée dans le presse-papier.' : 'Impossible de copier la phrase.');
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text); // http:// pages or old browsers
  }
}

function legacyCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

/**
 * Visual feedback for 1.5 s: check icon and the "done" label on success,
 * cross icon and the "failed" label on failure (labels only if the button
 * has text). kind: COPY_FEEDBACK or IMAGE_FEEDBACK.
 */
function showFeedback(button, ok, kind) {
  const text = button.querySelector('.btn-label');
  const stateClass = ok ? 'is-done' : 'is-failed';
  setIcon(button, ok ? 'i-check' : 'i-close');
  button.classList.add(stateClass);
  if (text) text.textContent = label(ok ? kind.done : kind.failed);
  clearTimeout(button.feedbackTimer);
  button.feedbackTimer = setTimeout(() => {
    setIcon(button, kind.icon);
    button.classList.remove(stateClass);
    if (text) text.textContent = label(text.dataset.label);
  }, FEEDBACK_MS);
}

/* ------------------------------------------------------------------ */
/* Image export                                                        */
/* ------------------------------------------------------------------ */

function toggleExportMenu() {
  setExportMenu(els.exportMenu.hidden);
}

/** Opens (focus on the first format) or closes the format menu. */
function setExportMenu(open, { focusButton = false } = {}) {
  els.exportMenu.hidden = !open;
  els.exportButton.setAttribute('aria-expanded', String(open));
  if (open) {
    prepareImages();
    alignExportMenu();
    els.exportMenu.querySelector('button')?.focus();
  }
  else if (focusButton) els.exportButton.focus();
}

/** Near the right edge (minimal on phones), the menu hangs from the button's right side. */
function alignExportMenu() {
  els.exportMenu.classList.remove('is-end');
  const right = els.exportMenu.getBoundingClientRect().right;
  if (right > document.documentElement.clientWidth - 8) els.exportMenu.classList.add('is-end');
}

function onExportKeydown(event) {
  if (event.key !== 'Escape' || els.exportMenu.hidden) return;
  event.preventDefault();
  setExportMenu(false, { focusButton: true });
}

/**
 * Tabbing out of the button and its menu closes the menu. A focusout with no
 * relatedTarget is ignored: Safari does not focus clicked buttons, so a
 * click on a format blurs the menu with relatedTarget null, and must not
 * close it before the click lands (clicks outside: onPointerDownOutsideExport).
 */
function onExportFocusOut(event) {
  if (els.exportMenu.hidden || !event.relatedTarget) return;
  if (!event.currentTarget.contains(event.relatedTarget)) setExportMenu(false);
}

function onPointerDownOutsideExport(event) {
  if (!els.exportMenu.hidden && !event.target.closest?.('.export')) setExportMenu(false);
}

function onExportFormatClick(event) {
  const button = event.target.closest('button[data-format]');
  if (!button) return;
  setExportMenu(false, { focusButton: true });
  exportSentence(button.dataset.format);
}

let exporting = false;

/**
 * Images drawn when the format menu opens, one per format. A phone only
 * opens the share sheet shortly after the tap: with the image already drawn
 * (fonts loaded, PNG encoded), a tap on a format can share it at once.
 * @type {{ key: string, blobs: Record<string, Promise<Blob>> } | null}
 */
let preparedImages = null;

/**
 * What the image depends on: the generation (pieces and their tilts), the
 * theme, its background, the mode, the date.
 */
function imageKey() {
  const root = document.documentElement;
  return [state.generation, root.dataset.theme, root.dataset.bg ?? '', state.modeId,
    els.editionDate.textContent].join('|');
}

/** Starts drawing both formats of the sentence shown now, unless already done. */
function prepareImages() {
  if (state.chunks.length === 0) return;
  const key = imageKey();
  if (preparedImages?.key === key) return;
  const scene = {
    text: currentText(),
    chunks: state.chunks,
    tilts: new Map(state.tilts),
    kicker: modeLabel(currentMode()),
    labels: { titreSite: label('titreSite'), sousTitre: label('sousTitre'), colophon: label('colophon') },
    edition: { date: els.editionDate.textContent, number: els.editionNumber.textContent },
  };
  const styleName = currentTheme()?.export;
  const prepared = { key, blobs: {} };
  // Drawn with fallback fonts (slow network): used once, then drawn again.
  const onMissingFonts = () => dropPreparedImages(prepared);
  for (const format of Object.keys(IMAGE_FORMATS)) {
    prepared.blobs[format] = renderImage(scene, { format, styleName, onMissingFonts });
    prepared.blobs[format].catch(() => {}); // Reported when the format is picked.
  }
  preparedImages = prepared;
}

/** Forgets these images, unless newer ones have replaced them already. */
function dropPreparedImages(prepared) {
  if (preparedImages === prepared) preparedImages = null;
}

/** Shares or downloads the PNG of the sentence shown now. */
async function exportSentence(format) {
  if (exporting || state.chunks.length === 0) return;
  exporting = true;
  prepareImages();
  const prepared = preparedImages;
  try {
    const blob = await prepared.blobs[format];
    const result = await deliverImage(blob, `phrase-absurde-${dateKey(new Date())}-${format}.png`);
    if (result === 'cancelled') return;
    showFeedback(els.exportButton, true, IMAGE_FEEDBACK);
    announce(result === 'shared' ? 'Image partagée.' : 'Image enregistrée.');
  } catch (error) {
    console.error(error);
    dropPreparedImages(prepared); // Draw again on the next try.
    showFeedback(els.exportButton, false, IMAGE_FEEDBACK);
    announce('Impossible de créer l’image.');
  } finally {
    exporting = false;
  }
}

/* ------------------------------------------------------------------ */
/* Speech synthesis                                                    */
/* ------------------------------------------------------------------ */

let frenchVoice = null;

function setupSpeech() {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  els.speak.hidden = false;
  pickFrenchVoice();
  // Voices load asynchronously in most browsers.
  window.speechSynthesis.onvoiceschanged = pickFrenchVoice;
}

function pickFrenchVoice() {
  const voices = window.speechSynthesis.getVoices();
  frenchVoice =
    voices.find((voice) => voice.lang === 'fr-FR') ??
    voices.find((voice) => voice.lang?.toLowerCase().startsWith('fr')) ??
    null;
}

function toggleSpeech(text) {
  const synth = window.speechSynthesis;
  if (synth.speaking) {
    synth.cancel(); // second click stops the reading
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  if (frenchVoice) utterance.voice = frenchVoice;
  utterance.onend = () => setSpeakingState(false);
  utterance.onerror = () => setSpeakingState(false);
  setSpeakingState(true);
  synth.speak(utterance);
}

/** Switches the button between "listen" and "stop" (wording follows the theme). */
function setSpeakingState(speaking) {
  const text = els.speak.querySelector('.btn-label');
  text.dataset.label = speaking ? 'arreter' : 'ecouter';
  text.textContent = label(text.dataset.label);
  setIcon(els.speak, speaking ? 'i-stop' : 'i-speaker');
  els.speak.classList.toggle('is-done', speaking);
}

/* ------------------------------------------------------------------ */
/* Screen reader announcements                                         */
/* ------------------------------------------------------------------ */

function announce(message) {
  els.status.textContent = message;
}
