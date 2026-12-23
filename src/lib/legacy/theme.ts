/**
 * Dark mode for hand-styled, migrated content.
 *
 * About a hundred pages carried over from the Jekyll site bring their own
 * design: an inline <style> block and `style=""` attributes written for a white
 * page — white cards, pale tinted callouts, near-black text. The site is
 * dark-first, and on a dark page those pages broke in the worst way: the cards
 * stayed white while the typography around them turned light, so headings and
 * bold text inside them became white on white.
 *
 * Rewriting a hundred pages by hand would fix today and rot tomorrow. Instead
 * this runs at build time over the rendered HTML and gives every hard-coded
 * colour a dark counterpart:
 *
 *     background:#fff            →  background:light-dark(#fff, #151b27)
 *     color:#1e293b              →  color:light-dark(#1e293b, #d9dfea)
 *     border:1px solid #e2e8f0   →  border:1px solid light-dark(#e2e8f0, #2b3445)
 *
 * so the light theme shows each page exactly as its author drew it, and the
 * dark theme shows the same design re-lit. The dark colour is computed in
 * OKLCH, which keeps the hue and how saturated it looks — a mint callout stays
 * mint — and only moves the lightness.
 *
 * `light-dark()` resolves against the element's own `color-scheme`, and that is
 * what makes nesting work. Every block that paints a background also declares
 * which scheme its contents are sitting on:
 *
 *   • a background that flips with the theme  →  color-scheme: var(--page-scheme)
 *   • one that stays dark (a code panel)      →  color-scheme: dark
 *   • one that stays bright (an accent chip)  →  color-scheme: light
 *
 * so text inside a dark code panel resolves to its light variant even in the
 * light theme, and text on a yellow chip stays dark even in the dark one —
 * without this file having to know which element ends up inside which.
 *
 * Deliberately not touched: pages with `chrome: bare` (they are complete
 * designs of their own), <script> contents, Shiki's highlighted code, and
 * shadows.
 */

import { splitTopLevel, walkStylesheet } from './css';

/* ── colour maths ────────────────────────────────────────────────────────── */

export interface RGBA { r: number; g: number; b: number; a: number }
export interface LCH { l: number; c: number; h: number }

const NAMED: Record<string, string> = {
  white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff',
  gray: '#808080', grey: '#808080', silver: '#c0c0c0', lightgray: '#d3d3d3', lightgrey: '#d3d3d3',
  darkgray: '#a9a9a9', darkgrey: '#a9a9a9', dimgray: '#696969', whitesmoke: '#f5f5f5',
  gainsboro: '#dcdcdc', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', navy: '#000080',
  teal: '#008080', maroon: '#800000', olive: '#808000', aqua: '#00ffff', cyan: '#00ffff',
  lime: '#00ff00', fuchsia: '#ff00ff', magenta: '#ff00ff', pink: '#ffc0cb', brown: '#a52a2a',
  crimson: '#dc143c', tomato: '#ff6347', coral: '#ff7f50', gold: '#ffd700', khaki: '#f0e68c',
  ivory: '#fffff0', beige: '#f5f5dc', lavender: '#e6e6fa', indigo: '#4b0082', violet: '#ee82ee',
  orchid: '#da70d6', salmon: '#fa8072', tan: '#d2b48c', snow: '#fffafa', azure: '#f0ffff',
  aliceblue: '#f0f8ff', ghostwhite: '#f8f8ff', lightblue: '#add8e6', lightgreen: '#90ee90',
  lightyellow: '#ffffe0', lightpink: '#ffb6c1', darkblue: '#00008b', darkgreen: '#006400',
  darkred: '#8b0000', steelblue: '#4682b4', royalblue: '#4169e1', slategray: '#708090',
  slategrey: '#708090', darkslategray: '#2f4f4f', darkorange: '#ff8c00', firebrick: '#b22222',
  seagreen: '#2e8b57', forestgreen: '#228b22', limegreen: '#32cd32', dodgerblue: '#1e90ff',
  skyblue: '#87ceeb', hotpink: '#ff69b4', deeppink: '#ff1493', goldenrod: '#daa520',
  mediumpurple: '#9370db', rebeccapurple: '#663399', lightcyan: '#e0ffff', honeydew: '#f0fff0',
  mintcream: '#f5fffa', seashell: '#fff5ee', linen: '#faf0e6', cornsilk: '#fff8dc',
};

/** Every colour literal this file understands, wherever it sits in a value. */
const COLOR_RE = new RegExp(
  '#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])' +
    '|\\b(?:rgb|hsl)a?\\([^()]*\\)' +
    `|(?<![\\w#.$-])(?:${Object.keys(NAMED).join('|')})(?![\\w-])`,
  'gi',
);

export function parseColor(token: string): RGBA | null {
  const t = token.trim().toLowerCase();
  if (NAMED[t]) return parseColor(NAMED[t]!);

  if (t.startsWith('#')) {
    let hex = t.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((ch) => ch + ch).join('');
    if (hex.length !== 6 && hex.length !== 8) return null;
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    const rgba = { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? n(6) : 1 };
    return Object.values(rgba).some(Number.isNaN) ? null : rgba;
  }

  const fn = /^(rgb|hsl)a?\(([^()]*)\)$/.exec(t);
  if (!fn) return null;
  const parts = fn[2]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (s: string, scale: number) => (s.endsWith('%') ? (parseFloat(s) / 100) * scale : parseFloat(s));
  const a = parts[3] === undefined ? 1 : Math.min(1, Math.max(0, num(parts[3], 1)));

  if (fn[1] === 'rgb') {
    const [r, g, b] = parts.slice(0, 3).map((p) => Math.min(255, Math.max(0, num(p, 255))) / 255);
    if ([r, g, b].some((v) => v === undefined || Number.isNaN(v))) return null;
    return { r: r!, g: g!, b: b!, a };
  }

  const h = ((parseFloat(parts[0]!) % 360) + 360) % 360;
  const s = Math.min(1, Math.max(0, parseFloat(parts[1]!) / 100));
  const l = Math.min(1, Math.max(0, parseFloat(parts[2]!) / 100));
  if ([h, s, l].some(Number.isNaN)) return null;
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0), g: f(8), b: f(4), a };
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toOklch({ r, g, b }: RGBA): LCH {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

function oklchToLinear({ l, c, h }: LCH): [number, number, number] {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m_ = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

/** Back to a hex (or rgb() when translucent), pulling chroma in until it fits sRGB. */
export function formatOklch(lch: LCH, alpha: number): string {
  let { c } = lch;
  let rgb = oklchToLinear({ ...lch, c });
  const inGamut = (v: number[]) => v.every((x) => x >= -0.0005 && x <= 1.0005);
  for (let i = 0; i < 24 && !inGamut(rgb); i++) {
    c *= 0.92;
    rgb = oklchToLinear({ ...lch, c });
  }
  const [r, g, b] = rgb.map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255));
  if (alpha < 1) return `rgb(${r} ${g} ${b} / ${Number(alpha.toFixed(3))})`;
  return '#' + [r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('');
}

/* ── the mapping: what each kind of colour becomes on a dark page ────────── */

/** Slate, the site's own neutral — what a colourless grey is tinted towards. */
const SLATE_HUE = 262;

type SurfaceKind = 'light' | 'bright' | 'dark' | 'clear';

/**
 * What a background is, for the purpose of deciding what to do with it.
 *
 *  light  — a pale surface (white, off-white, a pastel tint). Re-lit dark.
 *  bright — a saturated fill (a teal button, a yellow chip). Kept: it is the
 *           accent, and it works on either page.
 *  dark   — already dark (a code panel). Kept.
 *  clear  — too translucent to be a surface at all. Kept.
 */
function surfaceKind(rgba: RGBA): SurfaceKind {
  if (rgba.a < 0.5) return 'clear';
  const { l, c } = toOklch(rgba);
  if (l >= 0.88) return 'light';
  if (l >= 0.75 && c < 0.07) return 'light';
  if (l >= 0.6 && c < 0.035) return 'light';
  return l >= 0.62 ? 'bright' : 'dark';
}

function darkSurface(rgba: RGBA): string {
  const { l, c, h } = toOklch(rgba);
  const L = Math.min(0.36, Math.max(0.19, 0.2 + (1 - l) * 0.6));
  if (c < 0.012) return formatOklch({ l: L, c: 0.018, h: SLATE_HUE }, rgba.a);
  return formatOklch({ l: L, c: Math.min(0.07, Math.max(0.022, c * 1.15)), h }, rgba.a);
}

/** Dark ink becomes light ink of the same hue. Returns null when it already is. */
function lightText(rgba: RGBA): string | null {
  const { l, c, h } = toOklch(rgba);
  if (l >= 0.58) return null;
  const L = Math.min(0.94, Math.max(0.74, 1 - 0.45 * l));
  return formatOklch({ l: L, c: Math.min(c, 0.12), h: c < 0.012 ? SLATE_HUE : h }, rgba.a);
}

const relLuminance = ({ r, g, b }: RGBA) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
/** WCAG contrast of a colour against white. */
const onWhite = (rgba: RGBA) => 1.05 / (relLuminance(rgba) + 0.05);

/**
 * The reverse: ink chosen for a dark surface — a pale grey, a bright accent —
 * as it should be on a pale one. Returns null when it reads on white as it is.
 * A grey becomes the corresponding dark grey; an accent keeps its hue and is
 * deepened only as far as it takes to read.
 */
function darkText(rgba: RGBA): string | null {
  if (rgba.a < 0.5 || onWhite(rgba) >= 3) return null;
  const { l, c, h } = toOklch(rgba);
  // White and near-white are never an accident: they are text on a fill, and
  // the fill is not always one this file can see. Left as written.
  if (l >= 0.9 && c < 0.04) return null;
  if (c < 0.03) {
    const L = Math.min(0.5, Math.max(0.2, 0.2 + (1 - l) * 0.85));
    return formatOklch({ l: L, c: Math.max(c, 0.018), h: c < 0.012 ? SLATE_HUE : h }, rgba.a);
  }
  for (let L = l - 0.02; L > 0.2; L -= 0.02) {
    const candidate = formatOklch({ l: L, c, h }, rgba.a);
    const parsed = parseColor(candidate);
    if (parsed && onWhite(parsed) >= 4.5) return candidate;
  }
  return formatOklch({ l: 0.3, c, h }, rgba.a);
}

/** Hairlines: pale ones recede into the dark page, near-black ones come forward. */
function darkLine(rgba: RGBA): string | null {
  if (rgba.a < 0.5) return null;
  const { l, c, h } = toOklch(rgba);
  const hue = c < 0.012 ? SLATE_HUE : h;
  if (l >= 0.8 && c < 0.06) return formatOklch({ l: 0.34, c: Math.max(c, 0.022), h: hue }, rgba.a);
  if (l <= 0.4 && c < 0.08) return formatOklch({ l: 0.58, c: Math.max(c, 0.02), h: hue }, rgba.a);
  return null;
}

type Role = 'text' | 'surface' | 'line' | 'stroke' | 'var';

export function roleOf(prop: string): Role | null {
  if (prop.startsWith('--')) return 'var';
  if (prop === 'color' || prop === '-webkit-text-fill-color' || prop === 'caret-color') return 'text';
  if (prop === 'background' || prop === 'background-color' || prop === 'background-image') return 'surface';
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?$/.test(prop)) return 'line';
  if (prop === 'outline' || prop === 'outline-color' || prop === 'column-rule' || prop === 'column-rule-color') return 'line';
  if (prop === 'text-decoration' || prop === 'text-decoration-color') return 'line';
  if (prop === 'stroke') return 'stroke';
  return null;
}

/* ── declarations ────────────────────────────────────────────────────────── */

interface Decl { prop: string; value: string; raw: string }

export function parseDeclarations(css: string): Decl[] {
  return splitTopLevel(css, ';').map((raw) => {
    const i = raw.indexOf(':');
    if (i === -1) return { prop: '', value: '', raw };
    return { prop: raw.slice(0, i).trim().toLowerCase(), value: raw.slice(i + 1), raw };
  });
}

/** Run `fn` over each colour in a value, leaving url(…) and var(…) names alone. */
export function mapColors(value: string, fn: (token: string, rgba: RGBA) => string | null): string {
  return value
    .split(/(url\([^)]*\)|"[^"]*"|'[^']*')/g)
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part.replace(COLOR_RE, (token) => {
        const rgba = parseColor(token);
        if (!rgba) return token;
        return fn(token, rgba) ?? token;
      });
    })
    .join('');
}

export const colorsIn = (value: string): RGBA[] => {
  const found: RGBA[] = [];
  mapColors(value, (_t, rgba) => (found.push(rgba), null));
  return found;
};

const pair = (light: string, dark: string) => `light-dark(${light}, ${dark})`;

/** Custom properties a page defines for itself, and the role each one plays. */
interface PageVars {
  /**
   * Classes the page gives a text colour to, somewhere, and that colour. A
   * block carrying one of them already has its ink chosen, even if that is in
   * another rule — `.card { color:#fff }` beside `.card.teal { background:… }`.
   * Null when the colour cannot be read (a site token, `inherit`) or when the
   * page gives the class light ink in one place and dark in another.
   */
  inked: Map<string, RGBA | null>;
  /** name → the colour it was defined as */
  value: Map<string, RGBA>;
  /** name → how it is mostly used */
  role: Map<string, 'text' | 'surface' | 'line'>;
  /** False for a page whose colours are to be left exactly as written. */
  remap?: boolean;
}

/**
 * The site's own surface tokens, and the Jekyll-era aliases for them. A
 * background written as `var(--card-bg, #fff)` is not the fallback colour: it
 * is whatever the site says a card is, which already follows the theme.
 */
const SITE_SURFACES = new Set([
  '--bg', '--bg-subtle', '--surface', '--surface-hover', '--raised', '--panel', '--panel-2',
  '--bg-color', '--bg-gradient-end', '--card-bg', '--code-bg', '--pre-bg', '--post-meta-bg',
  '--sidebar-bg', '--problem-card-bg',
]);

/** True when a value takes its colour from one of the site's surface tokens. */
const followsSiteTheme = (value: string, vars: PageVars) =>
  [...value.matchAll(/var\(\s*(--[\w-]+)/g)].some((m) => SITE_SURFACES.has(m[1]!) && !vars.value.has(m[1]!));

/**
 * True when a page paints surfaces with the site's tokens rather than with a
 * palette of its own — which makes it a page that follows the theme.
 */
export function paintsWithSiteTokens(styles: string[]): boolean {
  const all = styles.join('\n');
  const own = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]!));
  for (const decl of all.matchAll(/background(?:-color|-image)?\s*:([^;{}]*)/g)) {
    for (const ref of decl[1]!.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (SITE_SURFACES.has(ref[1]!) && !own.has(ref[1]!)) return true;
    }
  }
  return false;
}

function resolveVars(value: string, vars: PageVars): string {
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (m, name: string) => {
    const rgba = vars.value.get(name);
    if (rgba) return formatOklch(toOklch(rgba), rgba.a);
    // Stands in for "a surface that flips": pale in the light theme.
    return SITE_SURFACES.has(name) ? '#ffffff' : m;
  });
}

interface BlockResult { css: string; changed: boolean }

/**
 * One declaration block — the body of a rule, or a style attribute.
 *
 * The background is decided first, because what happens to the text depends on
 * it: text on a surface that is being re-lit is re-lit with it; text on a
 * surface that is being kept is left exactly as the author paired it.
 */
function transformBlock(css: string, vars: PageVars, subject = ''): BlockResult {
  /** True when another rule already gives this block's element a text colour. */
  const inkedElsewhere = () => subjectClasses(subject).some((c) => vars.inked.has(c));

  // Shiki's highlighted code carries both of its themes already.
  if (css.includes('--shiki')) return { css, changed: false };
  const decls = parseDeclarations(css);

  // Gradient text: the "background" is really the ink, so treat it as ink.
  const clippedToText = decls.some((d) => /background-clip$/.test(d.prop) && /text/.test(d.value));

  /* ── the background ── */
  let surface: 'flips' | 'stays-dark' | 'stays-bright' | 'none' = 'none';
  /** A kept fill that is neither clearly dark nor clearly bright. */
  let midTone = false;
  if (!clippedToText) {
    const stops = decls
      .filter((d) => roleOf(d.prop) === 'surface')
      .flatMap((d) => colorsIn(resolveVars(d.value, vars)))
      .map((rgba) => ({ rgba, kind: surfaceKind(rgba) }))
      .filter((s) => s.kind !== 'clear');
    if (stops.length > 0) {
      const light = stops.filter((s) => s.kind === 'light').length;
      if (light * 2 >= stops.length) surface = 'flips';
      else {
        const kept = stops.filter((s) => s.kind !== 'light');
        const mean = kept.reduce((n, s) => n + toOklch(s.rgba).l, 0) / kept.length;
        surface = mean >= 0.62 ? 'stays-bright' : 'stays-dark';
        midTone = mean > 0.45 && mean < 0.8;
      }
    }
  }

  // The ink the author paired with this surface: named in the block itself,
  // or — for a mid-tone fill, where a lightness threshold is a coin toss —
  // given to the same element by another rule. White text on a violet
  // gradient means the author reads that gradient as dark, and so must
  // everything inside it. A fill that is plainly dark or plainly pale needs no
  // such evidence, and must not take it: `.btn.ghost { background:#fff }` is
  // not what `.btn { color:#fff }` was written for.
  const keepsOwnPairing = surface === 'stays-dark' || surface === 'stays-bright';
  const ownText =
    decls.filter((d) => d.prop === 'color').flatMap((d) => colorsIn(resolveVars(d.value, vars))).pop() ??
    (midTone ? subjectClasses(subject).map((c) => vars.inked.get(c)).find((ink) => ink != null) : null) ??
    undefined;

  if (vars.remap === false) {
    if (surface === 'none') return { css, changed: false };
    const tail = css.replace(/[;\s]+$/, '');
    // A surface painted with one of the site's tokens follows the theme by
    // itself, and the text the site gives it is already right for it.
    if (decls.some((d) => roleOf(d.prop) === 'surface' && followsSiteTheme(d.value, vars))) {
      return { css: `${tail};color-scheme:var(--page-scheme)`, changed: true };
    }
    // Nothing is re-lit, so any other pale surface stays pale in both themes.
    const pale = surface === 'flips' || surface === 'stays-bright';
    const scheme = ownText ? (toOklch(ownText).l > 0.6 ? 'dark' : 'light') : pale ? 'light' : 'dark';
    const extra = [`color-scheme:${scheme}`];
    if (!decls.some((d) => d.prop === 'color') && !inkedElsewhere()) extra.push('color:var(--lg-ink)');
    return { css: `${tail};${extra.join(';')}`, changed: true };
  }

  let changed = false;
  const out: string[] = [];

  for (const d of decls) {
    const role = d.prop ? roleOf(d.prop) : null;
    if (!role || role === 'var') {
      out.push(d.raw);
      continue;
    }

    /** What one colour is in each theme: [light, dark], or null to leave it. */
    const twin = (token: string, rgba: RGBA): [string, string] | null => {
      const relit = (dark: string | null): [string, string] | null => (dark ? [token, dark] : null);
      const asInk = (): [string, string] | null => {
        const lighter = lightText(rgba);
        if (lighter) return [token, lighter];
        // Ink meant for a dark surface needs the opposite on a pale one.
        const darker = darkText(rgba);
        return darker ? [darker, token] : null;
      };
      if (role === 'surface') return clippedToText ? asInk() : relit(surfaceKind(rgba) === 'light' ? darkSurface(rgba) : null);
      if (role === 'stroke') return relit(lightText(rgba));
      if (role === 'line') return relit(darkLine(rgba));
      // Text on a surface the block keeps was paired with it by the author.
      return keepsOwnPairing ? null : asInk();
    };

    // A colour the page keeps in a custom property is re-lit where the property
    // is defined — but only as what it mostly is. Used as ink when it is mostly
    // a fill (or the other way about), it has to be re-lit here instead. Those
    // references are set aside while the literals are mapped, then put back.
    const held: [light: string, dark: string][] = [];
    let value = d.value;
    if (role === 'text' && !keepsOwnPairing) {
      value = value.replace(/var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)/g, (ref, name: string) => {
        const rgba = vars.value.get(name);
        if (!rgba || vars.role.get(name) === 'text') return ref;
        const lighter = lightText(rgba);
        const darker = lighter ? null : darkText(rgba);
        if (!lighter && !darker) return ref;
        held.push(lighter ? [ref, lighter] : [darker!, ref]);
        return `\u0001${held.length - 1}\u0001`;
      });
    }
    const release = (v: string, as: (h: [string, string]) => string) =>
      v.replace(/\u0001(\d+)\u0001/g, (_m, i: string) => as(held[Number(i)]!));

    const paired = release(
      mapColors(value, (token, rgba) => {
        const t = twin(token, rgba);
        return t ? pair(t[0], t[1]) : null;
      }),
      (h) => pair(h[0], h[1]),
    );
    if (paired === d.value) {
      out.push(d.raw);
      continue;
    }

    // The plain dark value first: a browser without light-dark() drops the
    // second declaration and keeps this one, which is right for the default theme.
    const fallback = release(mapColors(value, (token, rgba) => twin(token, rgba)?.[1] ?? null), (h) => h[1]);
    const head = d.raw.slice(0, d.raw.indexOf(':') + 1);
    out.push(`${head}${fallback}`, `${head}${paired}`);
    changed = true;
  }

  /* ── what its contents are sitting on ── */
  if (surface !== 'none') {
    let scheme: string;
    if (surface === 'flips') scheme = 'var(--page-scheme)';
    else if (ownText) scheme = toOklch(ownText).l > 0.6 ? 'dark' : 'light';
    else scheme = surface === 'stays-bright' ? 'light' : 'dark';

    const extra = [`color-scheme:${scheme}`];
    // A surface that does not follow the theme cannot rely on inherited text:
    // that was resolved for the page, which in one theme or the other is the
    // opposite of this surface. Resolve it again here, unless the block names
    // its own text colour. (A surface that flips needs no help — it is light
    // exactly when the page is.)
    if (surface !== 'flips' && !decls.some((d) => d.prop === 'color') && !inkedElsewhere()) extra.push('color:var(--lg-ink)');
    while (out.length && !out[out.length - 1]!.trim()) out.pop();
    out.push(...extra);
    changed = true;
  }

  return changed ? { css: out.join(';'), changed } : { css, changed: false };
}

/* ── stylesheets ─────────────────────────────────────────────────────────── */

/**
 * Transform every declaration block in a stylesheet. Selectors are never read:
 * what a rule paints is all that matters here.
 */
function transformStylesheet(css: string, vars: PageVars): string {
  return walkStylesheet(css, {
    rule: (prelude, body) => `${prelude}{${transformBlock(body, vars, prelude).css}}`,
  });
}

/**
 * The classes on the element a selector list finally matches: for
 * `.card .title.big, .hero > h1.x` that is `title`, `big` and `x`.
 * Also accepts a space-separated class attribute value.
 */
function subjectClasses(subject: string): string[] {
  if (!subject) return [];
  if (!/[.#>{:,[]/.test(subject)) return subject.split(/\s+/).filter(Boolean);
  return splitTopLevel(subject, ',').flatMap((sel) => {
    const last = sel.trim().split(/\s*[>+~]\s*|\s+/).pop() ?? '';
    return [...last.replace(/:{1,2}[\w-]+(\([^)]*\))?/g, '').matchAll(/\.([\w-]+)/g)].map((m) => m[1]!);
  });
}

/** Every class that some rule of the page sets a text colour on, and the colour. */
function collectInked(styles: string[], value: Map<string, RGBA>): Map<string, RGBA | null> {
  const inked = new Map<string, RGBA | null>();
  const isLight = (rgba: RGBA) => toOklch(rgba).l > 0.6;
  for (const css of styles) {
    walkStylesheet(css, {
      rule(prelude, body, ctx) {
        if (ctx.keyframes || !/(?:^|[;\s])color\s*:/.test(body)) return '';
        const written = parseDeclarations(body).filter((d) => d.prop === 'color').pop()?.value ?? '';
        const ink =
          colorsIn(
            written.replace(/var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g, (m, name: string) => {
              const rgba = value.get(name);
              return rgba ? formatOklch(toOklch(rgba), rgba.a) : m;
            }),
          ).pop() ?? null;
        // Only a rule about the element itself counts: `.card` or `.a .card`,
        // not `.card:hover` or `.card.active`, which say nothing of its rest state.
        for (const sel of splitTopLevel(prelude, ',')) {
          const last = sel.trim().split(/\s*[>+~]\s*|\s+/).pop() ?? '';
          const m = /^\.([\w-]+)$/.exec(last);
          if (!m) continue;
          const name = m[1]!;
          if (!inked.has(name)) inked.set(name, ink);
          else {
            // Light ink in one context and dark in another says nothing about
            // which surface the class sits on; the colour is then unknown.
            const seen = inked.get(name)!;
            if (seen && (!ink || isLight(seen) !== isLight(ink))) inked.set(name, null);
          }
        }
        return '';
      },
    });
  }
  return inked;
}

/**
 * The colours a page defines as custom properties, and what each is for.
 *
 * A definition like `--card:#fff` says nothing about its role; the places it
 * is used do. So every `var(--card)` is found, the property it appears in is
 * noted, and the definition is re-lit as whatever it mostly is.
 */
function collectVars(styles: string[]): PageVars {
  const value = new Map<string, RGBA>();
  const votes = new Map<string, Record<'text' | 'surface' | 'line', number>>();

  for (const css of styles) {
    for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
      const rgba = parseColor(m[2]!.trim());
      if (rgba) value.set(m[1]!, rgba);
    }
  }
  const inked = collectInked(styles, value);
  if (value.size === 0) return { inked, value, role: new Map() };

  for (const css of styles) {
    for (const m of css.matchAll(/([\w-]+)\s*:\s*([^;{}]*var\(\s*--[\w-]+[^;{}]*)/g)) {
      const role = roleOf(m[1]!.toLowerCase());
      if (role !== 'text' && role !== 'surface' && role !== 'line') continue;
      for (const v of m[2]!.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!value.has(v[1]!)) continue;
        const tally = votes.get(v[1]!) ?? { text: 0, surface: 0, line: 0 };
        tally[role]++;
        votes.set(v[1]!, tally);
      }
    }
  }

  const role = new Map<string, 'text' | 'surface' | 'line'>();
  for (const [name, tally] of votes) {
    const best = (Object.entries(tally) as ['text' | 'surface' | 'line', number][]).sort((a, b) => b[1] - a[1])[0]!;
    if (best[1] > 0) role.set(name, best[0]);
  }
  return { inked, value, role };
}

/** Re-light the custom-property definitions themselves. */
function transformVarDefinitions(css: string, vars: PageVars): string {
  if (vars.role.size === 0) return css;
  return css.replace(/(--[\w-]+)(\s*:\s*)([^;{}]+)/g, (m, name: string, sep: string, val: string) => {
    const role = vars.role.get(name);
    const rgba = parseColor(val.trim());
    if (!role || !rgba) return m;
    const dark =
      role === 'surface' ? (surfaceKind(rgba) === 'light' ? darkSurface(rgba) : null)
      : role === 'text' ? lightText(rgba)
      : darkLine(rgba);
    if (dark) return `${name}${sep}${pair(val.trim(), dark)}`;
    const light = role === 'text' ? darkText(rgba) : null;
    return light ? `${name}${sep}${pair(light, val.trim())}` : m;
  });
}

/* ── the document ────────────────────────────────────────────────────────── */

const unescapeAttr = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const escapeAttr = (s: string, quote: string) =>
  quote === '"' ? s.replace(/"/g, '&quot;') : s.replace(/'/g, '&#39;');

/** A dark SVG stroke is ink on the page; fills are left as the drawing made them. */
function transformSvgTag(tag: string): string {
  return tag.replace(/(\sstroke=)(["'])([^"']+)\2/i, (m, head: string, q: string, val: string) => {
    const rgba = parseColor(val);
    const dark = rgba && lightText(rgba);
    if (!dark) return m;
    // Presentation attributes cannot hold light-dark(); a style declaration can.
    const css = `stroke:${dark};stroke:${pair(val, dark)}`;
    const existing = /\sstyle=(["'])([\s\S]*?)\1/i.exec(tag);
    return existing ? m : `${head}${q}${val}${q} style=${q}${css}${q}`;
  });
}

export interface AdaptOptions {
  /**
   * Re-light the page's colours for the dark theme. When false, no colour is
   * changed at all: blocks only declare which scheme they sit on, so that text
   * they inherit from the site around them is resolved for their background.
   */
  remap?: boolean;
}

/**
 * Adapt one page's rendered HTML.
 *
 * `html` is the content exactly as Astro rendered it. Only <style> contents,
 * `style` attributes and SVG strokes are rewritten; text, structure and
 * scripts pass through byte for byte.
 */
export function adaptLegacyHtml(html: string, { remap = true }: AdaptOptions = {}): string {
  if (!/<style|style=|<svg/i.test(html)) return html;

  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]!);
  const vars = collectVars(styles);
  vars.remap = remap;
  if (!remap) vars.role.clear();

  let inSvg = 0;
  // One pass over the things that must be told apart: comments, scripts,
  // stylesheets, and tags.
  return html.replace(
    /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b([^>]*)>([\s\S]*?)<\/style\s*>|<\/?[a-zA-Z][^<>]*>/g,
    (m, styleAttrs: string | undefined, css: string | undefined) => {
      if (m.startsWith('<!--') || /^<script\b/i.test(m)) return m;
      if (css !== undefined) {
        return `<style${styleAttrs ?? ''}>${transformStylesheet(transformVarDefinitions(css, vars), vars)}</style>`;
      }

      if (/^<svg\b/i.test(m)) inSvg++;
      else if (/^<\/svg/i.test(m)) inSvg = Math.max(0, inSvg - 1);
      if (m.startsWith('</')) return m;

      let tag = m;
      if (/\sstyle=/i.test(tag)) {
        const classes = /\sclass=(["'])([\s\S]*?)\1/i.exec(tag)?.[2] ?? '';
        tag = tag.replace(/(\sstyle=)(["'])([\s\S]*?)\2/i, (attr, head: string, q: string, val: string) => {
          const result = transformBlock(unescapeAttr(val), vars, classes);
          return result.changed ? `${head}${q}${escapeAttr(result.css, q)}${q}` : attr;
        });
      }
      if (remap && inSvg > 0 && /\sstroke=/i.test(tag)) tag = transformSvgTag(tag);
      return tag;
    },
  );
}
