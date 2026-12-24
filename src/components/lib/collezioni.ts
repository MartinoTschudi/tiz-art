/**
 * Collections («serie», CONTRACTS §4.4) on the public site: which series exist, in which order, with
 * which works, and how they are named and linked.
 *
 * - The defined collections come from src/content/collezioni/collezioni.json (lib/opere.ts →
 *   getCollezioni, [] when the file is missing), in the file's order.
 * - A work belongs to a series when its `collezione` has the slug of the series' `nome` (slugify:
 *   capitals, accents, punctuation and spaces do not count, so «Noi, donna» is «noi, DONNA.»), the
 *   same rule as the admin and the content check. A non-empty name whose slug matches no entry is an
 *   *implicit* series (nome only, inHome false): one per slug, named with the first spelling met,
 *   placed after the defined ones in the order of its first work.
 * - Only series with at least one published work are shown; works keep their display order.
 *
 * Pure functions on plain data: no `astro:*` imports and only erasable TypeScript, so
 * `scripts/test/collezioni.test.mjs` imports this file directly through Node's type stripping.
 */
import { slugify } from './slug.ts';

/** An entry of collezioni.json (CONTRACTS §4.4). */
export interface Collezione {
  nome: string;
  /** Free text («2023», «2022–2024»); "" = the years of its works. */
  periodo: string;
  testo: string;
  inHome: boolean;
}

/** What a work needs here: an `opere` entry has it (`data.collezione`, `data.anno`). */
export interface SerieWork {
  data: { collezione: string; anno: number | null };
}

/** A series as the pages show it. */
export interface Serie<T extends SerieWork> {
  nome: string;
  slug: string;
  /** Id of its section on /opere/: "serie-<slug>" (unique: one series per slug). */
  anchor: string;
  /** For display: its own `periodo`, else the years of its works (seriePeriodo), else "". */
  periodo: string;
  testo: string;
  inHome: boolean;
  /** Not in collezioni.json: a name only works carry. */
  implicit: boolean;
  /** Its published works, in display order (≥ 1). */
  opere: T[];
}

export interface Raggruppate<T extends SerieWork> {
  /** The defined series in file order, then the implicit ones. */
  serie: Serie<T>[];
  /** The works without a series, in display order. */
  altre: T[];
}

/** "noi, DONNA." → "serie-noi-donna": the anchor of a series on /opere/ (same slug rule as the admin). */
export function serieAnchor(nome: string): string {
  return `serie-${slugify(nome.trim())}`;
}

/**
 * Id of the heading of a group on /opere/ (`id` = its section's: a series anchor or "altre-opere"):
 * "titolo-<id>". It starts with "titolo-", so it never equals a section id, which all start with
 * "serie-" or are "altre-opere" (`${id}-titolo` could: «Senza» → "serie-senza-titolo" is the section
 * of «Senza titolo»).
 */
export function groupHeadingId(id: string): string {
  return `titolo-${id}`;
}

/** The slug of a work's `collezione`, "" when it has none: the key that ties works and series. */
function serieKey(collezione: string): string {
  const name = collezione.trim();
  return name ? slugify(name) : '';
}

/**
 * The works' years as a period: «2023», «2022–2024» (en dash) when they differ, "" when no work has
 * a year.
 */
export function seriePeriodo(anni: Iterable<number | null | undefined>): string {
  const years = [...anni].filter((anno): anno is number => typeof anno === 'number');
  if (years.length === 0) return '';
  const first = Math.min(...years);
  const last = Math.max(...years);
  return first === last ? String(first) : `${first}–${last}`;
}

/**
 * Groups the published works (display order) by series, by slug (see the top of this file).
 * `collezioni` = the entries of collezioni.json in order; their slugs are unique (the schema refuses
 * duplicates), and an implicit series never shares its slug with another, so every anchor
 * "serie-<slug>" is unique on the page. A defined series without a published work is left out.
 */
export function groupBySerie<T extends SerieWork>(published: readonly T[], collezioni: readonly Collezione[]): Raggruppate<T> {
  // slug → its works, and the first spelling met (the name of an implicit series)
  const bySlug = new Map<string, { nome: string; opere: T[] }>();
  const altre: T[] = [];
  for (const work of published) {
    const slug = serieKey(work.data.collezione);
    if (!slug) {
      altre.push(work);
      continue;
    }
    const group = bySlug.get(slug);
    if (group) group.opere.push(work);
    else bySlug.set(slug, { nome: work.data.collezione.trim(), opere: [work] });
  }

  const defined = new Set(collezioni.map(({ nome }) => slugify(nome)));
  // Map keeps insertion order = the order of each slug's first work.
  const implicit = [...bySlug.entries()].filter(([slug]) => !defined.has(slug));
  const entries: Array<Collezione & { implicit: boolean }> = [
    ...collezioni.map((entry) => ({ ...entry, implicit: false })),
    ...implicit.map(([, { nome }]) => ({ nome, periodo: '', testo: '', inHome: false, implicit: true })),
  ];

  const serie: Serie<T>[] = [];
  for (const entry of entries) {
    const slug = slugify(entry.nome);
    const opere = bySlug.get(slug)?.opere ?? [];
    if (opere.length === 0) continue;
    const anchor = `serie-${slug}`;
    serie.push({
      nome: entry.nome,
      slug,
      anchor,
      periodo: entry.periodo.trim() || seriePeriodo(opere.map((work) => work.data.anno)),
      testo: entry.testo,
      inHome: entry.inHome,
      implicit: entry.implicit,
      opere,
    });
  }
  return { serie, altre };
}

/**
 * Every published work once, in the order of the Opere page: series after series, then the works
 * without one. The artwork pages count and link previous / next in this order, so the first painting
 * on Opere is «01 / n» and "Successiva" is the painting hanging next to it.
 */
export function pageOrder<T extends SerieWork>({ serie, altre }: Raggruppate<T>): T[] {
  return [...serie.flatMap(({ opere }) => opere), ...altre];
}

/** The series a work belongs to (by its id), or undefined. */
export function serieOf<T extends SerieWork & { id: string }>(serie: readonly Serie<T>[], id: string): Serie<T> | undefined {
  return serie.find(({ opere }) => opere.some((work) => work.id === id));
}

/** Longest home note (characters) before it is cut at a word with «…». */
export const NOTE_MAX = 200;

/**
 * The line under a series title on the home page: the FIRST paragraph of its text only (the whole
 * text is on /opere/), whitespace collapsed; over 200 characters it is cut at a word with «…». ""
 * when the text is empty.
 */
export function serieNote(testo: string, max = NOTE_MAX): string {
  const first = (testo ?? '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/)[0] ?? '';
  const flat = first.replace(/\s+/g, ' ').trim();
  if ([...flat].length <= max) return flat;
  const cut = [...flat].slice(0, max - 1).join('');
  const atWord = cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2));
  return `${atWord.replace(/[\s,;:.–—-]+$/, '')}…`;
}
