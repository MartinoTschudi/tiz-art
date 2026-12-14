/**
 * Copy and small text rules of the Home page (frames 1b / 1c) and the Opere list (1d / 1e / 1l), and
 * the search-engine copy every page shares (CONTRACTS 5.2 / 5.3): the titles and descriptions that say
 * who she is (a painter) and where she paints, and the alt text of a painting.
 *
 * Pure functions on plain data: no `astro:*` imports and only erasable TypeScript, so
 * `scripts/test/home.test.mjs` imports this file directly through Node's type stripping.
 */

/** The hero paragraph under the motto (site copy of the design, not admin data). */
export const HOME_INTRO = 'Volti e corpi di donna, in acrilico e olio, a strati spessi. Quadri che nascono di getto — dal cuore, poi dalla testa.';

/**
 * `sizes` of the hero paintings. ≥ 1024 the works hang on a "wall" of min(622px, 52.53%) of the
 * content box (1184 px wide at 1280, the reference frame), so up to 1280 they shrink with the
 * viewport: content = 100vw − 2 × 48 px. Below 1024 only the large one shows (flow layout).
 */
export const HERO_SIZES = {
  // 400 px at 1280 (= 64.31% of the wall); phone: 290 px, or the column minus its 40 px inset.
  large: '(min-width: 1280px) 400px, (min-width: 1024px) calc(33.78vw - 32px), (min-width: 640px) 400px, (min-width: 370px) 290px, calc(100vw - 80px)',
  // 150 px at 1280 (24.12% of the wall); hidden below 1024 (lazy, so never fetched there).
  narrow: '(min-width: 1280px) 150px, (min-width: 1024px) calc(12.67vw - 12px), 150px',
  // 230 px at 1280 (36.98% of the wall); hidden below 1024.
  small: '(min-width: 1280px) 230px, (min-width: 1024px) calc(19.43vw - 19px), 230px',
} as const;

/** `sizes` of the quote painting: 340 px ≥ 1024, 85% of the 240 px column at 640–1023, hidden below. */
export const QUOTE_SIZES = '(min-width: 1024px) 340px, (min-width: 640px) 204px, 340px';

/** The handwritten note under the large hero work: "Guardami!, 2023" (no year → the title alone). */
export function heroNote(titolo: string, anno: number | null | undefined): string {
  return anno ? `${titolo}, ${anno}` : titolo;
}

/**
 * Longest motto line in characters (at least 8), for the font-size rule that keeps the longest
 * line inside its column (TIZ Mano is ≈ 0.31 em per character).
 */
export function longestLine(lines: readonly string[]): number {
  return Math.max(8, ...lines.map((line) => [...line].length));
}

/**
 * Above this many characters on its longest line the motto no longer gets the three lines of the
 * design (they would shrink it towards body size, 34 px at 320 px for 26 characters): it flows as one
 * text at a fixed hand size instead, the last word still in rosso.
 */
export const MOTTO_FLOW_CHARS = 26;

/** True when the motto's lines (mottoParts) are too long for the three-line hero motto. */
export function mottoFlows(lines: readonly string[]): boolean {
  return longestLine(lines) > MOTTO_FLOW_CHARS;
}

/**
 * The link under the series: "Tutte le 12 opere". The series only shows works outside the hero
 * (up to 3), so there are always at least 4 when the link is on the page.
 */
export function allWorksLabel(count: number): string {
  return `Tutte le ${count} opere`;
}

/** "Tiziana Tschudi Belloli" → "Tiziana". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? '';
}

/**
 * Attribution under the home quote: "— Tiziana, su «Sorellanza», 120 × 150 cm" (the size only when
 * it is known). The arrow is added by the page (decorative).
 */
export function quoteAttribution(artist: string, titolo: string, misure: string | null | undefined): string {
  return `— ${artist}, su «${titolo}»${misure ? `, ${misure}` : ''}`;
}

export interface CountNote {
  /** Phone: "12 tele" / "1 tela". */
  short: string;
  /** The rest of the desktop note: ", appese come nello studio" / ", appesa come nello studio". */
  rest: string;
}

/** The handwritten note next to "Opere": "12 tele, appese come nello studio" (phone: "12 tele"). */
export function opereCountNote(count: number): CountNote {
  const one = count === 1;
  return { short: one ? '1 tela' : `${count} tele`, rest: one ? ', appesa come nello studio' : ', appese come nello studio' };
}

// ── Findable as a painter (CONTRACTS 5.3) ──

/**
 * Where she lives and paints: the town and the region only, never a street (CONTRACTS 5.1). Used in
 * the titles and descriptions and as the `homeLocation` of the Person JSON-LD (lib/structured-data.ts).
 */
export const PLACE = {
  town: 'Lostallo',
  /** The valley, as she says it: «nel Moesano». */
  region: 'Moesano',
  canton: 'Grigioni',
  /** schema.org addressRegion / addressCountry. */
  cantonCode: 'GR',
  country: 'CH',
} as const;

/** Most search engines show about this many characters of a description. */
export const DESCRIPTION_MAX = 155;

/** The home page's <title>: "Tiziana Tschudi Belloli (TIZ), pittrice a Lostallo" (50 characters). */
export function homeTitle(nome: string, firma: string): string {
  return `${nome} (${firma}), pittrice a ${PLACE.town}`;
}

/** The home page's meta description: a written line (site copy), not an excerpt of her bio. */
export function homeDescription(nome: string, firma: string): string {
  return `${firma}, ${nome}: pittrice di ${PLACE.town}, nel ${PLACE.region} (${PLACE.canton}). Volti e corpi di donna in acrilico e olio. Guarda le opere e scrivimi.`;
}

/** The whole <title> of Chi sono: "Chi sono: la pittrice Tiziana Tschudi Belloli". */
export function chiTitle(nome: string): string {
  return `Chi sono: la pittrice ${nome}`;
}

/**
 * The meta description of Opere (at most DESCRIPTION_MAX characters): who painted them, where, in
 * what, then the series («tra cui la serie «noi, DONNA.».»; only the first when all of them do not
 * fit), or, without a series that fits, «Guarda le tele e scrivimi.».
 */
export function opereDescription(nome: string, firma: string, serie: readonly string[]): string {
  const base = `Le opere della pittrice ${nome} (${firma}), da ${PLACE.town} nel ${PLACE.region}: volti e corpi di donna in acrilico e olio`;
  const fits = (text: string) => [...text].length <= DESCRIPTION_MAX;
  const named = (names: readonly string[]) =>
    `${base}, tra cui ${names.length > 1 ? 'le serie' : 'la serie'} ${names.map((name) => `«${name}»`).join(', ')}.`;
  if (serie.length > 0 && fits(named(serie))) return named(serie);
  if (serie.length > 1 && fits(named(serie.slice(0, 1)))) return named(serie.slice(0, 1));
  return `${base}. Guarda le tele e scrivimi.`;
}

/** The end of an artwork's description when the work has no text: "Un’opera della pittrice …, Lostallo." */
export function operaByLine(nome: string): string {
  return `Un’opera della pittrice ${nome}, ${PLACE.town}.`;
}

/**
 * Alt text of a painting (CONTRACTS 5.2): «Guardami!», acrilico su tela, Tiziana Tschudi Belloli, 2023.
 * The technique only when set (lower case, as in a sentence), the year only when known; the extra
 * photos of a work end with ", dettaglio N" (`imageIndex` ≥ 1).
 */
export function artworkAlt(
  { titolo, tecnica, anno }: { titolo: string; tecnica: string; anno: number | null | undefined },
  nome: string,
  imageIndex = 0,
): string {
  const parts = [`«${titolo}»`, tecnica.trim().toLowerCase(), nome, anno ? String(anno) : ''].filter(Boolean);
  if (imageIndex > 0) parts.push(`dettaglio ${imageIndex}`);
  return parts.join(', ');
}
