// Tests for the artwork page's layout rules (src/components/lib/opera.ts), imported directly through
// Node's type stripping, and a few rules of its markup and motion read from the source files. Pure
// numbers and source text: no content is read.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PAGE_MAX,
  RUBBER,
  STAGE,
  neighbourIndexes,
  operaCounter,
  pagerThumbSizes,
  rubberBand,
  stageSizes,
  thumbSizes,
} from '../../src/components/lib/opera.ts';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

/** The width the CSS gives the stage painting at a viewport width (the rule stageSizes encodes). */
function cssWidth(vw, ratio) {
  const layout = STAGE.find((l) => vw >= l.minWidth);
  const column = Math.min(vw, layout.minWidth >= 1024 ? PAGE_MAX : Infinity) - layout.off;
  return Math.min(layout.fitW * column, layout.fitH * layout.height * ratio);
}

/** Evaluates a `sizes` string at a viewport width, like a browser (first matching condition wins). */
function evalSizes(sizes, vw) {
  for (const entry of sizes.split(', ')) {
    const m = entry.match(/^\(min-width: (\d+)px\) (.+)$/);
    const [cond, value] = m ? [Number(m[1]), m[2]] : [0, entry];
    if (vw < cond) continue;
    const calc = value.match(/^calc\(([\d.]+)vw - (\d+)px\)$/);
    if (calc) return (Number(calc[1]) * vw) / 100 - Number(calc[2]);
    return Number(value.replace('px', ''));
  }
  throw new Error(`no entry matches ${vw}`);
}

describe('stageSizes', () => {
  test('Sorellanza (portrait) matches the example', () => {
    assert.equal(
      stageSizes(1574 / 2400),
      '(min-width: 1054px) 434px, (min-width: 1024px) calc(88vw - 493px), (min-width: 640px) 362px, (min-width: 329px) 289px, calc(100vw - 40px)',
    );
  });

  for (const [name, ratio] of [
    ['tall (Estasi)', 60 / 130],
    ['square', 1],
    ['portrait', 0.66],
    ['wide (…e fuori piove)', 1.25],
    ['very wide', 3],
  ]) {
    test(`${name}: within 1px of the CSS width at every viewport`, () => {
      const sizes = stageSizes(ratio);
      for (let vw = 280; vw <= 2000; vw += 7) {
        const expected = cssWidth(vw, ratio);
        const got = evalSizes(sizes, vw);
        assert.ok(Math.abs(got - expected) <= 1, `${name} at ${vw}px: sizes ${got}, css ${expected} (${sizes})`);
      }
    });
  }

  test('a wide work is limited by the page column above 1440 px', () => {
    const sizes = stageSizes(3);
    assert.match(sizes, /^\(min-width: 1440px\) 774px, \(min-width: 1024px\) calc\(88vw - 493px\)/);
  });

  test('a broken ratio falls back to square', () => {
    assert.equal(stageSizes(0), stageSizes(1));
    assert.equal(stageSizes(Number.NaN), stageSizes(1));
  });
});

describe('thumbnails', () => {
  test('fixed height, real proportions', () => {
    assert.equal(thumbSizes(0.5), '(min-width: 640px) 42px, 32px');
    assert.equal(pagerThumbSizes(1.25), '105px');
  });
});

describe('operaCounter', () => {
  test('two digits, total as is', () => {
    assert.deepEqual(operaCounter(0, 12), { text: '01 / 12', spoken: 'Opera 1 di 12' });
    assert.equal(operaCounter(11, 12).text, '12 / 12');
    assert.equal(operaCounter(99, 120).text, '100 / 120');
    assert.equal(operaCounter(0, 1).text, '01 / 1');
  });
});

describe('neighbourIndexes', () => {
  test('wraps around from three works up', () => {
    assert.deepEqual(neighbourIndexes(12, 0), { prev: 11, next: 1 });
    assert.deepEqual(neighbourIndexes(12, 11), { prev: 10, next: 0 });
    assert.deepEqual(neighbourIndexes(3, 1), { prev: 0, next: 2 });
  });

  test('two works: the other one once, never on both sides', () => {
    assert.deepEqual(neighbourIndexes(2, 0), { next: 1 });
    assert.deepEqual(neighbourIndexes(2, 1), { prev: 0 });
  });

  test('one work, an unknown index: none', () => {
    assert.deepEqual(neighbourIndexes(1, 0), {});
    assert.deepEqual(neighbourIndexes(12, -1), {});
    assert.deepEqual(neighbourIndexes(12, 12), {});
    assert.deepEqual(neighbourIndexes(0, 0), {});
  });
});

describe('rubberBand (viewer gestures past a limit)', () => {
  test('inside the limits: unchanged', () => {
    assert.equal(rubberBand(40, -100, 100), 40);
    assert.equal(rubberBand(-100, -100, 100), -100);
  });

  test('past a limit: only RUBBER of the overshoot', () => {
    assert.equal(RUBBER, 0.3);
    assert.equal(rubberBand(130, -100, 100), 109);
    assert.equal(rubberBand(-130, -100, 100), -109);
    assert.equal(rubberBand(-50, 0, 0), -15); // the only photo: a swipe of 50 px moves it 15
    assert.ok(Math.abs(rubberBand(8, 1, 6) - 6.6) < 1e-9); // pinching past the largest zoom
    assert.ok(Math.abs(rubberBand(0.5, 1, 6) - 0.85) < 1e-9); // and below the smallest
  });

  test('the viewer uses it for pan, the only photo and the pinch', () => {
    const viewer = read('src/components/image-viewer.ts');
    assert.match(viewer, /import \{ rubberBand \} from '\.\/lib\/opera';/);
    assert.match(viewer, /rubberBand\(gesture\.origin\.x \+ dx, -maxX, maxX\)/);
    assert.match(viewer, /rubberBand\(dx, 0, 0\)/);
    assert.match(viewer, /elastic \? rubberBand\(scale, 1, this\.#maxZoom\(\)\)/);
  });
});

describe('Opera page markup and motion', () => {
  test('«Chiedi di quest’opera» sits once, under the facts and before the text', () => {
    const page = read('src/pages/opere/[slug].astro');
    const facts = page.indexOf('<ArtworkFacts');
    const ask = page.indexOf('<p class="opera__ask">');
    const text = page.indexOf('<div class="opera__text">');
    assert.ok(facts > 0 && ask > facts && text > ask, 'order: facts, button, text');
    assert.equal(page.split('<p class="opera__ask">').length, 2, 'one button in the page (phones: OperaBar)');
  });

  test('the stage stroke skips its wipe on a page entered through a view transition', () => {
    const gallery = read('src/components/ArtworkGallery.astro');
    assert.match(gallery, /:global\(\.tiz-vt-in\) \.gallery__stage :global\(\.gallery__stroke\) \{\s*animation: none;/);
  });

  test('the zoom glyphs crossfade in one cell (no display swap)', () => {
    const viewer = read('src/components/ImageViewer.astro');
    assert.match(viewer, /\.viewer__zoom-out \{\s*grid-area: 1 \/ 1;/);
    assert.doesNotMatch(viewer, /\.viewer__zoom-(in|out)[^{]*\{[^}]*display: none/);
    assert.match(viewer, /filter: blur\(3px\);/);
  });

  test('the viewer grows from the frame only with motion allowed and view transitions available', () => {
    const viewer = read('src/components/image-viewer.ts');
    assert.match(viewer, /reducedMotion\(\) \|\| typeof document\.startViewTransition !== 'function'/);
    assert.match(viewer, /const MORPH_NAME = 'viewer-painting';/);
  });
});
