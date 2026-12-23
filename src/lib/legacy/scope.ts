/**
 * Keep a migrated page's stylesheet inside that page.
 *
 * Many of the hand-built pages were written as standalone documents. Their
 * CSS says `body { background … }`, `header { … }`, `h1 { … }`,
 * `* { margin: 0; padding: 0 }` and `:root { --bg: …; --muted: … }` — all of
 * which, now that the page is rendered inside the site's layout, apply to the
 * site's header, navigation and footer too. On those pages the shell lost its
 * spacing, its sticky header and, because the page redefined custom properties
 * the shell also uses, its colours.
 *
 * So every rule is rewritten to apply only beneath the content wrapper:
 *
 *     h1 { … }                 →  .legacy-content h1 { … }
 *     * { … }                  →  .legacy-content * { … }
 *     body { … }, :root { … }  →  .legacy-content { … }
 *     body::before { … }       →  .legacy-content::before { … }
 *     body.dark .card { … }    →  body.dark .legacy-content .card { … }
 *
 * The page keeps every rule it wrote, with the same relative specificity; it
 * just cannot reach outside itself any more.
 */
import { splitTopLevel, stripComments, walkStylesheet } from './css';

/** `html`, `body` or `:root`, with whatever is attached to it, at the start of a selector. */
const ROOTISH = /^(?:html|body|:root)(?![\w-])((?:[.#[:][^\s>+~]*)?)/i;

function scopeSelector(selector: string, scope: string): string {
  let s = selector.trim();
  if (!s || s.startsWith(scope)) return s;

  let prefix = '';
  let pseudo = '';
  let sawRoot = false;
  for (let m = ROOTISH.exec(s); m; m = ROOTISH.exec(s)) {
    sawRoot = true;
    const attached = m[1] ?? '';
    const element = /(?:::[\w-]+|:(?:before|after|first-line|first-letter))$/i.exec(attached)?.[0] ?? '';
    const condition = attached.slice(0, attached.length - element.length);
    // A state on the root (`body.dark`) is a condition, and stays on the root.
    if (condition) prefix += `${m[0].slice(0, m[0].length - element.length)} `;
    if (element) pseudo = element;
    s = s.slice(m[0].length).trimStart();
    if (pseudo) break;
  }

  if (sawRoot) {
    if (!s) return `${prefix}${scope}${pseudo}`;
    // `body > .wrap` keeps its combinator: the wrapper stands in for the body.
    return `${prefix}${scope}${pseudo} ${s}`;
  }
  return `${scope} ${s}`;
}

export function scopeCss(css: string, scope = '.legacy-content'): string {
  return walkStylesheet(stripComments(css), {
    rule(prelude, body, ctx) {
      if (ctx.keyframes) return `${prelude}{${body}}`;
      const scoped = splitTopLevel(prelude, ',')
        .map((sel) => scopeSelector(sel, scope))
        .filter(Boolean)
        .join(',');
      return `${scoped}{${body}}`;
    },
  });
}
