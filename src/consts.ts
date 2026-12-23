/**
 * Single source of truth for identity, navigation and taxonomy.
 *
 * Every component reads from here, so there is exactly one place to edit when
 * something changes. In particular: adding a knowledge domain is one entry in
 * DOMAINS below, and nothing else — the schemas validate against it, the
 * indexes group by it, and search filters by it.
 */

export const SITE = {
  url: 'https://axiobytes.github.io',
  /**
   * Where the site was served until December 2026. That address now only
   * redirects here; src/pages/moved.astro explains what still refers to it.
   */
  previousUrl: 'https://ajay3007.github.io',
  /** This site's source. Not derived from PROFILE: the repository belongs to the organization. */
  repo: 'https://github.com/axiobytes/axiobytes.github.io',
  title: 'ajdevhub',
  tagline: 'Notes, projects and roadmaps from five years in the data plane.',
  description:
    'Engineering knowledge platform of Ajay Kumar Gupt — data plane, networking, systems, ' +
    'compilers and AI. Learning notes, DSA problems, project write-ups and roadmaps.',
  author: 'Ajay Kumar Gupt',
  locale: 'en_IN',
  lang: 'en',
  ogImage: '/assets/images/og-default.png',
} as const;

export const PROFILE = {
  name: 'Ajay Kumar Gupt',
  role: 'Software Engineer',
  company: 'Jio Platforms',
  location: 'Navi Mumbai',
  github: 'Ajay3007',
  linkedin: 'ajay-gupt',
  /** The line above the hero headline. */
  eyebrow: 'Engineer · Data Plane · Navi Mumbai',
  /** The hero headline, and the one word in it that takes the accent colour. */
  headline: 'I make packets move fast, and write about why.',
  headlineAccent: 'fast',
  /** One paragraph under the headline — who this is and what the site is. */
  lede:
    'Ajay Kumar Gupt — Software Engineer at Jio Platforms. Five years on DPDK, VPP and ' +
    'Hyperscan, building deep packet inspection for SASE. This site is my notebook in public.',
  /** Rolling "what I'm on right now" line, surfaced on the home page. */
  currentFocus:
    'Working through transformers and graph compilers — computational graphs, IR, ' +
    'graph optimisation and how any of it reaches hardware.',
  /** The same focus as a path, left to right, for the home page stepper. */
  focusPath: ['Transformers', 'Computational graphs', 'IR', 'Graph optimisation', 'Hardware'],
} as const;

export const SOCIALS = [
  { label: 'GitHub', href: `https://github.com/${PROFILE.github}`, icon: 'github' },
  { label: 'LinkedIn', href: `https://linkedin.com/in/${PROFILE.linkedin}`, icon: 'linkedin' },
] as const;

/**
 * Knowledge domains — the top level of Domain → Track → Module → Concept.
 *
 * `domain` is metadata, never a URL segment: URLs are carried explicitly on
 * each concept so the 401 existing URLs survive regrouping untouched. That
 * means this list can be reorganised later without breaking a single link.
 */
/**
 * `icon` names a glyph in components/ui/Icon.astro and `hue` a `--hue-*` token
 * in global.css. Both are presentation, but they are stated here once so every
 * place a domain appears — home, hub, sidebar, cards — agrees on them.
 */
export const DOMAINS = [
  { slug: 'data-plane', label: 'Data Plane', group: 'Systems', icon: 'lanes', hue: 'cyan', blurb: 'DPDK, VPP, line-rate packet processing' },
  { slug: 'networking', label: 'Networking', group: 'Systems', icon: 'network', hue: 'blue', blurb: 'TCP/IP, routing, TLS, 4G/5G, NGFW' },
  { slug: 'systems', label: 'Systems & OS', group: 'Systems', icon: 'cpu', hue: 'violet', blurb: 'Memory, scheduling, processes, IPC' },
  { slug: 'distributed', label: 'Distributed Systems', group: 'Systems', icon: 'cluster', hue: 'pink', blurb: 'Consensus, replication, partitioning' },

  { slug: 'dsa', label: 'DSA & Algorithms', group: 'Foundations', icon: 'tree', hue: 'green', blurb: 'Patterns, structures, complexity' },
  { slug: 'system-design', label: 'System Design', group: 'Foundations', icon: 'layers', hue: 'amber', blurb: 'HLD, LLD, scale and trade-offs' },
  { slug: 'languages', label: 'Programming Languages', group: 'Foundations', icon: 'code', hue: 'orange', blurb: 'C, C++, Java, Python, OOP and design patterns' },

  { slug: 'ai-ml', label: 'AI / ML', group: 'Applied', icon: 'spark', hue: 'purple', blurb: 'Foundations, neural networks, transformers, LLMs' },
  { slug: 'compilers', label: 'Compilers & Graph Compilers', group: 'Applied', icon: 'graph', hue: 'red', blurb: 'Computational graphs, IR, optimisation, codegen' },
  { slug: 'engineering', label: 'Engineering Practice', group: 'Applied', icon: 'wrench', hue: 'teal', blurb: 'Backend, tooling, workflow, competitive programming' },
  { slug: 'finance', label: 'Finance', group: 'Applied', icon: 'chart', hue: 'lime', blurb: 'Markets, taxation, personal finance engineering' },
] as const;

/**
 * Sidebar grouping, derived from DOMAINS rather than listed separately —
 * Jekyll kept the same three groups in _data/nav.yml as a second copy that had
 * to be edited alongside the folder tree. Order follows DOMAINS.
 */
export const DOMAIN_GROUPS = [...new Set(DOMAINS.map((d) => d.group))].map((group) => ({
  group,
  domains: DOMAINS.filter((d) => d.group === group),
}));

export type DomainSlug = (typeof DOMAINS)[number]['slug'];

export const DOMAIN_LABELS: Record<string, string> = Object.fromEntries(
  DOMAINS.map((d) => [d.slug, d.label]),
);

/** Lookup by slug, for the places that need a domain's icon and hue. */
export const DOMAIN_BY_SLUG: Record<string, (typeof DOMAINS)[number]> = Object.fromEntries(
  DOMAINS.map((d) => [d.slug, d]),
);

/**
 * The data-plane pipeline drawn in the home hero.
 *
 * Each stage names what it does in one line and links to the notebook page
 * that covers it, so the animation is a way into the content rather than a
 * decoration. The descriptions are the generic, textbook shape of a packet
 * pipeline — nothing here describes a particular product.
 */
export const PIPELINE_STAGES = [
  {
    id: 'rx',
    label: 'RX',
    title: 'Receive',
    text: 'A poll-mode driver pulls packets off the NIC ring in bursts — no interrupts, no copies.',
    href: '/learning/data-plane/dpdk/module-p2-pmd/',
    linkLabel: 'Poll-mode drivers',
  },
  {
    id: 'parse',
    label: 'PARSE',
    title: 'Parse',
    text: 'Headers are decoded in place — Ethernet, IP, TCP or UDP — and the flow key is built.',
    href: '/learning/data-plane/projects/module-05-packet-structs/',
    linkLabel: 'Packet header structs',
  },
  {
    id: 'fib',
    label: 'FIB',
    title: 'Forwarding lookup',
    text: 'A longest-prefix match on the destination picks the next hop and the way out.',
    href: '/learning/data-plane/vpp/module-p2-vnet/',
    linkLabel: 'VPP networking layer',
  },
  {
    id: 'dpi',
    label: 'DPI',
    title: 'Deep packet inspection',
    text: 'Payloads are scanned against compiled patterns. This is where a threat is dropped.',
    href: '/learning/data-plane/projects/module-16-hyperscan-scan/',
    linkLabel: 'Hyperscan scanning',
  },
  {
    id: 'tx',
    label: 'TX',
    title: 'Transmit',
    text: 'Whatever survives is batched onto a TX ring and leaves on the wire.',
    href: '/learning/data-plane/projects/module-11-pipeline/',
    linkLabel: 'Multi-core RX/TX pipeline',
  },
] as const;

/**
 * Authored learning status — the author's own claim about a concept, honest
 * rather than aspirational. Optional on every page: absent means "no claim",
 * which is different from "not started".
 */
export const STATUSES = [
  { slug: 'not-started', label: 'Not started', glyph: '○' },
  { slug: 'learning', label: 'Learning', glyph: '◐' },
  { slug: 'understood', label: 'Understood', glyph: '◕' },
  { slug: 'solid', label: 'Solid', glyph: '●' },
] as const;

export type StatusSlug = (typeof STATUSES)[number]['slug'];

export const STATUS_LABELS: Record<string, string> = Object.fromEntries(
  STATUSES.map((s) => [s.slug, s.label]),
);

/**
 * Top navigation. Kept short deliberately — the header must never wrap.
 *
 * `match` lists the URL prefixes that light an entry up, for the sections whose
 * pages do not all live under the entry's own href: a post is at /blog/…
 * while the archive it belongs to is /blogs/.
 */
export const NAV = [
  { label: 'Learning', href: '/learning/', icon: 'book', match: ['/learning/'] },
  { label: 'Problems', href: '/problems/', icon: 'target', match: ['/problems/', '/editorials/'] },
  { label: 'Roadmaps', href: '/roadmap/', icon: 'route', match: ['/roadmap/'] },
  { label: 'AxioByte', href: '/axiobyte/', icon: 'cube', match: ['/axiobyte/'] },
  { label: 'Projects', href: '/projects/', icon: 'folder', match: ['/projects/'] },
  { label: 'Blog', href: '/blogs/', icon: 'pen', match: ['/blogs/', '/blog/', '/tags/'] },
  { label: 'About', href: '/about/', icon: 'user', match: ['/about/'] },
] as const;

/** Flat list for the command palette and the footer sitemap. */
export const ALL_PAGES = [
  { label: 'Home', href: '/', section: 'Pages' },
  { label: 'Learning', href: '/learning/', section: 'Pages' },
  { label: 'Problems Hub', href: '/problems/', section: 'Pages' },
  { label: 'Roadmaps', href: '/roadmap/', section: 'Pages' },
  { label: 'AxioByte', href: '/axiobyte/', section: 'Pages' },
  { label: 'Projects', href: '/projects/', section: 'Pages' },
  { label: 'Blog archive', href: '/blogs/', section: 'Pages' },
  { label: 'About', href: '/about/', section: 'Pages' },
] as const;
