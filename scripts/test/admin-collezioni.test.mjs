// The admin's collection screens (public/admin/js/screens/collezioni.js, the «Collezione» choice in
// form.js) say what the site will show: the period of a collection without its own (the years of its
// published works, like src/components/lib/collezioni.ts seriePeriodo) and the link to its group on
// /opere/ (serieAnchor, imported through Node's type stripping). The works below are made up for the
// test, never the live src/content.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { seriePage, SERIE_PAGE, worksOf, yearsOf, collezioneSummary, renameNote } from '../../public/admin/js/screens/collezioni.js';
import { collezioneChoices, collezioneValue } from '../../public/admin/js/screens/form.js';
import { followCollezione, rebaseEdit } from '../../public/admin/js/drafts.js';
import { collezioniWithImplicit } from '../../public/admin/js/model.js';
import { seriePeriodo, serieAnchor } from '../../src/components/lib/collezioni.ts';

/** A work as the admin holds it ({ slug, data }), in list order. */
const work = (slug, { collezione = '', anno = 2023, pubblicata = true } = {}) => ({ slug, data: { titolo: slug, collezione, anno, pubblicata } });
const entry = (nome, over = {}) => ({ nome, periodo: '', testo: '', inHome: false, ...over });

describe('the period a collection shows', () => {
  const cases = {
    'one year': [2023, 2023],
    'several years': [2024, 2022, 2023],
    'a work without a year': [null, 2021],
    'no year at all': [null],
    'no works': [],
  };
  for (const [name, anni] of Object.entries(cases)) {
    test(`${name}: the same as the site`, () => {
      assert.equal(yearsOf(anni.map((anno, i) => work(`w${i}`, { anno }))), seriePeriodo(anni));
    });
  }

  test('«2023», «2022–2024» (en dash), nothing without a year', () => {
    assert.equal(yearsOf([work('a'), work('b')]), '2023');
    assert.equal(yearsOf([work('a', { anno: 2024 }), work('b', { anno: 2022 })]), '2022–2024');
    assert.equal(yearsOf([work('a', { anno: null })]), '');
  });

  test('its own «Periodo» wins; otherwise only the works on the site count', () => {
    const opere = [
      work('a', { collezione: 'Mari', anno: 2020, pubblicata: false }),
      work('b', { collezione: 'Mari ', anno: 2022 }), // a work's name is compared trimmed
      work('c', { collezione: 'Monti', anno: 2019 }),
      work('d', { collezione: 'Mari', anno: 2023 }),
    ];
    const s = collezioneSummary(entry('Mari'), opere);
    assert.deepEqual(s.works.map((o) => o.slug), ['a', 'b', 'd']);
    assert.deepEqual(s.published.map((o) => o.slug), ['b', 'd']);
    assert.equal(s.periodo, '2022–2023');
    assert.equal(collezioneSummary(entry('Mari', { periodo: 'aprile – maggio 2023' }), opere).periodo, 'aprile – maggio 2023');
    assert.equal(collezioneSummary(entry('Paesaggi'), opere).periodo, '');
    assert.deepEqual(worksOf(opere, 'Monti').map((o) => o.slug), ['c']);
  });
});

describe('the link to a collection on the site', () => {
  for (const nome of ['noi, DONNA.', 'Gioventù', 'L’attesa', '…e fuori piove', 'Straße & Œuvre']) {
    test(`«${nome}» → /opere/#${serieAnchor(nome)}`, () => {
      const key = seriePage(nome);
      assert.ok(key.startsWith(SERIE_PAGE));
      assert.equal(`serie-${key.slice(SERIE_PAGE.length)}`, serieAnchor(nome));
    });
  }
});

describe('«Collezione» in the artwork form', () => {
  const list = collezioniWithImplicit([entry('noi, DONNA.'), entry('Paesaggi')], [work('a', { collezione: 'Ritratti' })]);

  test('«Nessuna», then the collections in their order (implicit ones last)', () => {
    assert.deepEqual(collezioneChoices(list, ''), [
      { value: '', label: 'Nessuna' },
      { value: 'noi, DONNA.', label: 'noi, DONNA.' },
      { value: 'Paesaggi', label: 'Paesaggi' },
      { value: 'Ritratti', label: 'Ritratti' },
    ]);
  });

  test('the work keeps a name that is not in the list (and gets no second copy of one that is)', () => {
    assert.deepEqual(collezioneChoices(list, 'Vecchio nome').map((c) => c.value), ['', 'noi, DONNA.', 'Paesaggi', 'Ritratti', 'Vecchio nome']);
    assert.equal(collezioneChoices(list, ' Paesaggi ').length, 4);
    assert.equal(collezioneChoices([], '').length, 1);
  });
});

describe('«Collezione» with a different spelling of a collection’s name', () => {
  const list = collezioniWithImplicit([entry('noi, DONNA.'), entry('Paesaggi')], [work('a', { collezione: 'Ritratti' }), work('b', { collezione: 'RITRATTI' })]);

  for (const spelling of ['Noi, donna.', 'noi donna', 'noi,  DONNA.', '«nòi; DONNA!»', '  NOI, DONNA  ']) {
    test(`«${spelling}» shows «noi, DONNA.» selected, with no extra choice`, () => {
      assert.equal(collezioneValue(list, spelling), 'noi, DONNA.');
      assert.deepEqual(collezioneChoices(list, spelling).map((c) => c.value), ['', 'noi, DONNA.', 'Paesaggi', 'Ritratti']);
    });
  }

  test('an implicit collection too; a name that is no collection stays as it is; empty is «Nessuna»', () => {
    assert.deepEqual(list.map((c) => c.nome), ['noi, DONNA.', 'Paesaggi', 'Ritratti'], 'one «Ritratti» for both spellings');
    assert.equal(collezioneValue(list, 'ritratti'), 'Ritratti');
    assert.equal(collezioneValue(list, ' Vecchio nome '), 'Vecchio nome');
    assert.equal(collezioneValue(list, ''), '');
    assert.equal(collezioneValue(list, undefined), '');
  });
});

describe('unsaved drafts follow a collection renamed or deleted on this phone', () => {
  const edit = (collezione, base = '2023-01-01T00:00:00.000Z') => ({ base, fields: { titolo: 'Guardami', collezione, testo: 'Cambiato.' }, photos: [{ ref: './01.jpg' }] });
  const change = { slug: 'guardami', from: '2023-01-01T00:00:00.000Z', to: '2026-11-02T10:00:00.000Z' };

  test('followCollezione: the new name for any spelling of the old one, else unchanged', () => {
    assert.equal(followCollezione('noi, DONNA.', 'noi, DONNA.', 'Donne'), 'Donne');
    assert.equal(followCollezione('Noi donna', 'noi, DONNA.', 'Donne'), 'Donne');
    assert.equal(followCollezione('noi, DONNA.', 'noi, DONNA.', ''), '', 'deleted');
    assert.equal(followCollezione('Paesaggi', 'noi, DONNA.', 'Donne'), 'Paesaggi', 'another collection chosen on purpose');
    assert.equal(followCollezione('', 'noi, DONNA.', 'Donne'), '', '«Nessuna» chosen on purpose');
  });

  test('rebaseEdit: the edit moves to the new version and follows the name; its other changes stay', () => {
    const moved = rebaseEdit(edit('noi, DONNA.'), change, 'noi, DONNA.', 'Donne');
    assert.deepEqual(moved, { ...edit('Donne'), base: change.to });
    assert.deepEqual(rebaseEdit(edit('noi, DONNA.'), change, 'noi, DONNA.', ''), { ...edit(''), base: change.to }, 'after a delete');
  });

  test('rebaseEdit: a collection chosen on purpose is kept, the base still moves', () => {
    assert.deepEqual(rebaseEdit(edit('Paesaggi'), change, 'noi, DONNA.', 'Donne'), { ...edit('Paesaggi'), base: change.to });
    assert.deepEqual(rebaseEdit(edit(''), change, 'noi, DONNA.', 'Donne'), { ...edit(''), base: change.to });
  });

  test('rebaseEdit: an edit already out of date (another version) or nothing kept is left as it is', () => {
    const stale = edit('noi, DONNA.', '2022-05-05T00:00:00.000Z');
    assert.equal(rebaseEdit(stale, change, 'noi, DONNA.', 'Donne'), stale);
    assert.equal(rebaseEdit(null, change, 'noi, DONNA.', 'Donne'), null);
  });
});

test('the rename note counts the works', () => {
  assert.equal(renameNote(1), 'Il nome cambia anche nel suo quadro.');
  assert.equal(renameNote(4), 'Il nome cambia anche nei suoi 4 quadri.');
});
