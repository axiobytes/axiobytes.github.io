/**
 * Just enough CSS parsing for the two things done to migrated stylesheets:
 * finding each rule's selector and each rule's declarations. Not a general
 * parser — it does not need to understand values, only where blocks begin and
 * end, and it leaves anything it does not recognise exactly as it found it.
 */

/** Advance past a string or comment starting at `i`, or return `i` unchanged. */
function skipOpaque(css: string, i: number): number {
  const ch = css[i];
  if (ch === '"' || ch === "'") {
    let j = i + 1;
    for (; j < css.length && css[j] !== ch; j++) if (css[j] === '\\') j++;
    return j;
  }
  if (ch === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2);
    return end === -1 ? css.length : end + 1;
  }
  return i;
}

export interface RuleContext {
  /** Inside @keyframes, where "selectors" are `from`, `to` and percentages. */
  keyframes: boolean;
}

export interface Visitor {
  /** A rule whose body is declarations. Returns the replacement for the whole rule. */
  rule(prelude: string, body: string, ctx: RuleContext): string;
}

/** At-rules whose bodies are not style rules and must pass through untouched. */
const OPAQUE_AT = new Set(['font-face', 'property', 'counter-style', 'page', 'font-feature-values']);

/**
 * Walk a stylesheet, handing every style rule to the visitor and descending
 * into conditional group rules (@media, @supports, @container, @layer).
 */
export function walkStylesheet(css: string, visitor: Visitor, ctx: RuleContext = { keyframes: false }): string {
  let out = '';
  let i = 0;
  const n = css.length;

  while (i < n) {
    // Up to the next brace or statement end.
    let j = i;
    for (; j < n; j++) {
      const skipped = skipOpaque(css, j);
      if (skipped !== j) { j = skipped; continue; }
      const ch = css[j];
      if (ch === '{' || ch === '}' || ch === ';') break;
    }
    if (j >= n) { out += css.slice(i); break; }
    if (css[j] !== '{') {
      // A stray `}` or a statement at-rule such as @import — copy it through.
      out += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }

    const prelude = css.slice(i, j);
    let depth = 1;
    let k = j + 1;
    for (; k < n && depth > 0; k++) {
      const skipped = skipOpaque(css, k);
      if (skipped !== k) { k = skipped; continue; }
      if (css[k] === '{') depth++;
      else if (css[k] === '}') depth--;
    }
    const body = css.slice(j + 1, depth === 0 ? k - 1 : k);
    const at = /^\s*@(-\w+-)?([\w-]+)/.exec(prelude)?.[2]?.toLowerCase();

    if (at && OPAQUE_AT.has(at)) out += `${prelude}{${body}}`;
    else if (at === 'keyframes') out += `${prelude}{${walkStylesheet(body, visitor, { keyframes: true })}}`;
    else if (at) out += `${prelude}{${walkStylesheet(body, visitor, ctx)}}`;
    else out += visitor.rule(prelude, body, ctx);
    i = k;
  }
  return out;
}

/** Split on a separator that is not inside (), [], '' or "". */
export function splitTopLevel(text: string, separator: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const skipped = skipOpaque(text, i);
    if (skipped !== i) { i = skipped; continue; }
    const ch = text[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === separator && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out;
}

export const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
