// The admin's «Guida» (public/admin/js/guida-testi.js, shown by screens/guida.js): every topic is
// complete, its address is safe, the Italian is typeset like the rest of the admin, there is no
// technical jargon, and every admin label it quotes really exists, with exactly that text, in the
// admin's code (so the Guida cannot drift from the real screens). The «?» buttons and the links
// point to topics that exist.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDA, AIUTO, PAROLE_VIETATE, topicById } from '../../public/admin/js/guida-testi.js';

const JS = fileURLToPath(new URL('../../public/admin/js/', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(path.join(dir, n)).isDirectory() ? walk(path.join(dir, n)) : [path.join(dir, n)]));
const sources = new Map(walk(JS).filter((f) => f.endsWith('.js')).map((f) => [path.relative(JS, f), readFileSync(f, 'utf8')]));
// Where the admin's labels live: every module except the Guida's own content.
const adminCode = [...sources].filter(([name]) => name !== 'guida-testi.js').map(([, text]) => text).join('\n');

const TIPI = new Set(['primario', 'secondario', 'piccolo', 'pericolo', 'conferma', 'foto', 'strumento', 'copertina', 'fai-copertina', 'interruttore', 'etichetta', 'stato', 'sito', 'chiudi', 'frecce', 'icona']);
const SENZA_TESTO = new Set(['chiudi', 'frecce', 'icona']);

/** Every text of a step a reader sees. */
const stepTexts = (s) => [s.titolo, ...s.testo, ...(s.vedi || []).map((v) => v.testo).filter(Boolean)];
/** Every text of the Guida, with where it is. */
function* allTexts() {
  for (const t of GUIDA) {
    yield [`${t.id}: titolo`, t.titolo];
    yield [`${t.id}: descrizione`, t.descrizione];
    for (const [i, s] of t.passi.entries()) for (const text of stepTexts(s)) yield [`${t.id} passo ${i + 1}`, text];
  }
}
const quoted = (text) => [...text.matchAll(/«([^«»]+)»/g)].map((m) => m[1]);

describe('the Guida', () => {
  test('every topic has an id, a title, a description, an icon and at least 2 steps', () => {
    assert.ok(GUIDA.length >= 10);
    for (const t of GUIDA) {
      assert.ok(t.id && t.titolo && t.descrizione && t.icona, JSON.stringify(t.id));
      assert.ok(t.passi.length >= 2, `${t.id}: at least 2 steps`);
      for (const [i, s] of t.passi.entries()) {
        assert.ok(s.titolo, `${t.id} passo ${i + 1}: title`);
        assert.ok(s.testo.length >= 1 && s.testo.length <= 3, `${t.id} passo ${i + 1}: 1–3 short sentences or paragraphs`);
      }
    }
  });

  test('ids are unique and safe in an address (#/guida/<id>)', () => {
    const ids = GUIDA.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
      assert.equal(topicById(id).id, id);
    }
    assert.equal(topicById('nessuno'), null);
  });

  test('the icons exist in ui.js', () => {
    const icons = /const ICONS = \{([\s\S]*?)\n\};/.exec(sources.get('ui.js'))[1];
    const names = new Set([...icons.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]));
    for (const t of GUIDA) {
      assert.ok(names.has(t.icona), `${t.id}: icon ${t.icona}`);
      for (const s of t.passi) for (const v of s.vedi || []) if (v.icona) assert.ok(names.has(v.icona), `${t.id}: icon ${v.icona}`);
    }
  });

  test('Italian typography: ’ not \', « » not "…", … not ...', () => {
    for (const [where, text] of allTexts()) {
      assert.doesNotMatch(text, /'/, `${where}: ${text}`);
      assert.doesNotMatch(text, /"/, `${where}: ${text}`);
      assert.doesNotMatch(text, /\.\.\./, `${where}: ${text}`);
      assert.doesNotMatch(text, /\s{2,}|^\s|\s$/, `${where}: spaces in ${text}`);
      assert.equal(text.split('«').length, text.split('»').length, `${where}: «» in pairs`);
    }
  });

  test('no technical jargon', () => {
    for (const [where, text] of allTexts()) {
      for (const word of PAROLE_VIETATE) {
        assert.doesNotMatch(text, new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, 'iu'), `${where}: «${word}» in ${text}`);
      }
    }
  });

  test('pure portfolio: no prices or sales', () => {
    for (const [where, text] of allTexts()) assert.doesNotMatch(text, /(^|[^\p{L}])(prezz|vend|pagament|chf)|€/iu, `${where}: ${text}`);
  });

  test('what a step draws is a known kind, with its text quoted as a label', () => {
    for (const t of GUIDA) {
      for (const [i, s] of t.passi.entries()) {
        for (const v of s.vedi || []) {
          assert.ok(TIPI.has(v.tipo), `${t.id} passo ${i + 1}: tipo ${v.tipo}`);
          if (SENZA_TESTO.has(v.tipo)) continue;
          assert.ok(v.testo, `${t.id} passo ${i + 1}: ${v.tipo} needs a text`);
          assert.ok([...(s.tasti || []), ...(s.altri || [])].includes(v.testo), `${t.id} passo ${i + 1}: «${v.testo}» in tasti or altri`);
        }
      }
    }
  });

  test('every «…» of a step is declared: an admin label (tasti) or something else (altri)', () => {
    for (const t of GUIDA) {
      assert.deepEqual(quoted(t.titolo + t.descrizione), [], `${t.id}: no quoted labels in the menu`);
      for (const [i, s] of t.passi.entries()) {
        const declared = new Set([...(s.tasti || []), ...(s.altri || [])]);
        for (const text of [s.titolo, ...s.testo]) {
          for (const q of quoted(text)) {
            // «La chiave di accesso è scaduta…»: a message she reads quoted only up to where it matters
            const label = q.endsWith('…') && !declared.has(q) ? q.slice(0, -1) : q;
            assert.ok(declared.has(label), `${t.id} passo ${i + 1}: «${q}» is not in tasti or altri`);
          }
        }
        for (const label of [...(s.tasti || []), ...(s.altri || [])]) {
          assert.ok(stepTexts(s).some((text) => text.includes(label)), `${t.id} passo ${i + 1}: «${label}» is declared but not shown`);
        }
      }
    }
  });

  test('every admin label the Guida quotes is, verbatim, in the admin', () => {
    const missing = [];
    for (const t of GUIDA) {
      for (const s of t.passi) {
        for (const label of s.tasti || []) if (!adminCode.includes(label)) missing.push(`${t.id}: «${label}»`);
      }
    }
    assert.deepEqual(missing, []);
  });

  test('the ways into the Guida point at topics that exist', () => {
    for (const [key, id] of Object.entries(AIUTO)) assert.ok(topicById(id), `AIUTO.${key} → ${id}`);
    // every «?» of a screen uses a key of AIUTO
    let buttons = 0;
    for (const [name, text] of sources) {
      // helpButton('profilo') or helpButton(isNew ? 'nuova' : 'modifica')
      for (const [, args] of text.matchAll(/helpButton\(([^),{]+)/g)) {
        for (const [, key] of args.matchAll(/'([^']+)'/g)) {
          buttons += 1;
          assert.ok(key in AIUTO, `${name}: helpButton('${key}')`);
        }
      }
      for (const [, id] of text.matchAll(/#\/guida\/([a-z0-9-]+)/g)) assert.ok(topicById(id), `${name}: #/guida/${id}`);
    }
    assert.ok(buttons >= 4, 'the «?» of the work form (new, edit), Collezioni and Profilo');
    // the login, «Le mie opere» (button and first-time notice) link to the menu
    assert.match(sources.get('screens/login.js'), /href: '#\/guida' \}, icon\('help'\), 'Come si usa l’admin\?'/);
    assert.match(sources.get('screens/list.js'), /href: '#\/guida' \}, icon\('help'\), 'Guida'/);
    assert.match(sources.get('screens/list.js'), /'Non ricordi come si fa\? La Guida ti spiega tutto, passo per passo\.'/);
  });

  test('the form or the profile left with its «?» comes back as it was, not rebuilt from the phone', () => {
    // A photo still «Preparo…» is not in IndexedDB yet: a rebuilt form would lose it.
    const app = sources.get('app.js');
    const show = /function showGuida\([^)]*\) \{([\s\S]*?)\n\}/.exec(app)[1];
    assert.match(show, /currentView\.name === 'form' \|\| currentView\.name === 'profile'/);
    assert.match(show, /parked = \{ hash: previousHash, view: currentView/);
    const route = /function route\(\) \{([\s\S]*?)\n\}/.exec(app)[1];
    assert.match(route, /back\.hash === location\.hash && currentView && currentView\.name === 'guida'[\s\S]*?mount\(back\.view/);
    assert.match(/function resetState\(\) \{([\s\S]*?)\n\}/.exec(app)[1], /parked = null;/, 'a logout or an expired key forgets it');
  });

  test('an expired key while she reads the Guida shows the login without the Guida\'s address', () => {
    // else «Come si usa l’admin?» (#/guida) would not change the address and do nothing
    const expire = /function expire\(\) \{([\s\S]*?)\n\}/.exec(sources.get('app.js'))[1];
    assert.match(expire, /if \(currentRoute\(\)\.page === 'guida'\) history\.replaceState\(history\.state, '', location\.pathname \+ location\.search\);\n\s*showLogin/);
  });

  test('the Guida is routed before the login too', () => {
    const app = sources.get('app.js');
    const route = /function route\(\) \{([\s\S]*?)\n\}/.exec(app)[1];
    assert.ok(route.indexOf("page === 'guida'") < route.indexOf('if (!state.store)'), 'the Guida comes before the login check');
  });
});
