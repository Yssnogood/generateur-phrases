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

let themes = [];
let defaultId = null;
let current = null;

/** Loads themes.json and applies the labels of the theme set on <html>. */
export async function initThemes() {
  const response = await fetch('data/themes.json');
  if (!response.ok) throw new Error(`data/themes.json: HTTP ${response.status}`);
  const data = await response.json();
  themes = data.themes;
  defaultId = data.default;
  current = findTheme(document.documentElement.dataset.theme) ?? findTheme(defaultId) ?? themes[0];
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
 * Returns undefined when the theme does not define the key.
 */
export function label(key) {
  return key.split('.').reduce((value, part) => value?.[part], current?.labels);
}

/** Writes the current theme's labels into every [data-label] / [data-label-aria]. */
export function applyLabels(root = document) {
  for (const el of root.querySelectorAll('[data-label]')) {
    const text = label(el.dataset.label);
    if (typeof text !== 'string') continue; // undefined: keep the HTML text
    el.textContent = text;
    el.classList.toggle('is-label-empty', text === '');
  }
  for (const el of root.querySelectorAll('[data-label-aria]')) {
    const text = label(el.dataset.labelAria);
    if (text) el.setAttribute('aria-label', text);
  }
}
