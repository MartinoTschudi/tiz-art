// Tests for the footer's quiet links, «Privacy» (the privacy page) and «Accedi» (Tiziana's admin)
// (src/components/SiteFooter.astro, routes.admin in src/components/lib/site.ts, CONTRACTS 5.1). site.ts reads import.meta.env, so it is
// checked as source text. The built pages are checked too when dist/ is newer than the footer
// (npm run build first); otherwise that part is skipped, since Deploy runs the tests before the build.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const FOOTER = read('src/components/SiteFooter.astro');
const LINK = '<a class="tiz-footer__quiet tiz-footer__admin" href={routes.admin} rel="nofollow">Accedi</a>';
const PRIVACY = '<a class="tiz-footer__quiet" href={privacy} aria-current={onPrivacy}>Privacy</a>';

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

describe('SiteFooter «Privacy» · «Accedi»', () => {
  test('end the © line of both footers (default and home), each after a « · »', () => {
    assert.equal(FOOTER.split(LINK).length - 1, 2, '«Accedi» once in each variant');
    assert.equal(FOOTER.split(PRIVACY).length - 1, 2, '«Privacy» once in each variant');
    assert.ok(FOOTER.includes(`© {year} {SITE.nome}&nbsp;· ${PRIVACY}&nbsp;· ${LINK}\n`), 'default footer');
    assert.ok(FOOTER.includes(`© {year} {SITE.nome} · {domain}&nbsp;· ${PRIVACY}&nbsp;· ${LINK}\n`), 'home footer');
  });

  test('«Privacy» goes to <base>privacy/, marked as the current page there', () => {
    assert.match(FOOTER, /\nconst privacy = routes\.privacy;\n/);
    assert.match(FOOTER, /\nconst onPrivacy = Astro\.url\.pathname === privacy \? 'page' : undefined;\n/);
    assert.ok(read('src/pages/privacy.astro').length > 0, 'the page exists');
  });

  test('quiet: the © text\'s terra-2, no underline until hover / focus, rosso then', () => {
    const base = rule('.tiz-footer__quiet');
    assert.match(base, /color: var\(--tiz-terra-2\);/);
    assert.match(base, /text-decoration: none;/);
    const active = rule('.tiz-footer__quiet:hover,\n  .tiz-footer__quiet:focus-visible');
    assert.match(active, /color: var\(--tiz-rosso\);/);
    assert.match(active, /text-decoration: underline;/);
    assert.doesNotMatch(FOOTER, /tiz-footer__(?:quiet|admin)[^{]*\{[^}]*outline:\s*(?:none|0)/, 'keeps the global focus ring');
  });

  test('44 px touch targets that do not change the layout and do not overlap across « · »', () => {
    assert.match(rule('.tiz-footer__quiet'), /position: relative;/);
    const hit = rule('.tiz-footer__quiet::after');
    assert.match(hit, /position: absolute;/);
    assert.match(hit, /height: var\(--tiz-hit\);/);
    assert.match(hit, /right: calc\(-1 \* var\(--tiz-s1\)\);/);
    assert.match(hit, /left: calc\(-1 \* var\(--tiz-s1\)\);/);
    assert.match(read('src/styles/tokens.css'), /--tiz-hit: 44px;/);
    assert.match(read('src/styles/tokens.css'), /--tiz-s1: 4px;/);
  });

  test('on the wide home footer its touch target does not reach up over «Scrivimi»', () => {
    // .tiz-footer__end: the nav sits 7 px above the © line, so a target centred on «Accedi» would cover
    // the lower part of «Scrivimi»; inside the ≥ 640 px query it starts at the text and grows downward.
    const wide = FOOTER.indexOf('@media (min-width: 640px) {\n    .tiz-footer--home .tiz-footer__inner {');
    assert.ok(wide > 0, 'the home footer\'s ≥ 640 px query');
    const at = FOOTER.indexOf('.tiz-footer--home .tiz-footer__quiet::after {');
    assert.ok(at > wide && at < FOOTER.indexOf('@media (min-width: 640px) and (any-pointer: coarse)'), 'inside that query');
    const hit = rule('.tiz-footer--home .tiz-footer__quiet::after');
    assert.match(hit, /top: 0;/);
    assert.match(hit, /transform: none;/);
    assert.doesNotMatch(hit, /height:/, 'still the full 44 px (var(--tiz-hit)) of the base rule');
  });

  test('its colour passes AA for the 14 px © line: ≥ 4.5:1 on lino', () => {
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
    assert.match(tokens, /--tiz-small: 14px;/);
    const name = /color: var\((--tiz-[\w-]+)\);/.exec(rule('.tiz-footer__quiet'))[1];
    const ratio = contrast(rgb(hex(name)), rgb(hex('--tiz-lino')));
    assert.ok(ratio >= 4.5, `≥ 4.5:1 (is ${ratio.toFixed(2)})`);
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
    const pages = ['index.html', 'opere/index.html', `opere/${slug}/index.html`, 'chi-sono/index.html', 'contatti/index.html', 'contatti/grazie/index.html', 'privacy/index.html', '404.html'];
    for (const page of pages) {
      const html = readFileSync(new URL(page, dist), 'utf8');
      const links = [...html.matchAll(/<a class="[^"]*\btiz-footer__admin\b[^"]*" href="([^"]+)" rel="nofollow"[^>]*>Accedi<\/a>/g)];
      assert.equal(links.length, 1, `${page}: one «Accedi»`);
      const href = links[0][1];
      assert.match(href, /^\/(?:[\w-]+\/)*admin\/$/, `${page}: ${href}`);
      const base = href.slice(0, -'admin/'.length);
      assert.ok(html.includes(`href="${base}opere/"`), `${page}: same base path as the other links (${base})`);
      assert.match(html, /(?:&nbsp;| )· <a class="[^"]*\btiz-footer__admin\b/, `${page}: after « · »`);
      const privacy = [...html.matchAll(/<a class="tiz-footer__quiet[^"]*" href="([^"]+)"[^>]*>Privacy<\/a>/g)];
      assert.equal(privacy.length, 1, `${page}: one «Privacy»`);
      assert.equal(privacy[0][1], `${base}privacy/`, `${page}: «Privacy» under the same base path`);
    }
  });

  test('the sitemap does not list the admin, and lists the privacy page', { skip }, () => {
    const maps = readdirSync(dist).filter((file) => /^sitemap.*\.xml$/.test(file));
    assert.ok(maps.length > 0, 'a sitemap is built');
    for (const file of maps) assert.doesNotMatch(readFileSync(new URL(file, dist), 'utf8'), /\/admin\//, file);
    assert.ok(maps.some((file) => /\/privacy\/<\/loc>/.test(readFileSync(new URL(file, dist), 'utf8'))), 'privacy/ in the sitemap');
  });
});
