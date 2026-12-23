import { getCollection, type CollectionEntry } from 'astro:content';

/**
 * Build-time queries. Everything here runs during the build; nothing ships.
 *
 * The one thing deliberately NOT here is visitor completion state — that is
 * per-browser, lives in localStorage, and is applied on the client. Keeping
 * the two apart is what lets pages be fully static and still show progress.
 */

export type Concept = CollectionEntry<'concepts'>;
export type Track = CollectionEntry<'tracks'>;
export type Module = CollectionEntry<'modules'>;

/** Drafts and review-gated pages never reach a production build. */
export const isPublished = (e: { data: { draft?: boolean; visibility?: string } }) =>
  !e.data.draft && e.data.visibility !== 'review';

/** A concept's URL: the carried one, else derived from domain and slug. */
/**
 * Every page is served with a trailing slash. A `url:` written without one
 * still builds, but each link to it then costs the reader a redirect and the
 * page never matches itself as "current".
 */
const withSlash = (url: string) => (url.endsWith('/') || /\.[a-z0-9]+$/i.test(url) ? url : `${url}/`);

export function conceptUrl(c: Concept): string {
  if (c.data.url) return withSlash(c.data.url);
  const slug = c.id.split('/').pop();
  return `/learning/${c.data.domain}/${slug}/`;
}

export function trackUrl(t: Track): string {
  return t.data.url ? withSlash(t.data.url) : `/learning/${t.id}/`;
}

export async function getConcepts(filter?: { domain?: string; track?: string }) {
  const all = await getCollection('concepts', isPublished);
  return all
    .filter((c) => !filter?.domain || c.data.domain === filter.domain)
    .filter((c) => !filter?.track || c.data.track === filter.track)
    .sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export async function getTracks(domain?: string) {
  const all = await getCollection('tracks', isPublished);
  return all
    .filter((t) => !domain || t.data.domain === domain)
    .sort((a, b) => a.data.order - b.data.order);
}

/* ── a track, in reading order ───────────────────────────────────────────── */

export interface TrackOutline {
  /** Every page of the track, first to last. */
  pages: Concept[];
  /**
   * The same pages, module by module. Modules with no pages are left out, and
   * pages that belong to no module form one last group without a `module`.
   */
  groups: { module?: Module; pages: Concept[] }[];
}

/**
 * The order a track is read in: module by module, then by each page's `order`.
 *
 * `order` alone is not enough. It defaults to 99, so a page that never set it
 * — a capstone, say — sorted ahead of a first module numbered 101 and became
 * the track's opening page. Its module knows where it belongs.
 */
export async function getTrackOutline(trackId: string): Promise<TrackOutline> {
  const [concepts, allModules] = await Promise.all([getConcepts({ track: trackId }), getCollection('modules')]);
  const modules = allModules.filter((m) => m.data.track === trackId).sort((a, b) => a.data.order - b.data.order);
  const known = new Set(modules.map((m) => m.data.slug));

  const groups: TrackOutline['groups'] = modules
    .map((module) => ({ module, pages: concepts.filter((c) => c.data.module === module.data.slug) }))
    .filter((g) => g.pages.length > 0);
  const loose = concepts.filter((c) => !c.data.module || !known.has(c.data.module));
  if (loose.length > 0) groups.push({ pages: loose });

  return { pages: groups.flatMap((g) => g.pages), groups };
}

/* ── the knowledge graph (brief §11) ─────────────────────────────────────── */

export interface Neighbourhood {
  prerequisites: Concept[];
  related: Concept[];
  /** Concepts that name THIS one — derived, never authored twice. */
  backlinks: Concept[];
}

/**
 * Resolves a concept's relationships in both directions.
 *
 * Backlinks are derived: a relationship is declared once, on one side, and
 * shows up on both. Unresolvable ids cannot reach here — validate-content.mjs
 * fails the build on them — so the lookups below are total.
 */
export async function getNeighbourhood(concept: Concept): Promise<Neighbourhood> {
  const all = await getConcepts();
  const byId = new Map(all.map((c) => [c.id, c]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((c): c is Concept => !!c);

  const named = new Set([...concept.data.prerequisites, ...concept.data.related]);
  const backlinks = all.filter(
    (c) =>
      c.id !== concept.id &&
      !named.has(c.id) &&
      [...c.data.prerequisites, ...c.data.related].includes(concept.id),
  );

  return {
    prerequisites: pick(concept.data.prerequisites),
    related: pick(concept.data.related),
    backlinks,
  };
}

/**
 * Previous/next across a whole track, crossing module boundaries — the reader
 * experiences one continuous sequence, not disconnected units.
 */
export async function getNeighbours(concept: Concept) {
  if (!concept.data.track) return { previous: null, next: null };
  const { pages: ordered } = await getTrackOutline(concept.data.track);
  const i = ordered.findIndex((c) => c.id === concept.id);
  return {
    previous: i > 0 ? ordered[i - 1]! : null,
    next: i >= 0 && i < ordered.length - 1 ? ordered[i + 1]! : null,
  };
}

export function formatDuration(minutes?: number): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
