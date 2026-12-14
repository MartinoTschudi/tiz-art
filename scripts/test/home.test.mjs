// Tests for the Home / Opere text rules (src/components/lib/home.ts), imported directly through
// Node's type stripping. No live content is read.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESCRIPTION_MAX,
  HERO_SIZES,
  HOME_INTRO,
  MOTTO_FLOW_CHARS,
  PLACE,
  QUOTE_SIZES,
  allWorksLabel,
  artworkAlt,
  chiTitle,
  firstName,
  heroNote,
  homeDescription,
  homeTitle,
  longestLine,
  mottoFlows,
  operaByLine,
  opereCountNote,
  opereDescription,
  quoteAttribution,
} from '../../src/components/lib/home.ts';

describe('hero', () => {
  test('note: "{titolo}, {anno}", the title alone without a year', () => {
    assert.equal(heroNote('Guardami!', 2023), 'Guardami!, 2023');
    assert.equal(heroNote('…e fuori piove', null), '…e fuori piove');
    assert.equal(heroNote('Estasi', undefined), 'Estasi');
  });

  test('longest motto line in characters, at least 8', () => {
    assert.equal(longestLine(['Dialogo tra', 'testa e', 'cuore']), 11);
    assert.equal(longestLine(['Amore']), 8);
    assert.equal(longestLine([]), 8);
    // Characters, not UTF-16 code units.
    assert.equal(longestLine(['àèìòùàèìòù']), 10);
  });

  test('sizes: the reference widths at 1280, the phone width, no min()', () => {
    assert.match(HERO_SIZES.large, /^\(min-width: 1280px\) 400px, /);
    assert.match(HERO_SIZES.large, /\(min-width: 370px\) 290px, calc\(100vw - 80px\)$/);
    assert.match(HERO_SIZES.narrow, /^\(min-width: 1280px\) 150px, /);
    assert.match(HERO_SIZES.small, /^\(min-width: 1280px\) 230px, /);
    assert.match(QUOTE_SIZES, /^\(min-width: 1024px\) 340px, /);
    for (const sizes of [...Object.values(HERO_SIZES), QUOTE_SIZES]) assert.doesNotMatch(sizes, /min\(|max\(/);
  });

  test('sizes from 1024 to 1280 follow the wall: min(622, 52.53% of vw − 96) × the slot share', () => {
    const share = { large: 400 / 622, narrow: 150 / 622, small: 230 / 622 };
    for (const [slot, sizes] of Object.entries(HERO_SIZES)) {
      const [, a, b] = sizes.match(/\(min-width: 1024px\) calc\(([\d.]+)vw - ([\d.]+)px\)/);
      const fromSizes = (vw) => (Number(a) * vw) / 100 - Number(b);
      const rendered = (vw) => share[slot] * Math.min(622, 0.5253 * (vw - 96));
      for (const vw of [1024, 1152, 1279]) assert.ok(Math.abs(fromSizes(vw) - rendered(vw)) < 1.5, `${slot} at ${vw}px`);
    }
  });

  test('the intro is the design’s copy (frame 1b), with its typography', () => {
    assert.equal(HOME_INTRO, 'Volti e corpi di donna, in acrilico e olio, a strati spessi. Quadri che nascono di getto — dal cuore, poi dalla testa.');
    assert.doesNotMatch(HOME_INTRO, /'/);
  });

  test('a motto flows as one text once its longest line is over 26 characters', () => {
    assert.equal(MOTTO_FLOW_CHARS, 26);
    assert.equal(mottoFlows(['Dialogo tra', 'testa e', 'cuore']), false);
    assert.equal(mottoFlows(['a'.repeat(26), 'b', 'c']), false);
    assert.equal(mottoFlows(['a'.repeat(27), 'b', 'c']), true);
    assert.equal(mottoFlows([]), false);
    // The long motto of the edge-case review: 2 balanced lines of ~70 characters + the last word.
    assert.equal(mottoFlows(['Dipingo quello che sento quando la testa tace e il cuore parla forte, tra', 'Lostallo e il lago, con la spatola e con tanto colore, ogni', 'giorno']), true);
  });
});

describe('series and quote', () => {
  test('"Tutte le {n} opere"', () => {
    assert.equal(allWorksLabel(12), 'Tutte le 12 opere');
    assert.equal(allWorksLabel(60), 'Tutte le 60 opere');
  });

  test('first name of the artist', () => {
    assert.equal(firstName('Tiziana Tschudi Belloli'), 'Tiziana');
    assert.equal(firstName('  Tiziana  '), 'Tiziana');
  });

  test('attribution with and without the size', () => {
    assert.equal(quoteAttribution('Tiziana', 'Sorellanza', '120 × 150 cm'), '— Tiziana, su «Sorellanza», 120 × 150 cm');
    assert.equal(quoteAttribution('Tiziana', '…e fuori piove', null), '— Tiziana, su «…e fuori piove»');
  });
});

describe('Opere note', () => {
  test('"{n} tele, appese come nello studio", phone "{n} tele"', () => {
    assert.deepEqual(opereCountNote(12), { short: '12 tele', rest: ', appese come nello studio' });
    assert.deepEqual(opereCountNote(3), { short: '3 tele', rest: ', appese come nello studio' });
  });

  test('one work: "1 tela, appesa come nello studio"', () => {
    assert.deepEqual(opereCountNote(1), { short: '1 tela', rest: ', appesa come nello studio' });
  });
});

describe('findable as a painter (CONTRACTS 5.2 / 5.3)', () => {
  const NOME = 'Tiziana Tschudi Belloli';
  const FIRMA = 'TIZ';
  const chars = (text) => [...text].length;

  test('the place is a town and a region, never a street', () => {
    assert.deepEqual(PLACE, { town: 'Lostallo', region: 'Moesano', canton: 'Grigioni', cantonCode: 'GR', country: 'CH' });
  });

  test('home title: name, signature, «pittrice a Lostallo», about 60 characters at most', () => {
    assert.equal(homeTitle(NOME, FIRMA), 'Tiziana Tschudi Belloli (TIZ), pittrice a Lostallo');
    assert.ok(chars(homeTitle(NOME, FIRMA)) <= 60);
  });

  test('Chi sono title', () => {
    assert.equal(chiTitle(NOME), 'Chi sono: la pittrice Tiziana Tschudi Belloli');
  });

  test('home description: a written line, within the limit', () => {
    const text = homeDescription(NOME, FIRMA);
    assert.equal(
      text,
      'TIZ, Tiziana Tschudi Belloli: pittrice di Lostallo, nel Moesano (Grigioni). Volti e corpi di donna in acrilico e olio. Guarda le opere e scrivimi.',
    );
    assert.ok(chars(text) <= DESCRIPTION_MAX);
  });

  test('Opere description: painter, place, technique, the series when they fit; 120–155 characters', () => {
    const one = opereDescription(NOME, FIRMA, ['noi, DONNA.']);
    assert.equal(
      one,
      'Le opere della pittrice Tiziana Tschudi Belloli (TIZ), da Lostallo nel Moesano: volti e corpi di donna in acrilico e olio, tra cui la serie «noi, DONNA.».',
    );
    const none = opereDescription(NOME, FIRMA, []);
    assert.equal(
      none,
      'Le opere della pittrice Tiziana Tschudi Belloli (TIZ), da Lostallo nel Moesano: volti e corpi di donna in acrilico e olio. Guarda le tele e scrivimi.',
    );
    // Too many series for the limit: the first one alone, else none.
    assert.match(opereDescription(NOME, FIRMA, ['noi, DONNA.', 'Paesaggi']), /la serie «noi, DONNA\.»\.$/);
    assert.equal(opereDescription(NOME, FIRMA, ['Una serie con un nome lunghissimo, davvero troppo lungo']), none);
    for (const text of [one, none]) {
      assert.ok(chars(text) >= 120 && chars(text) <= DESCRIPTION_MAX, text);
      assert.match(text, /pittrice/);
      assert.match(text, /acrilico e olio/);
      assert.match(text, /Lostallo/);
    }
  });

  test('artwork without text: named as a work of the painter, town only', () => {
    assert.equal(operaByLine(NOME), 'Un’opera della pittrice Tiziana Tschudi Belloli, Lostallo.');
  });

  test('alt text with the technique when set, unchanged without it, details numbered', () => {
    const guardami = { titolo: 'Guardami!', tecnica: 'Acrilico su tela', anno: 2023 };
    assert.equal(artworkAlt(guardami, NOME), '«Guardami!», acrilico su tela, Tiziana Tschudi Belloli, 2023');
    assert.equal(artworkAlt(guardami, NOME, 2), '«Guardami!», acrilico su tela, Tiziana Tschudi Belloli, 2023, dettaglio 2');
    assert.equal(artworkAlt({ titolo: 'Mucca', tecnica: '', anno: 2026 }, NOME), '«Mucca», Tiziana Tschudi Belloli, 2026');
    assert.equal(artworkAlt({ titolo: 'Mucca', tecnica: '  ', anno: null }, NOME, 1), '«Mucca», Tiziana Tschudi Belloli, dettaglio 1');
  });
});
