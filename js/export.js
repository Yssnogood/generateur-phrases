/**
 * export.js — the sentence as a PNG image, in the style of the active theme.
 *
 * A theme picks its look with "export" in data/themes.json (one of
 * EXPORT_STYLES); without it, the plain style draws the sentence with the
 * theme's own colors and fonts, read from its CSS variables.
 *
 * Text layout is done by two pure functions, wrapWords and fitText, which
 * only need a measuring function: the tests page runs them without a canvas.
 */

/** Image sizes, in pixels. */
export const IMAGE_FORMATS = {
  portrait: { width: 1080, height: 1350 }, // 4:5
  square: { width: 1080, height: 1080 },   // 1:1
};

const FONT_TIMEOUT_MS = 2000;

/* ------------------------------------------------------------------ */
/* Text layout (pure)                                                  */
/* ------------------------------------------------------------------ */

/**
 * Splits text into lines no wider than maxWidth. Lines only break at plain
 * spaces: no-break spaces keep "48 %" or "Vesoul :" together. A word wider
 * than maxWidth gets a line of its own (fitText then picks a smaller size).
 * @param {string} text
 * @param {number} maxWidth
 * @param {(text: string) => number} measure  width of a piece of text
 */
export function wrapWords(text, maxWidth, measure) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ').filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measure(candidate) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The largest font size (from maxSize down to minSize) at which the text
 * fits in the box, with its lines.
 * @param {string} text
 * @param {object} box
 * @param {number} box.maxWidth
 * @param {number} box.maxHeight
 * @param {number} box.maxSize
 * @param {number} [box.minSize]
 * @param {number} [box.lineHeight]  line height as a multiple of the size
 * @param {(text: string, size: number) => number} box.measureAt
 * @returns {{ size: number, lines: string[], lineHeight: number }}
 */
export function fitText(text, { maxWidth, maxHeight, maxSize, minSize = 24, lineHeight = 1.15, measureAt }) {
  let size = maxSize;
  let lines = [];
  for (; size >= minSize; size -= 2) {
    const measure = (piece) => measureAt(piece, size);
    lines = wrapWords(text, maxWidth, measure);
    const fitsHeight = lines.length * size * lineHeight <= maxHeight;
    if (fitsHeight && lines.every((line) => measure(line) <= maxWidth)) {
      return { size, lines, lineHeight: size * lineHeight };
    }
  }
  size = minSize;
  lines = wrapWords(text, maxWidth, (piece) => measureAt(piece, size));
  return { size, lines, lineHeight: size * lineHeight };
}

/* ------------------------------------------------------------------ */
/* Theme style                                                         */
/* ------------------------------------------------------------------ */

/**
 * Colors and fonts of the active theme, from the CSS variables of <html>
 * (so the current background of themes with several, too).
 */
export function readThemeStyle(root = document.documentElement) {
  const css = getComputedStyle(root);
  const read = (name, fallback) => {
    const value = css.getPropertyValue(name).trim();
    return value && value !== 'currentColor' ? value : fallback;
  };
  const ink = read('--ink', '#111111');
  return {
    pageBg: read('--page-bg', '#ffffff'),
    ink,
    muted: read('--muted', ink),
    accent: read('--accent', ink),
    fontTitle: read('--font-title', 'Georgia, serif'),
    fontText: read('--font-text', 'Georgia, serif'),
    fontLabel: read('--font-label', read('--font-text', 'ui-monospace, monospace')),
  };
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

/**
 * Each style: fonts(style) lists the CSS font shorthands it draws with
 * (loaded before drawing), paint(ctx, scene) draws the whole image.
 * scene: { width, height, text, chunks, tilts, kicker, labels, style }
 */
const STYLES = {
  plain: {
    fonts: (style) => [`700 100px ${style.fontTitle}`, `600 32px ${style.fontText}`],
    paint: paintPlain,
  },
  journal: {
    fonts: (style) => [
      `900 100px ${style.fontTitle}`, `italic 400 36px ${style.fontText}`,
      `500 26px ${style.fontLabel}`, `400 22px ${style.fontLabel}`,
    ],
    paint: paintJournal,
  },
};

/** Style names a theme may give as "export" in themes.json. */
export const EXPORT_STYLES = Object.keys(STYLES);

/** The theme's colors, a small section name, then the sentence, big. */
function paintPlain(ctx, scene) {
  const { width, height, style } = scene;
  const margin = Math.round(width * 0.09);
  fillBackground(ctx, scene, style.pageBg);

  ctx.fillStyle = style.accent;
  ctx.font = `600 32px ${style.fontText}`;
  ctx.fillText(scene.kicker, margin, margin + 32);

  const top = margin + 32 + 56;
  const bottom = height - margin;
  const font = (size) => `700 ${size}px ${style.fontTitle}`;
  const fit = fitText(scene.text, {
    maxWidth: width - 2 * margin,
    maxHeight: bottom - top,
    maxSize: 120,
    measureAt: measurer(ctx, font),
  });
  const blockHeight = fit.lines.length * fit.lineHeight;
  drawLines(ctx, fit, { x: margin, y: top + (bottom - top - blockHeight) / 2, font, color: style.ink });
}

/**
 * A small front page: masthead, tagline, date and issue number between
 * rules, the section in red, the sentence as the headline, the colophon.
 */
function paintJournal(ctx, scene) {
  const { width, height, style, labels = {}, edition = {} } = scene;
  const square = scene.format === 'square';
  const margin = 72;
  const inner = width - 2 * margin;
  const fr = (text = '') => text.toLocaleUpperCase('fr-FR');
  fillBackground(ctx, scene, style.pageBg);
  ctx.fillStyle = style.ink;

  // Masthead between a double rule and the edition line.
  let y = margin;
  rule(ctx, margin, width - margin, y, 6, style.ink);
  rule(ctx, margin, width - margin, y + 12, 1.5, style.ink);
  y += 12 + (square ? 22 : 34);

  const title = fitLine(ctx, labels.titreSite ?? '', (s) => `900 ${s}px ${style.fontTitle}`, inner, square ? 92 : 104);
  ctx.textAlign = 'center';
  ctx.font = title.font;
  ctx.fillText(labels.titreSite ?? '', width / 2, y + title.size * 0.82);
  y += title.size * 1.05;

  if (labels.sousTitre) {
    ctx.font = `italic 400 ${square ? 30 : 34}px ${style.fontText}`;
    ctx.fillStyle = style.muted;
    ctx.fillText(labels.sousTitre, width / 2, y + 34);
    y += square ? 54 : 64;
  }
  ctx.textAlign = 'left';

  y += 10;
  rule(ctx, margin, width - margin, y, 1.5, style.ink);
  ctx.font = `400 22px ${style.fontLabel}`;
  withLetterSpacing(ctx, '2px', () => {
    ctx.fillStyle = style.ink;
    ctx.fillText(fr(edition.date), margin, y + 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = style.accent;
    ctx.fillText(fr(edition.number), width - margin, y + 36);
    ctx.textAlign = 'left';
  });
  y += 54;
  rule(ctx, margin, width - margin, y, 1.5, style.ink);

  // Section and headline, centered in the space left above the bottom rule.
  const footer = labels.colophon ? 70 : 0;
  const bottom = height - margin - footer;
  const zoneTop = y + (square ? 44 : 64);
  const kickerHeight = 26 + 28;
  const font = (s) => `900 ${s}px ${style.fontTitle}`;
  const fit = fitText(scene.text, {
    maxWidth: inner,
    maxHeight: bottom - zoneTop - kickerHeight - 20,
    maxSize: square ? 120 : 140,
    lineHeight: 1.06,
    measureAt: measurer(ctx, font),
  });
  const blockHeight = kickerHeight + fit.lines.length * fit.lineHeight;
  let blockTop = zoneTop + Math.max(0, (bottom - zoneTop - 20 - blockHeight) / 2);

  ctx.font = `500 26px ${style.fontLabel}`;
  withLetterSpacing(ctx, '3px', () => {
    ctx.fillStyle = style.accent;
    ctx.fillText(fr(scene.kicker), margin, blockTop + 22);
  });
  blockTop += kickerHeight;
  drawLines(ctx, fit, { x: margin, y: blockTop, font, color: style.ink });

  // Colophon under a double rule.
  rule(ctx, margin, width - margin, height - margin - footer + 18, 1.5, style.ink);
  rule(ctx, margin, width - margin, height - margin - footer + 24, 1.5, style.ink);
  if (labels.colophon) {
    ctx.font = `400 20px ${style.fontLabel}`;
    withLetterSpacing(ctx, '1.5px', () => {
      ctx.fillStyle = style.muted;
      const text = fitLine(ctx, fr(labels.colophon), (s) => `400 ${s}px ${style.fontLabel}`, inner, 20);
      ctx.font = text.font;
      ctx.fillText(fr(labels.colophon), margin, height - margin);
    });
  }
}

/* ------------------------------------------------------------------ */
/* Drawing helpers                                                     */
/* ------------------------------------------------------------------ */

/** A horizontal rule of the given thickness, its top at y. */
export function rule(ctx, x1, x2, y, thickness, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x1, y, x2 - x1, thickness);
}

/** The largest size (down to 12px) at which one line of text fits maxWidth. */
export function fitLine(ctx, text, font, maxWidth, maxSize) {
  let size = maxSize;
  ctx.font = font(size);
  while (size > 12 && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = font(size);
  }
  return { size, font: font(size) };
}

/** Letter spacing where the canvas supports it (labels in small capitals). */
function withLetterSpacing(ctx, spacing, draw) {
  const supported = 'letterSpacing' in ctx;
  const previous = supported ? ctx.letterSpacing : null;
  if (supported) ctx.letterSpacing = spacing;
  draw();
  if (supported) ctx.letterSpacing = previous;
}

export function fillBackground(ctx, scene, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, scene.width, scene.height);
}

/** measureAt(text, size) for fitText, with the given font shorthand builder. */
export function measurer(ctx, font) {
  return (text, size) => {
    ctx.font = font(size);
    return ctx.measureText(text).width;
  };
}

/** Draws fitted lines from the top of the block (y), left-aligned at x. */
export function drawLines(ctx, fit, { x, y, font, color, align = 'left' }) {
  ctx.font = font(fit.size);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  // The baseline sits about 0.8 em below the top of a line, plus half the leading.
  const firstBaseline = y + fit.size * 0.8 + (fit.lineHeight - fit.size) / 2;
  fit.lines.forEach((line, i) => ctx.fillText(line, x, firstBaseline + i * fit.lineHeight));
  ctx.textAlign = 'left';
}

/* ------------------------------------------------------------------ */
/* Rendering and delivery                                              */
/* ------------------------------------------------------------------ */

/**
 * Draws the scene in the given style and format.
 * @returns {Promise<Blob>} a PNG
 */
export async function renderImage(scene, { format = 'portrait', styleName = 'plain' } = {}) {
  const { width, height } = IMAGE_FORMATS[format] ?? IMAGE_FORMATS.portrait;
  const style = STYLES[styleName] ?? STYLES.plain;
  const themeStyle = scene.style ?? readThemeStyle();
  await loadFonts(style.fonts(themeStyle));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  style.paint(ctx, { ...scene, width, height, style: themeStyle, format });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The canvas could not be turned into a PNG.');
  return blob;
}

/** Waits for the fonts a style draws with, at most FONT_TIMEOUT_MS. */
async function loadFonts(fonts) {
  if (!document.fonts) return;
  const loads = Promise.all(fonts.map((font) => document.fonts.load(font).catch(() => [])));
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS))]);
}

/**
 * Phones open the share sheet (WhatsApp, Messages…); elsewhere, or when
 * sharing files is not possible, the PNG is downloaded.
 * @returns {Promise<'shared'|'downloaded'|'cancelled'>}
 */
export async function deliverImage(blob, filename) {
  const file = new File([blob], filename, { type: 'image/png' });
  const phone = window.matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
      // NotAllowedError (the click is too old) and others: download instead.
    }
  }
  download(blob, filename);
  return 'downloaded';
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
