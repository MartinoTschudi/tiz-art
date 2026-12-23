// Tests for the collections on the public site (src/components/lib/collezioni.ts), imported directly
// through Node's type stripping: grouping of the works by series (Opere, home, artwork page), the
// anchors and their slug rule (= the admin's), the period and the home note. No live content is read.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTE_MAX, groupBySerie, groupHeadingId, pageOrder, serieAnchor, serieNote, serieOf, seriePeriodo } from '../../src/components/lib/collezioni.ts';
import { collezioneSlug, collezioniWithImplicit, inCollezione } from '../../public/admin/js/model.js';

const SERIE = 'noi, DONNA.';
const TESTO = 'Sorellanza, coraggio, gioventù, istinto. Donne che chiudono gli occhi per guardarsi dentro.';

/** An `opere` entry as far as these rules read it. */
const opera = (id, collezione = '', anno = 2023) => ({ id, data: { collezione, anno } });
const entry = (nome, extra = {}) => ({ nome, periodo: '', testo: '', inHome: false, ...extra });
const ids = (list) => list.map((work) => work.id);

describe('serieAnchor', () => {
  test('the migrated series', () => {
    assert.equal(serieAnchor(SERIE), 'serie-noi-donna');
  });

  test('same slug as the admin (its route #/collezione/<slug>) for tricky names', () => {
    const names = [
      SERIE,
      'Gioventù',
      'L’attesa',
      '  Mari  ',
      'Ritratti 2022–2024',
      'Straße & Œuvre',
      'Ærø, Łódź, Þing',
      '¿?!',
      '«Donne» — "nel" sole',
      'Una collezione dal nome lunghissimo che supera di molto i sessanta caratteri del limite',
    ];
    for (const name of names) assert.equal(serieAnchor(name), `serie-${collezioneSlug(name.trim())}`, name);
    assert.equal(serieAnchor('¿?!'), 'serie-opera');
  });
});

describe('seriePeriodo', () => {
  test('one year, a span with an en dash, nothing without years', () => {
    assert.equal(seriePeriodo([2023, 2023, null]), '2023');
    assert.equal(seriePeriodo([2024, null, 2022, 2023]), '2022–2024');
    assert.equal(seriePeriodo([null, undefined]), '');
    assert.equal(seriePeriodo([]), '');
  });
});

describe('groupBySerie', () => {
  test('our data: one defined series and one work without', () => {
    const works = [opera('guardami', SERIE), opera('estasi', SERIE), opera('mucca', '', 2026)];
    const { serie, altre } = groupBySerie(works, [entry(SERIE, { periodo: '2023', testo: TESTO, inHome: true })]);
    assert.equal(serie.length, 1);
    assert.deepEqual(
      { ...serie[0], opere: ids(serie[0].opere) },
      { nome: SERIE, slug: 'noi-donna', anchor: 'serie-noi-donna', periodo: '2023', testo: TESTO, inHome: true, implicit: false, opere: ['guardami', 'estasi'] },
    );
    assert.deepEqual(ids(altre), ['mucca']);
  });

  test('defined in file order, then implicit names in the order of their first work', () => {
    const works = [opera('a', 'Mari'), opera('b', 'Volti'), opera('c', 'Fiori'), opera('d', 'Mari'), opera('e', 'Nuvole'), opera('f')];
    const { serie, altre } = groupBySerie(works, [entry('Volti'), entry('Fiori', { inHome: true })]);
    assert.deepEqual(serie.map((s) => s.nome), ['Volti', 'Fiori', 'Mari', 'Nuvole']);
    assert.deepEqual(serie.map((s) => s.implicit), [false, false, true, true]);
    assert.deepEqual(serie.map((s) => s.inHome), [false, true, false, false]);
    assert.deepEqual(ids(serie[2].opere), ['a', 'd'], 'works keep their display order');
    assert.deepEqual(ids(altre), ['f']);
  });

  test('a work belongs by its trimmed collezione; blank = no series', () => {
    const works = [opera('a', '  Mari '), opera('b', '   '), opera('c', 'Mari')];
    const { serie, altre } = groupBySerie(works, [entry('Mari')]);
    assert.deepEqual(serie.map((s) => [s.nome, ids(s.opere)]), [['Mari', ['a', 'c']]]);
    assert.deepEqual(ids(altre), ['b']);
  });

  test('a defined series without a published work is not shown', () => {
    const { serie } = groupBySerie([opera('a', 'Mari')], [entry('Paesaggi', { inHome: true }), entry('Mari')]);
    assert.deepEqual(serie.map((s) => s.nome), ['Mari']);
  });

  test('period: its own, else the years of its works, else empty', () => {
    const works = [opera('a', 'Mari', 2022), opera('b', 'Mari', 2024), opera('c', 'Volti', null), opera('d', 'Fiori', 2021)];
    const { serie } = groupBySerie(works, [entry('Mari'), entry('Volti'), entry('Fiori', { periodo: 'aprile – maggio 2023' })]);
    assert.deepEqual(serie.map((s) => s.periodo), ['2022–2024', '', 'aprile – maggio 2023']);
  });

  test('a work belongs by the slug of its collezione: other spellings join the defined series', () => {
    const spellings = ['Noi donna', 'noi donna!', 'NOI, DONNA.', 'noi,   DONNA.', 'nòi, dònna', '«noi» – donna'];
    const works = [opera('a', SERIE), ...spellings.map((name, i) => opera(`v${i}`, name))];
    const { serie, altre } = groupBySerie(works, [entry(SERIE)]);
    assert.equal(serie.length, 1);
    assert.deepEqual(
      { nome: serie[0].nome, anchor: serie[0].anchor, implicit: serie[0].implicit },
      { nome: SERIE, anchor: 'serie-noi-donna', implicit: false },
      'the defined name, its anchor, no "-2"',
    );
    assert.deepEqual(ids(serie[0].opere), ids(works));
    assert.deepEqual(altre, []);
    for (const work of works) assert.equal(serieOf(serie, work.id)?.anchor, 'serie-noi-donna', `${work.data.collezione}: the link of its artwork page`);
  });

  test('implicit names: one series per slug, named with the first spelling met', () => {
    const works = [opera('a', 'mari'), opera('b', 'Volti'), opera('c', 'Mari!'), opera('d', ' MARI ')];
    const { serie } = groupBySerie(works, []);
    assert.deepEqual(serie.map((s) => [s.nome, s.anchor, ids(s.opere)]), [
      ['mari', 'serie-mari', ['a', 'c', 'd']],
      ['Volti', 'serie-volti', ['b']],
    ]);
    const anchors = serie.map((s) => s.anchor);
    assert.equal(new Set(anchors).size, anchors.length);
  });

  test('the same groups as the admin lists (by slug, implicit ones named alike)', () => {
    const works = [opera('a', 'Ritratti'), opera('b', 'noi donna'), opera('c', 'RITRATTI'), opera('d', 'Fiori'), opera('e', 'fiori.')];
    const defined = [entry(SERIE), entry('Paesaggi')];
    const site = groupBySerie(works, defined).serie;
    const admin = collezioniWithImplicit(defined, works).filter((c) => works.some((w) => inCollezione(w, c.nome)));
    assert.deepEqual(site.map((s) => s.nome), admin.map((c) => c.nome));
    for (const s of site) {
      assert.deepEqual(ids(s.opere), works.filter((w) => inCollezione(w, s.nome)).map((w) => w.id), s.nome);
    }
  });

  test('no collections and no series: everything in altre', () => {
    const works = [opera('a'), opera('b')];
    assert.deepEqual(groupBySerie(works, []), { serie: [], altre: works });
    assert.deepEqual(groupBySerie([], [entry('Mari')]), { serie: [], altre: [] });
  });
});

describe('ids on /opere/', () => {
  test('a heading id never equals a section id («Senza» and «Senza titolo»)', () => {
    const names = ['Senza', 'Senza titolo', 'Altre', 'Altre opere', 'Titolo', 'Titolo serie', 'Serie', 'titolo serie senza'];
    const { serie } = groupBySerie(names.map((name, i) => opera(`w${i}`, name)), []);
    const sections = [...serie.map((s) => s.anchor), 'altre-opere'];
    const headings = sections.map(groupHeadingId);
    const all = [...sections, ...headings];
    assert.equal(new Set(all).size, all.length, all.join(', '));
    assert.equal(groupHeadingId('serie-senza'), 'titolo-serie-senza');
    assert.ok(sections.includes('serie-senza-titolo'), 'the id the old `${id}-titolo` heading of «Senza» had');
  });
});

describe('pageOrder', () => {
  test('every work once, group after group as on /opere/, the works without a series last', () => {
    const works = [opera('x'), opera('a', 'Mari'), opera('b', 'Volti'), opera('c', 'Mari'), opera('d', 'Nuova')];
    const defined = [{ nome: 'Volti', periodo: '', testo: '', inHome: false }, { nome: 'Mari', periodo: '', testo: '', inHome: false }];
    assert.deepEqual(pageOrder(groupBySerie(works, defined)).map(({ id }) => id), ['b', 'a', 'c', 'd', 'x']);
    assert.deepEqual(pageOrder(groupBySerie(works.slice(0, 1), defined)).map(({ id }) => id), ['x'], 'without any series: the display order');
  });
});

describe('serieOf', () => {
  test('the series of a work, undefined without one', () => {
    const { serie } = groupBySerie([opera('a', 'Mari'), opera('b')], []);
    assert.equal(serieOf(serie, 'a')?.nome, 'Mari');
    assert.equal(serieOf(serie, 'b'), undefined);
    assert.equal(serieOf(serie, 'missing'), undefined);
  });
});

describe('serieNote (the line under a series title on the home page)', () => {
  test('the first paragraph only, whitespace collapsed', () => {
    assert.equal(serieNote(TESTO), TESTO);
    assert.equal(serieNote('Prima riga\nseconda riga.\n\nSecondo paragrafo.'), 'Prima riga seconda riga.');
    assert.equal(serieNote('\r\n  Uno.\r\n\r\nDue.'), 'Uno.');
    assert.equal(serieNote(''), '');
    assert.equal(serieNote('   \n\n  '), '');
  });

  test(`over ${NOTE_MAX} characters: cut at a word with «…»`, () => {
    const long = `${'parola '.repeat(40)}fine.`;
    const note = serieNote(long);
    assert.ok([...note].length <= NOTE_MAX, note);
    assert.match(note, /parola…$/);
    assert.equal(serieNote('a'.repeat(NOTE_MAX)), 'a'.repeat(NOTE_MAX));
  });
});
