/**
 * Browser side of the reader's progress: what the saved ids refer to.
 *
 * The store (components/learning/ProgressStore.astro) only knows ids. Titles,
 * URLs and the order of a track live in /progress-index.json, which is fetched
 * at most once per page however many components ask for it — and only by the
 * components that have found some progress to describe.
 */

/** `[title, url, trackId | '', nextId | '']` per concept id. */
export type ConceptEntry = [title: string, url: string, track: string, next: string];

export interface ProgressIndex {
  concepts: Record<string, ConceptEntry>;
  tracks: Record<string, string>;
}

export interface ProgressState {
  [id: string]: { done?: boolean; at?: number } | undefined;
}

declare global {
  interface Window {
    ajProgress?: {
      all(): ProgressState;
      isDone(id: string): boolean;
      lastTouched(): { id: string; at: number } | null;
    };
  }
}

let pending: Promise<ProgressIndex | null> | undefined;

/** The index, or null when it cannot be had — offline, say. Never throws. */
export function loadProgressIndex(): Promise<ProgressIndex | null> {
  return (pending ??= fetch('/progress-index.json')
    .then((r) => (r.ok ? (r.json() as Promise<ProgressIndex>) : null))
    .catch(() => null));
}

/** The reader's saved progress, or null when there is none worth a request. */
export function savedProgress(): ProgressState | null {
  const state = window.ajProgress?.all();
  return state && Object.values(state).some((v) => v?.done) ? state : null;
}

/**
 * Where to send a returning reader: the page after the one they finished last,
 * or that page itself when nothing follows it. Ids the site no longer has are
 * skipped, so a page that was since removed cannot strand the reader.
 */
export function resumePoint(index: ProgressIndex, state: ProgressState) {
  const finished = Object.entries(state)
    .filter(([id, v]) => v?.done && index.concepts[id])
    .sort((a, b) => (b[1]?.at ?? 0) - (a[1]?.at ?? 0));
  const last = finished[0];
  if (!last) return null;

  const entry = index.concepts[last[0]]!;
  const [, , track, nextId] = entry;
  const next = nextId && !state[nextId]?.done ? index.concepts[nextId] : undefined;
  const target = next ?? entry;
  return {
    title: target[0],
    url: target[1],
    /** True when `url` is a page still to read, false when it is the last one read. */
    upNext: next !== undefined,
    trackTitle: track ? index.tracks[track] : undefined,
  };
}
