// @ts-check
/**
 * Raw HTML in Markdown, read the way it was written.
 *
 * Most of the notebook was written for Jekyll, whose Markdown (kramdown) hands
 * a block of HTML through untouched until its closing tag. Astro's Markdown is
 * CommonMark, where an HTML block ends at the first blank line — and whatever
 * follows is Markdown again. Three things go wrong on a hand-built page:
 *
 *   1. A `<pre>`, `<script>`, `<style>` or `<svg>` that sits inside a `<div>`
 *      and contains a blank line is cut in two. The second half is parsed as
 *      Markdown: code turns into paragraphs or into a "plain text" code block
 *      showing its own `<span>` tags, a script has its quotes curled into a
 *      syntax error, and two `$` signs in a shell snippet become a formula.
 *      The same goes for the `<div>` boxes a page styles as preformatted text.
 *
 *   2. A code fence written directly under a line of HTML is swallowed by the
 *      HTML block. Its closing fence then *opens* a block, so from there on the
 *      page shows its code as text and its markup as code.
 *
 *   3. Markup indented four spaces under a blank line or a code fence, inside
 *      a `<div>`, is an indented code block: the reader sees the tags.
 *
 * `protectRawHtml` rewrites the source so that none of that happens, changing
 * nothing else. It is deliberately not a Markdown parser. It only needs to know
 * three things about each line: is it inside a code fence, does it begin with a
 * tag, and how many container elements are open.
 *
 * Elements whose contents are never Markdown are lifted out whole and replaced
 * by a one-line placeholder comment; `remarkRawHtml` puts the text back into
 * the tree after parsing — as written, except that in code a `<` that is not
 * one of its highlighting tags is escaped (see `escapeStrayAngles`).
 */

/**
 * Elements whose contents are text or code of their own, never Markdown.
 * A <div> is one only when the page formats it as preformatted text — see
 * `preformattedClasses`.
 */
const VERBATIM = /<!--|<(pre|script|style|svg|textarea|code|div)(?=[\s>/])[^>]*>/gi;

/** Elements that can contain themselves, so their end has to be counted out. */
const NESTS = new Set(['svg', 'div']);

/**
 * Real element names. Inside hand-written code, anything else in angle
 * brackets — `<stdio.h>`, `<int>`, `<K, V>` — is code, not markup.
 */
const ELEMENTS = new Set(
  (
    'a abbr address area article aside audio b base bdi bdo big blockquote body br button canvas caption center cite code ' +
    'col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure font footer form ' +
    'h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta ' +
    'meter nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script section ' +
    'select slot small source span strike strong style sub summary sup svg table tbody td template textarea tfoot th ' +
    'thead time title tr track tt u ul var video wbr'
  ).split(' '),
);

/** A `<`, and the tag it begins if it begins one. */
const ANGLE = /<(?!!--)(\/?)([A-Za-z][\w:.-]*)?((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?(>?)/g;

/**
 * Hand-written code keeps the tags that highlight it (`<span class="kw">`) and
 * has every other `<` escaped. kramdown did the same, which is why a pattern
 * like `"<script[^>]*>"` could sit unescaped in a <pre>: handed to a browser as
 * written, it opens a real <script> and takes the rest of the page with it.
 *
 * @param {string} raw
 */
function escapeStrayAngles(raw) {
  return raw.replace(ANGLE, (match, _slash, name, _attrs, closed) =>
    name && closed && ELEMENTS.has(name.toLowerCase()) ? match : `&lt;${match.slice(1)}`,
  );
}

const MONOSPACE = /font-family\s*:[^;}]*(?:monospace|\bmono\b|Fira Code|Cascadia|Consolas|Menlo|Courier)/i;
const PREFORMATTED = /white-space\s*:\s*pre/i;

/**
 * The classes a page's own stylesheet sets in a monospace face or with
 * preserved white space: its code boxes and text diagrams. A <div> carrying
 * one is a <pre> in all but name, and is read the same way.
 *
 * @param {string} source
 */
function preformattedClasses(source) {
  // The notebook's own names for a code box and a text diagram, for the pages
  // that style them from a shared stylesheet or leave the typeface unset.
  /** @type {Set<string>} */
  const found = new Set(['cb', 'diagram-box']);
  for (const style of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = (style[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = rule[2] ?? '';
      if (!PREFORMATTED.test(body) && !MONOSPACE.test(body)) continue;
      for (const selector of (rule[1] ?? '').split(',')) {
        const single = /^\s*\.([\w-]+)\s*$/.exec(selector);
        if (single?.[1]) found.add(single[1]);
      }
    }
  }
  return found;
}

/** Elements that are always closed explicitly, so their nesting can be counted. */
const CONTAINER = 'div|section|article|aside|main|nav|header|footer|table|figure|details|ul|ol|dl|form|blockquote';
const OPENS = new RegExp(`<(?:${CONTAINER})(?=[\\s>])`, 'gi');
const CLOSES = new RegExp(`</(?:${CONTAINER})\\s*>`, 'gi');

const token = (/** @type {number} */ n) => `<!--raw-html:${n}-->`;
const TOKEN = /<!--raw-html:(\d+)-->/g;

const isBlank = (/** @type {string | undefined} */ line) => line === undefined || line.trim() === '';
const startsWithTag = (/** @type {string} */ line) => /^\s*<(?:\/?[A-Za-z][\w:-]*|!--)/.test(line);

/**
 * Where the element opened at `from` ends (the index just past its closing
 * tag), or -1 if it is never closed.
 *
 * @param {string} source
 * @param {number} from   index just past the opening tag
 * @param {string} name   lower-case tag name, or '' for a comment
 */
function endOf(source, from, name) {
  if (name === '') {
    const close = source.indexOf('-->', from);
    return close === -1 ? -1 : close + 3;
  }
  const tag = new RegExp(`<(/?)${name}(?=[\\s>/])[^>]*>`, 'gi');
  tag.lastIndex = from;
  let open = 1;
  for (let m = tag.exec(source); m; m = tag.exec(source)) {
    if (m[1]) open--;
    else if (NESTS.has(name) && !m[0].endsWith('/>')) open++;
    if (open === 0) return m.index + m[0].length;
  }
  return -1;
}

/**
 * @param {string} source  Markdown, as written
 * @returns {{ text: string, raws: string[] }}  Markdown that parses as intended,
 *   and the pieces that were set aside (see `restoreRawHtml`).
 */
export function protectRawHtml(source) {
  // Nothing here applies to a page without block HTML.
  if (!/^\s*<[A-Za-z!]/m.test(source)) return { text: source, raws: [] };

  /** @type {string[]} */
  const raws = [];
  /** @type {string[]} */
  const out = [];

  // Line starts, so a match in the whole source can be placed on its line.
  /** @type {number[]} */
  const starts = [0];
  for (let i = source.indexOf('\n'); i !== -1; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineAt = (/** @type {number} */ index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (/** @type {number} */ (starts[mid]) <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const lineEnd = (/** @type {number} */ n) => (n + 1 < starts.length ? /** @type {number} */ (starts[n + 1]) - 1 : source.length);

  const preformatted = preformattedClasses(source);
  /** True for a <div> the page formats as preformatted text. */
  const isPreformattedDiv = (/** @type {string} */ tag) => {
    if (/\sstyle\s*=\s*["'][^"']*white-space\s*:\s*pre/i.test(tag)) return true;
    const classes = /\sclass\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    return classes ? classes.split(/\s+/).some((c) => preformatted.has(c)) : false;
  };

  /** @type {{ char: string, size: number } | null} */
  let fence = null;
  /** True for the line after a closing fence, which starts a block like one after a blank line. */
  let fenceJustClosed = false;
  /** True while the lines since the last blank one form an HTML block. */
  let htmlBlock = false;
  /** True inside an indented code block, which is literal like a fence. */
  let indentedCode = false;
  /** How many container elements are open at this point. */
  let depth = 0;

  for (let n = 0; n < starts.length; n++) {
    let line = source.slice(starts[n], lineEnd(n));

    /* ── inside a code fence: literal, up to the fence that closes it ── */
    if (fence) {
      out.push(line);
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line);
      if (close?.[1] && close[1][0] === fence.char && close[1].length >= fence.size) {
        fence = null;
        fenceJustClosed = true;
      }
      continue;
    }

    if (isBlank(line)) {
      htmlBlock = false;
      fenceJustClosed = false;
      out.push(line);
      continue;
    }

    const afterBlank = fenceJustClosed || isBlank(out[out.length - 1]);
    fenceJustClosed = false;
    const indented = /^(?:\t| {4})/.test(line);
    let cursor = /** @type {number} */ (starts[n]);

    /* ── 3. markup indented under a blank line, inside an open container ── */
    if (afterBlank && indented && depth > 0 && startsWithTag(line)) {
      cursor += line.length - line.trimStart().length;
      line = line.trimStart();
      indentedCode = false;
    } else if (afterBlank && indented) {
      // Anything else indented under a blank line is an indented code block
      // (or the body of a list item): either way, not ours to read.
      indentedCode = true;
    } else if (!indented) {
      indentedCode = false;
    }
    if (indentedCode) {
      out.push(line);
      continue;
    }

    /* ── 2. a fence under a line of HTML: give it the blank line it needs ── */
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (open?.[1] && !(open[1][0] === '`' && (open[2] ?? '').includes('`'))) {
      if (htmlBlock && !isBlank(out[out.length - 1])) out.push('');
      fence = { char: /** @type {string} */ (open[1][0]), size: open[1].length };
      htmlBlock = false;
      out.push(line);
      continue;
    }

    if (startsWithTag(line)) htmlBlock = true;

    /* ── 1. elements that are never Markdown: set aside whole ── */
    if (htmlBlock) {
      let built = '';
      let end = lineEnd(n);
      for (;;) {
        VERBATIM.lastIndex = cursor;
        const m = VERBATIM.exec(source);
        if (!m || m.index >= end) break;
        const name = (m[1] ?? '').toLowerCase();
        const opened = m.index + m[0].length;
        if (name === 'div' && !isPreformattedDiv(m[0])) {
          // An ordinary container: step inside it and carry on.
          built += source.slice(cursor, Math.min(opened, end));
          cursor = Math.min(opened, end);
          if (opened >= end) break;
          continue;
        }
        const closed = m[0].endsWith('/>') ? opened : endOf(source, opened, name);
        if (closed === -1) break; // never closed: leave the rest as it is
        const raw = source.slice(m.index, closed);
        if (!raw.includes('\n')) {
          // Opens and closes on one line: nothing to protect.
          built += source.slice(cursor, closed);
        } else if (name === 'div' && /^ {0,3}(?:`{3,}|~{3,})/m.test(raw)) {
          // A box with a code fence in it is a wrapper, not a block of text.
          built += source.slice(cursor, Math.min(opened, end));
          cursor = Math.min(opened, end);
          if (opened >= end) break;
          continue;
        } else {
          // Scripts, styles, drawings and comments are kept to the letter;
          // code keeps its highlighting tags and nothing else.
          const kept = name === 'pre' || name === 'code' || name === 'div' ? escapeStrayAngles(raw) : raw;
          built += source.slice(cursor, m.index) + token(raws.push(kept) - 1);
          // What follows the element on its last line now follows the token.
          n = lineAt(closed - 1);
          end = lineEnd(n);
        }
        cursor = closed;
      }
      line = built + source.slice(cursor, end);
    }

    /* ── keep count of the containers this line opens and closes ── */
    const counted = (htmlBlock ? line : line.replace(/`[^`]*`/g, '')).replace(TOKEN, '');
    depth = Math.max(0, depth + (counted.match(OPENS)?.length ?? 0) - (counted.match(CLOSES)?.length ?? 0));

    out.push(line);
  }

  return { text: out.join('\n'), raws };
}

/**
 * Put the pieces `protectRawHtml` set aside back into a string.
 * @param {string} value
 * @param {string[]} raws
 */
export const restoreRawHtml = (value, raws) =>
  value.includes('<!--raw-html:') ? value.replace(TOKEN, (m, n) => raws[Number(n)] ?? m) : value;

/**
 * The remark plugin: protects the source before it is parsed, restores the
 * tree after. Must be listed among `remarkPlugins`, where it runs after
 * remark-parse has installed its parser.
 *
 * @this {import('unified').Processor}
 */
export function remarkRawHtml() {
  const parse = this.parser;
  if (typeof parse !== 'function') return;

  this.parser = (document, file) => {
    // MDX has its own rules for markup; none of this applies there.
    if (/\.mdx$/i.test(String(file?.path ?? ''))) return parse(document, file);

    const { text, raws } = protectRawHtml(String(document));
    const tree = parse(text, file);
    if (raws.length > 0) {
      /** @param {any} node */
      const walk = (node) => {
        if (typeof node.value === 'string') node.value = restoreRawHtml(node.value, raws);
        if (Array.isArray(node.children)) node.children.forEach(walk);
      };
      walk(tree);
    }
    return tree;
  };
}
