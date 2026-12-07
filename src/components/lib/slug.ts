/**
 * Name → slug, the same rule as the admin's `slugify` (public/admin/js/model.js) and the content check
 * (scripts/check-content.mjs); scripts/test/content-check.test.mjs compares the three.
 * "Gioventù" → "gioventu", "noi, DONNA." → "noi-donna", "L’attesa" → "l-attesa"; at most 60
 * characters, cut at a hyphen; "opera" when nothing is left.
 *
 * An artwork's slug is chosen once by the admin (its folder name); a collection's slug is worked out
 * from its name every time: its anchor on the site (`/opere/#serie-<slug>`) and its admin route.
 */

const SLUG_MAX = 60;

/** Letters that NFD does not split into "base letter + accent". */
const SPECIAL_LETTERS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l', þ: 'th', ð: 'd' };

export function slugify(name: string): string {
  const slug = String(name ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '') // accents
    .toLowerCase()
    .replace(/[ßæœøđłþð]/g, (c) => SPECIAL_LETTERS[c])
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= SLUG_MAX) return slug || 'opera';
  const cut = slug.slice(0, SLUG_MAX + 1);
  const dash = cut.lastIndexOf('-');
  return (dash > 0 ? cut.slice(0, dash) : slug.slice(0, SLUG_MAX)).replace(/-+$/, '') || 'opera';
}
