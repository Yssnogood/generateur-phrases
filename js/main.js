/**
 * main.js — user interface: loading data, events, rendering,
 * clipboard and speech synthesis. Generation lives in generator.js,
 * French grammar in grammar.js.
 */
import { generateSentence, generateDailySentence } from './generator.js';
import { realize, chunksToText } from './grammar.js';
import {
  loadData, saveData, createItem, pushHistory,
  isFavorite, toggleFavorite, removeFavorite, sanitizeItems,
} from './storage.js';

const ABSURDITY_LABELS = { 1: 'Réaliste', 2: 'Bizarre', 3: 'N’importe quoi' };

/** Single source of truth for the UI. */
const state = {
  words: null,          // word banks (data/words.json)
  modes: [],            // modes (data/modes.json)
  modeId: 'libre',
  level: 2,             // absurdity, 1 to 3
  sentence: null,       // last generator output
  chunks: [],           // last grammar output
  locked: new Set(),    // indexes of locked slots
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
    ]);
    state.words = words;
    state.modes = modesFile.modes;
  } catch (error) {
    showLoadError(error);
    return;
  }

  restoreSavedState();
  renderModes();
  applyModeTheme();
  updateAbsurdityLabel();
  bindEvents();
  setupSpeech();
  renderDaily();
  renderFavorites();
  generate();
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

function cacheElements() {
  Object.assign(els, {
    modeList: document.getElementById('mode-list'),
    sentence: document.getElementById('sentence'),
    generate: document.getElementById('generate'),
    copy: document.getElementById('copy'),
    speak: document.getElementById('speak'),
    unlockAll: document.getElementById('unlock-all'),
    absurdity: document.getElementById('absurdity'),
    absurdityLabel: document.getElementById('absurdity-label'),
    status: document.getElementById('status'),
    favorite: document.getElementById('favorite'),
    dailyText: document.getElementById('daily-text'),
    dailyDate: document.getElementById('daily-date'),
    dailyCopy: document.getElementById('daily-copy'),
    dailyFavorite: document.getElementById('daily-favorite'),
    favoritesList: document.getElementById('favorites-list'),
    favoritesEmpty: document.getElementById('favorites-empty'),
    favoritesCount: document.getElementById('favorites-count'),
    favoritesTitle: document.getElementById('favorites-title'),
    historyList: document.getElementById('history-list'),
    historyEmpty: document.getElementById('history-empty'),
    historyClear: document.getElementById('history-clear'),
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
    'Impossible de charger les banques de mots. Si tu as ouvert le fichier directement, ' +
    'lance plutôt un petit serveur local (voir le README).';
  els.sentence.classList.add('is-error');
  els.generate.disabled = true;
}

function bindEvents() {
  els.generate.addEventListener('click', generate);
  els.copy.addEventListener('click', () => copyText(currentText(), els.copy));
  els.speak.addEventListener('click', () => toggleSpeech(currentText()));
  els.unlockAll.addEventListener('click', unlockAll);
  els.modeList.addEventListener('change', onModeChange);
  els.absurdity.addEventListener('input', onAbsurdityInput);
  els.absurdity.addEventListener('change', generate);
  els.sentence.addEventListener('click', onSentenceClick);
  els.sentence.addEventListener('keydown', onSentenceKeydown);
  els.favorite.addEventListener('click', () => toggleFavoriteText(currentText(), state.modeId));
  els.dailyCopy.addEventListener('click', () => copyText(state.dailyText, els.dailyCopy));
  els.dailyFavorite.addEventListener('click', () => toggleFavoriteText(state.dailyText, 'jour'));
  els.favoritesList.addEventListener('click', onFavoritesClick);
  els.historyList.addEventListener('click', onHistoryClick);
  els.historyClear.addEventListener('click', clearHistory);
  document.addEventListener('keydown', onGlobalKeydown);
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
  renderSentence({ animate: true });
  announce(currentText());

  state.history = pushHistory(state.history, createItem(currentText(), state.modeId));
  saveData('history', state.history);
  renderHistory();
  updateFavoriteButtons();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function renderModes() {
  const fragment = document.createDocumentFragment();
  for (const mode of state.modes) {
    const label = document.createElement('label');
    label.className = 'chip';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'mode';
    input.value = mode.id;
    input.checked = mode.id === state.modeId;

    const text = document.createElement('span');
    text.textContent = `${mode.emoji ?? ''} ${mode.label}`.trim();

    label.append(input, text);
    fragment.append(label);
  }
  els.modeList.replaceChildren(fragment);
}

/** Each mode has its own hue: every color of the page derives from it. */
function applyModeTheme() {
  const hue = currentMode()?.hue ?? 265;
  document.documentElement.style.setProperty('--hue', hue);
}

/**
 * Draws the sentence: slot chunks become lockable blocks,
 * fixed template text stays plain.
 */
function renderSentence({ animate = false } = {}) {
  const fragment = document.createDocumentFragment();
  let order = 0;
  for (const chunk of state.chunks) {
    if (chunk.sep) fragment.append(chunk.sep);
    if (chunk.slot === null) {
      fragment.append(createTextPiece(chunk.text, animate));
    } else {
      const locked = state.locked.has(chunk.slot);
      fragment.append(createChunk(chunk, locked, animate && !locked, order++));
    }
  }
  els.sentence.replaceChildren(fragment);
  els.sentence.classList.remove('is-error');
  els.unlockAll.hidden = state.locked.size === 0;
}

function createTextPiece(text, animate) {
  const span = document.createElement('span');
  span.className = animate ? 'sentence-text enter' : 'sentence-text';
  span.textContent = text;
  return span;
}

function createChunk(chunk, locked, animate, order) {
  const el = document.createElement('span');
  el.className = 'chunk';
  el.dataset.slot = chunk.slot;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-pressed', String(locked));
  el.title = locked ? 'Verrouillé : clique pour libérer' : 'Clique pour verrouiller';

  if (locked) {
    const icon = document.createElement('span');
    icon.className = 'chunk-lock';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '🔒';
    el.append(icon);
  }
  el.append(chunk.text);

  if (animate) {
    el.classList.add('enter');
    el.style.setProperty('--i', order);
  }
  return el;
}

/* ------------------------------------------------------------------ */
/* Locks                                                               */
/* ------------------------------------------------------------------ */

function toggleLock(slot) {
  const wasLocked = state.locked.delete(slot);
  if (!wasLocked) state.locked.add(slot);
  renderSentence();
  // The sentence was redrawn: give focus back to the same block.
  els.sentence.querySelector(`.chunk[data-slot="${slot}"]`)?.focus();
  announce(wasLocked ? 'Morceau déverrouillé.' : 'Morceau verrouillé.');
}

function unlockAll() {
  state.locked.clear();
  renderSentence();
  els.generate.focus();
  announce('Tous les morceaux sont déverrouillés.');
}

function chunkSlotFromEvent(event) {
  const chunk = event.target.closest('.chunk');
  return chunk ? Number(chunk.dataset.slot) : null;
}

function onSentenceClick(event) {
  const slot = chunkSlotFromEvent(event);
  if (slot !== null) toggleLock(slot);
}

/** role="button" elements must react to Enter and Space like real buttons. */
function onSentenceKeydown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const slot = chunkSlotFromEvent(event);
  if (slot === null) return;
  event.preventDefault();
  toggleLock(slot);
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

function onModeChange(event) {
  if (event.target.name !== 'mode') return;
  state.modeId = event.target.value;
  state.locked.clear(); // locks belong to a template of the previous mode
  applyModeTheme();
  savePrefs();
  generate();
}

function onAbsurdityInput() {
  state.level = Number(els.absurdity.value);
  updateAbsurdityLabel();
  savePrefs();
}

function updateAbsurdityLabel() {
  els.absurdity.value = String(state.level);
  const label = ABSURDITY_LABELS[state.level];
  els.absurdityLabel.textContent = label;
  els.absurdity.setAttribute('aria-valuetext', label);
}

/** Space / Enter anywhere (outside interactive elements) generates. */
function onGlobalKeydown(event) {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const target = event.target instanceof Element ? event.target : null;
  const interactive = 'button, a, input, select, textarea, label, summary, [role="button"], [contenteditable="true"]';
  if (target?.closest(interactive)) return;
  if (!state.words) return;
  event.preventDefault();
  generate();
}

/* ------------------------------------------------------------------ */
/* Sentence of the day                                                 */
/* ------------------------------------------------------------------ */

/** Seeded with the UTC date: identical for every visitor on a given day. */
function renderDaily() {
  const now = new Date();
  const daily = generateDailySentence(state.words, state.modes, now);
  state.dailyText = chunksToText(realize(daily.parts, daily.picks));
  els.dailyText.textContent = state.dailyText;
  els.dailyDate.dateTime = now.toISOString().slice(0, 10);
  els.dailyDate.textContent = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' }).format(now);
}

/* ------------------------------------------------------------------ */
/* Favorites                                                           */
/* ------------------------------------------------------------------ */

function toggleFavoriteText(text, modeId) {
  if (!text) return;
  const wasFavorite = isFavorite(state.favorites, text);
  state.favorites = toggleFavorite(state.favorites, text, modeId);
  saveData('favorites', state.favorites);
  renderFavorites();
  renderHistory();
  updateFavoriteButtons();
  announce(wasFavorite ? 'Retirée des favoris.' : 'Ajoutée aux favoris.');
}

/** Syncs every ☆/⭐ toggle with the favorites list. */
function updateFavoriteButtons() {
  setToggle(els.favorite, isFavorite(state.favorites, currentText()));
  setToggle(els.dailyFavorite, isFavorite(state.favorites, state.dailyText));
}

function setToggle(button, pressed) {
  button.setAttribute('aria-pressed', String(pressed));
  const icon = button.querySelector('.fav-icon');
  if (icon) icon.textContent = pressed ? '⭐' : '☆';
}

function renderFavorites() {
  const items = state.favorites.map((item) =>
    createListItem(item, [
      iconButton('copy', '📋', `Copier : ${item.text}`),
      iconButton('delete', '🗑️', `Supprimer des favoris : ${item.text}`),
    ]),
  );
  els.favoritesList.replaceChildren(...items);
  els.favoritesEmpty.hidden = items.length > 0;
  els.favoritesCount.textContent = items.length ? `(${items.length})` : '';
}

function onFavoritesClick(event) {
  const { action, item, button } = listAction(event, state.favorites);
  if (!item) return;
  if (action === 'copy') copyText(item.text, button);
  if (action === 'delete') deleteFavorite(item, button);
}

function deleteFavorite(item, button) {
  // Keep keyboard focus nearby: next item, previous item, or the panel title.
  const li = button.closest('li');
  const neighbor = li.nextElementSibling ?? li.previousElementSibling;
  const neighborId = neighbor?.dataset.id;

  state.favorites = removeFavorite(state.favorites, item.id);
  saveData('favorites', state.favorites);
  renderFavorites();
  renderHistory();
  updateFavoriteButtons();
  announce('Favori supprimé.');

  const target = neighborId && els.favoritesList.querySelector(`li[data-id="${neighborId}"] [data-action="delete"]`);
  (target || els.favoritesTitle).focus();
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function renderHistory() {
  const items = state.history.map((item) => {
    const star = iconButton('favorite', isFavorite(state.favorites, item.text) ? '⭐' : '☆', `Favori : ${item.text}`);
    star.setAttribute('aria-pressed', String(isFavorite(state.favorites, item.text)));
    return createListItem(item, [star, iconButton('copy', '📋', `Copier : ${item.text}`)]);
  });
  els.historyList.replaceChildren(...items);
  els.historyEmpty.hidden = items.length > 0;
  els.historyClear.hidden = items.length === 0;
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
  renderHistory();
  els.generate.focus();
  announce('Historique vidé.');
}

/* ------------------------------------------------------------------ */
/* List helpers                                                        */
/* ------------------------------------------------------------------ */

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

function iconButton(action, icon, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn';
  button.dataset.action = action;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = icon;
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
  const copied = await writeClipboard(text);
  flashButton(button, copied ? 'Copié !' : 'Échec');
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
 * Temporary visual feedback: the .btn-label shows `message`,
 * or, for icon-only buttons, the icon becomes a check mark.
 */
function flashButton(button, message) {
  const label = button.querySelector('.btn-label') ?? button;
  label.dataset.original ??= label.textContent;
  label.textContent = label === button ? '✅' : message;
  button.classList.add('is-done');
  clearTimeout(button.flashTimer);
  button.flashTimer = setTimeout(() => {
    label.textContent = label.dataset.original;
    button.classList.remove('is-done');
  }, 1500);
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

function setSpeakingState(speaking) {
  els.speak.classList.toggle('is-done', speaking);
  els.speak.querySelector('.btn-label').textContent = speaking ? 'Stop' : 'Écouter';
  els.speak.setAttribute('aria-label', speaking ? 'Arrêter la lecture' : 'Lire la phrase à voix haute');
}

/* ------------------------------------------------------------------ */
/* Screen reader announcements                                         */
/* ------------------------------------------------------------------ */

function announce(message) {
  els.status.textContent = message;
}
