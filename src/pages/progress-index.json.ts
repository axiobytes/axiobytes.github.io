import type { APIRoute } from 'astro';
import { getConcepts, getTracks, getTrackOutline, conceptUrl } from '../lib/content';

/**
 * What a reader's saved progress refers to.
 *
 * Progress is stored in the browser as a set of concept ids. To say anything
 * useful about it — "you were on X, Y is next" — a page needs titles and URLs
 * for those ids, and that is every concept on the site. It is far too much to
 * inline into the home page for the benefit of the few visitors who have
 * progress at all, so it is a static file that is fetched only once a reader
 * is known to have some.
 *
 *   { concepts: { <id>: [title, url, trackId | '', nextId | ''] }, tracks: { <id>: title } }
 */
export const GET: APIRoute = async () => {
  const [concepts, tracks] = await Promise.all([getConcepts(), getTracks()]);

  const next = new Map<string, string>();
  for (const t of tracks) {
    const { pages: ordered } = await getTrackOutline(t.id);
    ordered.forEach((c, i) => {
      const n = ordered[i + 1];
      if (n) next.set(c.id, n.id);
    });
  }

  const index = {
    concepts: Object.fromEntries(
      concepts.map((c) => [c.id, [c.data.title, conceptUrl(c), c.data.track ?? '', next.get(c.id) ?? '']]),
    ),
    tracks: Object.fromEntries(tracks.map((t) => [t.id, t.data.title])),
  };

  return new Response(JSON.stringify(index), {
    headers: { 'Content-Type': 'application/json' },
  });
};
