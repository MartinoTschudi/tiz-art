// Tests for the footer's quiet «Accedi» link to Tiziana's admin (src/components/SiteFooter.astro,
// routes.admin in src/components/lib/site.ts, CONTRACTS 5.1). site.ts reads import.meta.env, so it is
// checked as source text. The built pages are checked too when dist/ is newer than the footer
// (npm run build first); otherwise that part is skipped, since Deploy runs the tests before the build.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const FOOTER = read('src/components/SiteFooter.astro');
const LINK = '<a class="tiz-footer__admin" href={routes.admin} rel="nofollow">Accedi</a>';

/** The declarations of one CSS rule of the footer's <style>, by its exact selector list. */
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(FOOTER);
  assert.ok(match, `rule ${selector} in SiteFooter.astro`);
  return match[1];
}

describe('routes.admin', () => {
  test('is the admin folder under the base path, with a trailing slash', () => {
    assert.match(read('src/components/lib/site.ts'), /\n {2}admin: withBase\('admin\/'\),\n/);
  });

  test('the admin is not in the sitemap and robots.txt disallows it', () => {
    assert.match(read('astro.config.mjs'), /new URL\(`\$\{base\}admin\/`, site\)\.href/);
    assert.match(read('src/pages/robots.txt.ts'), /Disallow: \$\{[^}]*\}admin\//);
  });
});

describe('SiteFooter «Accedi»', () => {
  test('ends the © line of both footers (default and home) after a « · »', () => {
    assert.equal(FOOTER.split(LINK).length - 1, 2, 'once in each variant');
    assert.ok(FOOTER.includes(`© {year} {SITE.nome}&nbsp;· ${LINK}\n`), 'default footer');
    assert.ok(FOOTER.includes(`© {year} {SITE.nome} · {domain}&nbsp;· ${LINK}\n`), 'home footer');
  });

  test('quiet: muted token colour, no underline until hover / focus, rosso then', () => {
    const base = rule('.tiz-footer__admin');
    assert.match(base, /color: color-mix\(in srgb, var\(--tiz-terra-2\) \d+%, var\(--tiz-lino\)\);/);
    assert.match(base, /text-decoration: none;/);
    const active = rule('.tiz-footer__admin:hover,\n  .tiz-footer__admin:focus-visible');
    assert.match(active, /color: var\(--tiz-rosso\);/);
    assert.match(active, /text-decoration: underline;/);
    assert.doesNotMatch(FOOTER, /tiz-footer__admin[^{]*\{[^}]*outline:\s*(?:none|0)/, 'keeps the global focus ring');
  });

  test('a 44 px touch target that does not change the layout', () => {
    assert.match(rule('.tiz-footer__admin'), /position: relative;/);
    const hit = rule('.tiz-footer__admin::after');
    assert.match(hit, /position: absolute;/);
    assert.match(hit, /height: var\(--tiz-hit\);/);
    assert.match(read('src/styles/tokens.css'), /--tiz-hit: 44px;/);
  });

  test('on the wide home footer its touch target does not reach up over «Scrivimi»', () => {
    // .tiz-footer__end: the nav sits 7 px above the © line, so a target centred on «Accedi» would cover
    // the lower part of «Scrivimi»; inside the ≥ 640 px query it starts at the text and grows downward.
    const wide = FOOTER.indexOf('@media (min-width: 640px) {\n    .tiz-footer--home .tiz-footer__inner {');
    assert.ok(wide > 0, 'the home footer\'s ≥ 640 px query');
    const at = FOOTER.indexOf('.tiz-footer--home .tiz-footer__admin::after {');
    assert.ok(at > wide && at < FOOTER.indexOf('@media (min-width: 640px) and (any-pointer: coarse)'), 'inside that query');
    const hit = rule('.tiz-footer--home .tiz-footer__admin::after');
    assert.match(hit, /top: 0;/);
    assert.match(hit, /transform: none;/);
    assert.doesNotMatch(hit, /height:/, 'still the full 44 px (var(--tiz-hit)) of the base rule');
  });

  test('its colour is quieter than the © text but still ≥ 3:1 on lino', () => {
    const tokens = read('src/styles/tokens.css');
    const hex = (name) => new RegExp(`${name}: (#[0-9a-f]{6});`).exec(tokens)[1];
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (c) => {
      const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const lino = rgb(hex('--tiz-lino'));
    const terra2 = rgb(hex('--tiz-terra-2'));
    const share = Number(/var\(--tiz-terra-2\) (\d+)%/.exec(rule('.tiz-footer__admin'))[1]) / 100;
    const mixed = terra2.map((v, i) => v * share + lino[i] * (1 - share));
    const ratio = contrast(mixed, lino);
    assert.ok(ratio >= 3, `≥ 3:1 (is ${ratio.toFixed(2)})`);
    assert.ok(ratio < contrast(terra2, lino), 'quieter than the © text');
  });
});

describe('built pages (dist/)', () => {
  const dist = new URL('dist/', root);
  const built = existsSync(new URL('index.html', dist)) ? statSync(new URL('index.html', dist)).mtimeMs : 0;
  const sources = ['src/components/SiteFooter.astro', 'src/components/lib/site.ts'].map((f) => statSync(new URL(f, root)).mtimeMs);
  const fresh = built > Math.max(...sources);
  const skip = fresh ? false : 'no dist/ newer than the footer: run npm run build first';

  test('every page ends its © line with the link to <base>admin/', { skip }, () => {
    const slug = readdirSync(new URL('opere/', dist), { withFileTypes: true }).find(
      (entry) => entry.isDirectory() && existsSync(new URL(`opere/${entry.name}/index.html`, dist)),
    ).name;
    const pages = ['index.html', 'opere/index.html', `opere/${slug}/index.html`, 'chi-sono/index.html', 'contatti/index.html', 'contatti/grazie/index.html', '404.html'];
    for (const page of pages) {
      const html = readFileSync(new URL(page, dist), 'utf8');
      const links = [...html.matchAll(/<a class="tiz-footer__admin[^"]*" href="([^"]+)" rel="nofollow"[^>]*>Accedi<\/a>/g)];
      assert.equal(links.length, 1, `${page}: one «Accedi»`);
      const href = links[0][1];
      assert.match(href, /^\/(?:[\w-]+\/)*admin\/$/, `${page}: ${href}`);
      const base = href.slice(0, -'admin/'.length);
      assert.ok(html.includes(`href="${base}opere/"`), `${page}: same base path as the other links (${base})`);
      assert.match(html, /&nbsp;· <a class="tiz-footer__admin| · <a class="tiz-footer__admin/, `${page}: after « · »`);
    }
  });

  test('the sitemap does not list the admin', { skip }, () => {
    const maps = readdirSync(dist).filter((file) => /^sitemap.*\.xml$/.test(file));
    assert.ok(maps.length > 0, 'a sitemap is built');
    for (const file of maps) assert.doesNotMatch(readFileSync(new URL(file, dist), 'utf8'), /\/admin\//, file);
  });
});
