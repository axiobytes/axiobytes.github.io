/**
 * The AxioByte experiences manifest — what /axiobyte/ and its domain pages list.
 *
 * It arrives with the pinned release (scripts/fetch-axiobyte.mjs mounts it at
 * public/axiobyte/manifest.json before the build), so the hub always lists
 * exactly the interactive pages that are actually being served.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Experience {
  /** Relative to /axiobyte/, e.g. `networking/nic/`. */
  path: string;
  domain: string;
  concept: string;
  title: string;
  summary: string;
  tags?: string[];
  /** The Studio episode this is the interactive side of. */
  episode?: string;
  /** Where the video lives, once published. */
  video?: string;
  /** A /learning/ page that explains the concept in prose. */
  docs?: string;
}

export interface Domain {
  id: string;
  title: string;
  summary: string;
  experiences: Experience[];
}

export interface Manifest {
  version: string;
  domains: Domain[];
}

export function axiobyteManifest(): Manifest {
  const file = join(process.cwd(), 'public', 'axiobyte', 'manifest.json');
  if (!existsSync(file)) {
    throw new Error(
      'public/axiobyte/manifest.json is missing. Run `npm run axiobyte` first ' +
        '(or AXIOBYTE_LOCAL=<experiences dist> npm run axiobyte for a local build).',
    );
  }
  return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
}

export const experienceUrl = (e: Experience) => `/axiobyte/${e.path}`;

/**
 * The poster image for an experience, if one has been captured.
 *
 * Posters are made by scripts/capture-axiobyte-posters.mjs and committed under
 * public/assets/images/axiobyte/. An experience added by a newer pin has none
 * until that script is run again, so this returns null rather than a path that
 * might 404 — the cards draw a placeholder instead.
 */
export function posterFor(e: Experience): string | null {
  const name = e.path.replace(/\/$/, '').replace(/\//g, '-');
  const rel = `assets/images/axiobyte/${name}.webp`;
  return existsSync(join(process.cwd(), 'public', rel)) ? `/${rel}` : null;
}

/** Every experience, flat, each carrying the title of the domain it sits in. */
export function allExperiences(manifest: Manifest = axiobyteManifest()) {
  return manifest.domains.flatMap((d) => d.experiences.map((e) => ({ ...e, domainTitle: d.title })));
}
