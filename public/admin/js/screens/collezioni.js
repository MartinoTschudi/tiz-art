/**
 * «Collezioni»: the collections (series) of the works, in the order of the site (the groups on
 * /opere/ and the sections of the home page), and the form of one collection.
 *
 *   #/collezioni          the list: name, period (or the years of its works), «N opere», «In home»; an
 *                         implicit collection (a name written only in the works, CONTRACTS.md 4.4) has
 *                         a hint; «Cambia l’ordine» mode with ↑/↓ and one «Salva l’ordine» (like list.js)
 *   #/collezione-nuova    a new collection
 *   #/collezione/<slug>   one collection: Nome · Periodo · Testo · In home, its works (tap = open the
 *                         work), «Elimina collezione»
 *
 * The form is short, so no draft is kept on the phone: the in-app back arrow (and a tap on one of its
 * works) asks before losing changes. A rename or a delete also rewrites the collection's works, in the
 * same commit (store.js saveCollezione / deleteCollezione).
 */
import { h, icon, picture, topbar, stickyBar, confirmSheet, toast, progress, siteButton, autoGrow } from '../ui.js';
import { LIMITS, cleanLine, cleanText, parseCollezioneForm, collezioneSlug, inCollezione, sameCollezione, sameCollezioneName } from '../model.js';
import { countLine } from './list.js';
import { saveProgress } from './form.js';
import { helpButton } from './guida.js';

/* ---------- helpers without DOM (tested in scripts/test/admin-collezioni.test.mjs) ---------- */

/** Prefix of a collection's key for app.sitePage: `serie:<slug>` = `<site>/opere/#serie-<slug>`. */
export const SERIE_PAGE = 'serie:';

/** app.sitePage key of the collection `nome` (its anchor on /opere/ is `serie-<slug>`). */
export function seriePage(nome) {
  return `${SERIE_PAGE}${collezioneSlug(nome)}`;
}

/** The works of the collection `nome` (any spelling of it), in the order given (the list's, i.e. the site's). */
export function worksOf(opere, nome) {
  return opere.filter((o) => inCollezione(o, nome));
}

/**
 * «2023», or «2022–2024» when the years differ, from the works that have a year; '' when none has.
 * What the site shows for a collection whose «Periodo» is empty (CONTRACTS.md 4.4).
 * @param {Array<{data: object}|object>} opere
 */
export function yearsOf(opere) {
  const years = opere.map((o) => (o.data || o).anno).filter((a) => Number.isInteger(a));
  if (!years.length) return '';
  const first = Math.min(...years);
  const last = Math.max(...years);
  return first === last ? String(first) : `${first}–${last}`;
}

/**
 * What the admin says about a collection: its works (all, and those on the site) and the period the
 * site shows (its own «Periodo», else the years of its published works).
 * @returns {{works: object[], published: object[], periodo: string}}
 */
export function collezioneSummary(collezione, opere) {
  const works = worksOf(opere, collezione.nome);
  const published = works.filter((o) => o.data.pubblicata);
  return { works, published, periodo: collezione.periodo || yearsOf(published) };
}

/** «Il nome cambia anche nei suoi 3 quadri.» (one: «nel suo quadro»). */
export function renameNote(count) {
  return count === 1 ? 'Il nome cambia anche nel suo quadro.' : `Il nome cambia anche nei suoi ${count} quadri.`;
}

/* ---------- shared bits ---------- */

/** Cover of the collection's first work on the site (else its first work), or the empty frame. */
function coverOf(app, summary, className) {
  const o = summary.published[0] || summary.works[0];
  return picture(o ? app.store.operaImageSources(o.slug, o.data.immagini && o.data.immagini[0]) : [], { className });
}

const collezioneHref = (nome) => `#/collezione/${encodeURIComponent(collezioneSlug(nome))}`;

/* ---------- «Collezioni»: the list ---------- */

/**
 * @param {object} app  app API: state, store, home, reload, saveCollezioniOrder
 */
export function renderCollezioni(app) {
  const { state } = app;
  let ordering = null; // names in the new order while «Cambia l’ordine» is active
  let movedNome = null;

  const live = h('p', { class: 'sr-only', role: 'status' }); // tells VoiceOver where a moved collection went
  const main = h('main', { class: 'content' });
  const bar = h('div');

  const list = () => state.data.collezioni.list;

  function row(c) {
    const s = collezioneSummary(c, state.data.opere);
    return h(
      'a',
      { class: `opera-row collezione-row${c.implicit ? ' is-implicit' : ''}`, href: collezioneHref(c.nome) },
      coverOf(app, s, 'thumb row-thumb'),
      h(
        'span',
        { class: 'row-body' },
        h('span', { class: 'row-title' }, c.nome),
        h('span', { class: 'row-meta' }, [s.periodo, countLine(s.works)].filter(Boolean).join(' · ')),
        c.implicit ? h('span', { class: 'row-hint' }, 'Non ancora sistemata: toccala per darle un testo.') : null,
        h(
          'span',
          { class: 'row-badges' },
          c.inHome ? h('span', { class: 'badge badge-home' }, icon('home'), 'In home') : null,
          s.published.length ? null : h('span', { class: 'badge badge-hidden' }, icon('eyeOff'), 'Non si vede sul sito'),
        ),
      ),
      icon('chevron', 'icon row-chevron'),
    );
  }

  const rowOf = (nome) => [...main.querySelectorAll('[data-nome]')].find((el) => el.dataset.nome === nome);

  function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= ordering.length) return;
    movedNome = ordering[index];
    const before = rowOf(movedNome);
    const oldTop = before ? before.getBoundingClientRect().top : null;
    [ordering[index], ordering[target]] = [ordering[target], ordering[index]];
    renderMain();
    live.textContent = `«${movedNome}» ora è al posto ${target + 1} di ${ordering.length}.`;
    // Keep the moved collection (and its arrows) under the finger, as in «Le mie opere».
    const moved = rowOf(movedNome);
    if (!moved) return;
    if (oldTop !== null) window.scrollBy(0, moved.getBoundingClientRect().top - oldTop);
    else moved.scrollIntoView({ block: 'nearest' });
    const again = moved.querySelector(delta < 0 ? '.move-up' : '.move-down');
    (again && !again.disabled ? again : moved.querySelector('.move-btn:not(:disabled)'))?.focus({ preventScroll: true });
  }

  function orderRow(c, index, total) {
    const s = collezioneSummary(c, state.data.opere);
    return h(
      'div',
      { class: `opera-row is-ordering${c.nome === movedNome ? ' is-moved' : ''}`, dataset: { nome: c.nome } },
      h('span', { class: 'row-pos', 'aria-hidden': 'true' }, String(index + 1)),
      coverOf(app, s, 'thumb row-thumb'),
      h(
        'span',
        { class: 'row-body' },
        h('span', { class: 'row-title' }, c.nome, c.inHome ? [icon('home', 'icon row-star row-home'), h('span', { class: 'sr-only' }, ' in home')] : null),
      ),
      h(
        'span',
        { class: 'move-btns' },
        h('button', {
          type: 'button', class: 'icon-btn move-btn move-up', disabled: index === 0,
          'aria-label': `Sposta «${c.nome}» più in alto`, onClick: () => move(index, -1),
        }, icon('up')),
        h('button', {
          type: 'button', class: 'icon-btn move-btn move-down', disabled: index === total - 1,
          'aria-label': `Sposta «${c.nome}» più in basso`, onClick: () => move(index, 1),
        }, icon('down')),
      ),
    );
  }

  function renderMain() {
    refreshBtn.classList.toggle('is-spinning', Boolean(state.loading));
    refreshBtn.setAttribute('aria-busy', String(Boolean(state.loading)));
    const all = list();
    const byName = new Map(all.map((c) => [c.nome, c]));
    const children = [];
    if (state.data.collezioni.problems.length) {
      children.push(
        h('div', { class: 'notice notice-warn', role: 'alert' },
          h('p', {}, 'Attenzione, il file delle collezioni ha un problema. Avvisa Martino:'),
          h('ul', {}, state.data.collezioni.problems.map((p) => h('li', {}, p)))),
      );
    }
    if (ordering) {
      // A reload meanwhile may have removed or added a collection: keep her order for the others.
      ordering = [...ordering.filter((n) => byName.has(n)), ...all.map((c) => c.nome).filter((n) => !ordering.includes(n))];
      children.push(
        h('p', { class: 'hint order-hint' }, 'Usa le frecce per spostare le collezioni. Sul sito appaiono in quest’ordine. Alla fine tocca «Salva l’ordine».'),
        h('div', { class: 'rows' }, ordering.map((n, i) => orderRow(byName.get(n), i, ordering.length))),
      );
    } else {
      children.push(
        h('p', { class: 'hint collezioni-hint' },
          'Una collezione è una serie di quadri. Sul sito, nella pagina «Opere», i quadri di ogni collezione stanno insieme, con il nome e il testo della collezione. L’ordine di questa lista è l’ordine sul sito.'),
        h(
          'div',
          { class: 'list-tools' },
          h('p', { class: 'list-count' }, all.length === 1 ? '1 collezione' : `${all.length} collezioni`),
          all.length > 1
            ? h('button', { type: 'button', class: 'btn btn-secondary btn-small', onClick: startOrdering }, icon('reorder'), 'Cambia l’ordine')
            : null,
        ),
        all.length
          ? h('div', { class: 'rows' }, all.map(row))
          : h('p', { class: 'empty' }, 'Ancora nessuna collezione. Tocca «Nuova collezione» per creare la prima.'),
      );
    }
    main.replaceChildren(...children);
    renderBar();
  }

  function renderBar() {
    if (ordering) {
      bar.replaceChildren(
        stickyBar(
          h('div', { class: 'bar-row' },
            h('button', { type: 'button', class: 'btn btn-secondary', onClick: cancelOrdering }, 'Annulla'),
            h('button', { type: 'button', class: 'btn btn-primary', onClick: saveOrdering }, icon('check'), 'Salva l’ordine')),
        ),
      );
    } else {
      bar.replaceChildren(
        stickyBar(h('a', { class: 'btn btn-primary btn-block btn-xl', href: '#/collezione-nuova' }, icon('plus'), 'Nuova collezione')),
      );
    }
  }

  function startOrdering() {
    ordering = list().map((c) => c.nome);
    movedNome = null;
    renderMain();
    window.scrollTo(0, 0);
  }

  function stopOrdering() {
    ordering = null;
    movedNome = null;
    renderMain();
  }

  const orderChanged = () => Boolean(ordering) && ordering.join('\n') !== list().map((c) => c.nome).join('\n');

  /** «Annulla» in «Cambia l’ordine»: asks first when collections were moved. */
  async function cancelOrdering() {
    if (orderChanged()) {
      const ok = await confirmSheet({
        title: 'Annullare il nuovo ordine?',
        text: 'Gli spostamenti che hai fatto non vengono salvati.',
        confirmLabel: 'Sì, annulla',
        cancelLabel: 'No, continua',
      });
      if (!ok) return;
    }
    stopOrdering();
  }

  async function saveOrdering() {
    if (!orderChanged()) return stopOrdering();
    if (await app.saveCollezioniOrder(ordering)) stopOrdering();
  }

  /** Leaving the screen with a moved order asks first, like «Annulla». Resolves true = leave. */
  async function mayLeave() {
    if (orderChanged()) {
      const ok = await confirmSheet({
        title: 'Uscire senza salvare l’ordine?',
        text: 'Gli spostamenti che hai fatto non vengono salvati.',
        confirmLabel: 'Esci senza salvare',
        cancelLabel: 'Continua',
      });
      if (!ok) return false;
      ordering = null;
    }
    return true;
  }

  /** The back arrow: «Le mie opere». */
  async function goBack() {
    if (await mayLeave()) app.home();
  }

  const refreshBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Ricarica le collezioni', onClick: () => app.reload({ manual: true }) }, icon('refresh'));
  const el = h(
    'div',
    { class: 'screen' },
    topbar({
      title: 'Collezioni', subtitle: 'Le mie opere', onBack: goBack, backLabel: 'Torna alle opere',
      actions: [helpButton('collezioni', { beforeLeave: mayLeave }), refreshBtn],
    }),
    main,
    bar,
    live,
  );
  renderMain();

  return { el, name: 'collezioni', update: renderMain, isDirty: orderChanged };
}

/* ---------- «Nuova collezione» / «Modifica collezione» ---------- */

const FIELDS = ['nome', 'periodo', 'testo'];

/**
 * @param {object} app  app API: state, store, back, onSaved, handleError, sitePage
 * @param {{collezione: {nome: string, periodo: string, testo: string, inHome: boolean, implicit?: true}|null}} opts
 *   collezione = the entry of load().collezioni.list (null = a new collection)
 */
export function renderCollezione(app, { collezione }) {
  const isNew = !collezione;
  const original = isNew ? null : collezione.nome; // the name when the form opened
  const base = isNew ? null : { ...collezione }; // the entry as the form opened it (conflict check)
  const works = isNew ? [] : worksOf(app.state.data.opere, original);
  const published = works.filter((o) => o.data.pubblicata);
  const form = {
    nome: isNew ? '' : collezione.nome,
    periodo: isNew ? '' : collezione.periodo,
    testo: isNew ? '' : collezione.testo,
    inHome: isNew ? false : collezione.inHome,
  };
  const errorEls = {};
  const sections = {};
  let closed = false; // saved, deleted or left on purpose: nothing to say when the screen goes

  /** The names of the other collections (a name with the same slug is refused, see parseCollezioneForm). */
  function taken() {
    const typed = cleanLine(form.nome);
    // An implicit collection's exact name may be taken over: that makes it an entry (store.saveCollezione).
    return app.state.data.collezioni.list
      .filter((c) => !(original !== null && sameCollezioneName(c.nome, original)) && !(c.implicit && c.nome === typed))
      .map((c) => c.nome);
  }

  /* ---------- fields ---------- */

  function showError(name, message) {
    const el = errorEls[name];
    el.textContent = message || '';
    el.hidden = !message;
    sections[name].classList.toggle('has-error', Boolean(message));
  }

  function field(name, label, control, { hint = '', optional = false, after = null } = {}) {
    errorEls[name] = h('p', { class: 'field-error', id: `err-${name}`, role: 'alert', hidden: true });
    control.setAttribute('aria-describedby', `err-${name}${hint ? ` hint-${name}` : ''}`);
    sections[name] = h(
      'section',
      { class: 'field', id: `field-${name}` },
      h('label', { class: 'label', for: control.id }, label, optional ? h('small', {}, ' (facoltativo)') : null),
      hint ? h('p', { class: 'hint', id: `hint-${name}` }, hint) : null,
      control,
      after,
      errorEls[name],
    );
    return sections[name];
  }

  function textInput(name, attrs, next) {
    const input = h('input', { id: `in-${name}`, name, class: 'input', value: form[name], enterkeyhint: 'next', autocomplete: 'off', ...attrs });
    input.addEventListener('input', () => {
      form[name] = input.value;
      showError(name, '');
      if (name === 'nome') updateRename();
    });
    // the keyboard's "Avanti" / Invio key moves to the next field (the form is not a <form>)
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      next().focus();
    });
    return input;
  }

  const nome = textInput('nome', { maxlength: String(LIMITS.collezione), placeholder: 'es. noi, DONNA.' }, () => periodo);
  const periodo = textInput('periodo', { maxlength: String(LIMITS.periodo), placeholder: 'es. 2023' }, () => testo);
  const testo = h('textarea', { id: 'in-testo', name: 'testo', class: 'input', rows: '5', maxlength: String(LIMITS.testoCollezione), value: form.testo });
  autoGrow(testo);
  // shown only near the limit (the box stops typing there anyway)
  const testoCount = h('p', { class: 'char-count' });
  const updateCount = () => {
    const left = LIMITS.testoCollezione - form.testo.length;
    testoCount.hidden = left > LIMITS.testoCollezione / 10;
    testoCount.textContent = left > 1 ? `Ancora ${left} caratteri` : left === 1 ? 'Ancora 1 carattere' : 'Hai raggiunto il massimo.';
  };
  testo.addEventListener('input', () => {
    form.testo = testo.value;
    showError('testo', '');
    updateCount();
  });
  updateCount();

  // A new name is written into every work of the collection too: say so while she types it.
  const renameEl = h('p', { class: 'notice rename-note', role: 'status', hidden: true });
  function updateRename() {
    const typed = cleanLine(form.nome);
    const renaming = !isNew && works.length > 0 && typed !== '' && typed !== original;
    renameEl.hidden = !renaming;
    renameEl.textContent = renaming ? renameNote(works.length) : '';
  }
  updateRename();

  const inHome = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id: 'in-inHome', checked: form.inHome, 'aria-labelledby': 'lbl-inHome', 'aria-describedby': 'hint-inHome' });
  inHome.addEventListener('change', () => {
    form.inHome = inHome.checked;
  });
  const inHomeRow = h(
    'section',
    { class: 'field' },
    h(
      'label',
      { class: 'switch-row', for: 'in-inHome' },
      h('span', { class: 'switch-text' },
        h('span', { class: 'switch-label', id: 'lbl-inHome' }, 'In home'),
        h('span', { class: 'hint', id: 'hint-inHome' }, 'Mostra questa collezione nella pagina iniziale, con alcuni dei suoi quadri.')),
      inHome,
    ),
  );

  /* ---------- its works (read only: a work joins a collection in its own form) ---------- */

  async function openWork(slug) {
    if (isDirty()) {
      const leave = await confirmSheet({
        title: 'Uscire senza salvare?',
        text: 'Le modifiche alla collezione andranno perse.',
        confirmLabel: 'Esci senza salvare',
        cancelLabel: 'Continua a modificare',
      });
      if (!leave) return;
    }
    closed = true;
    location.hash = `#/opera/${encodeURIComponent(slug)}`;
  }

  function workTile(o) {
    const titolo = o.data.titolo || o.slug;
    return h(
      'button',
      { type: 'button', class: `work-tile${o.data.pubblicata ? '' : ' is-hidden'}`, 'aria-label': `Apri «${titolo}»${o.data.pubblicata ? '' : ' (nascosta)'}`, onClick: () => openWork(o.slug) },
      picture(app.store.operaImageSources(o.slug, o.data.immagini && o.data.immagini[0]), { className: 'thumb work-thumb' }),
      h('span', { class: 'work-title', 'aria-hidden': 'true' }, titolo),
    );
  }

  let worksHint;
  if (isNew) worksHint = 'Dopo aver salvato, apri un quadro e scegli questa collezione in «Collezione».';
  else if (!works.length) worksHint = 'Ancora nessun quadro. Apri un quadro e scegli questa collezione in «Collezione».';
  else worksHint = 'Tocca un quadro per aprirlo. Per aggiungere o togliere un quadro, aprilo e cambia «Collezione».';
  const worksSection = h(
    'section',
    { class: 'field' },
    h('h2', { class: 'label' }, 'Quadri ', h('span', { class: 'field-count' }, isNew ? '' : countLine(works))),
    h('p', { class: 'hint' }, worksHint),
    works.length ? h('div', { class: 'work-grid' }, works.map(workTile)) : null,
  );

  /* ---------- validation & change detection ---------- */

  function validate() {
    const { fields, errors } = parseCollezioneForm(form, { taken: taken() });
    for (const name of FIELDS) showError(name, errors[name] || '');
    const first = FIELDS.find((n) => errors[n]);
    if (first) {
      sections[first].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      sections[first].querySelector('input, textarea').focus({ preventScroll: true });
      return null;
    }
    return fields;
  }

  function isDirty() {
    if (isNew) return Boolean(cleanLine(form.nome) || cleanLine(form.periodo) || cleanText(form.testo) || form.inHome);
    const { fields } = parseCollezioneForm(form);
    return !fields || !sameCollezione(fields, base);
  }

  /* ---------- save / delete ---------- */

  async function runSave(fields) {
    try {
      progress.show('Salvo…');
      const result = await app.store.saveCollezione({ nome: original, fields, base }, saveProgress);
      progress.hide();
      closed = true;
      app.onSaved(result);
    } catch (err) {
      progress.hide();
      app.handleError(err, () => runSave(fields));
    }
  }

  async function save() {
    const fields = validate();
    if (!fields) return;
    // An implicit collection is saved even unchanged: that adds it to the collections («sistemata»).
    if (!isNew && !collezione.implicit && !isDirty()) return toast('Nessuna modifica da salvare.');
    await runSave(fields);
  }

  async function runDelete() {
    try {
      progress.show('Elimino…');
      const result = await app.store.deleteCollezione(original, saveProgress);
      progress.hide();
      closed = true;
      app.onSaved(result);
    } catch (err) {
      progress.hide();
      app.handleError(err, runDelete);
    }
  }

  async function remove() {
    const ok = await confirmSheet({
      title: `Eliminare la collezione «${original}»?`,
      text: 'I quadri restano sul sito, senza collezione.',
      confirmLabel: 'Elimina la collezione',
      danger: true,
    });
    if (ok) await runDelete();
  }

  /** The in-app back arrow: asks before losing changes (nothing is kept on the phone for this form). */
  async function goBack() {
    if (isDirty()) {
      const leave = await confirmSheet({
        title: 'Uscire senza salvare?',
        text: isNew ? 'La nuova collezione non è ancora salvata.' : 'Le modifiche alla collezione andranno perse.',
        confirmLabel: 'Esci senza salvare',
        cancelLabel: 'Continua a modificare',
      });
      if (!leave) return;
    }
    closed = true;
    app.back();
  }

  /** Shown by the app when the screen is left another way (a back swipe): the changes are gone. */
  const leaving = () => (!closed && isDirty() ? 'Le modifiche alla collezione non sono state salvate.' : null);

  /* ---------- layout ---------- */

  // "Vedi sul sito" (its group on /opere/) when it has a work on the site; it waits for this phone's save.
  const siteLink = published.length ? h('div', { class: 'site-link-box' }) : null;
  function renderSiteLink() {
    if (siteLink) siteLink.replaceChildren(siteButton(app.sitePage(seriePage(original)), 'btn btn-ghost btn-small site-link'));
  }
  renderSiteLink();

  const el = h(
    'div',
    { class: 'screen' },
    topbar({
      title: isNew ? 'Nuova collezione' : original,
      subtitle: isNew ? 'Collezioni' : 'Modifica collezione',
      onBack: goBack,
      backLabel: 'Torna alle collezioni',
    }),
    h(
      'main',
      { class: 'content form' },
      !isNew && collezione.implicit
        ? h('div', { class: 'notice' },
            h('p', {}, 'Questa collezione per ora è solo un nome scritto nei quadri. Dalle un periodo e un testo, se vuoi, poi tocca «Salva».'))
        : null,
      siteLink,
      field('nome', 'Nome', nome, { hint: 'Il nome della serie, come lo vuoi vedere sul sito.', after: renameEl }),
      field('periodo', 'Periodo', periodo, { optional: true, hint: 'Per esempio 2023, oppure 2022–2024. Se lo lasci vuoto, il sito mostra gli anni dei suoi quadri.' }),
      field('testo', 'Testo', testo, { optional: true, hint: 'Due parole sulla serie: sul sito stanno sopra i suoi quadri. Per un nuovo paragrafo lascia una riga vuota.', after: testoCount }),
      inHomeRow,
      worksSection,
      isNew
        ? null
        : h('section', { class: 'field danger-zone' },
            h('button', { type: 'button', class: 'btn btn-danger-outline btn-block', onClick: remove }, icon('trash'), 'Elimina collezione')),
    ),
    stickyBar(h('button', { type: 'button', class: 'btn btn-primary btn-block btn-xl', onClick: save }, icon('check'), 'Salva')),
  );

  return { el, name: 'collezione', isDirty, leaving, onDeploy: renderSiteLink };
}
