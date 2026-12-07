// Data rules of the admin (public/admin/js/model.js) against CONTRACTS.md section 4:
// slugs, parsing, validation, serialisation — and a round trip of the files of the test fixture.
// (The live src/content is NOT read here: the admin changes it every day and Deploy runs these tests;
// `npm run check:content` validates it, and only warns about formatting.)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as m from '../../public/admin/js/model.js';

const FIXTURE = fileURLToPath(new URL('./fixtures/repo/', import.meta.url));

const valid = () => ({
  titolo: 'Sorellanza',
  anno: 2023,
  larghezza: 120,
  altezza: 150,
  tecnica: 'Acrilico su tela',
  collezione: 'noi, DONNA.',
  colore: 'terracotta',
  testo: 'Primo paragrafo.\n\nSecondo paragrafo.',
  immagini: ['./01.jpg', './02-k2x9qa.jpg'],
  ordine: 120,
  inEvidenza: true,
  pubblicata: true,
  creataIl: '2023-09-23T12:00:00.000Z',
  aggiornataIl: '2023-09-23T12:00:00.000Z',
});

describe('slugs', () => {
  test('examples of the contract and the migrated works', () => {
    assert.equal(m.slugify('Gioventù'), 'gioventu');
    assert.equal(m.slugify('…e fuori piove'), 'e-fuori-piove');
    assert.equal(m.slugify('Guardami!'), 'guardami');
    assert.equal(m.slugify('Il coraggio di guardare oltre'), 'il-coraggio-di-guardare-oltre');
    assert.equal(m.slugify('Donna Sapiens'), 'donna-sapiens');
  });

  test('accents, apostrophes, symbols, special letters, empty titles', () => {
    assert.equal(m.slugify('Perché così? Sì!'), 'perche-cosi-si');
    assert.equal(m.slugify('L’attesa'), 'l-attesa');
    assert.equal(m.slugify("Dall'alba al tramonto"), 'dall-alba-al-tramonto');
    assert.equal(m.slugify('Straße & Œuvre — Ø'), 'strasse-oeuvre-o');
    assert.equal(m.slugify('«noi, DONNA.»'), 'noi-donna');
    assert.equal(m.slugify('2024'), '2024');
    assert.equal(m.slugify('   '), 'opera');
    assert.equal(m.slugify('…'), 'opera');
  });

  test('at most 60 characters, cut at a word boundary, always valid', () => {
    const long = 'Una lunghissima opera con un titolo che non finisce mai e poi mai davvero';
    const slug = m.slugify(long);
    assert.ok(slug.length <= 60);
    assert.equal(slug, 'una-lunghissima-opera-con-un-titolo-che-non-finisce-mai-e');
    assert.ok(m.isValidSlug(slug));
    assert.equal(m.slugify('a'.repeat(80)), 'a'.repeat(60));
  });

  test('made unique with -2, -3… (still ≤ 60 characters)', () => {
    assert.equal(m.uniqueSlug('sorellanza', []), 'sorellanza');
    assert.equal(m.uniqueSlug('sorellanza', ['sorellanza']), 'sorellanza-2');
    assert.equal(m.uniqueSlug('sorellanza', new Set(['sorellanza', 'sorellanza-2'])), 'sorellanza-3');
    const sixty = m.slugify('parola '.repeat(12));
    const unique = m.uniqueSlug(sixty, [sixty]);
    assert.ok(unique.length <= 60 && unique.endsWith('-2') && m.isValidSlug(unique));
  });

  test('every generated slug matches the contract pattern', () => {
    for (const title of ['A–B', '-x-', 'Ünïcödé', 'tre  spazi', 'ÉTÉ 2024', '1/2']) {
      assert.ok(m.isValidSlug(m.slugify(title)), title);
    }
  });
});

describe('what she types', () => {
  test('sizes: "100", "100,5", "100.5", "100 cm"; at most one decimal; 0 < x ≤ 1000', () => {
    assert.deepEqual(m.parseMisura('100'), { value: 100 });
    assert.deepEqual(m.parseMisura('100,5'), { value: 100.5 });
    assert.deepEqual(m.parseMisura('100.5'), { value: 100.5 });
    assert.deepEqual(m.parseMisura(' 120 cm '), { value: 120 });
    assert.deepEqual(m.parseMisura(''), { value: null });
    assert.deepEqual(m.parseMisura('1000'), { value: 1000 });
    for (const bad of ['100,55', '0', '0,0', '1000,1', '12a', '-5', '1e3', '100,']) {
      assert.ok(m.parseMisura(bad).error, bad);
    }
  });

  test('year: empty or 4 digits between 1900 and 2100', () => {
    assert.deepEqual(m.parseAnno('2024'), { value: 2024 });
    assert.deepEqual(m.parseAnno(''), { value: null });
    for (const bad of ['24', '1899', '2101', '20 24', 'duemila']) assert.ok(m.parseAnno(bad).error, bad);
  });

  test('texts: line ends, blank lines and spaces are tidied', () => {
    assert.equal(m.cleanText('  Uno.  \r\n\r\n\r\n\r\nDue.\rTre.\t \n'), 'Uno.\n\nDue.\nTre.');
    assert.equal(m.cleanText('a\u0000b'), 'ab');
    assert.equal(m.cleanLine('  Acrilico \n su   tela '), 'Acrilico su tela');
  });

  test('parseOperaForm: clean fields or Italian errors per field', () => {
    const ok = m.parseOperaForm({
      titolo: '  Nuova  opera ', anno: '2025', larghezza: '80,5', altezza: '', tecnica: ' Olio ', collezione: '',
      testo: 'Testo\r\n', inEvidenza: 1, pubblicata: true,
    });
    assert.deepEqual(ok.fields, {
      titolo: 'Nuova opera', anno: 2025, larghezza: 80.5, altezza: null, tecnica: 'Olio', collezione: '',
      colore: null, testo: 'Testo', inEvidenza: true, pubblicata: true,
    });
    const bad = m.parseOperaForm({ titolo: ' ', anno: '19', larghezza: 'x', altezza: '0', tecnica: '', collezione: '', testo: 'x'.repeat(5001) });
    assert.equal(bad.fields, null);
    assert.deepEqual(Object.keys(bad.errors).sort(), ['altezza', 'anno', 'larghezza', 'testo', 'titolo']);
    assert.match(bad.errors.titolo, /titolo/);
  });

  test('a work without a title: «Senza titolo n. N», N after the highest one used', () => {
    assert.equal(m.untitledName([]), 'Senza titolo n. 1');
    assert.equal(m.untitledName(['Estasi', 'Senza titolo n. 1', 'Senza titolo n. 4', 'Senza titolo n. 2']), 'Senza titolo n. 5');
    assert.equal(m.untitledName(['Senza titolo', 'Senza titolo n. 3 bis', 'senza titolo n. 9', null]), 'Senza titolo n. 1');
    assert.ok(m.isUntitledName('Senza titolo n. 12'));
    assert.ok(!m.isUntitledName('Senza titolo') && !m.isUntitledName('Senza titolo n. 3 bis') && !m.isUntitledName(null));
    const base = { titolo: '  ', anno: '2008', larghezza: '', altezza: '', tecnica: '', collezione: '', testo: '' };
    assert.equal(m.parseOperaForm(base, { untitled: 'Senza titolo n. 2' }).fields.titolo, 'Senza titolo n. 2');
    assert.equal(m.parseOperaForm({ ...base, titolo: 'Notturno' }, { untitled: 'Senza titolo n. 2' }).fields.titolo, 'Notturno');
    assert.deepEqual(Object.keys(m.parseOperaForm(base).errors), ['titolo'], 'without a fallback the title stays required');
    const name = m.untitledName(['Senza titolo n. 9']);
    assert.ok(name.length <= m.LIMITS.titolo && m.isValidSlug(m.slugify(name)));
    assert.equal(m.slugify(name), 'senza-titolo-n-10');
  });

  test('colore: one of the five names, or "" / missing = automatico (null)', () => {
    assert.deepEqual(m.COLORI, ['ocra', 'rosso', 'terracotta', 'ottanio', 'blu']);
    for (const name of m.COLORI) assert.deepEqual(m.parseColore(name), { value: name });
    for (const auto of ['', null, undefined]) assert.deepEqual(m.parseColore(auto), { value: null });
    for (const bad of ['verde', 'Ocra', ' ocra', 'auto', 0]) assert.ok(m.parseColore(bad).error, String(bad));
    const base = { titolo: 'T', anno: '', larghezza: '', altezza: '', tecnica: '', collezione: '', testo: '' };
    assert.equal(m.parseOperaForm({ ...base, colore: 'ottanio' }).fields.colore, 'ottanio');
    assert.equal(m.parseOperaForm({ ...base, colore: '' }).fields.colore, null);
    assert.equal(m.parseOperaForm(base).fields.colore, null, 'a draft kept by an older admin');
    assert.deepEqual(Object.keys(m.parseOperaForm({ ...base, colore: 'verde' }).errors), ['colore']);
  });

  test('formatMisure: "100 × 140 cm", decimal comma, only when both are set', () => {
    assert.equal(m.formatMisure(100, 140), '100 × 140 cm');
    assert.equal(m.formatMisure(100.5, 70), '100,5 × 70 cm');
    assert.equal(m.formatMisure(100, null), '');
  });
});

describe('validation (section 4.1 / 4.2)', () => {
  test('a valid artwork passes', () => {
    assert.deepEqual(m.validateOpera(valid()), []);
    assert.deepEqual(m.validateOpera({ ...valid(), anno: null, larghezza: null, altezza: null, tecnica: '', collezione: '', colore: null, testo: '' }), []);
    for (const colore of m.COLORI) assert.deepEqual(m.validateOpera({ ...valid(), colore }), [], colore);
  });

  test('every rule is enforced', () => {
    const cases = {
      titolo: ['', ' Spazio', 'x'.repeat(121), 3],
      anno: [1899, 2101, 2023.5, '2023'],
      larghezza: [0, -1, 1000.5, 12.34, '100', Infinity],
      tecnica: ['x'.repeat(121), null],
      collezione: ['x'.repeat(121)],
      colore: ['verde', '', 'Ocra', 1, undefined],
      testo: ['x'.repeat(5001)],
      immagini: [[], Array.from({ length: 9 }, (_, i) => `./0${i}.jpg`), ['01.jpg'], ['./sub/01.jpg'], ['./01.gif'], ['./Foto.JPG'], ['./01.jpg', './01.jpg']],
      ordine: [1.5, '10', null],
      inEvidenza: ['true', 1],
      pubblicata: [null],
      creataIl: ['2023-09-23', '2023-09-23T12:00:00+02:00', 'ieri'],
    };
    for (const [key, values] of Object.entries(cases)) {
      for (const v of values) assert.ok(m.validateOpera({ ...valid(), [key]: v }).length > 0, `${key} = ${JSON.stringify(v)}`);
    }
  });

  test('unknown and missing keys are refused (strict schema)', () => {
    assert.match(m.validateOpera({ ...valid(), prezzo: 100 }).join(), /sconosciuto «prezzo»/);
    const { ordine, ...missing } = valid();
    assert.match(m.validateOpera(missing).join(), /manca il campo «ordine»/);
    const { colore, ...old } = valid();
    assert.match(m.validateOpera(old).join(), /manca il campo «colore»/, 'the admin always writes colore');
    assert.ok(m.validateOpera(null).length);
  });

  test('normalizeOpera: a file saved before «colore» existed reads as colore null, nothing else changes', () => {
    const { colore, ...old } = valid();
    const read = m.normalizeOpera(old);
    assert.equal(read.colore, null);
    assert.deepEqual(m.validateOpera(read), []);
    assert.deepEqual({ ...read, colore: undefined }, { ...old, colore: undefined });
    assert.ok(!('colore' in old), 'the object read is not changed');
    const current = valid();
    assert.equal(m.normalizeOpera(current), current, 'a current file is returned as it is');
    assert.equal(m.normalizeOpera({ ...current, colore: 'verde' }).colore, 'verde', 'an invalid value is left for validateOpera');
    for (const notObject of [null, [], 'x']) assert.equal(m.normalizeOpera(notObject), notObject);
  });

  test('profile: motto ≤ 160, bio ≤ 8000, ritratto null or ./file, strict', () => {
    const p = { motto: 'Dialogo tra testa e cuore.', bio: 'Bio.', ritratto: null, aggiornatoIl: '2026-11-02T12:00:00.000Z' };
    assert.deepEqual(m.validateProfilo(p), []);
    assert.deepEqual(m.validateProfilo({ ...p, ritratto: './ritratto-ab12cd.jpg' }), []);
    for (const bad of [{ motto: 'x'.repeat(161) }, { bio: 'x'.repeat(8001) }, { ritratto: 'ritratto.jpg' }, { ritratto: './R.JPG' }, { aggiornatoIl: '' }, { extra: 1 }]) {
      assert.ok(m.validateProfilo({ ...p, ...bad }).length > 0, JSON.stringify(bad));
    }
  });
});

describe('serialisation', () => {
  test('documented key order, 2-space indent, trailing newline, unknown keys dropped', () => {
    const shuffled = Object.fromEntries(Object.entries({ ...valid(), extra: 'x' }).reverse());
    const text = m.serializeOpera(shuffled);
    assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
    assert.deepEqual(Object.keys(JSON.parse(text)), m.OPERA_KEYS);
    assert.equal(m.OPERA_KEYS.indexOf('colore'), m.OPERA_KEYS.indexOf('collezione') + 1, 'colore right after collezione');
    assert.match(text, /^\{\n {2}"titolo": "Sorellanza",\n {2}"anno": 2023,/);
    assert.match(text, /\n {2}"collezione": "noi, DONNA\.",\n {2}"colore": "terracotta",\n {2}"testo": /);
    assert.match(m.serializeOpera({ ...valid(), colore: null }), /\n {2}"colore": null,\n/, 'automatico is written as null');
    assert.ok(!text.includes('extra'));
    const p = m.serializeProfilo({ aggiornatoIl: '2026-11-02T12:00:00.000Z', ritratto: null, bio: 'b', motto: 'm' });
    assert.deepEqual(Object.keys(JSON.parse(p)), ['motto', 'bio', 'ritratto', 'aggiornatoIl']);
  });

  test('files written in the admin\'s format (test fixture) are valid and re-serialise byte for byte', () => {
    const dir = `${FIXTURE}src/content/opere`;
    const slugs = readdirSync(dir).filter((s) => existsSync(`${dir}/${s}/opera.json`));
    assert.ok(slugs.length > 0);
    const legacy = [];
    for (const slug of slugs) {
      assert.ok(m.isValidSlug(slug), slug);
      const text = readFileSync(`${dir}/${slug}/opera.json`, 'utf8');
      const data = JSON.parse(text);
      if (!('colore' in data)) legacy.push(slug); // saved by an older admin: valid once read (normalizeOpera)
      assert.deepEqual(m.validateOpera(m.normalizeOpera(data)), [], slug);
      assert.equal(m.serializeOpera(data), text, `${slug}/opera.json`);
      for (const ref of data.immagini) assert.ok(existsSync(`${dir}/${slug}/${m.imageRefName(ref)}`), `${slug}: ${ref}`);
    }
    assert.ok(legacy.length >= 1 && legacy.length < slugs.length, 'the fixture has works with and without colore');
    for (const slug of legacy) {
      const text = readFileSync(`${dir}/${slug}/opera.json`, 'utf8');
      const rewritten = m.serializeOpera(m.normalizeOpera(JSON.parse(text)));
      assert.equal(rewritten.replace('  "colore": null,\n', ''), text, `${slug}: the next save only adds "colore": null`);
      assert.match(rewritten, /"collezione": [^\n]*,\n {2}"colore": null,\n {2}"testo"/);
    }
    const profilo = readFileSync(`${FIXTURE}src/content/profilo/profilo.json`, 'utf8');
    assert.deepEqual(m.validateProfilo(JSON.parse(profilo)), []);
    assert.equal(m.serializeProfilo(JSON.parse(profilo)), profilo);
    const collezioni = readFileSync(`${FIXTURE}${m.COLLEZIONI_DIR}/${m.COLLEZIONI_FILE}`, 'utf8');
    assert.deepEqual(m.validateCollezioni(JSON.parse(collezioni)), []);
    assert.equal(m.serializeCollezioni(JSON.parse(collezioni)), collezioni);
  });
});

const collezioni = () => ({
  collezioni: [
    { nome: 'noi, DONNA.', periodo: '2023', testo: 'Sorellanza, coraggio.\n\nSecondo.', inHome: true },
    { nome: 'Paesaggi', periodo: '', testo: '', inHome: false },
  ],
  aggiornatoIl: '2026-12-07T12:00:00.000Z',
});

describe('collections (section 4.4)', () => {
  test('parseCollezioneForm: clean fields, or Italian errors per field', () => {
    const ok = m.parseCollezioneForm({ nome: '  noi,  DONNA. ', periodo: ' 2022–2024 ', testo: ' Uno.\r\n\r\n\r\nDue. ', inHome: 1 });
    assert.deepEqual(ok, { fields: { nome: 'noi, DONNA.', periodo: '2022–2024', testo: 'Uno.\n\nDue.', inHome: true }, errors: {} });
    assert.deepEqual(m.parseCollezioneForm({ nome: 'Paesaggi' }).fields, { nome: 'Paesaggi', periodo: '', testo: '', inHome: false }, 'period and text are optional');
    const bad = m.parseCollezioneForm({ nome: ' ', periodo: 'p'.repeat(41), testo: 't'.repeat(2001), inHome: false });
    assert.equal(bad.fields, null);
    assert.deepEqual(Object.keys(bad.errors).sort(), ['nome', 'periodo', 'testo']);
    assert.match(bad.errors.nome, /nome della collezione/);
    assert.match(m.parseCollezioneForm({ nome: 'x'.repeat(121) }).errors.nome, /120 caratteri/);
    assert.deepEqual(m.parseCollezioneForm({ nome: 'n'.repeat(120), periodo: 'p'.repeat(40), testo: 't'.repeat(2000) }).errors, {}, 'the limits themselves');
  });

  test('parseCollezioneForm: a name whose slug another collection has is refused', () => {
    const taken = ['noi, DONNA.', 'Paesaggi'];
    for (const nome of ['noi, DONNA.', 'Noi donna', '«noi, DONNA»', 'PAESAGGI!']) {
      assert.match(m.parseCollezioneForm({ nome }, { taken }).errors.nome, /già una collezione/, nome);
    }
    assert.deepEqual(m.parseCollezioneForm({ nome: 'Noi, DONNE' }, { taken }).errors, {});
    assert.deepEqual(m.parseCollezioneForm({ nome: 'Noi donna' }, { taken: ['Paesaggi'] }).errors, {}, 'its own old name is not passed');
  });

  test('a valid file passes; empty list and empty optional values too', () => {
    assert.deepEqual(m.validateCollezioni(collezioni()), []);
    assert.deepEqual(m.validateCollezioni({ collezioni: [], aggiornatoIl: '2026-12-07T12:00:00.000Z' }), []);
    const fifty = Array.from({ length: m.MAX_COLLEZIONI }, (_, i) => ({ nome: `${i} ${'n'.repeat(116)}`, periodo: 'p'.repeat(40), testo: 't'.repeat(2000), inHome: true }));
    assert.ok(fifty[0].nome.length <= m.LIMITS.collezione);
    assert.deepEqual(m.validateCollezioni({ ...collezioni(), collezioni: fifty }), []);
  });

  test('every rule is enforced, strict keys in the file and in each entry', () => {
    const entry = (over) => ({ ...collezioni(), collezioni: [{ ...collezioni().collezioni[0], ...over }] });
    const cases = {
      nome: ['', '   ', ' noi', 'noi ', 'x'.repeat(121), null, 3],
      periodo: ['p'.repeat(41), ' 2023', '2023 ', 2023, null],
      testo: ['t'.repeat(2001), null],
      inHome: ['true', 1, null, undefined],
    };
    for (const [key, values] of Object.entries(cases)) {
      for (const v of values) assert.ok(m.validateCollezioni(entry({ [key]: v })).length > 0, `${key} = ${JSON.stringify(v)}`);
    }
    assert.match(m.validateCollezioni(entry({ anno: 2023 })).join(), /sconosciuto «anno»/);
    assert.match(m.validateCollezioni({ ...collezioni(), extra: 1 }).join(), /sconosciuto «extra»/);
    const { aggiornatoIl, ...noDate } = collezioni();
    assert.match(m.validateCollezioni(noDate).join(), /manca il campo «aggiornatoIl»/);
    assert.ok(m.validateCollezioni({ ...collezioni(), aggiornatoIl: '2026-12-07' }).length);
    assert.ok(m.validateCollezioni({ ...collezioni(), collezioni: {} }).length);
    assert.ok(m.validateCollezioni({ ...collezioni(), collezioni: ['noi, DONNA.'] }).length);
    const many = Array.from({ length: m.MAX_COLLEZIONI + 1 }, (_, i) => ({ nome: `Serie ${i}`, periodo: '', testo: '', inHome: false }));
    assert.match(m.validateCollezioni({ ...collezioni(), collezioni: many }).join(), /al massimo 50/);
    for (const notObject of [null, [], 'x']) assert.ok(m.validateCollezioni(notObject).length);
  });

  test('two names with the same slug are refused (the slug is the address of the collection)', () => {
    const file = collezioni();
    file.collezioni[1].nome = 'Noi Donna';
    const problems = m.validateCollezioni(file);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /«Noi Donna».*stesso nome.*«noi, DONNA\.»/);
  });

  test('serialisation: key order in the file and in every entry, 2-space indent, trailing newline', () => {
    const shuffled = { aggiornatoIl: collezioni().aggiornatoIl, collezioni: collezioni().collezioni.map((c) => Object.fromEntries(Object.entries({ ...c, implicit: true }).reverse())) };
    const text = m.serializeCollezioni(shuffled);
    assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
    const parsed = JSON.parse(text);
    assert.deepEqual(Object.keys(parsed), m.COLLEZIONI_KEYS);
    for (const c of parsed.collezioni) assert.deepEqual(Object.keys(c), m.COLLEZIONE_KEYS, 'no implicit flag either');
    assert.match(text, /^\{\n {2}"collezioni": \[\n {4}\{\n {6}"nome": "noi, DONNA\.",\n {6}"periodo": "2023",/);
    assert.equal(m.serializeCollezioni({ collezioni: [], aggiornatoIl: 'x' }), '{\n  "collezioni": [],\n  "aggiornatoIl": "x"\n}\n');
  });

  test('slug, lookups, membership', () => {
    const list = collezioni().collezioni;
    assert.equal(m.collezioneSlug('noi, DONNA.'), 'noi-donna');
    assert.equal(m.collezioneSlug('Gioventù e Libertà'), 'gioventu-e-liberta');
    assert.equal(m.findCollezione(list, ' noi, DONNA. '), list[0], 'trimmed like a work’s collezione');
    assert.equal(m.findCollezione(list, ''), null);
    assert.equal(m.findCollezione(list, '   '), null);
    assert.equal(m.findCollezione(list, 'Ritratti'), null);
    assert.equal(m.findCollezioneBySlug(list, 'paesaggi'), list[1]);
    assert.equal(m.findCollezioneBySlug(list, 'ritratti'), null);
    assert.ok(m.inCollezione({ collezione: ' noi, DONNA.' }, 'noi, DONNA.'));
    assert.ok(m.inCollezione({ data: { collezione: 'noi, DONNA.' } }, 'noi, DONNA.'), '{ data } items too');
    assert.ok(!m.inCollezione({ collezione: '' }, ''));
    assert.ok(!m.inCollezione({ collezione: '' }, 'opera'), 'an empty name is no collection (its slug would be «opera»)');
    assert.ok(!m.inCollezione({ collezione: 'Paesaggi' }, 'noi, DONNA.'));
    assert.ok(m.sameCollezione(list[1], { ...list[1], implicit: true }));
    assert.ok(!m.sameCollezione(list[1], { ...list[1], inHome: true }));
    assert.ok(!m.sameCollezione(list[1], null));
  });

  // The rule of CONTRACTS.md 4.4: a work belongs to a collection by the slug of the name.
  const SPELLINGS = {
    'other capitals': 'Noi, donna.',
    'no punctuation': 'noi donna',
    'other punctuation': '«noi; DONNA!»',
    'inner spaces': 'noi,   DONNA.',
    'a line break inside': 'noi,\nDONNA.',
    'outer spaces': '  noi, DONNA.  ',
    'accents': 'nòi, DÒNNA.',
  };
  for (const [name, spelling] of Object.entries(SPELLINGS)) {
    test(`a different spelling belongs to the collection: ${name}`, () => {
      const list = collezioni().collezioni;
      assert.ok(m.inCollezione({ collezione: spelling }, 'noi, DONNA.'));
      assert.ok(m.sameCollezioneName(spelling, 'noi, DONNA.'));
      assert.equal(m.findCollezione(list, spelling), list[0]);
      assert.deepEqual(m.collezioniWithImplicit(list, [{ collezione: spelling }]), list, 'no implicit look-alike');
    });
  }

  test('collezioniWithImplicit: the file’s entries, then the names found only in the works, by first appearance', () => {
    const opere = [
      { data: { collezione: 'Ritratti' } },
      { data: { collezione: 'noi, DONNA.' } },
      { collezione: '' },
      { data: { collezione: ' Notturni ' } },
      { data: { collezione: 'Ritratti' } },
    ];
    assert.deepEqual(m.collezioniWithImplicit(collezioni().collezioni, opere), [
      ...collezioni().collezioni,
      { nome: 'Ritratti', periodo: '', testo: '', inHome: false, implicit: true },
      { nome: 'Notturni', periodo: '', testo: '', inHome: false, implicit: true },
    ]);
    assert.deepEqual(m.collezioniWithImplicit([], []), []);
  });

  test('collezioniWithImplicit: one implicit collection per slug, named with the first spelling met', () => {
    const opere = [
      { collezione: 'Ritratti' },
      { collezione: 'RITRATTI!' },
      { collezione: 'Noi Donna' }, // the defined «noi, DONNA.»
      { collezione: 'ritratti' },
      { collezione: 'Ritràtti  ' },
    ];
    const list = m.collezioniWithImplicit(collezioni().collezioni, opere);
    assert.deepEqual(list.map((c) => c.nome), ['noi, DONNA.', 'Paesaggi', 'Ritratti']);
    // every name of the list opens (its route is its slug) and finds exactly its works
    const slugs = list.map((c) => m.collezioneSlug(c.nome));
    assert.equal(new Set(slugs).size, slugs.length, 'no two collections share a slug');
    for (const c of list) assert.equal(m.findCollezioneBySlug(list, m.collezioneSlug(c.nome)), c);
    assert.equal(opere.filter((o) => m.inCollezione(o, 'Ritratti')).length, 4);
  });

  test('collezioniWithImplicit / normalizeCollezione: an entry with a missing or wrong value still opens', () => {
    const broken = [
      { nome: 'Senza testo', periodo: '2023', inHome: true },
      { nome: 'Senza periodo', testo: 'Testo.', inHome: 'sì' },
      { nome: 'Numeri', periodo: 2023, testo: null, inHome: 1, anno: 2023 },
      null,
      'Una stringa',
      { periodo: '2020' },
    ];
    assert.deepEqual(m.collezioniWithImplicit(broken, []), [
      { nome: 'Senza testo', periodo: '2023', testo: '', inHome: true },
      { nome: 'Senza periodo', periodo: '', testo: 'Testo.', inHome: false },
      { nome: 'Numeri', periodo: '', testo: '', inHome: false },
    ]);
    assert.deepEqual(m.usableCollezioni(undefined), []);
  });
});

describe('order, names, messages', () => {
  test('ordine ascending, ties by creataIl descending; new works go first', () => {
    const a = { ordine: 10, creataIl: '2023-01-01T00:00:00Z' };
    const b = { ordine: 10, creataIl: '2024-01-01T00:00:00Z' };
    const c = { ordine: 5, creataIl: '2020-01-01T00:00:00Z' };
    assert.deepEqual([a, b, c].sort(m.compareOpere), [c, b, a]);
    assert.equal(m.nextOrdine([10, 20, 30]), 0);
    assert.equal(m.nextOrdine([0, 20]), -10);
    assert.equal(m.nextOrdine([]), 10);
  });

  test('photo names: NN-xxxxxx.jpg and ritratto-xxxxxx.jpg, valid by the contract', () => {
    for (let i = 0; i < 50; i++) {
      const name = m.imageFileName(3);
      assert.match(name, /^03-[a-z0-9]{6}\.jpg$/);
      assert.ok(m.IMAGE_FILE_RE.test(name));
    }
    assert.equal(m.imageFileName(12, 'abcdef'), '12-abcdef.jpg');
    assert.match(m.portraitFileName(), /^ritratto-[a-z0-9]{6}\.jpg$/);
  });

  test('commit messages (Italian, as in section 7.4)', () => {
    assert.equal(m.commitMessage('create', 'Sorellanza'), 'opera: aggiunta «Sorellanza»');
    assert.equal(m.commitMessage('update', 'Sorellanza'), 'opera: modificata «Sorellanza»');
    assert.equal(m.commitMessage('delete', 'Sorellanza'), 'opera: eliminata «Sorellanza»');
    assert.equal(m.commitMessage('reorder'), 'opere: nuovo ordine');
    assert.equal(m.commitMessage('profilo'), 'profilo: aggiornato');
    assert.equal(m.commitMessage('create-collezione', 'noi, DONNA.'), 'collezione: aggiunta «noi, DONNA.»');
    assert.equal(m.commitMessage('update-collezione', 'noi, DONNA.'), 'collezione: modificata «noi, DONNA.»');
    assert.equal(m.commitMessage('delete-collezione', 'noi, DONNA.'), 'collezione: eliminata «noi, DONNA.»');
    assert.equal(m.commitMessage('reorder-collezioni'), 'collezioni: nuovo ordine');
  });
});
