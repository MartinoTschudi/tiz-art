/**
 * Artworks: queries (what is shown, in which order) and text formatting shared by all pages.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { SITE } from './site';
import { heroSlots, paintName, paintVar, type PaintName } from './composition';
import { neighbourIndexes } from './opera';
import { artworkAlt, operaByLine } from './home';
import type { Collezione } from './collezioni';

export type Opera = CollectionEntry<'opere'>;
export type Profilo = CollectionEntry<'profilo'>;
/** An entry of collezioni.json; how the pages group and show the series: lib/collezioni.ts. */
export type { Collezione };

/** `ordine` ascending; ties: newest `creataIl` first (CONTRACTS 4.1). */
function byOrder(a: Opera, b: Opera): number {
  return a.data.ordine - b.data.ordine || b.data.creataIl.localeCompare(a.data.creataIl);
}

/** Every work, drafts included (only for the admin thumbnail index). */
export async function getAllOpere(): Promise<Opera[]> {
  return (await getCollection('opere')).sort(byOrder);
}

/** The works visible on the public site, in display order. */
export async function getPublishedOpere(): Promise<Opera[]> {
  return (await getCollection('opere', ({ data }) => data.pubblicata)).sort(byOrder);
}

/**
 * The first work of the home hero (heroSlots: the first one «in evidenza», else the first published
 * work), or undefined when nothing is published. BaseLayout shares its cover when a page has no image
 * of its own; Chi sono shows it when there is no portrait. `published` = getPublishedOpere().
 */
export function firstHeroWork(published: readonly Opera[]): Opera | undefined {
  return heroSlots(composable(published)).picked[0]?.opera;
}

export async function getProfilo(): Promise<Profilo['data']> {
  const entry = await getEntry('profilo', 'profilo');
  if (!entry) throw new Error('src/content/profilo/profilo.json is missing.');
  return entry.data;
}

/**
 * The collections of src/content/collezioni/collezioni.json in their display order; [] when the file
 * is missing (CONTRACTS 4.4: it is optional). Group the works with lib/collezioni.ts → groupBySerie:
 *
 *   const { serie, altre } = groupBySerie(await getPublishedOpere(), await getCollezioni());
 */
export async function getCollezioni(): Promise<Collezione[]> {
  const entry = await getEntry('collezioni', 'collezioni');
  return entry ? entry.data.collezioni : [];
}

/** Previous / next published work for the artwork page (wraps around; lib/opera.ts → neighbourIndexes). */
export function neighbours(opere: Opera[], slug: string): { prev?: Opera; next?: Opera } {
  const { prev, next } = neighbourIndexes(opere.length, opere.findIndex((opera) => opera.id === slug));
  return { prev: prev === undefined ? undefined : opere[prev], next: next === undefined ? undefined : opere[next] };
}

// Italian decimal comma ("100,5"), exactly as the admin shows sizes and asks her to type them.
// ('it-CH' would print "100.5"; sizes are ≤ 1000, so no thousands separator is ever needed.)
const numberFormat = new Intl.NumberFormat('it', { maximumFractionDigits: 1, useGrouping: false });

/**
 * "100 × 140 cm" (width × height), or null unless both are set. The spaces are no-break spaces
 * (U+00A0): a size never wraps inside itself (no "cm" alone on a line).
 */
export function formatDimensions({ larghezza, altezza }: Opera['data']): string | null {
  if (larghezza == null || altezza == null) return null;
  return `${numberFormat.format(larghezza)}\u00a0×\u00a0${numberFormat.format(altezza)}\u00a0cm`;
}

/**
 * «Titolo», acrilico su tela, Tiziana Tschudi Belloli, 2023 (the technique only when set; + ", dettaglio
 * N" for the extra photos). The rule itself: lib/home.ts → artworkAlt.
 */
export function altText(data: Opera['data'], imageIndex = 0): string {
  return artworkAlt(data, SITE.nome, imageIndex);
}

/**
 * Plain text (CONTRACTS 4.1) → paragraphs → lines.
 * A blank line separates paragraphs, a single newline is a line break. Never interpreted as HTML.
 */
export function paragraphs(text: string): string[][] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.split('\n').map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0);
}

/** One line of at most `max` characters, cut at a word boundary (meta descriptions). */
export function excerpt(text: string, max = 155): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const atWord = cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2));
  return `${atWord.replace(/[\s,;:.–—-]+$/, '')}…`;
}

/**
 * Meta description of an artwork: its text, or, when the text is empty, a factual sentence that names
 * her as a painter: «Mucca», 2026. Un’opera della pittrice Tiziana Tschudi Belloli, Lostallo.
 */
export function operaDescription(data: Opera['data']): string {
  if (data.testo.trim()) return excerpt(data.testo);
  const facts = [data.anno, data.tecnica.trim().toLowerCase(), formatDimensions(data)].filter(Boolean).join(', ');
  return excerpt(`«${data.titolo}»${facts ? `, ${facts}` : ''}. ${operaByLine(SITE.nome)}`);
}

/**
 * Colour of the work's brushstroke: its `colore`, or the automatic one from its position in the
 * published list (lib/composition.ts → paintName), so it is the same on every page. `published` =
 * getPublishedOpere(). (A file of an older admin without the key reads as null: the schema defaults it.)
 */
export function operaPaint(opera: Opera, published: readonly Opera[]): PaintName {
  return paintName(opera.data.colore, published.findIndex(({ id }) => id === opera.id));
}

/** The paint as a CSS value for Stroke: "var(--tiz-ottanio)". */
export function operaPaintVar(opera: Opera, published: readonly Opera[]): string {
  return paintVar(operaPaint(opera, published));
}

/** A work in the plain shape the composition rules take (heroSlots, pickQuote, homeSections). */
export interface ComposableOpera {
  id: string;
  w: number | null;
  h: number | null;
  /** width / height from the centimetres, else from the cover photo. */
  ratio: number;
  featured: boolean;
  testo: string;
  opera: Opera;
}

/**
 *   const works = composable(await getPublishedOpere());
 *   const hero = heroSlots(works);                          // hero.large?.opera …
 *   const quote = pickQuote(works, hero.picked.map((w) => w.id));
 */
export function composable(opere: readonly Opera[]): ComposableOpera[] {
  return opere.map((opera) => {
    const { larghezza: w, altezza: h, immagini, inEvidenza, testo } = opera.data;
    const ratio = w && h ? w / h : immagini[0].width / immagini[0].height;
    return { id: opera.id, w, h, ratio, featured: inEvidenza, testo, opera };
  });
}
