/**
 * storage.js — persistence in localStorage.
 *
 * Every access is wrapped in try/catch: private browsing, disabled storage
 * or a full quota must never break the page (data then lives in memory only).
 * List helpers are pure: they return new arrays and never mutate their input.
 */

const PREFIX = 'phrases-absurdes:';

export const HISTORY_LIMIT = 20;

/** Reads a JSON value, or returns `fallback` if missing or unreadable. */
export function loadData(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Writes a JSON value. Returns false if storage is unavailable. */
export function saveData(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** A saved sentence: { id, text, modeId, date }. */
export function createItem(text, modeId) {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    text,
    modeId,
    date: new Date().toISOString(),
  };
}

/** Adds a sentence on top of the history, keeping the last HISTORY_LIMIT. */
export function pushHistory(history, item) {
  const withoutDuplicate = history.filter((entry) => entry.text !== item.text);
  return [item, ...withoutDuplicate].slice(0, HISTORY_LIMIT);
}

export function isFavorite(favorites, text) {
  return favorites.some((entry) => entry.text === text);
}

/** Adds the sentence to favorites, or removes it if already there. */
export function toggleFavorite(favorites, text, modeId) {
  if (isFavorite(favorites, text)) return favorites.filter((entry) => entry.text !== text);
  return [createItem(text, modeId), ...favorites];
}

export function removeFavorite(favorites, id) {
  return favorites.filter((entry) => entry.id !== id);
}

/** Keeps only well-formed items (localStorage may contain anything). */
export function sanitizeItems(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item.text === 'string' && typeof item.id === 'string');
}
