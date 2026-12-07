/**
 * "Nuova opera" / "Modifica opera": one scrolling form.
 *   (existing work: Sul sito — «Vedi sul sito», In evidenza, Visibile) · Foto (1–8, each new one with
 *   «Raddrizza» and «Colori più vivi») · Titolo · Anno · Misure · Tecnica · Collezione (a choice among
 *   the collections, made in «Collezioni») · Testo · Colore della pennellata · (new work: In evidenza, Visibile)
 * plus, when editing, "Vedi sul sito" and "Elimina opera".
 *
 * The form state is a "draft" object. For a new work the app keeps it in memory and in IndexedDB
 * (drafts.js), so it survives going back, a reload or the phone closing the page. Unsaved changes
 * to an existing work are kept in IndexedDB too (app.persistEdit) and offered again when the work is
 * reopened: a back swipe, a reload or an expired key never throws them away.
 */
import { h, icon, topbar, stickyBar, confirmSheet, toast, progress, siteButton, autoGrow } from '../ui.js';
import {
  MAX_IMMAGINI, LIMITS, COLORI, parseOperaForm, parseMisura, formatNumber, untitledName, isUntitledName, findCollezione,
} from '../model.js';
import { workKey } from '../drafts.js';
import { existingPhoto, readyPhoto, newPhoto, releasePhoto, toSavePhoto, photosReady, canStraighten, isStraightened, restoreWhole, hasColours, canSwitchColours, setColours } from '../photos.js';
import { pickerButtons, photoMedia } from './photo-ui.js';
import { straightenScreen } from './straighten-ui.js';
import { helpButton } from './guida.js';

const FIELD_ORDER = ['foto', 'titolo', 'anno', 'larghezza', 'altezza', 'tecnica', 'collezione', 'testo', 'colore'];

/** Choices of «Colore della pennellata»: '' = Automatico (colore null), then COLORI. */
const COLORE_LABELS = { '': 'Automatico', ocra: 'Ocra', rosso: 'Rosso', terracotta: 'Terracotta', ottanio: 'Ottanio', blu: 'Blu' };

/** "Carico la foto 2 di 3…" while uploading, "Pubblico…" while committing (shared with profile.js). */
export function saveProgress(ev) {
  if (ev.phase === 'upload' && ev.total) {
    const text = ev.total === 1 ? 'Carico la foto…' : `Carico la foto ${Math.min(ev.done + 1, ev.total)} di ${ev.total}…`;
    progress.show(text, ev.done / ev.total);
  } else if (ev.phase === 'commit') progress.show('Pubblico…');
}

/** Form model for an existing work ({ slug, data }) or a new one (null). */
export function createDraft(opera) {
  const d = opera ? opera.data : null;
  return {
    slug: opera ? opera.slug : null,
    fields: {
      titolo: d ? d.titolo : '',
      anno: d ? (d.anno == null ? '' : String(d.anno)) : String(new Date().getFullYear()),
      larghezza: d && d.larghezza != null ? formatNumber(d.larghezza) : '',
      altezza: d && d.altezza != null ? formatNumber(d.altezza) : '',
      tecnica: d ? d.tecnica : '',
      collezione: d ? d.collezione : '',
      colore: d && d.colore ? d.colore : '', // '' = Automatico
      testo: d ? d.testo : '',
      inEvidenza: d ? d.inEvidenza : false,
      pubblicata: d ? d.pubblicata : true,
    },
    photos: d ? d.immagini.map(existingPhoto) : [],
    onPhotosChange: null,
  };
}

/** New-work draft restored from IndexedDB. */
export function draftFromStored(stored) {
  const draft = createDraft(null);
  Object.assign(draft.fields, stored.fields);
  draft.photos = (stored.photos || []).filter((p) => p && p.blob && p.preview).map(readyPhoto);
  return draft;
}

/** What is stored in IndexedDB for a new work (only photos already prepared). */
export function draftToStored(draft) {
  return {
    fields: { ...draft.fields },
    photos: draft.photos.filter((p) => p.kind === 'new' && p.status === 'ready').map((p) => p.result),
  };
}

/**
 * Unsaved changes to an existing work, for IndexedDB: the fields, the photos in order (existing ones
 * as { ref }, new ones once prepared) and `base`, the version they started from.
 */
export function editToStored(draft, base) {
  return {
    base,
    fields: { ...draft.fields },
    photos: draft.photos
      .filter((p) => p.kind === 'existing' || p.status === 'ready')
      .map((p) => (p.kind === 'existing' ? { ref: p.ref } : p.result)),
  };
}

/** Draft of an existing work with the changes kept in IndexedDB (see editToStored). */
export function editFromStored(opera, stored) {
  const draft = createDraft(opera);
  Object.assign(draft.fields, stored.fields);
  draft.photos = (stored.photos || [])
    .map((p) => (p && p.ref ? existingPhoto(p.ref) : p && p.blob && p.preview ? readyPhoto(p) : null))
    .filter(Boolean);
  return draft;
}

/** True when a new-work draft contains something worth keeping. */
export function draftHasContent(draft) {
  if (!draft) return false;
  const f = draft.fields;
  return Boolean(
    draft.photos.length || f.titolo.trim() || f.larghezza.trim() || f.altezza.trim() || f.tecnica.trim() ||
      f.collezione.trim() || f.testo.trim(),
  );
}

/** Frees the memory of the photos of a draft that is thrown away. */
export function releaseDraft(draft) {
  if (!draft) return;
  draft.photos.forEach(releasePhoto);
  draft.photos = [];
  draft.onPhotosChange = null;
}

/**
 * What «Collezione» shows for a work's `collezione` (trimmed): the name of the collection of `list`
 * it belongs to (the same slug, CONTRACTS.md 4.4), so «Noi, donna» shows «noi, DONNA.» selected and
 * saving writes that name; a value that is no collection stays as it is.
 */
export function collezioneValue(list, current = '') {
  const own = String(current ?? '').trim();
  const found = own ? findCollezione(list, own) : null;
  return found ? found.nome : own;
}

/**
 * Choices of «Collezione»: «Nessuna» (''), then the collections in their order (defined and implicit,
 * load().collezioni.list), then the work's own value when it is none of them, not even spelt
 * differently (e.g. a draft written before its collection was deleted), so opening and saving a work
 * never drops it by itself.
 * @returns {Array<{value: string, label: string}>}
 */
export function collezioneChoices(list, current = '') {
  const names = list.map((c) => c.nome);
  const own = collezioneValue(list, current);
  return [
    { value: '', label: 'Nessuna' },
    ...names.map((nome) => ({ value: nome, label: nome })),
    ...(own && !names.includes(own) ? [{ value: own, label: own }] : []),
  ];
}

/** Sorted distinct non-empty values of a field over all works (for the suggestions). */
function suggestions(opere, key) {
  return [...new Set(opere.map((o) => (o.data[key] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
}

/**
 * @param {object} app   app API: state, store, back, onSaved, handleError, persistDraft, persistEdit,
 *                       discardDraft, discardEdit, sitePage
 * @param {{opera: {slug: string, data: object}|null, draft: object, restored?: boolean}} opts
 *   restored: the draft comes from IndexedDB (new work, or unsaved changes to this work)
 */
export function renderForm(app, { opera, draft, restored = false }) {
  const isNew = !opera;
  const opere = app.state.data.opere;
  /** The collections as loaded now (a reload while the form is open may change them). */
  const collezioniList = () => (app.state.data && app.state.data.collezioni ? app.state.data.collezioni.list : []);
  const base = isNew ? null : opera.data.aggiornataIl; // the version this form started from
  // The title this work gets if she leaves «Titolo» empty: a work already called «Senza titolo n. N»
  // keeps its name, any other gets the next number (shown in the hint; store.saveOpera picks the
  // number again from the works at the commit, so it is never pinned in the draft).
  const untitled = !isNew && isUntitledName(opera.data.titolo)
    ? opera.data.titolo
    : untitledName(opere.filter((o) => isNew || o.slug !== opera.slug).map((o) => o.data.titolo));
  const errorEls = {};
  const sections = {};
  let closed = false; // saved, deleted or thrown away: nothing left to keep

  /* ---------- helpers ---------- */

  const changed = () => {
    if (isNew) app.persistDraft();
    else app.persistEdit(workKey(opera.slug), () => (!closed && isDirty() ? editToStored(draft, base) : null));
  };

  function showError(name, message) {
    const el = errorEls[name];
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
    sections[name].classList.toggle('has-error', Boolean(message));
  }

  function errorEl(name) {
    errorEls[name] = h('p', { class: 'field-error', id: `err-${name}`, role: 'alert', hidden: true });
    return errorEls[name];
  }

  /** <section> for one field: label, optional hint, control (+ `after`, e.g. a counter), error line. */
  function field(name, label, control, { hint = '', optional = false, after = null } = {}) {
    control.setAttribute('aria-describedby', `err-${name}${hint ? ` hint-${name}` : ''}`);
    sections[name] = h(
      'section',
      { class: 'field', id: `field-${name}` },
      h('label', { class: 'label', for: control.id }, label, optional ? h('small', {}, ' (facoltativo)') : null),
      hint ? h('p', { class: 'hint', id: `hint-${name}` }, hint) : null,
      control,
      after,
      errorEl(name),
    );
    return sections[name];
  }

  /** The keyboard's "Avanti" / Invio key moves to the next field (the form is not a <form>). */
  function nextOnEnter(input, name) {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const next = FIELD_ORDER.slice(FIELD_ORDER.indexOf(name) + 1).map((n) => document.getElementById(`in-${n}`)).find(Boolean);
      if (next) next.focus();
      else input.blur();
    });
  }

  function textInput(name, attrs = {}) {
    const input = h('input', { id: `in-${name}`, name, class: 'input', value: draft.fields[name], enterkeyhint: 'next', ...attrs });
    input.addEventListener('input', () => {
      draft.fields[name] = input.value;
      showError(name, '');
      changed();
    });
    nextOnEnter(input, name);
    return input;
  }

  /* ---------- photos ---------- */

  const photoGrid = h('div', { class: 'photo-grid' });
  const photoCount = h('span', { class: 'field-count' });
  const straightenHint = h('p', { class: 'hint photo-hint', hidden: true }, 'Si vede il muro, o il quadro è un po’ storto? Tocca «Raddrizza» sulla foto del quadro intero. Per le foto dei dettagli non serve.');
  const onlineHint = h('p', { class: 'hint photo-hint', hidden: true }, 'Per raddrizzare una foto già online, aggiungila di nuovo, tocca «Raddrizza» sulla nuova e togli la vecchia con ×. Se era la copertina, tocca «Fai copertina» sulla nuova.');
  const picker = pickerButtons({ multiple: true, onFiles: addFiles });

  function addFiles(files) {
    const room = MAX_IMMAGINI - draft.photos.length;
    if (room <= 0) return toast(`Puoi aggiungere al massimo ${MAX_IMMAGINI} foto.`);
    if (files.length > room) toast(`Al massimo ${MAX_IMMAGINI} foto: ho aggiunto solo le prime ${room}.`);
    for (const file of files.slice(0, room)) {
      draft.photos.push(newPhoto(file, () => draft.onPhotosChange && draft.onPhotosChange(), { colours: true }));
    }
    showError('foto', '');
    renderPhotos();
  }

  /** «×»: asks first, like every other way of losing something in the admin. */
  async function removePhoto(photo) {
    const ok = await confirmSheet({
      title: 'Togliere questa foto?',
      text: isNew ? 'Se ti serve ancora, dovrai sceglierla di nuovo.' : 'Sul sito cambia solo quando tocchi «Salva».',
      confirmLabel: 'Togli la foto',
      cancelLabel: 'No, tienila',
      danger: true,
    });
    if (!ok || !draft.photos.includes(photo)) return;
    releasePhoto(photo);
    draft.photos = draft.photos.filter((p) => p !== photo);
    renderPhotos();
    changed();
  }

  function makeCover(photo) {
    draft.photos = [photo, ...draft.photos.filter((p) => p !== photo)];
    renderPhotos();
    changed();
  }

  /** The canvas' size in cm when she has written both measurements (they help «Raddrizza» get the shape right). */
  function measures() {
    const larghezza = parseMisura(draft.fields.larghezza);
    const altezza = parseMisura(draft.fields.altezza);
    return !larghezza.error && !altezza.error && larghezza.value && altezza.value ? { larghezza: larghezza.value, altezza: altezza.value } : null;
  }

  /** Focus goes back to the photo's own control (the tiles are rebuilt on every change). */
  function focusTile(photo, selector = '.tile-straighten') {
    const tile = [...photoGrid.children].find((el) => el.dataset.key === photo.key);
    const target = tile && (tile.querySelector(`${selector}:not(:disabled)`) || tile.querySelector('.tile-straighten:not(:disabled)'));
    if (target) target.focus({ preventScroll: true });
  }

  /** «Raddrizza»: she marks the corners of the canvas and keeps the flat picture, or leaves the photo as it was. */
  async function straighten(photo) {
    const outcome = await straightenScreen(photo, { measures: measures() });
    if (outcome) {
      renderPhotos();
      changed();
      if (outcome === 'kept') toast('Foto raddrizzata.');
    }
    focusTile(photo);
  }

  /** A new picture is being made for the photo: its tile shows it, then the result (or why not). */
  async function remaking(photo, task, done, focus) {
    const run = task();
    renderPhotos();
    try {
      await run;
      if (done) toast(done);
    } catch (err) {
      toast(`${err.message || 'Non è stato possibile cambiare la foto.'} La foto è rimasta com’era.`, { type: 'error', duration: 7000 });
    }
    renderPhotos();
    changed();
    focusTile(photo, focus);
  }

  function wholePhoto(photo) {
    remaking(photo, () => restoreWhole(photo), 'La foto non è più raddrizzata.');
  }

  function switchColours(photo, on) {
    remaking(photo, () => setColours(photo, on), null, '.tile-colours input');
  }

  /** «Colori più vivi»: a switch under the photo, on by default. */
  function coloursSwitch(photo, n) {
    const id = `colori-${photo.key}`;
    const shown = photo.busy && photo.wantColours !== undefined ? photo.wantColours : hasColours(photo);
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch switch-sm', id, checked: shown, disabled: Boolean(photo.busy) || !canSwitchColours(photo), 'aria-label': `Colori più vivi per la foto ${n}` });
    input.addEventListener('change', () => switchColours(photo, input.checked));
    return h('label', { class: 'tile-colours', for: id }, h('span', {}, 'Colori più vivi'), input);
  }

  function photoTile(photo, index) {
    const n = index + 1;
    const sources = photo.kind === 'existing' ? app.store.operaImageSources(draft.slug, photo.ref) : [];
    return h(
      'div',
      { class: `photo-tile${index === 0 ? ' is-cover' : ''}`, dataset: { key: photo.key } },
      h(
        'div',
        { class: 'tile-frame' }, // the picture with the buttons that sit on it
        photoMedia(photo, sources, `Foto ${n}`),
        h('button', { type: 'button', class: 'tile-remove', 'aria-label': `Togli la foto ${n}`, onClick: () => removePhoto(photo) }, icon('close')),
        // The current cover reads "★ Copertina"; on the others the action is a verb, so not every photo says "Copertina".
        index === 0
          ? h('span', { class: 'tile-badge' }, icon('star'), 'Copertina')
          : h('button', { type: 'button', class: 'tile-cover', 'aria-label': `Usa la foto ${n} come copertina`, onClick: () => makeCover(photo) }, 'Fai copertina'),
      ),
      canStraighten(photo)
        ? h(
            'div',
            { class: 'tile-tools' },
            h('button', { type: 'button', class: 'tile-straighten', 'aria-label': `Raddrizza la foto ${n}`, disabled: Boolean(photo.busy), onClick: () => straighten(photo) }, icon('straighten'), 'Raddrizza'),
            coloursSwitch(photo, n),
            isStraightened(photo)
              ? h('button', { type: 'button', class: 'tile-whole', 'aria-label': `Togli il raddrizzamento alla foto ${n}`, disabled: Boolean(photo.busy), onClick: () => wholePhoto(photo) }, 'Togli il raddrizzamento')
              : null,
          )
        : null,
    );
  }

  /** A tile drawn while its photo is busy is drawn again when the photo is free (whoever started the work). */
  const watched = new WeakSet();
  function watchBusy() {
    for (const p of draft.photos) {
      if (!p.busy || watched.has(p.busy)) continue;
      watched.add(p.busy);
      p.busy.then(() => {
        if (!closed && draft.photos.includes(p)) {
          renderPhotos();
          changed();
        }
      });
    }
  }

  function renderPhotos() {
    photoGrid.replaceChildren(...draft.photos.map(photoTile));
    photoGrid.hidden = draft.photos.length === 0;
    straightenHint.hidden = !draft.photos.some(canStraighten);
    onlineHint.hidden = !draft.photos.some((p) => p.kind === 'existing');
    photoCount.textContent = `${draft.photos.length}/${MAX_IMMAGINI}`;
    picker.setDisabled(draft.photos.length >= MAX_IMMAGINI);
    watchBusy();
  }
  draft.onPhotosChange = () => {
    renderPhotos();
    changed();
  };

  sections.foto = h(
    'section',
    { class: 'field', id: 'field-foto' },
    h('h2', { class: 'label' }, 'Foto ', photoCount),
    h('p', { class: 'hint' }, 'Da 1 a 8 foto. La prima è la copertina (★): con «Fai copertina» scegli un’altra foto.'),
    photoGrid, // the paintings first, then the buttons to add more
    straightenHint,
    onlineHint,
    picker.el,
    errorEl('foto'),
  );

  /* ---------- fields ---------- */

  const titolo = textInput('titolo', { maxlength: String(LIMITS.titolo), autocapitalize: 'sentences' });
  const anno = textInput('anno', { inputmode: 'numeric', pattern: '[0-9]*', maxlength: '4', autocomplete: 'off' });
  const larghezza = textInput('larghezza', { inputmode: 'decimal', autocomplete: 'off', placeholder: 'es. 100' });
  const altezza = textInput('altezza', { inputmode: 'decimal', autocomplete: 'off', placeholder: 'es. 140' });
  const tecnica = textInput('tecnica', { list: 'list-tecnica', maxlength: String(LIMITS.tecnica), autocapitalize: 'sentences', placeholder: 'es. Acrilico su tela' });
  // A different spelling of a collection's name shows that collection (saving writes its name).
  const collezioneNow = collezioneValue(collezioniList(), draft.fields.collezione);
  const collezione = h(
    'select',
    { id: 'in-collezione', name: 'collezione', class: 'input', value: collezioneNow },
    collezioneChoices(collezioniList(), collezioneNow).map((c) => h('option', { value: c.value }, c.label)),
  );
  collezione.addEventListener('change', () => {
    draft.fields.collezione = collezione.value;
    showError('collezione', '');
    changed();
  });
  const testo = h('textarea', { id: 'in-testo', name: 'testo', class: 'input', rows: '7', maxlength: String(LIMITS.testo), value: draft.fields.testo });
  autoGrow(testo);
  // shown only near the limit (the box stops typing there anyway)
  const testoCount = h('p', { class: 'char-count' });
  const updateCount = () => {
    const left = LIMITS.testo - draft.fields.testo.length;
    testoCount.hidden = left > LIMITS.testo / 10;
    testoCount.textContent = left > 1 ? `Ancora ${left} caratteri` : left === 1 ? 'Ancora 1 carattere' : 'Hai raggiunto il massimo.';
  };
  testo.addEventListener('input', () => {
    draft.fields.testo = testo.value;
    showError('testo', '');
    updateCount();
    changed();
  });
  updateCount();

  const datalist = (id, values) => h('datalist', { id }, values.map((v) => h('option', { value: v })));

  /** «Colore della pennellata»: six radio buttons drawn as big swatches with their names. */
  function colorePicker() {
    // Anything but a known colour (e.g. null from an old draft) shows, and saves, as Automatico.
    const current = COLORI.includes(draft.fields.colore) ? draft.fields.colore : '';
    draft.fields.colore = current;
    const options = ['', ...COLORI].map((value) => {
      const id = `in-colore-${value || 'auto'}`;
      const input = h('input', { type: 'radio', name: 'colore', id, value, class: 'swatch-input', checked: value === current });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        draft.fields.colore = value;
        showError('colore', '');
        changed();
      });
      return h(
        'label',
        { class: 'swatch', for: id },
        input,
        h(
          'span',
          { class: 'swatch-face' },
          h('span', { class: `swatch-chip swatch-${value || 'auto'}`, 'aria-hidden': 'true' }, icon('check', 'icon swatch-check')),
          h('span', { class: 'swatch-name' }, COLORE_LABELS[value]),
        ),
      );
    });
    sections.colore = h(
      'fieldset',
      { class: 'field swatch-field', id: 'field-colore', 'aria-describedby': 'hint-colore err-colore' },
      h('legend', { class: 'label' }, 'Colore della pennellata'),
      h('p', { class: 'hint', id: 'hint-colore' }, 'È il colore della pennellata dietro al quadro, sul sito. Se non sai, lascia «Automatico».'),
      h('div', { class: 'swatches' }, options),
      errorEl('colore'),
    );
    return sections.colore;
  }

  function toggle(name, label, hint) {
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'switch', id: `in-${name}`, checked: draft.fields[name], 'aria-labelledby': `lbl-${name}`, 'aria-describedby': `hint-${name}` });
    input.addEventListener('change', () => {
      draft.fields[name] = input.checked;
      changed();
    });
    return h(
      'label',
      { class: 'switch-row', for: `in-${name}` },
      h('span', { class: 'switch-text' }, h('span', { class: 'switch-label', id: `lbl-${name}` }, label), h('span', { class: 'hint', id: `hint-${name}` }, hint)),
      input,
    );
  }

  const misure = h(
    'section',
    { class: 'field' },
    h('h2', { class: 'label' }, 'Misure in cm ', h('small', {}, '(facoltative)')),
    h('p', { class: 'hint' }, 'Larghezza × altezza, per esempio 100 e 140. Si vedono sul sito solo se ci sono tutte e due.'),
    h(
      'div',
      { class: 'two-cols' },
      field('larghezza', 'Larghezza', larghezza),
      field('altezza', 'Altezza', altezza),
    ),
  );

  /* ---------- validation & change detection ---------- */

  function validate() {
    const { fields, errors } = parseOperaForm(draft.fields, { untitled });
    if (!draft.photos.length) errors.foto = 'Aggiungi almeno una foto.';
    else if (draft.photos.some((p) => p.status === 'error')) errors.foto = 'Una foto non si può usare: toglila con ×.';
    for (const name of FIELD_ORDER) showError(name, errors[name] || '');
    const first = FIELD_ORDER.find((n) => errors[n]);
    if (first) {
      sections[first].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      const input = sections[first].querySelector('input:not([type=file]), textarea, select');
      if (input) input.focus({ preventScroll: true });
      return null;
    }
    return fields;
  }

  function isDirty() {
    if (isNew) return false; // a new work is kept as a draft
    const { fields } = parseOperaForm(draft.fields, { untitled });
    if (!fields) return true;
    const d = opera.data;
    // «Collezione»: another spelling of the same collection is no change (the select shows it as one).
    const list = collezioniList();
    const changedField = Object.keys(fields).some((k) =>
      k === 'collezione' ? collezioneValue(list, fields[k]) !== collezioneValue(list, d[k]) : fields[k] !== d[k]);
    const refs = draft.photos.map((p) => (p.kind === 'existing' ? p.ref : p.key));
    return changedField || refs.join('|') !== d.immagini.join('|');
  }

  /* ---------- save / delete ---------- */

  async function runSave(fields) {
    try {
      progress.show('Preparo le foto…'); // blocks the form (and a second «Salva») while pictures are finished
      const ok = await photosReady(draft.photos, (done, total) => progress.show(`Preparo le foto… ${done}/${total}`, done / total));
      if (!ok) {
        progress.hide();
        validate();
        return;
      }
      progress.show('Carico…');
      const result = await app.store.saveOpera({ slug: draft.slug, fields, photos: draft.photos.map(toSavePhoto), base }, saveProgress);
      progress.hide();
      closed = true;
      app.onSaved(result);
    } catch (err) {
      progress.hide();
      app.handleError(err, () => runSave(fields));
    }
  }

  async function save() {
    const parsed = validate();
    if (!parsed) return;
    // The collection is written with its own name, also when the work carried another spelling of it.
    const fields = { ...parsed, collezione: collezioneValue(collezioniList(), parsed.collezione) };
    const respelled = !isNew && fields.collezione !== opera.data.collezione;
    // An `outdated` file (e.g. saved before «Colore» existed) or a respelled collection name is
    // rewritten even without a change.
    if (!isNew && !isDirty() && !opera.outdated && !respelled) return toast('Nessuna modifica da salvare.');
    // Empty title: store.saveOpera names the work «Senza titolo n. N» from the works at the commit.
    await runSave(String(draft.fields.titolo).trim() ? fields : { ...fields, titolo: '' });
  }

  async function runDelete() {
    try {
      progress.show('Elimino…');
      const result = await app.store.deleteOpera(opera.slug, () => {});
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
      title: `Eliminare «${opera.data.titolo}»?`,
      text: 'L’opera e le sue foto spariranno dal sito. Se vuoi solo nasconderla per un po’, togli invece «Visibile sul sito». Se hai caricato per errore una foto privata, avvisa subito Martino.',
      confirmLabel: 'Elimina per sempre',
      danger: true,
    });
    if (ok) await runDelete();
  }

  /** The in-app back arrow. (A back swipe skips this: the changes are then kept, see `leaving`.) */
  async function goBack() {
    if (isDirty()) {
      const leave = await confirmSheet({
        title: 'Uscire senza salvare?',
        text: 'Le modifiche a quest’opera andranno perse.',
        confirmLabel: 'Esci senza salvare',
        cancelLabel: 'Continua a modificare',
        danger: false,
      });
      if (!leave) return;
      closed = true;
      app.discardEdit(workKey(opera.slug), { reopen: false });
    }
    app.back();
  }

  async function restart() {
    const ok = await confirmSheet({
      title: 'Ricominciare da capo?',
      text: 'Le foto e i testi dell’opera non salvata verranno cancellati.',
      confirmLabel: 'Sì, ricomincia',
    });
    if (!ok) return;
    closed = true;
    app.discardDraft();
  }

  async function undoChanges() {
    const ok = await confirmSheet({
      title: 'Annullare le modifiche?',
      text: 'Torni alla versione salvata di quest’opera.',
      confirmLabel: 'Sì, annulla le modifiche',
      cancelLabel: 'No, tienile',
    });
    if (!ok) return;
    closed = true;
    app.discardEdit(workKey(opera.slug));
  }

  /** Shown by the app when this screen is left without saving (also by a back swipe). */
  function leaving() {
    if (closed) return null;
    if (isNew) return draftHasContent(draft) ? 'Bozza conservata: la ritrovi in «Nuova opera».' : null;
    return isDirty() ? 'Modifiche non salvate conservate: le ritrovi riaprendo l’opera.' : null;
  }

  /* ---------- layout ---------- */

  // "Vedi sul sito" waits until a save of this work from this phone is online.
  const siteLink = !isNew && opera.data.pubblicata ? h('div', { class: 'site-link-box' }) : null;
  function renderSiteLink() {
    if (siteLink) siteLink.replaceChildren(siteButton(app.sitePage(opera.slug), 'btn btn-ghost btn-small site-link'));
  }
  renderSiteLink();

  let notice = null;
  if (restored && isNew && draftHasContent(draft)) {
    notice = h('div', { class: 'notice notice-row' },
      h('p', {}, 'Stai continuando un’opera non salvata.'),
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', onClick: restart }, 'Ricomincia'));
  } else if (restored && !isNew) {
    notice = h('div', { class: 'notice notice-row' },
      h('p', {}, 'Hai modifiche non ancora salvate.'),
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', onClick: undoChanges }, 'Annulla modifiche'));
  }

  // «In evidenza» and «Visibile»: for an existing work at the top, where she changes them most
  const toggles = h(
    'section',
    { class: 'field toggles' },
    toggle('inEvidenza', 'In evidenza in home', 'Le prime 3 in evidenza della lista sono i quadri grandi in cima alla pagina iniziale.'),
    toggle('pubblicata', 'Visibile sul sito', 'Spento: l’opera non compare sul sito, ma non è segreta. Niente foto o testi privati.'),
  );
  const sulSito = isNew ? null : h('section', { class: 'field sul-sito' }, h('h2', { class: 'label' }, 'Sul sito'), siteLink, toggles);

  const el = h(
    'div',
    { class: 'screen' },
    topbar({
      title: isNew ? 'Nuova opera' : opera.data.titolo,
      subtitle: isNew ? 'Le mie opere' : 'Modifica opera',
      onBack: goBack,
      backLabel: 'Torna alle opere',
      // The Guida: app.js keeps this very screen in memory and shows it again on the way back.
      actions: [helpButton(isNew ? 'nuova' : 'modifica')],
    }),
    h(
      'main',
      { class: 'content form' },
      notice,
      sulSito,
      sections.foto,
      field('titolo', 'Titolo', titolo, { hint: `Se il quadro non ha un titolo, lascia vuoto: si chiamerà «${untitled}».` }),
      field('anno', 'Anno', anno, { optional: true, hint: 'L’anno in cui hai dipinto il quadro, anche se lo carichi oggi.' }),
      misure,
      field('tecnica', 'Tecnica', tecnica, { optional: true, hint: 'Scrivi o scegli tra quelle già usate.' }),
      datalist('list-tecnica', suggestions(opere, 'tecnica')),
      field('collezione', 'Collezione', collezione, { optional: true, hint: 'Le collezioni si creano e si cambiano in «Collezioni».' }),
      field('testo', 'Testo', testo, { optional: true, hint: 'Per andare a capo con un nuovo paragrafo lascia una riga vuota.', after: testoCount }),
      colorePicker(),
      isNew ? toggles : null,
      isNew
        ? null
        : h('section', { class: 'field danger-zone' },
            h('button', { type: 'button', class: 'btn btn-danger-outline btn-block', onClick: remove }, icon('trash'), 'Elimina opera')),
    ),
    stickyBar(h('button', { type: 'button', class: 'btn btn-primary btn-block btn-xl', onClick: save }, icon('check'), 'Salva')),
  );
  renderPhotos();

  return { el, name: 'form', isDirty, leaving, onDeploy: renderSiteLink };
}
