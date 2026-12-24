# CONTRACTS — tiz-art.ch

Shared rules between the public site (Astro), the admin (static JS in `public/admin/`), the deploy
workflow and the scripts. Every part must follow this file. If something here is wrong or missing,
do not silently diverge: write the problem in your final report.

## 1. What this is

Portfolio website of the painter **Tiziana Tschudi Belloli** (signature "TIZ"), domain **tiz-art.ch**.
Italian only. Pure portfolio: no prices, no shop, no availability. Visitors contact her only through a
**contact form** (no e-mail address, phone or street address is ever shown on the site). Every artwork
page has a "Chiedi di quest’opera" action that opens the contact form pre-filled with that artwork (with
JavaScript; without it the form opens without the work, §5.5).

Her mother-tongue admin (`/admin/`) runs on a phone: log in, take/choose photos, fill a few fields,
save. Saving commits to GitHub; GitHub Actions rebuilds and publishes the site (≈1–3 minutes).

The public site is built in the design **«Lo studio»** by Claude Design; `docs/DESIGN-HANDOFF.md`
describes it as built. Its structure stays clean, semantic and easy to restyle. The admin keeps its own
simple, phone-first look.

## 2. Stack

- Astro 7 (static output), Node ≥ 22.23.4 (Astro 7.4.4 refuses older versions), `sharp` for images, `@astrojs/sitemap`. No other runtime
  dependencies. No UI framework, no Tailwind. Plain CSS with custom properties.
- Hosting: GitHub Pages via GitHub Actions, repository **MartinoTschudi/tiz-art** (public), branch `main`.
- Until the DNS of tiz-art.ch is switched, the site is served at
  `https://martinotschudi.github.io/tiz-art/` (base path `/tiz-art/`). After the switch it is served at
  `https://tiz-art.ch/` (base path `/`). **Everything must work under both**: never hard-code `/` in
  links or asset URLs — use `import.meta.env.BASE_URL` (site) or a base computed from `location` (admin).
- Build env (set by the workflow from `actions/configure-pages`): `SITE_URL` (origin, e.g.
  `https://martinotschudi.github.io`) and `BASE_PATH` (e.g. `/tiz-art/`, always ends with `/`). Locally both
  default to `https://tiz-art.ch` and `/`. An `http://` `SITE_URL` is upgraded to `https://` (except on
  localhost): configure-pages reports `http://` while "Enforce HTTPS" is still off.
- When `SITE_URL` contains `github.io`, the site is a preview: every page gets
  `<meta name="robots" content="noindex">` and `robots.txt` disallows everything.

## 3. Repository layout

```
astro.config.mjs                 site agent
src/content.config.ts            site agent (zod schema = section 4, must match exactly)
src/components/lib/              site agent (TypeScript helpers)
tsconfig.json                    site agent
src/content/opere/<slug>/opera.json      one folder per artwork (written by the admin)
src/content/opere/<slug>/<image>.jpg     its photos (written by the admin)
src/content/profilo/profilo.json         bio etc. (written by the admin)
src/content/profilo/<image>.jpg          optional portrait (written by the admin)
src/content/collezioni/collezioni.json   the collections (series) and their order (written by the admin; optional)
src/data/sito.json               fixed technical config (NOT editable in the admin)
src/layouts/, src/components/, src/styles/, src/pages/   site agent
src/pages/admin/anteprime.json.ts         site agent (thumbnail index for the admin, section 6)
public/ (except public/admin/)            site agent (favicon etc.)
public/video/noi-donna-2023.mp4           site agent (the film on Chi sono, served as it is; section 5.6)
src/assets/video/noi-donna-2023.jpg       site agent (its poster frame, through astro:assets)
public/admin/**                  admin agent (index.html, admin.css, js/*.js, manifest, icons, setup/)
public/admin/auth.json           created by the setup page / setup script, never by hand
scripts/admin-setup.mjs          admin agent (CLI alternative to the setup page)
scripts/dev/admin-dev.mjs        admin agent (`npm run admin:dev`: local mock GitHub API, section 7.6)
scripts/check-content.mjs        infra agent (`npm run check:content`, validates section 4)
scripts/test/admin-*.test.mjs    admin agent       scripts/test/content-*.test.mjs   infra agent
scripts/test/{composition,home,opera,chi,film,contatti,collezioni,footer,design-sync}.test.mjs   site agent (the site's design rules; `film` also checks the committed film)
scripts/dev/make-mano-font.py, src/assets/fonts/   site agent (the self-hosted fonts, docs/DESIGN-HANDOFF.md §4)
scripts/test/fixtures/repo/      admin agent (small committed copy of src/content for the tests, section 8)
scripts/dev/site-icons.mjs       site agent (writes favicon.svg, favicon-32.png, favicon.ico / apple-touch-icon.png from src/assets/firma.svg)
src/assets/firma.svg, scripts/dev/firma/   site agent (her signature, the site's logo, and the scripts that trace it from her paint)
.github/workflows/deploy.yml     infra agent
docs/DESIGN-HANDOFF.md           site agent
docs/GUIDA-ADMIN.md              admin agent (Italian, for Tiziana)
docs/SETUP.md, README.md, AGENTS.md, CLAUDE.md   infra agent
package.json, CONTRACTS.md       fixed — do not edit (report needed changes instead)
```

## 4. Data

### 4.1 Artwork — `src/content/opere/<slug>/opera.json`

```json
{
  "titolo": "Sorellanza",
  "anno": 2023,
  "larghezza": 120,
  "altezza": 150,
  "tecnica": "Acrilico su tela",
  "collezione": "noi, DONNA.",
  "colore": "terracotta",
  "testo": "Primo paragrafo.\n\nSecondo paragrafo.",
  "immagini": ["./01.jpg", "./02.jpg"],
  "ordine": 120,
  "inEvidenza": true,
  "pubblicata": true,
  "creataIl": "2023-09-23T12:00:00.000Z",
  "aggiornataIl": "2023-09-23T12:00:00.000Z"
}
```

| field | type | rule |
|---|---|---|
| `titolo` | string | required, 1–120 chars, no spaces at the start or end (rejected, not stripped) |
| `anno` | integer \| null | 1900–2100 |
| `larghezza`, `altezza` | number \| null | centimetres, > 0, ≤ 1000, max 1 decimal. Displayed "100 × 140 cm" / "100,5 × 80 cm" (width × height, Italian decimal comma). Shown only when both are set |
| `tecnica` | string | may be `""`, ≤ 120 chars (e.g. "Acrilico su tela", "Acrilico e olio su tela") |
| `collezione` | string | series name, may be `""`, ≤ 120 chars |
| `colore` | string \| null | colour of the brushstroke painted behind the work on the site: `"ocra"`, `"rosso"`, `"terracotta"`, `"ottanio"` or `"blu"`; `null` = automatic (see below). The admin always writes the key; a file without it is still valid and reads as `null` |
| `testo` | string | may be `""`, ≤ 5000 chars. Plain text: paragraphs separated by a blank line (`\n\n`), single `\n` = line break. Never HTML/Markdown — render as text |
| `immagini` | string[] | 1–8 entries, each `./<file>` in the same folder, file name `^[a-z0-9][a-z0-9._-]*\.(jpg\|jpeg\|png\|webp)$`. The FIRST image is the cover. No duplicate entries |
| `ordine` | integer | ascending = shown first. Ties broken by `creataIl` descending |
| `inEvidenza` | boolean | featured: the first 3 published `inEvidenza` works in display order make the composition at the top of the home page (§5.1); any further ones have no effect there |
| `pubblicata` | boolean | `false` = hidden everywhere on the public site (draft), no page generated |
| `creataIl`, `aggiornataIl` | string | ISO 8601 UTC |

- **Brushstroke colour.** Every stroke behind this work, on every page (lists, the work's page, Chi sono,
  the home hero and quote band), is `var(--tiz-<colore>)` (design tokens: ocra
  `#d6982b`, rosso `#c3262b`, terracotta `#b5532f`, ottanio `#1d7377`, blu `#2c55a0`). When `colore` is
  `null` (or the key is missing), the colour is automatic:
  `PAINT_CYCLE = ['ocra', 'rosso', 'ottanio', 'terracotta', 'blu']`, indexed by the work's position in the full
  published list in display order (`getPublishedOpere()`, index mod 5). So a work keeps the same colour on every
  page; it changes only when the published order changes.
- **A missing `colore` key** (a file saved by an admin older than this field) is accepted everywhere and
  treated as `null`: the zod schema defaults it, the admin normalises it when reading (and rewrites the file
  in the current format on the next «Salva», even without a change), and `npm run check:content` only
  **warns**. Every other key stays required.
- Unknown extra keys are not allowed (the schema is strict) — this catches typos.
- **Slug** = folder name, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, ≤ 60 chars, derived once from the title at
  creation (lowercase, accents stripped: "Gioventù" → `gioventu`, "…e fuori piove" → `e-fuori-piove`),
  made unique with `-2`, `-3`… It never changes afterwards (stable URLs), even if the title changes.
- JSON files: UTF-8, 2-space indentation, keys in the order above, trailing newline.
- Images written by the admin: JPEG, longest side ≤ 2400 px, quality ≈ 0.88, no EXIF (no GPS), file
  name `NN-xxxxxx.jpg` (2-digit position at upload time + 6 random `[a-z0-9]`), so a replaced photo always
  gets a new name (no stale caches). Migrated works use `01.jpg`, `02.jpg`… Both are valid.
- A folder contains exactly `opera.json` + the images it references. Deleting an artwork deletes the
  whole folder. Removing a photo from an artwork deletes its file.

### 4.2 Profile — `src/content/profilo/profilo.json`

```json
{
  "motto": "Dialogo tra testa e cuore.",
  "bio": "Paragrafo.\n\nParagrafo.",
  "ritratto": null,
  "aggiornatoIl": "2026-11-02T12:00:00.000Z"
}
```

`motto` ≤ 160 chars (may be `""`), `bio` ≤ 8000 chars plain text like `testo`, `ritratto` = `null` or
`"./<file>"` in the same folder (same file-name rule as artwork images; the admin writes `ritratto-xxxxxx.jpg`), strict schema.

### 4.3 Fixed config — `src/data/sito.json`

`nome` (artist name), `firma` ("TIZ"), `dominio`, `lingua`, `repository {owner, repo, branch}`,
`contatto.web3formsAccessKey` (empty until the owner creates it — section 5.4), `redirectVecchioSito`
(old WordPress paths → new paths). Read by the site at build time and by the admin at runtime
(`<base>/admin/../` is not reachable for `src/` files, so the admin gets owner/repo/branch from `auth.json`).

### 4.4 Collections — `src/content/collezioni/collezioni.json`

```json
{
  "collezioni": [
    {
      "nome": "noi, DONNA.",
      "periodo": "2023",
      "testo": "Sorellanza, coraggio, gioventù, istinto. Donne che chiudono gli occhi per guardarsi dentro.",
      "inHome": true
    }
  ],
  "aggiornatoIl": "2026-12-07T12:00:00.000Z"
}
```

| field | type | rule |
|---|---|---|
| `collezioni` | object[] | 0–50 entries; the array order is the display order (the groups on `/opere/`, the sections of the home page) |
| `nome` | string | required, 1–120 chars, no spaces at the start or end (rejected, not stripped). Its slug (the artwork slug rule of 4.1: `slugify(nome)`, at most 60 chars, `"opera"` when nothing is left) must be unique in the list, so two names may not differ only in capitals, accents or punctuation; it is the collection's anchor on the site, `serie-<slug>` |
| `periodo` | string | free text such as «2023», «2022–2024», «aprile – maggio 2023»; may be `""`, ≤ 40 chars, no spaces at the start or end. `""` = the site shows the years of its published works («2023», or «2022–2024» when they differ; nothing when none has a year) |
| `testo` | string | may be `""`, ≤ 2000 chars, plain text like an artwork's `testo` (`\n\n` = paragraph) |
| `inHome` | boolean | the home page shows this collection as a section of its own (5.1) |
| `aggiornatoIl` | string | ISO 8601 UTC |

- Strict (unknown keys refused, in the file and in every entry), keys in the order above, 2-space JSON +
  trailing newline, like every file of section 4.
- **The file is optional.** Without it there are no defined collections and everything still works.
- **Link to the works**: `opera.json` is unchanged. A work belongs to a collection when the slug of its
  `collezione` (non-empty after trimming) equals the slug of the collection's `nome`: capitals, accents,
  punctuation and spaces do not count, so «noi, DONNA.», «Noi, donna» and «noi,  DONNA.» are one collection
  (the site, the admin and `npm run check:content` apply the same rule). A non-empty `collezione` whose
  slug matches no entry is an *implicit* collection: name only (`periodo` `""`, `testo` `""`, `inHome`
  false), one per slug, named with the first spelling met in display order, placed after the defined ones
  in the order of its first work in display order; there is never an implicit collection with the slug
  of a defined one (those works belong to the defined one). `npm run check:content` only **warns** about
  an implicit collection, and about a `collezione` that is a different spelling of a defined `nome` (a hand
  edit must never stop the deploy); the admin lists an implicit one as «non ancora sistemata», and saving
  it there adds it to the file. The admin's «Collezione» shows a different spelling as the collection it
  belongs to, and saving the work writes the collection's `nome`.
- A collection without a published work is not shown on the site.
- The admin renames a collection in the same commit as every `opera.json` that carries its old name in any
  spelling (its slug; new `collezione`, new `aggiornataIl`); deleting a collection sets `collezione` to `""`
  in its works (the same ones; they stay on the site, without a collection).
- The admin reads an entry with a `periodo` or `testo` that is missing or not a string as `""`, and an
  `inHome` that is not `true` as false (the file's problem is still listed); its next save of the file
  writes the entry in this form.

## 5. Public site (site agent)

### 5.1 Pages (all Italian, all under BASE_PATH, trailing slash always)

| path | content |
|---|---|
| `/` | **Hero composition**: the motto (last word in rosso; the artist's name when the motto is empty), under it one plain line of site copy «Pittrice. Vivo e dipingo a Lostallo, nel Moesano.» (town and region only, never a street), and up to 3 works = the first 3 published `inEvidenza` works in display order, filled up with the first published works not already picked when fewer than 3. Slots by aspect ratio: the most square → large (ties: larger canvas, then display order), the tallest of the rest → narrow, the other → small; the handwritten note "{titolo}, {anno}" under the large one; the intro paragraph with "Guarda le opere →". Below 1024 px: motto → its line → the large work → paragraph. The large work is visible from the first frame (it is the page's largest paint). Then the **series sections**: one per collection with `inHome` (4.4), in the collections' order, each with its name and its period in her hand (its `periodo`, else the years of its published works), the first paragraph of its `testo` (cut at a word with "…" over 200 chars), up to 5 of its published works that are not in the hero or the quote, and "Tutta la serie →" → `/opere/#serie-<slug>`; a collection with no such work left is skipped. None → one "Le ultime opere" section with the first 5 published works outside hero and quote. "Tutte le {n} opere →" once, after the last section. Then the **quote band**: the first sentence (20–140 chars) of a published work's text outside the hero, searched from the last work in display order backwards, with that painting; hidden when there is none; the attribution links to the work. Then, as the page's last word before the footer, one quiet marker link "Scrivimi →" → `/contatti/` (the only contact call on the page). Then the large home footer. No bio teaser |
| `/opere/` | All published works hung at real relative scale, but never narrower than 80 px, the width of a 40 cm canvas, so a 10 × 20 cm picture can still be seen ("{n} tele, appese come nello studio"; "1 tela"; always every work). With at least one series: the works grouped by collection (4.4: the defined ones in the file's order, then the implicit ones; only those with a published work), each group a `<section id="serie-<slug>">` (unique: one group per slug, 4.4) under a small, quiet heading "{nome} · {period}" (id `titolo-<section id>`, never equal to a section's id; period as on the home page; omitted when empty) and its `testo` as plain-text paragraphs; then "Altre opere" (`#altre-opere`) with every work without a collection. Works keep their display order (`ordine`) inside a group. Without any series: ONE list in display order, no headings. No filtering. After the last work one line "Un quadro ti ha parlato? Scrivimi →" (the marker link → `/contatti/`; not shown without published works) |
| `/opere/<slug>/` | the cover on a stage with the work's brushstroke behind it (whole painting); with 2 or more photos all of them as thumbnails under it, the one on the stage marked (tap = swap the stage image; without JS a link to the full-size JPEG); tap on the stage = full-screen viewer with zoom, keyboard + swipe (the painting grows from its place into the viewer and back where the browser can; otherwise it simply opens and closes); "{nn} / {total} · {collezione}" (series part omitted when empty; the name is the collection's `nome` (4.4: a different spelling in the work shows the defined name) and links to `/opere/#serie-<slug>`, phones included), title, `<dl>` Anno / Misure / Tecnica (empty ones skipped), right under them "Chiedi di quest’opera →" → `/contatti/?opera=<slug>`, then her text + her signature (the block is omitted when the text is empty), previous/next work; the number and previous/next follow the order of `/opere/` (group after group, then "Altre opere"), not the bare `ordine` (wrapping around; with two published works only the other one, as next on the first and previous on the second). Phone: a fixed bottom bar with ← · the button · → |
| `/chi-sono/` | `profilo.ritratto` (4:5 crop allowed here only: it is a photo, not a painting) with an ocra brushstroke and the note "nello studio"; without a portrait the first hero painting, uncropped, captioned «titolo», anno. Name, motto (last word in rosso), bio (`profilo.bio`, plain text), then "Scrivimi" (the main button → `/contatti/`) and "Vedi le opere →" (the marker link). Under it, as a block of its own: the exhibition «noi, DONNA.» (2023) with its film (5.6) |
| `/contatti/` | contact form (5.4) |
| `/contatti/grazie/` | the form's success page for visitors without JS (5.4); `noindex`, not in the sitemap |
| `/privacy/` | the privacy note of the contact form, in Italian (what the form sends, that Web3Forms delivers it by e-mail and may process it abroad, what she does with it); linked from the note under the form and from both footers. A normal page: indexable, in the sitemap. Like every page, no e-mail, phone or address |
| `/404.html` | Italian 404: "Qui la tela è ancora bianca.", "Guarda le opere →" and "Torna alla home" |
| old WordPress paths | static redirect pages from `sito.json` `redirectVecchioSito` (meta refresh + canonical, noindex); a target artwork that is hidden or deleted redirects to `/opere/` instead |
| `/admin/anteprime.json` | section 6 |
| `/sitemap-index.xml`, `/robots.txt` | sitemap of public pages only (not `/contatti/grazie/`; `/privacy/` included); robots allows all except `/admin/` (preview: disallow all) |
| `/favicon.ico` | the classic icon (her signature, as `favicon.svg` / `favicon-32.png`) for browsers and crawlers that ask for it without reading the page; under the base path like every file |

Header: her signature (the «TiZ» she paints on her canvases, drawn from her paint: `src/assets/firma.svg`;
an image named "TIZ") + name → home; nav Opere · Chi sono · Contatti with the marker on the current section:
`aria-current="page"` on its own page, `aria-current="true"` on a page inside it (`/opere/<slug>/`,
`/contatti/grazie/`). On phones a "Menu" button opens a full-screen menu ("Chiudi" closes it); without JS the
three links show as a row.
Footer: her signature and "© {year} Tiziana Tschudi Belloli"; the home page has a larger footer with the motto, the
nav Opere · Chi sono · Scrivimi (= Contatti) and "© {year} Tiziana Tschudi Belloli · tiz-art.ch".
Both © lines end with " · Privacy · Accedi": the privacy page (`routes.privacy`) and Tiziana's way into the admin (`routes.admin` = `/admin/`, base path included,
`rel="nofollow"`), small, in `--tiz-terra-2` (≈ 5.9:1 on lino: WCAG AA for small text), underlined only on
hover / focus, with the visible focus ring and each a 44 px high touch target (4 px wider each side, so the two
never overlap) that does not change the footer's layout
and never covers the nav above it (on the wide home footer it grows only downward).
It is a link, not a page: `/admin/` stays out of the sitemap and robots.txt disallows it.
**No address, phone, e-mail or social links anywhere.**

### 5.2 Images
Use `astro:assets` (`<Picture>`/`getImage`) with AVIF + WebP + responsive widths. Never ship the
original file at all: the full-screen viewer's largest size (and the no-JS link / JSON-LD image) is a full-size JPEG rendition generated at build time (Astro deletes originals it considers unreferenced, per emitted file name, so linking originals breaks when two photos are byte-identical). Covers on
listing pages keep the painting's real aspect ratio (no cropping of art). Alt text: `«Titolo», tecnica, Tiziana
Tschudi Belloli, anno`, e.g. «Guardami!», acrilico su tela, Tiziana Tschudi Belloli, 2023: the technique in
lower case and only when set, the year only when known (without a technique: «Mucca», Tiziana Tschudi
Belloli, 2026); extra images end with ", dettaglio N".

### 5.3 SEO
Per page `<title>` ("Titolo — Tiziana Tschudi Belloli"; home: "Tiziana Tschudi Belloli (TIZ), pittrice a
Lostallo"; Chi sono: "Chi sono: la pittrice Tiziana Tschudi Belloli"; about 60 chars at most), meta description
(≤ 155 chars; from the text on artwork pages and Chi sono; an artwork without text: «Mucca», 2026. Un’opera della
pittrice Tiziana Tschudi Belloli, Lostallo.; home and Opere: written site copy that names her as pittrice in
Lostallo, nel Moesano, and acrilico e olio, never an excerpt of her bio; `lib/home.ts`), canonical, Open Graph + Twitter card (cover image
inside a 1200 × 1200 box, JPEG quality 75, never cropped), `lang="it"`, JSON-LD on every page: a `WebSite` (`name`, `url`, `inLanguage` "it-CH", `publisher` = the
Person's `@id`) and the `Person` (`jobTitle` "Pittrice", `knowsAbout` Pittura / Pittura acrilica / Pittura a olio,
`homeLocation` a `Place` Lostallo with a `PostalAddress` of `addressLocality` Lostallo, `addressRegion` GR,
`addressCountry` CH: never a street; no `sameAs`, the site links no profile; on home and Chi sono with a
`description`, on Chi sono with the portrait as `image`); `VisualArtwork` on artwork pages with
`artMedium`, `width`/`height` in cm, `dateCreated`, `image`, `creator` (the Person by `@id`); on chi-sono also a `VideoObject` for the film (5.6), next to the
`Person`: `name`, `description`, `thumbnailUrl` (a JPEG of the poster) and `contentUrl` (the MP4) as absolute URLs,
`encodingFormat` ("video/mp4"), `duration` (ISO 8601, "PT6M38S"), `uploadDate`, `inLanguage`; no author).

### 5.4 Contact form
Fields: nome (`name`, required), email (`email`, required, type email), messaggio (`message`, required,
≥ 10 chars), hidden honeypot `botcheck`.

**The work** (no `<select>`): the page's script reads `?opera=<slug>` and matches it against the published
works embedded in the page as data (slug, title, URL, thumbnail). On a match it shows a chip (thumbnail,
"Mi interessa", the title) and sets the hidden input `opera`; the chip's × button (≥ 44 × 44 px) removes the
chip and clears the input. An unknown or hidden slug is ignored.

**Sending (with JS)**: `fetch` POST JSON to `https://api.web3forms.com/submit` with `access_key`
(`sito.json`), `subject` ("Nuovo messaggio da tiz-art.ch" or "Richiesta su «Titolo» — tiz-art.ch"),
`from_name` "tiz-art.ch", `name`, `email`, `message`, `opera` (title + URL when chosen). A filled honeypot
fakes success and sends nothing (it is not sent to Web3Forms). Italian validation: the error shows inline
under its field (`aria-describedby`) and the input is kept; the button ("Invia →") is disabled while sending;
error and status lines reserve their height (no layout shift).

**Success**: "Grazie!" replaces the form (focus moved to it, announced through `aria-live`), with "Scrivi
ancora" to bring back an empty form.

**Without JS**: the form is a normal `POST` to the same endpoint with hidden `access_key`, `subject`
("Nuovo messaggio da tiz-art.ch"), `from_name` and `redirect` = the absolute URL of `/contatti/grazie/`
(base path included); Web3Forms then sends the visitor to that page, which shows the success design.
The honeypot is part of that POST (Web3Forms rejects a submission with `botcheck` filled).

If `web3formsAccessKey` is empty the page still renders the form, with the note "Il modulo non è ancora
attivo" above the fields (with and without JS, so visitors know before they type) and the button disabled;
the build prints a warning. The site offers no other contact. The note under the button links to `/privacy/`.

### 5.5 Quality bar
Semantic HTML, keyboard accessible, visible focus, `prefers-reduced-motion` respected, works without
JS (only the viewer, the phone menu overlay, the photo swap, the `?opera` chip, the film's play button and
the animations need it; the contact form falls back to a normal POST, §5.4, which then carries no work; the
film keeps its native controls, §5.6), Lighthouse-friendly
(no layout shift, also while the fonts load; lazy images below the fold), mobile-first. Colours, fonts,
the type and spacing scales, gutters, shadows and motion are CSS custom properties in
`src/styles/tokens.css` (a value equal to a token is written as the token); layout numbers read off a
single frame stay as px in the component that uses them.

### 5.6 The film of the exhibition (Chi sono)

One film: the exhibition «noi, DONNA.» (Atelier Attila, Bellinzona, 22 aprile – 7 maggio 2023), shown on
`/chi-sono/` in a `<section>` of its own under the bio: "la mostra", the title (h2), place and dates, the
exhibition's own sentence («Un tributo alla femminilità…»), and the film hung like a tall painting (tela
shadow, a brushstroke behind it, the note "il film della mostra"). No line of text about the film's length,
sound or subtitles (the owner took it out; the play button's accessible name still gives the length and
"con audio"). No credit line and no names of the people in it. It is **site copy, not admin data**: nothing of it is in section 4, and the admin
does not know it.

- **Files**: `public/video/noi-donna-2023.mp4` (served as it is; its URL is built from the base path) and
  the poster, a frame of the film, `src/assets/video/noi-donna-2023.jpg` (same name; through `astro:assets`
  like every image, the original is never shipped). The facts of the file (name, pixel size, the width of
  its black side bars, seconds, bytes, upload date) and the exhibition's texts are constants in
  `src/components/lib/film.ts`; `scripts/test/film.test.mjs` fails when the committed file no longer
  matches them.
- **Encoding**: MP4 with H.264 (High) video and AAC stereo audio, 720 px wide, ≤ 50 MB (GitHub warns on a
  push above 50 MB and refuses 100 MB; no Git LFS, Pages does not serve it), the index in front
  (`-movflags +faststart`: `moov` before `mdat`), no metadata. The command is in `docs/SETUP.md` §8.
- **Player**: a native `<video>` with `controls`, `preload="none"` (nothing of the film is fetched until the
  visitor starts it), `playsinline`, `poster`, `width`/`height`, a text fallback with a link to the file.
  Never `autoplay`, `loop` or `muted`. Self-hosted: no third-party player, no tracker, no external request.
  It **works without JS** with the browser's own controls. With JS a play button «Guarda il film» (a real
  `<button>` as large as the film, accessible name with the duration) covers it and the native controls are
  off until it is pressed (one play symbol only, also on iOS); pressing it starts the film, gives the
  controls back and moves the focus to the video. In full screen the whole picture shows
  (`object-fit: contain`), never a cut-out of it.
- **Subtitles: none yet.** The film has voices and neither captions nor a transcript (WCAG 1.2.2 is not
  met; an audit flags the missing `<track>`). The page does not say so. They need the
  spoken Italian written down as WebVTT by the owner: `public/video/noi-donna-2023.it.vtt` and a
  `<track kind="captions" srclang="it" label="Italiano">` with a base-path URL in the `<video>`
  (`docs/SETUP.md` §8).
- **Poster**: the `poster` attribute cannot be lazy and is fetched with the page, so it is one light WebP
  (as wide as the phone box, 280 px; quality 60). The sharp one (AVIF / WebP, responsive, lazy) is the
  picture inside the play button; it waits in a `<template>` that the script unpacks, so without JS
  nothing of it is fetched (an `<img>` in the markup would be: `loading="lazy"` needs scripting).
- **Layout**: the film's box is 340 / 320 / 280 px wide (≥ 1024 / ≥ 640 / phone) at the ratio of the
  picture without its black side bars (the film fills the box, so the bars are cut off), never wider
  than the column; its ratio is reserved before anything loads (no layout shift). The widths are chosen
  so that the whole film is visible without scrolling on a phone from 375 × 667; on a short screen (a
  phone held sideways) the box gets smaller for the same reason, but never below 200 px wide (the play
  button needs that), so under about 360 px of screen height the film is taller than the screen. From
  1024 px it hangs in the portrait's column and the text in the bio's; below, one column: title → film
  → text.

## 6. Thumbnail index for the admin — `/admin/anteprime.json`

Built by the site (Astro endpoint). Lets the admin show light thumbnails of works that are already
online.

```json
{ "generato": "2026-11-02T12:00:00.000Z",
  "opere": { "<slug>": { "immagini": { "./01.jpg": "/tiz-art/_astro/01.abc123_Z1x.webp" } } },
  "profilo": { "ritratto": { "./ritratto-ab12cd.jpg": "/tiz-art/_astro/…webp" } } }
```

Includes ALL works (also `pubblicata: false`). Each URL is a 480 px-wide WebP, absolute path including
BASE_PATH. The admin falls back to the raw image (section 7.3) for anything not in the index yet.

## 7. Admin (admin agent)

### 7.1 Basics
Static files in `public/admin/` → served at `<base>/admin/`. Plain ES modules, no build step, no CDN,
no external fonts. Italian UI, phone-first (one column, big touch targets ≥ 44 px, works one-handed
on a 375 px wide iPhone in Safari), also fine on desktop. `noindex`. Strict CSP meta:
`default-src 'self'; img-src 'self' blob: data: https://raw.githubusercontent.com http://localhost:8787 http://127.0.0.1:8787; connect-src 'self' https://api.github.com https://raw.githubusercontent.com http://localhost:8787 http://127.0.0.1:8787; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
(meta CSP ignores frame-ancestors; keep it anyway). Never inject untrusted strings as HTML (use
`textContent` / DOM APIs). Web-app manifest + icons so she can "Add to Home Screen" ("TIZ Admin").

### 7.2 Login — `public/admin/auth.json`
Same format as the Chère Pochette admin (`v: 2`):

```json
{"v":2,"owner":"MartinoTschudi","repo":"tiz-art","branch":"main","kdf":"PBKDF2-SHA256",
 "iterations":600000,"salt":"<b64 16 bytes>","iv":"<b64 12 bytes>","ciphertext":"<b64 AES-256-GCM, tag appended>"}
```
`key = PBKDF2-SHA256(UTF-8 of email.trim().toLowerCase() + "\n" + password, salt, iterations, 256 bit)`,
plaintext = UTF-8 JSON `{"token":"<GitHub fine-grained token>"}`. Wrong e-mail or password → the same
message "E-mail o password non corretti". After login the token is kept in `localStorage` until
"Esci". If `auth.json` is missing (404) show "L'admin non è ancora configurato" with a link to the
setup page. If GitHub answers 401/403 with a valid login, show "La chiave di accesso è scaduta o non è
valida: chiedi a Martino di rinnovarla" (no technical jargon) and log out.

Setup page `<base>/admin/setup/` (for the owner, not for Tiziana): fields e-mail, password (twice,
min 12 chars), GitHub token (password-type input). Because `auth.json` and its git history are public
(offline guessing, no rate limit), the shared rules (`public/admin/setup/rules.js`) also refuse guessable
passwords: no part of the e-mail, no name/site words or "password"/"12345", and either 3 different words
or 16+ mostly random characters; the page offers a generated passphrase ("Usa questa"). Only
fine-grained tokens: classic/OAuth prefixes (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`) are refused. It checks the token against
`GET /repos/{owner}/{repo}` (`permissions.push` must be true), encrypts in the browser, and commits
`public/admin/auth.json` to `main` **using that same token** (commit message
`admin: configura accesso`). Owner/repo/branch defaults: `MartinoTschudi` / `tiz-art` / `main`
(editable). Also used later to renew the token or change the password. `scripts/admin-setup.mjs`
does the same from the terminal (interactive prompts, hidden input; writes the local file, does not
commit). Both directions are covered by tests (browser crypto ⇄ node:crypto).

### 7.3 Reading data
Always from the GitHub API (never from the deployed site, which can be minutes behind):
`GET /repos/{o}/{r}/git/ref/heads/{branch}` → commit → `GET …/git/trees/{treeSha}?recursive=1`,
then each `opera.json` / `profilo.json` / `collezioni.json` via `GET …/git/blobs/{sha}` (cache blobs by sha — they are
immutable). Images: thumbnail from `<base>/admin/anteprime.json` when present for that exact path,
else `https://raw.githubusercontent.com/{o}/{r}/{commitSha}/src/content/opere/<slug>/<file>`
(public repo, no auth needed).

### 7.4 Writing data
One commit per user action via the Git Data API: create blobs (images base64, JSON utf-8) → create tree
with `base_tree` = current head tree (deleted paths: entry with `sha: null`) → create commit (parent =
head) → `PATCH …/git/refs/heads/{branch}` with `force: false`. If the ref moved (422/409), re-read head
and retry up to 3 times (rebuild the tree on the new head). Commit messages (Italian):
`opera: aggiunta «Titolo»`, `opera: modificata «Titolo»`, `opera: eliminata «Titolo»`,
`opere: nuovo ordine`, `profilo: aggiornato`, `collezione: aggiunta «Nome»`, `collezione: modificata «Nome»`,
`collezione: eliminata «Nome»`, `collezioni: nuovo ordine`. Validate everything against section 4 BEFORE committing
(a bad file would break the build).

Saving twice must never do harm:
- Every request has a time limit (30 s, plus time for the body of a photo upload); a limit or a dropped
  connection is a "connessione" error. When the answer to the final `PATCH` is lost (network error,
  time limit, 5xx), the branch is read again: if it points at the new commit, the save succeeded.
- A new photo's file name `NN-xxxxxx.jpg` takes its random part from an id chosen once per photo and
  kept in the draft. Creating a work whose folder already holds one of those photos (an earlier
  attempt that reached GitHub unnoticed) saves into that folder instead of creating `<slug>-2`.
- An edit (work or profile) carries the `aggiornataIl` / `aggiornatoIl` the form was opened with; if
  the file changed since, the save stops with "… è stata cambiata dopo che l’hai aperta…" instead of
  overwriting it — unless the file already holds exactly this edit (then nothing is written). A
  collection's edit carries the entry as the form was opened (name, period, text, «In home»): the same
  rule, compared on that entry, so a new order or another collection's change is not a conflict.
- «Riprova» reuses the photo blobs already uploaded in this session.

### 7.5 Screens
1. **Accedi** — e-mail, password (eye toggle), "Entra" (shows "Verifico…", PBKDF2 takes ~1 s); under it the
   link «Come si usa l’admin?» → the Guida (screen 7), which works without a login.
2. **Le mie opere** — publish status line from `GET /repos/{o}/{r}/actions/workflows/deploy.yml/runs?branch={branch}&per_page=1`
   ("Online ✓" / "Pubblicazione in corso… (1–3 minuti)" / "Problema nell'ultima pubblicazione" + link).
   List: thumbnail, title, year · size, badges "In evidenza" (one of the 3 works of the home composition:
   the first 3 published works with `inEvidenza`, in list order, like `heroSlots`) / "In evidenza, non in
   home" / "Nascosta" (a hidden work's row is also greyed). "Cambia l’ordine" mode with
   ↑/↓ buttons (★ beside the 3 works of the home composition — `heroSlots`' picked set, the fill
   included — and a crossed eye beside hidden ones) and one "Salva l’ordine"
   (renumbers `ordine` 10, 20, 30… for all works, one commit); its "Annulla" asks first when a work was
   moved. Big "+ Nuova opera" button. Links "Profilo", "Collezioni", "Guida" and "Esci", reload button (turns
   while reading). The problems of `collezioni.json` (unreadable, invalid) are listed with the works' ones.
   Until she closes it on this device (`localStorage` `tiz-admin:guida-avviso-chiuso`; nothing leaves the
   phone), a notice «Non ricordi come si fa? La Guida ti spiega tutto, passo per passo.» with «Apri la Guida» (also
   closes it) and «×».
3. **Nuova / Modifica opera** — Foto (1–8): "Scatta foto" (`capture="environment"`) and "Dalla galleria"
   (multiple); each photo is resized in the browser (≤ 2400 px, JPEG 0.88, orientation applied, EXIF/GPS
   dropped by re-encoding); "Fai copertina" button to make one the first (the first shows "★ Copertina");
   "×" to remove (after a confirmation sheet "Togliere questa foto?"); "Raddrizza" (§7.5a) and the switch "Colori più vivi" (§7.5b, on by default) under every
   new photo. Fields: Titolo (may be left empty: the work is then named «Senza titolo n. N», N = the
   highest N among the other works' «Senza titolo n. N» titles + 1, chosen by the save from the works at
   the commit, never pinned in the draft; the hint shows the name it will get; a work already called
   «Senza titolo n. N» keeps its name; the file always has a title, §4.1),
   Anno (default current year; hint: the year it was painted, not uploaded), Larghezza cm, Altezza cm,
   Tecnica (datalist from existing values),
   Collezione (a `<select>`: «Nessuna» = `""`, then the collections of screen 5 in their order, then the
   work's own value when it is none of them; a different spelling of a collection's name (same slug, 4.4)
   shows that collection selected, and «Salva» writes its `nome`, even without another change; hint
   «Le collezioni si creano e si cambiano in «Collezioni».»), Testo (textarea that grows with its text; a character
   counter only near the limit), "Colore della pennellata" (radio buttons drawn as large
   swatches with their names: Automatico (default, `null`) · Ocra · Rosso · Terracotta · Ottanio · Blu),
   "In evidenza in home" toggle (hint: the first 3 make the home composition),
   "Visibile sul sito" toggle (default on). Existing work: the two toggles are at the top, in a section
   "Sul sito" with "Vedi sul sito"; new work: at the end. "Salva" with nothing changed says "Nessuna modifica da salvare",
   except for a file not in the current format (e.g. without `colore`, §4.1): that one is rewritten. "Salva" → progress ("Preparo le foto…", "Carico la foto 1 di 3…",
   "Pubblico…") → "Fatto! «…» è salvata" + the publish status line (without status: "… sarà online tra
   circa 2 minuti"), with "Vedi sul sito" (while waiting drawn dashed, not faded), "Torna alle opere" (main
   button after an edit) and "Aggiungi un'altra opera" (main button after a new work). A long title in
   the top bar goes on two lines; a «?» beside it opens the Guida at «Aggiungere un quadro» (new work) or
   «Modificare un quadro»: the screen itself stays in memory and comes back as it was (typed text, photos
   still being prepared, scroll), without the toast of a back swipe.
   Existing work: "Elimina opera" at the bottom with confirmation dialog.
   New works get `ordine = min(existing) - 10` (shown first). Unsaved new work is kept as a draft
   (IndexedDB, including photos) and offered again ("Stai continuando un'opera non salvata · Ricomincia").
   Unsaved changes to an existing work are kept the same way (also after a back swipe, a reload or an
   expired key) and shown again when it is reopened ("Hai modifiche non ancora salvate · Annulla
   modifiche"); the in-app back arrow still asks "Uscire senza salvare?".
4. **Profilo** — motto, bio (textarea that grows), portrait photo (add/replace/remove, removing after a
   confirmation sheet; the preview is cut 4:5 like the site). Save = one commit. Unsaved changes are
   kept like those of a work. «?» in the top bar → Guida «Il profilo (Chi sono)» (kept in memory like the
   work form).
5. **Collezioni** (`#/collezioni`, `public/admin/js/screens/collezioni.js`) — a hint (what a collection is;
   this order is the site's order), then one row per collection of `load().collezioni.list` (4.4: the
   file's entries, then the implicit ones): the cover of its first published work, the name, the period
   (its own, else the years of its published works, like the site) · «N opere» (· «N nascoste»), badges
   «In home» and «Non si vede sul sito» (no published work); an implicit one is drawn dashed with «Non
   ancora sistemata: toccala per darle un testo.». "Cambia l’ordine" mode as in screen 2 (↑/↓, one
   "Salva l’ordine" = one commit of `collezioni.json`, `reorderCollezioni`; implicit ones listed become
   entries, collections matched by slug; "Annulla", the back arrow and «?» ask when something moved). Big "+ Nuova collezione".
   «?» in the top bar → Guida «Le collezioni».
6. **Nuova / Modifica collezione** (`#/collezione-nuova`, `#/collezione/<slug>` with `<slug>` =
   `slugify(nome)`, the same as the site's anchor `serie-<slug>`) — "Vedi sul sito" (→
   `<site base>/opere/#serie-<slug>`, only with a published work), Nome (required; a name whose slug
   another collection has is refused), Periodo (optional; hint «Per esempio 2023, oppure 2022–2024. Se lo
   lasci vuoto, il sito mostra gli anni dei suoi quadri.»), Testo (optional, grows, counter near 2000),
   switch «In home», its works as small tiles (read only; a tap opens the work, asking first when the form
   has changes). A new name shows «Il nome cambia anche nei suoi N quadri.». An implicit collection shows
   a notice and is saved even unchanged (that adds it to the file); any other unchanged save says
   "Nessuna modifica da salvare". "Elimina collezione" after a confirmation sheet («I quadri restano sul
   sito, senza collezione.»). No draft is kept on the phone: the back arrow asks "Uscire senza salvare?".
   "Salva" → "Pubblico…" → success screen «Fatto! La collezione «X» è salvata.» (no published work: it says
   that it shows on the site once it has a visible work; delete: «… è stata eliminata. I suoi quadri
   restano sul sito, senza collezione.»), main button "Torna alle collezioni", also "Torna alle opere".
   A rename or a delete rewrites the collection's works (new `aggiornataIl`): this phone's unsaved changes
   to those works (screen 3) move to the new version instead of being dropped as out of date, and their
   «Collezione» follows the new name (`""` after a delete) unless they had chosen another collection;
   the unsaved new work follows the new name the same way.
7. **Guida** (`#/guida`, `#/guida/<topic>`; `public/admin/js/screens/guida.js`, content in
   `public/admin/js/guida-testi.js`) — a walkthrough in Italian of everything she can do, for a
   non-technical reader. It needs no data, so it is routed before the login too (the only route there);
   leaving it without a session shows the login again (with its message); a key that expires while she
   reads it shows the login without the Guida's address, so «Come si usa l’admin?» still opens it. Menu
   «Cosa vuoi fare?»: one big row per topic (icon, title, one line), in the order she needs them: Entrare
   nell’admin (the site's «Accedi», §5.1, and the home-screen icon) · Aggiungere un quadro · Le foto · Un
   quadro vecchio o senza titolo · Modificare un quadro · Le collezioni · In evidenza nella pagina
   iniziale · Il colore della pennellata · Cambiare l’ordine dei quadri · Nascondere o eliminare un
   quadro · Il profilo (Chi sono) · Quando si vede sul sito? · Se qualcosa non va. A topic shows one step
   at a time: «Passo 2 di 5» (`aria-live` polite) with dots, a title (focused on every change), 1–3 short paragraphs and, when it helps, the button / label / status
   line she will see, drawn with the admin's own classes (not tappable, never images); «Indietro» /
   «Avanti» in the bottom bar, «Ho capito» on the last step; a horizontal swipe on the card does the same.
   The back arrow, «Indietro» on step 1 and «Ho capito» return to where she came from (the menu, the
   login, or the screen of the «?»; after a reload: the menu); a topic opened from a «?» also offers «Tutti
   gli argomenti della Guida». Every label of the admin the Guida quotes must exist verbatim in
   `public/admin/js` (`scripts/test/admin-guida.test.mjs`, with the typography and the words it bans);
   topic ids are part of the address: do not rename one the «?» buttons use (`AIUTO`).

#### 7.5a «Raddrizza» (perspective straightening of a new photo)
For a canvas photographed a little from the side or with wall around it. Only her own pixels are moved
(a 4-point perspective warp, `public/admin/js/straighten.js`): nothing is generated, no server, no AI, CSP
unchanged. Offered under every new, ready photo of a work (not for photos already online, not for the
portrait); never opened automatically.

- **Step** (full screen over the form, own history entry: the back gesture closes only the step): the
  whole photo with four points. They start on the canvas' corners when a canvas on a plain wall is
  recognised, on the points she placed last time when she reopens it, otherwise on the corners of the
  photo — and then "Raddrizza" stays disabled until she has moved one (an untouched frame never crops).
  A touch anywhere takes the nearest point and moves it by the finger's movement; a magnifier shows the
  spot; arrow keys move a focused point. The photo keeps ≥ 28 px from the screen's edges. Points are
  put in order geometrically (the picture can never come out mirrored); a crossed, tiny or too oblique
  quad disables the button. Then the flat picture is shown: "Sì, va bene" replaces the photo, "Sposta i
  punti" goes back. Nothing changes before "Sì, va bene".
- **Picture**: made from the picked file while the form is open (all its pixels), else from the prepared
  JPEG (restored draft). Same output rules as every photo: ≤ 2400 px, JPEG 0.88, no metadata, never
  enlarged. About 0.4 % of the short side (≥ 3 px) is cut inside the marked corners on every side.
- **Shape** (width ÷ height): her Larghezza/Altezza when both are filled and the photo does not contradict
  them (within what the photo allows for the lens, at most 12 % from its own estimate); otherwise worked
  out from the photo (Zhang & He 2007) with the focal length of its Exif tag A405 when it is an uncropped
  4:3 photo, else 24 mm equivalent.
- **Draft**: a straightened photo keeps, in memory and in IndexedDB, the photo as it was (`whole`), the
  points (`corners`), the focal length (`focal35`), `straightened` and the shape (`ratio`) next to
  `blob`/`preview`/`id`; "Togli il raddrizzamento" under the photo restores it. None of this is uploaded: the repository gets one JPEG, with
  the photo's unchanged file-name id. A save repeated after the picture changed writes the new picture
  into the same folder under the same name.

"Vedi sul sito" = `<site base>/opere/<slug>/` (a collection: `<site base>/opere/#serie-<slug>`) where site
base = the admin URL without `admin/…`. After a
save from this device the button stays disabled ("Vedi sul sito (tra circa 2 minuti)") until the publish
status is "Online ✓" (about 3 minutes when Actions cannot be read), and the URL gets `?v=<commit>` so the
browser does not show its cached copy. Right after a save the admin shows the saved data at once (it
does not wait for the reload from GitHub).

#### 7.5b «Colori più vivi» (automatic colour correction of a new photo)
A phone photo of a painting taken close up in bright light comes out pale (grey instead of black, weak
colours). `public/admin/js/colours.js` corrects it, read from the middle 80 % of the picture and the same
for R, G and B (no colour cast, no hue change, nothing painted):
- levels: the darkest 1 % to black (at most 45 levels of haze), highlights lifted by at most 15;
- midtones: a gamma 1–1.35 only for a washed-out photo — middle tone (median of the brightest channel)
  above 0.6 **and** grey in the blacks; a light painting photographed well, or a dark one, keeps its tones;
- a gentle S-curve on the brightest channel, at full strength only on a washed-out photo;
- vibrance: up to +60 % where colours are weak, little where strong, faded out on near-greys (a slight
  cast or noise is not amplified), never pushing a channel into pure white or out of gamut.

- A switch "Colori più vivi" under every new photo of a work, **on by default**; not for photos already
  online, not for the portrait. Switching never degrades the picture: a new picture is always made from
  the whole photo (the picked file while the form is open, else the prepared JPEG), never from an earlier
  result; switching off an unstraightened photo restores the stored plain JPEG exactly. While a picture is
  being made the tile shows «Preparo…» and «Salva» waits behind the progress overlay.
- A straightened photo gets the correction on the flat picture (worked out on the canvas alone).
- Draft: `colori` (boolean), `straightened` and `ratio` for a straightened photo, and, whenever the picture
  differs from the plain photo, `whole` (the plain, unstraightened JPEG). A draft from before this switch:
  with `whole` it counts as straightened (its own shape kept), without it as plain; the switch starts off.
  A draft whose `whole` is unreadable keeps its picture as the base photo and the switch is disabled.
  Only the final JPEG is uploaded (≤ 2400 px, JPEG 0.88, no metadata), with the photo's unchanged file-name id.

### 7.6 Local testing
`npm run admin:dev` starts a mock GitHub API on `http://localhost:8787` (in memory, seeded from the
working tree's `src/content`, implements every endpoint the admin and the setup page use, including
raw image URLs at `http://localhost:8787/raw/{commitSha}/{path}`, and an actions-runs endpoint that
reports "in progress" for ~20 s after each commit, then "success"), writes a throwaway
`public/admin/auth.dev.json` (git-ignored) for `test@example.com` with a random password printed in
the console. The admin uses `https://api.github.com`, `https://raw.githubusercontent.com` and
`auth.json` — **except** when the page runs on `localhost`/`127.0.0.1` and the URL has `?api=<url>`:
then API + raw base = that URL and it loads `auth.dev.json`. The override must be impossible on any
other host. `astro dev` has no folder index for `public/`, so locally open
`http://localhost:4321/admin/index.html?api=http://localhost:8787` (on GitHub Pages `/admin/` works).

## 8. Deploy (infra agent)

`.github/workflows/deploy.yml`, name `Deploy`, file name exactly `deploy.yml` (the admin reads its runs).
Triggers: push to `main`, `workflow_dispatch`. Concurrency group `pages`, `cancel-in-progress: false`.
`npm test` must never depend on the live `src/content` (Tiziana changes it every day; a test that counted
her works would block every deploy): the admin tests use the fixture `scripts/test/fixtures/repo/`.
Steps: checkout → Node (from `.nvmrc`) + npm cache → `npm ci` → `npm test` → `npm run check:content` →
`actions/configure-pages` (gives `origin` + `base_path`) → restore Astro image cache
(`node_modules/.astro/assets`, keyed on package-lock + astro.config) → `npm run build` with `SITE_URL`
and `BASE_PATH` (`<base_path>/`) → save cache → `actions/upload-pages-artifact` → `actions/deploy-pages`.
Minimal `permissions`. Use the newest major versions of the official actions.
