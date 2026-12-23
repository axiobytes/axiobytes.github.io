/**
 * A contrast floor for self-contained ("bare") pages.
 *
 * These pages are finished designs and their colours are not re-lit. But a
 * good number of them set their smallest text — kickers, tab labels, stat
 * captions, code comments — in a "muted" colour that measures between 1.3:1
 * and 2.5:1 against the page behind it. That is not a matter of taste: at
 * 8-9px it cannot be read at all.
 *
 * So text colours that fall below 3:1 against the page's own background are
 * moved, along their own hue, just far enough to reach 4.5:1. Nothing else
 * changes: the palette, the hierarchy (muted is still the quietest text on the
 * page) and every colour that was already legible are left alone.
 *
 * Text is measured against the background its own rule paints, or the page's
 * where it paints none — and never against a saturated fill, where white text
 * on an accent colour is a choice rather than an accident.
 */
import { walkStylesheet } from './css';
import { colorsIn, formatOklch, mapColors, parseColor, parseDeclarations, roleOf, toOklch, type RGBA } from './theme';

const luminance = ({ r, g, b }: RGBA) => {
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: RGBA, b: RGBA) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const FLOOR = 3;
const TARGET = 4.5;

/** Move a colour's lightness away from the background until it reads. */
function lift(color: RGBA, background: RGBA): string | null {
  if (color.a < 0.6 || contrast(color, background) >= FLOOR) return null;
  // White on a saturated fill — an accent pill, a table header — is a pairing
  // the author chose. The floor is for text that fades into a neutral surface.
  if (toOklch(background).c >= 0.06) return null;
  const lch = toOklch(color);
  const direction = toOklch(background).l < 0.5 ? 1 : -1;
  for (let step = 1; step <= 60; step++) {
    const l = lch.l + direction * step * 0.015;
    if (l <= 0.02 || l >= 0.98) break;
    const candidate = formatOklch({ ...lch, l }, color.a);
    const rgba = parseColor(candidate);
    if (rgba && contrast(rgba, background) >= TARGET) return candidate;
  }
  return null;
}

/** The custom properties a stylesheet defines as plain colours. */
function customColors(css: string): Map<string, RGBA> {
  const found = new Map<string, RGBA>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
    const rgba = parseColor(m[2]!.trim());
    if (rgba) found.set(m[1]!, rgba);
  }
  return found;
}

const resolve = (value: string, vars: Map<string, RGBA>) =>
  value.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (m, name: string) => {
    const rgba = vars.get(name);
    return rgba ? formatOklch(toOklch(rgba), rgba.a) : m;
  });

/**
 * The background a page gives itself: what it wrote on `body`, which scoping
 * has turned into a rule on the wrapper.
 */
function pageBackground(css: string, vars: Map<string, RGBA>, scope: string): RGBA | null {
  let onRoot: RGBA | null = null;
  let first: RGBA | null = null;
  walkStylesheet(css, {
    rule(prelude, body, ctx) {
      if (ctx.keyframes) return '';
      const own = ownSurface(parseDeclarations(body), vars);
      if (!own) return '';
      // Pages that never style `body` paint their background on an outer
      // wrapper instead, and that wrapper is the first thing they style.
      first ??= own;
      if (prelude.split(',').some((sel) => sel.trim() === scope)) onRoot = own;
      return '';
    },
  });
  return onRoot ?? first;
}

/** The opaque background a block paints for itself, if it paints one. */
function ownSurface(decls: ReturnType<typeof parseDeclarations>, vars: Map<string, RGBA>): RGBA | null {
  let found: RGBA | null = null;
  for (const d of decls) {
    if (roleOf(d.prop) !== 'surface') continue;
    const colour = colorsIn(resolve(d.value, vars)).find((c) => c.a >= 0.5);
    if (colour) found = colour;
  }
  return found;
}

const STYLE = /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi;

/**
 * Apply the floor to one page: every rule of its stylesheets and every style
 * attribute. Unchanged if the page never paints a background of its own.
 */
export function repairContrast(html: string, scope = '.legacy-content'): string {
  const all = [...html.matchAll(STYLE)].map((m) => m[2]!).join('\n');
  const vars = customColors(all);
  const background = pageBackground(all, vars, scope);
  if (!background) return html;

  /** One block of declarations; null when nothing in it needed lifting. */
  const repair = (body: string): string | null => {
    const decls = parseDeclarations(body);
    // Text is measured against the surface its own block paints, and against
    // the page where the block paints none.
    const behind = ownSurface(decls, vars) ?? background;
    let changed = false;
    const out = decls.map((d) => {
      if (d.prop !== 'color') return d.raw;
      const resolved = resolve(d.value, vars);
      const lifted = mapColors(resolved, (_token, rgba) => lift(rgba, behind));
      if (lifted === resolved) return d.raw;
      changed = true;
      return `${d.raw.slice(0, d.raw.indexOf(':') + 1)}${lifted}`;
    });
    return changed ? out.join(';') : null;
  };

  return html
    .replace(STYLE, (_m, open: string, css: string, close: string) => {
      const fixed = walkStylesheet(css, {
        rule: (prelude, body) => `${prelude}{${repair(body) ?? body}}`,
      });
      return `${open}${fixed}${close}`;
    })
    .replace(/(<[a-zA-Z][^<>]*?\sstyle=)(["'])([^"'<>]*\bcolor\s*:[^"'<>]*)\2/g, (m, head: string, q: string, body: string) => {
      const fixed = repair(body);
      return fixed === null ? m : `${head}${q}${fixed}${q}`;
    });
}
