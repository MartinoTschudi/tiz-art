/**
 * schema.org JSON-LD (CONTRACTS 5.3). Every page carries a `WebSite` node and the `Person` (BaseLayout
 * → siteGraph); a page adds its own nodes through BaseLayout's `jsonLd` prop: its own `Person` with a
 * description or portrait (home, Chi sono; it then replaces the plain one), `VisualArtwork` on every
 * artwork page, `VideoObject` for the film of the exhibition on Chi sono.
 * No `sameAs`: the site links no profile anywhere (CONTRACTS 5.1).
 */
import { SITE, absoluteUrl, routes } from './site';
import { formatDimensions, type Opera } from './opere';
import { FILM, MOSTRA, isoDuration } from './film';
import { PLACE } from './home';

export type JsonLd = Record<string, unknown>;

/** The @id of the artist and of the site: every node refers to them by it. */
const personId = () => `${absoluteUrl(routes.home)}#artista`;
const websiteId = () => `${absoluteUrl(routes.home)}#sito`;

/**
 * The artist: a painter, at home in Lostallo (the town, the canton and the country; never a street).
 * `image` = absolute URL of the portrait, when there is one.
 */
export function personJsonLd({ description, image }: { description?: string; image?: string } = {}): JsonLd {
  return {
    '@type': 'Person',
    '@id': personId(),
    name: SITE.nome,
    alternateName: SITE.firma,
    jobTitle: 'Pittrice',
    url: absoluteUrl(routes.home),
    homeLocation: {
      '@type': 'Place',
      name: PLACE.town,
      address: {
        '@type': 'PostalAddress',
        addressLocality: PLACE.town,
        addressRegion: PLACE.cantonCode,
        addressCountry: PLACE.country,
      },
    },
    knowsAbout: ['Pittura', 'Pittura acrilica', 'Pittura a olio'],
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
  };
}

/** The site itself, published by the artist. */
export function websiteJsonLd(): JsonLd {
  return {
    '@type': 'WebSite',
    '@id': websiteId(),
    name: SITE.nome,
    alternateName: SITE.firma,
    url: absoluteUrl(routes.home),
    inLanguage: 'it-CH',
    publisher: { '@id': personId() },
  };
}

/**
 * Every page's graph: the WebSite, the Person (the page's own one when it passes a Person, else the
 * plain one), then the page's other nodes.
 */
export function siteGraph(pageNodes: readonly JsonLd[] = []): JsonLd[] {
  const hasPerson = pageNodes.some((node) => node['@type'] === 'Person');
  return [websiteJsonLd(), ...(hasPerson ? [] : [personJsonLd()]), ...pageNodes];
}

/** Centimetres as a schema.org QuantitativeValue (UN/CEFACT code CMT). */
const centimetres = (value: number) => ({ '@type': 'QuantitativeValue', value, unitCode: 'CMT', unitText: 'cm' });

/**
 * The artwork. `serie` = its series (lib/collezioni.ts) with the absolute URL of its group on Opere;
 * omitted when the work has none.
 */
export function artworkJsonLd(
  opera: Opera,
  { images, description, serie }: { images: string[]; description: string; serie?: { nome: string; url: string } },
): JsonLd {
  const { data } = opera;
  return {
    '@type': 'VisualArtwork',
    name: data.titolo,
    url: absoluteUrl(routes.opera(opera.id)),
    image: images,
    description,
    // The full Person is in the same graph (siteGraph): refer to it.
    creator: { '@type': 'Person', '@id': personId(), name: SITE.nome },
    artform: 'Pittura',
    inLanguage: SITE.lingua,
    ...(data.tecnica ? { artMedium: data.tecnica } : {}),
    ...(data.anno ? { dateCreated: String(data.anno) } : {}),
    ...(formatDimensions(data) ? { width: centimetres(data.larghezza!), height: centimetres(data.altezza!) } : {}),
    ...(serie ? { isPartOf: { '@type': 'CreativeWorkSeries', name: serie.nome, url: serie.url } } : {}),
  };
}

/**
 * The film of the exhibition (CONTRACTS 5.6). Both URLs absolute: `contentUrl` = the MP4 itself,
 * `thumbnailUrl` = a JPEG of its poster. No author: the film carries no credit on the site.
 */
export function filmJsonLd({ contentUrl, thumbnailUrl }: { contentUrl: string; thumbnailUrl: string }): JsonLd {
  return {
    '@type': 'VideoObject',
    name: `Il film della mostra «${MOSTRA.titolo}»`,
    description: `La mostra «${MOSTRA.titolo}» di ${SITE.nome}: ${MOSTRA.luogo}, ${MOSTRA.date}. ${MOSTRA.tributo}`,
    thumbnailUrl,
    contentUrl,
    encodingFormat: FILM.type,
    duration: isoDuration(FILM.seconds),
    uploadDate: FILM.uploadDate,
    inLanguage: SITE.lingua,
  };
}

/** One <script type="application/ld+json"> body; "<" is escaped so text can never close the script tag. */
export function jsonLdScript(nodes: JsonLd[]): string {
  const graph = nodes.length === 1 ? { '@context': 'https://schema.org', ...nodes[0] } : { '@context': 'https://schema.org', '@graph': nodes };
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}
