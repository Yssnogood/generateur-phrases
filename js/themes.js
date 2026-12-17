/**
 * themes.js — theme switching and per-theme wording.
 *
 * The active theme is the data-theme attribute of <html>; each theme is
 * one stylesheet, css/themes/<id>.css, scoped under [data-theme="<id>"].
 * data/themes.json gives each theme a name, its Google Fonts URL (loaded
 * only when the theme activates) and its labels. Elements of index.html
 * declare which label they show:
 *   data-label="generer"        → textContent
 *   data-label="niveaux.1"      → an item of an array label
 *   data-label-aria="fermer"    → aria-label
 * An empty label hides its element (class .is-label-empty).
 *
 * Mode names come from data/modes.json; a theme can rename a mode with
 * labels.mode.<mode id> (see modeLabel). Only the current theme is
 * looked up, so a theme without that key shows the name from modes.json.
 *
 * Optional theme fields: "backgrounds" (number of background colors,
 * exposed as data-bg="0…n-1" on <html> and changed on each generation)
 * "animation" (name of a JS generation effect) and "export" (style of the
 * PNG image, see EXPORT_STYLES in export.js; plain when missing).
 *
 * Emits a "themechange" event on document after every switch.
 */
import { loadData, saveData } from './storage.js';

const STORAGE_KEY = 'theme';
const STYLESHEET_TIMEOUT_MS = 3000;
const FONT_TIMEOUT_MS = 1200;
const FADE_MS = 100; // fallback fade: 100 ms out + 100 ms in

/** Wording used by JS-built elements when no theme provides it. */
const BUILT_IN_LABELS = {
  numero: 'N°',
  copier: 'Copier',
  copie: 'Copié',
  copieEchec: 'Échec',
  favori: 'Favori',
  supprimer: 'Supprimer',
  ecouter: 'Écouter',
  arreter: 'Arrêter',
};

let themes = [];
let defaultTheme = null;
let current = null;
let fallbackLabels = { ...BUILT_IN_LABELS };

/** Loads themes.json and applies the labels of the theme set on <html>. */
export async function initThemes() {
  rememberHtmlLabels();
  const response = await fetch('data/themes.json');
  if (!response.ok) throw new Error(`data/themes.json: HTTP ${response.status}`);
  const data = await response.json();
  themes = data.themes;
  defaultTheme = findTheme(data.default) ?? themes[0];

  const requested = document.documentElement.dataset.theme;
  current = findTheme(requested) ?? defaultTheme;
  if (current.id !== requested) {
    // Unknown id (renamed or removed theme): switch the page to the default.
    document.documentElement.dataset.theme = current.id;
    ensureStylesheet(current);
  }
  ensureFonts(current); // no-op when the head script already added them
  refreshSavedChoice();
  applyLabels();
  renderSwitcher();
  nextBackground();
  document.getElementById('theme-options')?.addEventListener('click', onSwitcherClick);
  document.addEventListener('keydown', onThemeShortcut);
}

/* ------------------------------------------------------------------ */
/* Switching                                                           */
/* ------------------------------------------------------------------ */

let requestedId = null;
let swapQueue = Promise.resolve();

/**
 * Activates a theme: loads its stylesheet and fonts first (no flash of
 * unstyled content), then swaps with a 200 ms fade, saves the choice
 * and notifies the page. The last request always wins.
 */
export async function setTheme(id) {
  const theme = findTheme(id);
  if (!theme) return;
  requestedId = id; // also cancels a pending switch when going back to `current`
  if (theme === current) return;

  await Promise.all([
    waitForStylesheet(ensureStylesheet(theme)),
    waitForFonts(theme),
  ]);

  // One swap at a time, and only for the latest request.
  swapQueue = swapQueue.then(async () => {
    if (requestedId !== id || theme === current) return;
    await fade(() => activate(theme));
    saveChoice(theme);
  });
  await swapQueue;
}

function saveChoice(theme) {
  saveData(STORAGE_KEY, { id: theme.id, fonts: theme.fonts ?? '' });
}

/**
 * The head script trusts the saved theme id and fonts URL. If a new deploy
 * removed that theme (the page fell back to the default) or changed its
 * fonts, save what is actually shown, so the head script loads the right
 * files on the next visit. A first visit saves nothing, and a valid choice
 * saved meanwhile by another tab is left alone.
 */
function refreshSavedChoice() {
  const saved = loadData(STORAGE_KEY, null);
  if (!saved) return;
  const unknown = !findTheme(saved.id);
  const staleFonts = saved.id === current.id && saved.fonts !== (current.fonts ?? '');
  if (unknown || staleFonts) saveChoice(current);
}

/** Next theme in themes.json order (used by the T shortcut). */
export function cycleTheme() {
  const pending = findTheme(requestedId) ?? current;
  const index = themes.indexOf(pending);
  return setTheme(themes[(index + 1) % themes.length].id);
}

function activate(theme) {
  current = theme;
  document.documentElement.dataset.theme = theme.id;
  applyLabels();
  renderSwitcher();
  nextBackground();
  document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
}

/** View Transitions cross-fade when available, opacity fade otherwise. */
async function fade(swap) {
  if (prefersReducedMotion()) {
    swap();
    return;
  }
  if (document.startViewTransition) {
    await document.startViewTransition(swap).finished.catch(() => {});
    return;
  }
  const root = document.documentElement;
  root.classList.add('is-theme-fading');
  await wait(FADE_MS);
  swap();
  root.classList.remove('is-theme-fading');
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/* Backgrounds (themes declaring "backgrounds")                        */
/* ------------------------------------------------------------------ */

/** Picks another background index for the current theme, if it has several. */
export function nextBackground() {
  const root = document.documentElement;
  const count = current?.backgrounds ?? 0;
  if (count < 2) {
    delete root.dataset.bg;
    return;
  }
  const previous = Number(root.dataset.bg);
  let index;
  do {
    index = Math.floor(Math.random() * count);
  } while (index === previous);
  root.dataset.bg = String(index);
}

/* ------------------------------------------------------------------ */
/* Switcher and shortcut                                               */
/* ------------------------------------------------------------------ */

function renderSwitcher() {
  const container = document.getElementById('theme-options');
  if (!container) return;
  const buttons = themes.map((theme) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-option';
    button.dataset.themeId = theme.id;
    button.setAttribute('aria-pressed', String(theme === current));
    button.textContent = theme.name;
    return button;
  });
  // Keep keyboard focus on the same option after a redraw.
  const focusedId = document.activeElement?.dataset?.themeId;
  container.replaceChildren(...buttons);
  if (focusedId) container.querySelector(`[data-theme-id="${focusedId}"]`)?.focus();
}

function onSwitcherClick(event) {
  const button = event.target.closest('.theme-option');
  if (button) setTheme(button.dataset.themeId);
}

/** "T" switches to the next theme, unless typing in a field or a dialog is open. */
function onThemeShortcut(event) {
  if (event.key !== 't' && event.key !== 'T') return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  cycleTheme();
}

export function currentTheme() {
  return current;
}

export function findTheme(id) {
  return themes.find((theme) => theme.id === id) ?? null;
}

/**
 * Label of the current theme. Dotted keys reach into arrays: "niveaux.0".
 * Falls back to the default theme, then to the original HTML text,
 * so it never returns undefined.
 */
export function label(key) {
  return lookup(current?.labels, key) ?? lookup(defaultTheme?.labels, key) ?? fallbackLabels[key] ?? '';
}

/** Name of a mode in the current theme: labels.mode.<id>, else modes.json. */
export function modeLabel(mode) {
  return lookup(current?.labels, `mode.${mode.id}`) ?? mode.label;
}

function lookup(labels, key) {
  const value = key.split('.').reduce((node, part) => node?.[part], labels);
  return typeof value === 'string' ? value : undefined;
}

/** Writes the current theme's labels into every [data-label] / [data-label-aria]. */
export function applyLabels(root = document) {
  for (const el of root.querySelectorAll('[data-label]')) {
    const text = label(el.dataset.label);
    el.textContent = text;
    el.classList.toggle('is-label-empty', text === '');
  }
  for (const el of root.querySelectorAll('[data-label-aria]')) {
    const text = label(el.dataset.labelAria);
    if (text) el.setAttribute('aria-label', text);
  }
}

/** The wording written in index.html is the last-resort fallback. */
function rememberHtmlLabels() {
  for (const el of document.querySelectorAll('[data-label]')) {
    fallbackLabels[el.dataset.label] ??= el.textContent.trim();
  }
  for (const el of document.querySelectorAll('[data-label-aria]')) {
    fallbackLabels[el.dataset.labelAria] ??= el.getAttribute('aria-label') ?? '';
  }
}

/* ------------------------------------------------------------------ */
/* Loading stylesheets and fonts                                       */
/* ------------------------------------------------------------------ */

/** Adds the theme stylesheet (css/themes/<id>.css) if it is not loaded yet. */
export function ensureStylesheet(theme) {
  return ensureLink(`link[data-theme-css="${theme.id}"]`, `css/themes/${theme.id}.css`, (link) => {
    link.dataset.themeCss = theme.id;
  });
}

/**
 * Adds the theme's Google Fonts stylesheet, only when the theme is used.
 * A link written from an outdated saved URL is pointed at the current one.
 */
function ensureFonts(theme) {
  if (!theme.fonts) return null;
  const link = ensureLink(`link[data-theme-fonts="${theme.id}"]`, theme.fonts, (newLink) => {
    newLink.dataset.themeFonts = theme.id;
  });
  if (link.getAttribute('href') !== theme.fonts) link.setAttribute('href', theme.fonts);
  return link;
}

function ensureLink(selector, href, tag) {
  const existing = document.querySelector(selector);
  if (existing) return existing;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  tag(link);
  link.loading = new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true }); // never block the switch
  });
  document.head.append(link);
  return link;
}

/** Resolves when the stylesheet is loaded (or failed, or took too long). */
function waitForStylesheet(link) {
  // Links written by the head script are loaded before any script runs.
  if (!link || !link.loading) return Promise.resolve();
  return Promise.race([link.loading, wait(STYLESHEET_TIMEOUT_MS)]);
}

/**
 * Loads the fonts CSS, then the font files themselves (every weight and
 * style listed in the URL), so the new theme appears with its real typefaces.
 */
async function waitForFonts(theme) {
  const link = ensureFonts(theme);
  if (!link) return;
  await waitForStylesheet(link);
  if (!document.fonts?.load) return;
  const loads = parseFontFaces(theme.fonts).map(({ family, weight, style }) =>
    document.fonts.load(`${style} ${weight} 1em "${family}"`).catch(() => {}),
  );
  await Promise.race([Promise.all(loads), wait(FONT_TIMEOUT_MS)]);
}

/**
 * Faces requested by a Google Fonts css2 URL.
 * "Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400" gives
 * Newsreader normal 400 and italic 400.
 */
export function parseFontFaces(url) {
  const faces = [];
  for (const spec of new URL(url).searchParams.getAll('family')) {
    const [family, axesSpec] = spec.split(':');
    if (!axesSpec) {
      faces.push({ family, weight: 400, style: 'normal' });
      continue;
    }
    const [axes, values] = axesSpec.split('@');
    const names = axes.split(',');
    for (const tuple of values.split(';')) {
      const parts = tuple.split(',');
      const pick = (name) => parts[names.indexOf(name)];
      faces.push({
        family,
        weight: names.includes('wght') ? pick('wght') : 400,
        style: pick('ital') === '1' ? 'italic' : 'normal',
      });
    }
  }
  return faces;
}
