/**
 * Drawings made of characters must not wrap.
 *
 * The site wraps long lines of code (`shikiConfig.wrap`), which is right for
 * code and ruinous for the 150-odd code blocks that are really pictures: an
 * architecture sketch in box-drawing characters, a packet layout in `+---+`
 * rows, a flow down a column of arrows. Wrapped, their lines no longer line up
 * and nothing can be read off them — on a phone that is nearly all of them.
 *
 * This marks those blocks, and the stylesheet lets them scroll sideways
 * instead (`.astro-code.is-diagram` in src/styles/global.css). Code is left
 * exactly as it was.
 */

/**
 * Box-drawing characters that give a drawing its structure: verticals, corners
 * and junctions (│ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ║ ╔ …). Horizontal strokes alone do not
 * count — `// ── Section ──────` is a comment with a rule in it, and the code
 * under it should go on wrapping.
 */
/** The Unicode box-drawing block, U+2500 to U+257F. */
const BOX_DRAWING = /[\u2500-\u257F]/g;
/** The strokes that only run sideways. */
const HORIZONTAL_ONLY = /[─━┄┅┈┉╌╍═╴╶╸╺╼╾]/;

/**
 * Whether a line is part of a drawing. Box characters inside a string literal
 * are data — code that prints a tree is still code.
 * @param {string} line
 */
function isDrawn(line) {
  const outsideStrings = line.replace(/"[^"]*"/g, '');
  return (outsideStrings.match(BOX_DRAWING) ?? []).some((ch) => !HORIZONTAL_ONLY.test(ch));
}

/** The border of a box drawn in plain ASCII: +-----+ or +=====+ */
const ASCII_BORDER = /\+[-=]{2,}\+/g;
/** An indented line holding nothing but connectors: a flow drawn downwards. */
const CONNECTOR_LINE = /^[ \t]+[|↓↑▼▲][ \t|↓↑▼▲]*$/m;

/**
 * Whether a block of code is a drawing whose alignment carries its meaning.
 * Deliberately narrow: a rule across a comment, a stray `│` or one `+--+` is
 * not enough.
 * @param {string} source
 */
export function isDiagram(source) {
  // Enough of the block is drawing: a few lines of file tree in the comments
  // above forty lines of code do not make it a picture.
  const lines = source.split('\n').filter((line) => line.trim());
  const drawn = lines.filter(isDrawn).length;
  if (drawn >= 3 && drawn >= lines.length * 0.2) return true;
  if ((source.match(ASCII_BORDER) ?? []).length >= 2) return true;
  return CONNECTOR_LINE.test(source);
}

/**
 * A Shiki transformer: adds `is-diagram` to the `<pre>` of such a block. Astro
 * runs its own transformer first, so the class it wrote is already there.
 */
export const diagramTransformer = {
  name: 'ajdevhub:diagram',
  /**
   * @this {{ source?: string }}
   * @param {{ properties: Record<string, unknown> }} node
   */
  pre(node) {
    if (!isDiagram(String(this.source ?? ''))) return;
    const existing = node.properties.class ?? node.properties.className ?? '';
    const classes = Array.isArray(existing) ? existing.join(' ') : String(existing);
    delete node.properties.className;
    node.properties.class = `${classes} is-diagram`.trim();
  },
};
