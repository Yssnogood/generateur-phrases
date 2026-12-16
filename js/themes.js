/**
 * themes.js — theme data and per-theme wording.
 *
 * data/themes.json gives each theme a name, its Google Fonts URL and its
 * labels. Elements of index.html declare which label they show:
 *   data-label="generer"        → textContent
 *   data-label="niveaux.1"      → an item of an array label
 *   data-label-aria="fermer"    → aria-label
 * An empty label hides its element (class .is-label-empty).
 */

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
  applyLabels();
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

/** Adds the theme stylesheet (css/themes/<id>.css) if it is not loaded yet. */
export function ensureStylesheet(theme) {
  const existing = document.querySelector(`link[data-theme-css="${theme.id}"]`);
  if (existing) return existing;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `css/themes/${theme.id}.css`;
  link.dataset.themeCss = theme.id;
  document.head.append(link);
  return link;
}
