/**
 * Everything done to a migrated page's HTML between rendering and output.
 *
 *   1. Local stylesheets the page links are read and inlined, so that the next
 *      two steps can see them. Each one belongs to a single page or a single
 *      family of pages, so nothing shared is lost by not fetching it.
 *   2. Every stylesheet is scoped to the content wrapper (scope.ts), so a
 *      page's CSS cannot restyle the site around it.
 *   3. Its colours are given dark counterparts (theme.ts) — unless the page is
 *      `bare`, which means it is a finished design that should be left alone.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { stripComments } from './css';
import { repairContrast } from './contrast';
import { scopeCss } from './scope';
import { adaptLegacyHtml, paintsWithSiteTokens } from './theme';

const PUBLIC = join(process.cwd(), 'public');
const sheets = new Map<string, string | null>();

/** A stylesheet under public/assets/css/, ready to inline; null if it is not there. */
function localStylesheet(href: string): string | null {
  const path = href.split(/[?#]/)[0]!;
  if (sheets.has(path)) return sheets.get(path)!;

  const file = join(PUBLIC, path);
  let css: string | null = null;
  if (file.startsWith(PUBLIC) && existsSync(file)) {
    const base = posix.dirname(path);
    css = stripComments(readFileSync(file, 'utf8'))
      // Relative url()s were relative to the stylesheet; inlined, they would
      // become relative to the page.
      .replace(/url\(\s*(['"]?)(?!data:|https?:|\/|#)([^'")]+)\1\s*\)/gi, (_m, q: string, rel: string) => {
        return `url(${q}${posix.join(base, rel)}${q})`;
      })
      // Nothing in a stylesheet may end the <style> element it is placed in.
      .replace(/<\/style/gi, '<\\/style');
  }
  sheets.set(path, css);
  return css;
}

export interface LegacyOptions {
  /** Laid out without the article chrome; usually a self-contained design. */
  bare?: boolean;
}

export interface Prepared {
  html: string;
  /** The page sets its own text colour, so the site's should not reach into it. */
  ownInk: boolean;
}

export function prepareLegacyHtml(html: string, { bare = false }: LegacyOptions = {}): Prepared {
  if (!/<style|<link|style=|<svg/i.test(html)) return { html, ownInk: false };

  const inlined = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel=["']?stylesheet/i.test(tag)) return tag;
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href?.startsWith('/assets/css/')) return tag;
    const css = localStylesheet(href);
    return css === null ? tag : `<style data-from="${href}">${css}</style>`;
  });

  const STYLE = /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi;
  const scoped = inlined.replace(STYLE, (_m, open: string, css: string, close: string) => `${open}${scopeCss(css)}${close}`);
  const sheets = () => [...scoped.matchAll(STYLE)].map((m) => m[2]!);

  // "Bare" is about layout. A page laid out bare but painted with the site's
  // own surface tokens still follows the theme, like any other page.
  if (!bare || paintsWithSiteTokens(sheets())) return { html: adaptLegacyHtml(scoped), ownInk: false };

  // What is left is a self-contained design, and it keeps its colours. Two
  // repairs only: its faintest text is brought up to a readable contrast, and
  // — if it does not set a text colour of its own — its blocks are told which
  // scheme they sit on, so the text they inherit from the site is resolved for
  // their background, not the site's.
  const legible = repairContrast(scoped);
  const setsOwnText = sheets().some((css) => /(?:^|[},])\s*\.legacy-content\s*\{(?:[^}]*[;\s])?color\s*:/.test(css));
  return setsOwnText
    ? { html: legible, ownInk: true }
    : { html: adaptLegacyHtml(legible, { remap: false }), ownInk: false };
}
