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

const FONT_TIMEOUT_MS = 5000; // the user clicked and waits for an image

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
    read, // any other variable, e.g. read('--pink', '#ff8fb1')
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
  stickers: {
    fonts: (style) => [`800 80px ${style.fontTitle}`, `700 30px ${style.fontText}`],
    paint: paintStickers,
  },
  minimal: {
    fonts: (style) => [`400 160px ${style.fontTitle}`, `400 26px ${style.fontText}`],
    paint: paintMinimal,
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

/**
 * The current background color, the sentence in giant type, and a thin
 * monospace line at the top (site name, mode) and at the bottom (date,
 * day number), all in lowercase like the page.
 */
function paintMinimal(ctx, scene) {
  const { width, height, style, labels = {}, edition = {} } = scene;
  const margin = 72;
  const lower = (text = '') => text.toLocaleLowerCase('fr-FR');
  fillBackground(ctx, scene, style.pageBg);

  ctx.font = `400 26px ${style.fontText}`;
  ctx.fillStyle = style.ink;
  ctx.fillText(lower(labels.titreSite), margin, margin + 20);
  ctx.textAlign = 'right';
  ctx.fillText(lower(scene.kicker), width - margin, margin + 20);
  ctx.textAlign = 'left';
  ctx.fillText(lower(edition.date), margin, height - margin);
  ctx.textAlign = 'right';
  ctx.fillText(lower(edition.number), width - margin, height - margin);
  ctx.textAlign = 'left';

  const top = margin + 80;
  const bottom = height - margin - 80;
  const font = (s) => `400 ${s}px ${style.fontTitle}`;
  const measureAt = measurer(ctx, font);
  const fit = fitText(scene.text, {
    maxWidth: width - 2 * margin,
    maxHeight: bottom - top,
    maxSize: scene.format === 'square' ? 180 : 210,
    lineHeight: 1,
    measureAt,
  });
  fit.lines = avoidOrphan(fit.lines, width - 2 * margin, (text) => measureAt(text, fit.size));
  const blockHeight = fit.lines.length * fit.lineHeight;
  drawLines(ctx, fit, { x: margin, y: top + (bottom - top - blockHeight) / 2, font, color: style.ink });
}

/**
 * Like text-wrap: pretty, on a canvas: a last line of a single word takes
 * the last word of the line above, when that line keeps two words or more
 * and the new last line still fits.
 */
export function avoidOrphan(lines, maxWidth, measure) {
  if (lines.length < 2) return lines;
  const last = lines.at(-1);
  const previous = lines.at(-2).split(' ');
  if (last.includes(' ') || previous.length < 3) return lines;
  const moved = `${previous.at(-1)} ${last}`;
  if (measure(moved) > maxWidth) return lines;
  return [...lines.slice(0, -2), previous.slice(0, -1).join(' '), moved];
}

/**
 * Groups the sentence into items that stay on one line together: a piece
 * of the sentence (a label) and the fixed text glued to it without a plain
 * space ("qu’", a period, « »). Fixed words are items of their own.
 * Same rule as the page (main.js, groupGluedNodes).
 * @returns {Array<Array<{label: boolean, text: string, slot?: number, sep: string}>>}
 */
export function stickerGroups(chunks) {
  const groups = [];
  const add = (sep, item) => {
    if (groups.length > 0 && !sep.includes(' ')) groups.at(-1).push({ ...item, sep });
    else groups.push([{ ...item, sep: '' }]);
  };
  for (const chunk of chunks) {
    if (chunk.slot === null) {
      chunk.text.split(' ').forEach((word, i) => {
        if (word) add(i === 0 ? chunk.sep : ' ', { label: false, text: word });
      });
    } else {
      add(chunk.sep, { label: true, text: chunk.text, slot: chunk.slot });
    }
  }
  return groups;
}

/**
 * Places the groups in rows at font size `size`: label boxes (with their
 * padding and border) and plain words; a label too long for the line wraps
 * inside its box. measure(text) must use the size given.
 * @returns {{ rows: Array<{ height: number, items: Array }>, height: number }}
 */
export function layoutStickers(groups, { maxWidth, size, measure }) {
  const border = Math.max(3, size * 0.055);
  const padX = size * 0.3;
  const lineHeight = size * 1.15;
  const margin = size * 0.04; // around each label
  const space = measure(' ') + 2 * margin;
  const rowGap = size * 0.32;

  const boxes = groups.map((group) => {
    const fixedWidth = group.reduce((sum, item) =>
      sum + measure(item.sep) + (item.label ? 2 * (padX + border + margin) : measure(item.text)), 0);
    let x = 0;
    let lastLines = 1; // words after a wrapped label sit on its last line
    const items = group.map((item) => {
      x += measure(item.sep);
      if (!item.label) {
        const placed = { ...item, x, width: measure(item.text), height: lineHeight, lineOffset: (lastLines - 1) * lineHeight };
        x += placed.width;
        return placed;
      }
      const lines = wrapWords(item.text, Math.max(size, maxWidth - fixedWidth), measure);
      const textWidth = Math.max(...lines.map(measure));
      const placed = {
        ...item, lines, x: x + margin, border, padX, lineHeight,
        width: textWidth + 2 * (padX + border),
        height: lines.length * lineHeight + size * 0.06 + 2 * border,
      };
      x += placed.width + 2 * margin;
      lastLines = lines.length;
      return placed;
    });
    return { items, width: x, height: Math.max(...items.map((item) => item.height)) };
  });

  const rows = [];
  let row = null;
  for (const box of boxes) {
    if (row && row.width + space + box.width <= maxWidth) {
      box.items.forEach((item) => { item.x += row.width + space; });
      row.items.push(...box.items);
      row.width += space + box.width;
      row.height = Math.max(row.height, box.height);
    } else {
      row = { items: [...box.items], width: box.width, height: box.height };
      rows.push(row);
    }
  }
  const height = rows.reduce((sum, r) => sum + r.height, 0) + rowGap * Math.max(0, rows.length - 1);
  return { rows, height, rowGap, width: Math.max(0, ...rows.map((r) => r.width)) };
}

/**
 * Yellow page, a white card with a hard shadow, the mode as a black tag on
 * its top edge, and every piece of the sentence as a colored, tilted label
 * (same colors and tilts as on screen).
 */
function paintStickers(ctx, scene) {
  const { width, height, style } = scene;
  const ink = style.ink;
  const palette = [
    style.read('--pink', '#ff8fb1'), style.read('--cyan', '#7ad7f0'),
    style.read('--green', '#b8f35a'), style.read('--grey', '#f1f1f1'),
  ];
  const card = style.read('--card', '#ffffff');
  fillBackground(ctx, scene, style.pageBg);

  // The card.
  const margin = 64;
  const shadow = 14;
  const cardBox = { x: margin, y: margin + 24, w: width - 2 * margin - shadow, h: height - 2 * margin - 24 - shadow };
  roundedBox(ctx, cardBox.x + shadow, cardBox.y + shadow, cardBox.w, cardBox.h, 28, ink);
  roundedBox(ctx, cardBox.x, cardBox.y, cardBox.w, cardBox.h, 28, card, { stroke: ink, lineWidth: 5 });

  // The mode tag, over the card's top edge.
  ctx.font = `700 30px ${style.fontText}`;
  const tagWidth = ctx.measureText(scene.kicker).width + 44;
  tilted(ctx, cardBox.x + 40 + tagWidth / 2, cardBox.y, -2, () => {
    roundedBox(ctx, -tagWidth / 2, -28, tagWidth, 56, 8, ink);
    ctx.fillStyle = style.read('--accent-ink', '#ffde59');
    ctx.textBaseline = 'middle';
    ctx.fillText(scene.kicker, -tagWidth / 2 + 22, 2);
    ctx.textBaseline = 'alphabetic';
  });

  // The labels, as large as they fit, centered vertically in the card.
  const inner = { x: cardBox.x + 56, y: cardBox.y + 72, w: cardBox.w - 112, h: cardBox.h - 72 - 56 };
  const groups = stickerGroups(scene.chunks);
  const font = (s) => `800 ${s}px ${style.fontTitle}`;
  const layoutAt = (s) => {
    ctx.font = font(s);
    return layoutStickers(groups, { maxWidth: inner.w, size: s, measure: (t) => ctx.measureText(t).width });
  };
  const size = pickStickerSize(layoutAt, inner, scene.format === 'square' ? 92 : 104);
  const layout = layoutAt(size);
  let y = inner.y + Math.max(0, (inner.h - layout.height) / 2);
  for (const row of layout.rows) {
    for (const item of row.items) {
      const x = inner.x + item.x;
      if (!item.label) {
        ctx.fillStyle = ink;
        ctx.fillText(item.text, x, y + item.lineOffset + item.height * 0.5 + size * 0.36);
        continue;
      }
      const color = item.slot <= 7 ? palette[item.slot % 4] : palette[3];
      const tilt = scene.tilts?.get(item.slot) ?? 0;
      drawLabel(ctx, item, { x, y, size, color, ink, tilt, font: font(size) });
    }
    y += row.height + layout.rowGap;
  }
}

/**
 * Large text first, labels in one piece if it costs little: the largest
 * size at which no label takes more than three lines, unless every label
 * fits on one line at 80% of that size or more; otherwise the largest
 * size that fits at all.
 */
export function pickStickerSize(layoutAt, box, maxSize) {
  const fits = (l) => l.height <= box.h && l.width <= box.w;
  const longestLabel = (l) => Math.max(1, ...l.rows.flatMap((row) => row.items.filter((i) => i.label).map((i) => i.lines.length)));
  const sizes = [];
  for (let size = maxSize; size >= 24; size -= 2) sizes.push(size);
  const layouts = new Map();
  const at = (size) => {
    if (!layouts.has(size)) layouts.set(size, layoutAt(size));
    return layouts.get(size);
  };
  const large = sizes.find((s) => fits(at(s)) && longestLabel(at(s)) <= 3);
  const oneLine = large && sizes.find((s) => s >= large * 0.8 && fits(at(s)) && longestLabel(at(s)) === 1);
  return oneLine ?? large ?? sizes.find((s) => fits(at(s))) ?? 24;
}

/** One sticker: hard shadow, colored box with a border, its text lines. */
function drawLabel(ctx, item, { x, y, size, color, ink, tilt, font }) {
  const offset = size * 0.06;
  tilted(ctx, x + item.width / 2, y + item.height / 2, tilt, () => {
    const left = -item.width / 2;
    const top = -item.height / 2;
    const radius = size * 0.22;
    roundedBox(ctx, left + offset, top + offset, item.width, item.height, radius, ink);
    roundedBox(ctx, left, top, item.width, item.height, radius, color, { stroke: ink, lineWidth: item.border });
    ctx.font = font;
    ctx.fillStyle = ink;
    item.lines.forEach((line, i) => {
      const lineTop = top + item.border + i * item.lineHeight;
      ctx.fillText(line, left + item.border + item.padX, lineTop + item.lineHeight * 0.5 + size * 0.36);
    });
  });
}

/* ------------------------------------------------------------------ */
/* Drawing helpers                                                     */
/* ------------------------------------------------------------------ */

/** Runs draw() with the origin at (cx, cy), rotated by `degrees`. */
function tilted(ctx, cx, cy, degrees, draw) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((degrees * Math.PI) / 180);
  draw();
  ctx.restore();
}

/** A filled rounded rectangle, with an optional border drawn inside it. */
function roundedBox(ctx, x, y, w, h, radius, fill, { stroke, lineWidth = 0 } = {}) {
  const path = (inset) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, Math.max(0, radius - inset));
    else ctx.rect(x + inset, y + inset, w - 2 * inset, h - 2 * inset);
  };
  path(0);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke && lineWidth) {
    path(lineWidth / 2);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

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
 * Draws the scene in the given style and format. `onMissingFonts` is called
 * with the fonts still missing after FONT_TIMEOUT_MS, when the image is drawn
 * with fallback fonts.
 * @returns {Promise<Blob>} a PNG
 */
export async function renderImage(scene, { format = 'portrait', styleName = 'plain', onMissingFonts } = {}) {
  const { width, height } = IMAGE_FORMATS[format] ?? IMAGE_FORMATS.portrait;
  const style = STYLES[styleName] ?? STYLES.plain;
  const themeStyle = scene.style ?? readThemeStyle();
  const missing = await loadFonts(style.fonts(themeStyle), `${scene.text} ${scene.kicker ?? ''} ${Object.values(scene.labels ?? {}).join(' ')}`);
  if (missing.length > 0) onMissingFonts?.(missing);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  style.paint(ctx, { ...scene, width, height, style: themeStyle, format });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The canvas could not be turned into a PNG.');
  return blob;
}

/**
 * Waits for the fonts a style draws with, at most FONT_TIMEOUT_MS. The text
 * is passed along: Google Fonts splits a family by character range, and
 * only the ranges this text uses get loaded. Past the timeout the image is
 * drawn anyway, with the fallback fonts.
 * @returns {Promise<string[]>} the fonts still missing
 */
async function loadFonts(fonts, text) {
  if (!document.fonts) return [];
  const loads = Promise.all(fonts.map((font) => document.fonts.load(font, text).catch(() => [])));
  await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS))]);
  const missing = fonts.filter((font) => !document.fonts.check(font, text));
  if (missing.length > 0) console.warn('Image drawn with fallback fonts for:', missing);
  return missing;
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
