/**
 * TIZ Admin — entry point: session, routing, data loading, publish status.
 *
 * How it works (for whoever maintains it):
 *  - There is no server. The "database" is the GitHub repository of the website
 *    (src/content/opere/<slug>/, src/content/profilo/ and src/content/collezioni/collezioni.json).
 *    The admin reads and writes those files
 *    through the GitHub API with a fine-grained token (store.js, github.js).
 *  - Every save is one commit on the branch; the push starts .github/workflows/deploy.yml, which
 *    rebuilds and publishes the site in 1–3 minutes.
 *  - Login: e-mail + password open auth.json, where the token is encrypted (crypto.js). The
 *    session { owner, repo, branch, token } then stays in localStorage until "Esci" — except on
 *    <user>.github.io (see SESSION_STORAGE).
 *  - Routes live in the #hash, so they work under any base path:
 *      #/ list · #/nuova new work · #/opera/<slug> edit · #/profilo · #/fatto success ·
 *      #/collezioni the collections · #/collezione-nuova · #/collezione/<slug> one collection
 *    (<slug> = collezioneSlug of its name, the same as its anchor on the site, /opere/#serie-<slug>)
 *      #/guida the Guida's topics · #/guida/<topic> one topic, step by step (screens/guida.js)
 *    The login screens are not routed, except the Guida: it needs no data, so the login links to it.
 *    The work form or the profile she leaves with its «?» stays in memory and comes back as it was.
 *  - Unsaved work stays on the phone (IndexedDB, drafts.js): the new work, and changes to an existing
 *    work or to the profile. Leaving a screen in any way (back swipe, reload, expired key) keeps them.
 *    The short collection form keeps nothing: its back arrow asks before losing changes.
 *  - After a save, the loaded data is updated at once (store.js withSaved) and then reloaded from GitHub.
 *  - Local development: see env.js (?api=… on localhost) and scripts/dev/admin-dev.mjs.
 */
import { resolveEnv } from './env.js';
import { decryptAuth, isAuthConfig, normalizeEmail } from './crypto.js';
import { isKeyError, KEY_INVALID_MESSAGE } from './github.js';
import { Store, browserCache, withSaved, withOrder } from './store.js';
import { findCollezioneBySlug } from './model.js';
import {
  loadDraft, saveDraft, clearDraft, clearAllDrafts, NEW_WORK, PROFILE, workKey, followCollezione, rebaseEdit,
} from './drafts.js';
import { h, toast, topbar, progress, errorSheet, stepHandledBack, dropStaleStep } from './ui.js';
import { renderLogin, renderNotConfigured, renderMessage } from './screens/login.js';
import { renderList } from './screens/list.js';
import {
  renderForm, createDraft, draftFromStored, draftToStored, draftHasContent, releaseDraft, editFromStored,
} from './screens/form.js';
import { renderProfile } from './screens/profile.js';
import { renderDone } from './screens/done.js';
import { renderCollezioni, renderCollezione, SERIE_PAGE, seriePage } from './screens/collezioni.js';
import { renderGuida, GUIDA_HASH } from './screens/guida.js';
import { topicById } from './guida-testi.js';

const SESSION_KEY = 'tiz-admin:session';
// <user>.github.io is one origin shared by every GitHub Pages site of the account, so a script on
// another of those sites could read localStorage. There the session lives only as long as the tab
// (sessionStorage); on the site's own domain (tiz-art.ch) it stays until "Esci".
const SHARED_ORIGIN = /\.github\.io\.?$/i.test(location.hostname);
const EMAIL_KEY = 'tiz-admin:email'; // last e-mail used on this device (pre-filled on the login)
const PUBLISH_GUESS_MS = 3 * 60 * 1000; // a key that cannot read Actions: assume a publish takes 3 minutes
// «Non ricordi come si fa?» on «Le mie opere» until she closes it or opens the Guida from it (this device only)
const GUIDE_NOTICE_KEY = 'tiz-admin:guida-avviso-chiuso';

const env = resolveEnv(location);
const root = document.getElementById('app');

const state = {
  store: null, // Store once logged in
  authConfig: null, // parsed auth.json
  data: null, // { head, opere, profilo, problems, collezioni }
  loading: null, // Promise while loading
  loadError: null,
  loadedAt: 0,
  deploy: null, // last publish status
  deployDisabled: false, // the key cannot read Actions → stop asking
  publishingSince: 0, // time of our last save
  lastResult: null, // what the success screen shows
  newDraft: null, // the "Nuova opera" being written
  saveSeq: 0, // +1 on every save: a load that started before it must not bring back older data
  pendingPages: new Map(), // public page (slug | PROFILE | serie:<slug>) → time of a save of this phone not yet online
  savedCommits: new Map(), // public page → commit of this phone's last save of it
};

let currentView = null;
let deployTimer = null;
let loginMessage = ''; // what the login screen said, shown again when she comes back from the Guida
// The work form or the profile she left with its «?»: { hash, view, scroll }. Shown again as it was when
// she comes back to that address, so nothing is rebuilt from IndexedDB (a photo still «Preparo…» is not
// kept there yet, and the old screen's late callbacks would overwrite the new one's draft).
let parked = null;
let guideNoticeClosed = false; // also when this browser cannot remember it

/* ---------- storage (private mode can make it throw) ---------- */

function storageGet(key, storage = localStorage) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value, storage = localStorage) {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function storageRemove(key, storage = localStorage) {
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Where the session is kept (see SHARED_ORIGIN). Wrapped: private mode can make the getter throw. */
function sessionStorageArea() {
  try {
    return SHARED_ORIGIN ? sessionStorage : localStorage;
  } catch {
    return localStorage;
  }
}

/** Removes the session from both areas (also an old copy left in localStorage on github.io). */
function forgetSession() {
  storageRemove(SESSION_KEY);
  if (SHARED_ORIGIN) storageRemove(SESSION_KEY, sessionStorageArea());
}

/** The saved session, only if it belongs to the same API (a dev session never reaches GitHub). */
function readSession() {
  if (SHARED_ORIGIN) storageRemove(SESSION_KEY); // never leave a token in the shared localStorage
  try {
    const s = JSON.parse(storageGet(SESSION_KEY, sessionStorageArea()) || 'null');
    return s && s.owner && s.repo && s.token && s.apiBase === env.apiBase ? s : null;
  } catch {
    return null;
  }
}

/* ---------- views ---------- */

function mount(view, { keepScroll = false } = {}) {
  // Leaving a screen in any way (also a back swipe) keeps its unsaved changes: say so. Not on the way
  // to the Guida: she comes straight back to them.
  const leaving = currentView && currentView.leaving && view.name !== 'guida' ? currentView.leaving() : null;
  flushDrafts();
  currentView = view;
  root.replaceChildren(view.el);
  if (!keepScroll) window.scrollTo(0, 0);
  if (leaving) toast(leaving);
}

function loadingView(text = 'Un momento…') {
  return {
    el: h('main', { class: 'screen' }, h('div', { class: 'loading loading-full' }, h('div', { class: 'spinner' }), h('p', {}, text))),
    name: 'loading',
  };
}

function errorView(title, text, actionLabel, onAction) {
  return {
    el: h(
      'div',
      { class: 'screen' },
      topbar({ title, onBack: back, backLabel: 'Torna alle opere' }),
      h('main', { class: 'content' },
        h('div', { class: 'card notice-error' }, h('p', {}, text),
          h('button', { type: 'button', class: 'btn btn-secondary btn-block', onClick: onAction }, actionLabel))),
    ),
    name: 'error',
  };
}

/* ---------- history: is there an admin page to go back to? ---------- */

let navIndex = 0;
let replacing = false;

function trackHistory() {
  const st = history.state;
  if (st && typeof st.tizIndex === 'number') navIndex = st.tizIndex;
  else {
    if (!replacing) navIndex += 1;
    history.replaceState({ tizIndex: navIndex }, '');
  }
  replacing = false;
}

function replaceHash(hash) {
  if (location.hash === hash) return route(); // same hash: no hashchange event
  replacing = true;
  location.replace(hash);
}

/** Back to the previous admin page, else to `fallback` (also used directly as a click handler). */
function back(fallback = '#/') {
  if (navIndex > 0) history.back();
  else replaceHash(typeof fallback === 'string' ? fallback : '#/');
}

function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { page: parts[0] || '', arg: parts[1] ? decodeURIComponent(parts[1]) : '' };
}

/* ---------- routing ---------- */

/** Renders once the data is loaded (spinner or error meanwhile). */
function withData(render) {
  if (state.data) return render();
  if (state.loadError && !state.loading) {
    return mount(errorView('Le mie opere', state.loadError.message, 'Riprova', () => loadData().then(route)));
  }
  mount(loadingView('Carico le opere…'));
  const hash = location.hash;
  loadData().then(() => {
    if (location.hash === hash && state.store) route();
  });
}

async function showNewWork() {
  let restored = false;
  await draftMoves; // a collection renamed just now: its new name first
  if (!state.newDraft) {
    const stored = await loadDraft(NEW_WORK);
    if (currentRoute().page !== 'nuova' || state.newDraft) return route();
    state.newDraft = stored ? draftFromStored(stored) : createDraft(null);
    restored = Boolean(stored);
    if (restored) persistDraft(); // photos of an older draft just got their file-name id
  } else {
    restored = draftHasContent(state.newDraft);
  }
  mount(renderForm(app, { opera: null, draft: state.newDraft, restored }));
}

/** Edit form of a work, with this phone's unsaved changes to it when there are some. */
async function showWork(slug) {
  const hash = location.hash;
  await draftMoves; // a collection renamed or deleted just now: its kept edit follows it first
  const stored = await loadDraft(workKey(slug));
  if (location.hash !== hash || !state.store || !state.data) return; // she went elsewhere meanwhile
  const opera = state.data.opere.find((o) => o.slug === slug);
  if (!opera) {
    return mount(errorView('Opera non trovata', 'Quest’opera non c’è più: forse è stata eliminata.', 'Torna alle opere', () => replaceHash('#/')));
  }
  let draft = null;
  if (stored && stored.base === opera.data.aggiornataIl) draft = editFromStored(opera, stored);
  else if (stored) {
    // Saved meanwhile from another device: these changes start from an older version.
    dropDraft(workKey(slug));
    toast('Quest’opera è stata cambiata nel frattempo: le modifiche non salvate su questo telefono sono state tolte.', { duration: 7000 });
  }
  mount(renderForm(app, { opera, draft: draft || createDraft(opera), restored: Boolean(draft) }));
}

/** Profile screen, with this phone's unsaved changes when there are some. */
async function showProfile() {
  const hash = location.hash;
  const stored = await loadDraft(PROFILE);
  if (location.hash !== hash || !state.store || !state.data) return;
  const base = (state.data.profilo && state.data.profilo.aggiornatoIl) || null;
  let keep = null;
  if (stored && (stored.base || null) === base) keep = stored;
  else if (stored) {
    dropDraft(PROFILE);
    toast('Il profilo è stato cambiato nel frattempo: le modifiche non salvate su questo telefono sono state tolte.', { duration: 7000 });
  }
  mount(renderProfile(app, { stored: keep }));
}

/** One collection (its slug is in the #hash); a name changed meanwhile on another device is not found. */
function showCollezione(slug) {
  const collezione = findCollezioneBySlug(state.data.collezioni.list, slug);
  if (!collezione) {
    return mount(errorView('Collezione non trovata', 'Questa collezione non c’è più: forse è stata eliminata o ha cambiato nome.', 'Torna alle collezioni', () => replaceHash('#/collezioni')));
  }
  mount(renderCollezione(app, { collezione }));
}

let lastRoutedHash = null;

/** «Guida» (menu or one topic); it remembers whether the topic was opened from the menu. */
function showGuida(topicId, previousHash) {
  if (topicId && !topicById(topicId)) return replaceHash(GUIDA_HASH);
  if (currentView && (currentView.name === 'form' || currentView.name === 'profile') && previousHash) {
    parked = { hash: previousHash, view: currentView, scroll: window.scrollY };
  }
  mount(renderGuida(app, { topicId, fromMenu: previousHash === GUIDA_HASH }));
}

function route() {
  const previousHash = lastRoutedHash;
  const { page, arg } = currentRoute();
  if (page === 'guida') {
    lastRoutedHash = location.hash;
    return showGuida(arg, previousHash);
  }
  if (!state.store) {
    // The login screens are not routed. Coming back from the Guida shows the login again.
    if (currentView && currentView.name === 'guida') {
      lastRoutedHash = location.hash;
      showLogin(loginMessage);
    }
    return;
  }
  lastRoutedHash = location.hash;
  if (parked) {
    const back = parked;
    parked = null;
    if (back.hash === location.hash && currentView && currentView.name === 'guida' && state.data) {
      mount(back.view, { keepScroll: true });
      window.scrollTo(0, back.scroll);
      if (back.view.onDeploy) back.view.onDeploy(state.deploy);
      return;
    }
  }
  if (page === 'fatto') {
    return state.lastResult ? mount(renderDone(app, state.lastResult)) : replaceHash('#/');
  }
  if (page === 'nuova') return withData(showNewWork);
  if (page === 'opera' && arg) return withData(() => showWork(arg));
  if (page === 'profilo') return withData(showProfile);
  if (page === 'collezioni') return withData(() => mount(renderCollezioni(app)));
  if (page === 'collezione-nuova') return withData(() => mount(renderCollezione(app, { collezione: null })));
  if (page === 'collezione' && arg) return withData(() => showCollezione(arg));
  mount(renderList(app));
  if (!state.data && !state.loading) loadData();
}

/* ---------- data ---------- */

/** Loads the works and the profile from GitHub. Safe to call repeatedly. */
function loadData({ manual = false } = {}) {
  if (state.loading) return state.loading;
  const store = state.store;
  if (!store) return Promise.resolve();
  const seq = state.saveSeq;
  state.loadError = null;
  state.loading = store
    .load()
    .then(
      (data) => {
        if (store !== state.store) return;
        // A save finished while this was loading: this data may predate it (reloadAfterSave reads again).
        if (seq !== state.saveSeq) return;
        state.data = data;
        state.loadedAt = Date.now();
        if (manual) toast('Opere aggiornate.');
      },
      (err) => {
        if (store !== state.store) return;
        if (isKeyError(err)) return expire();
        if (seq !== state.saveSeq) return; // reloadAfterSave tries again
        state.loadError = err;
        if (state.data) toast(`Aggiornamento non riuscito: ${err.message}`, { type: 'error' });
      },
    )
    .finally(() => {
      state.loading = null;
      if (store === state.store && currentView && currentView.update) currentView.update();
    });
  if (currentView && currentView.update) currentView.update();
  return state.loading;
}

/** Loads again after a save; a load already running may have read the branch before the commit. */
function reloadAfterSave() {
  return state.loading ? state.loading.then(() => loadData()) : loadData();
}

/* ---------- publish status (GitHub Actions) ---------- */

async function pollDeploy() {
  clearTimeout(deployTimer);
  const store = state.store;
  if (!store || state.deployDisabled) return;
  let status = null;
  try {
    status = await store.deployStatus();
  } catch (err) {
    if (store !== state.store) return;
    if (err.kind === 'auth') return expire();
    // 403/404: the key may not read Actions, or the workflow does not exist yet → hide quietly.
    if (err.kind === 'forbidden' || err.kind === 'notfound') state.deployDisabled = true;
  }
  if (store !== state.store) return;

  // Right after a save GitHub needs a few seconds to create the new run: until it shows up the
  // latest run is the previous one, so keep showing "in corso".
  if (state.publishingSince && status) {
    const created = Date.parse(status.createdAt || '') || 0;
    const waited = Date.now() - state.publishingSince;
    if (created < state.publishingSince - 30000 && waited < 90000) status = { ...status, state: 'running' };
    else if (status.state !== 'running') state.publishingSince = 0;
  }
  // Everything saved so far is online (an error keeps the pages "not online yet").
  if (!state.publishingSince && status && status.state === 'online') state.pendingPages.clear();
  state.deploy = status;
  if (currentView && currentView.onDeploy) currentView.onDeploy(status);
  if (document.visibilityState === 'visible' && !state.deployDisabled) {
    deployTimer = setTimeout(pollDeploy, status && status.state === 'running' ? 8000 : 60000);
  }
}

function markPublishing() {
  if (state.deployDisabled) return; // the key cannot read Actions: no status line at all
  state.publishingSince = Date.now();
  state.deploy = { ...(state.deploy || {}), state: 'running' };
  clearTimeout(deployTimer);
  deployTimer = setTimeout(pollDeploy, 5000);
}

/**
 * Public page of a work (`slug`), of the profile (PROFILE) or of a collection (`serie:<slug>`, its
 * group on /opere/): its URL, and whether this phone's last save of it is online yet (a new work has
 * no page at all before the publish finishes).
 */
function sitePage(key) {
  const sha = state.savedCommits.get(key);
  const serie = key.startsWith(SERIE_PAGE) ? key.slice(SERIE_PAGE.length) : null;
  const path = key === PROFILE ? 'chi-sono/' : serie ? 'opere/' : `opere/${key}/`;
  // ?v=<commit>: after a save the browser must not show the copy of the page it cached before.
  const url = env.siteUrl(path) + (sha ? `?v=${sha.slice(0, 7)}` : '') + (serie ? `#serie-${serie}` : '');
  const since = state.pendingPages.get(key);
  const ready = !since || (state.deployDisabled && Date.now() - since > PUBLISH_GUESS_MS);
  const running = state.deployDisabled || Boolean(state.deploy && state.deploy.state === 'running');
  return { url, ready, label: running ? 'Vedi sul sito (tra circa 2 minuti)' : 'Vedi sul sito (non ancora online)' };
}

/* ---------- saving (called by the screens) ---------- */

/**
 * The public pages a save changes (for «Vedi sul sito»): the work, the profile, or a collection's
 * group on /opere/ and the pages of the works the same commit rewrote (a rename, a delete).
 */
function savedPages(result) {
  switch (result.action) {
    case 'profilo':
      return [PROFILE];
    case 'delete':
      return [];
    case 'collezione':
      return [seriePage(result.collezione.nome), ...result.opere.map((o) => o.slug)];
    case 'delete-collezione':
      return result.opere.map((o) => o.slug);
    default:
      return [result.slug];
  }
}

function onSaved(result) {
  state.saveSeq += 1;
  // The save goes into the loaded data at once (see withSaved); the reload below refreshes the rest.
  if (state.data) state.data = withSaved(state.data, result);
  if (result.action === 'create') {
    // The photos stay referenced by the store's previews: do not revoke them here.
    if (state.newDraft) state.newDraft.onPhotosChange = null;
    state.newDraft = null;
    dropDraft(NEW_WORK);
  } else if (result.action === 'profilo') {
    dropDraft(PROFILE);
  } else if (result.action === 'update' || result.action === 'delete') {
    dropDraft(workKey(result.slug));
  } else if (result.action === 'collezione' || result.action === 'delete-collezione') {
    followCollezioneDrafts(result);
  }
  for (const page of savedPages(result)) {
    state.pendingPages.set(page, Date.now());
    if (result.commitSha) state.savedCommits.set(page, result.commitSha);
  }
  state.lastResult = result;
  markPublishing();
  if (state.deployDisabled) {
    // No publish status to wait for: "Vedi sul sito" turns on after the usual time.
    setTimeout(() => currentView && currentView.onDeploy && currentView.onDeploy(state.deploy), PUBLISH_GUESS_MS + 1000);
  }
  reloadAfterSave();
  replaceHash('#/fatto'); // "back" will not return to the submitted form
}

/** Error of a save: the key is gone → login; otherwise explain and offer "Riprova". */
async function handleError(err, retry) {
  if (isKeyError(err)) return expire();
  const again = await errorSheet({
    title: 'Non è stato possibile salvare',
    text: err.message || 'Errore sconosciuto.',
    canRetry: Boolean(retry) && err.kind !== 'store',
  });
  if (again) await retry();
}

/**
 * "Salva l’ordine" of the works or of the collections: `task` commits, `apply` puts the result into
 * the loaded data. Resolves true when saved.
 */
async function runOrder(task, apply) {
  for (;;) {
    try {
      progress.show('Salvo l’ordine…');
      const result = await task();
      progress.hide();
      toast('Ordine salvato: sarà online tra circa 2\u00a0minuti.');
      state.saveSeq += 1;
      if (state.data) state.data = apply(state.data, result);
      markPublishing();
      reloadAfterSave();
      return true;
    } catch (err) {
      progress.hide();
      if (isKeyError(err)) {
        expire();
        return false;
      }
      const again = await errorSheet({ title: 'Ordine non salvato', text: err.message, canRetry: err.kind !== 'store' });
      if (!again) return false;
    }
  }
}

/** "Salva l’ordine" of «Le mie opere» (`slugs` first to last). */
const saveOrder = (slugs) => runOrder(() => state.store.reorder(slugs), (data, result) => withOrder(data, result.ordini));

/** "Salva l’ordine" of «Collezioni» (`names` first to last; one commit of collezioni.json). */
const saveCollezioniOrder = (names) => runOrder(() => state.store.reorderCollezioni(names), withSaved);

/* ---------- unsaved work kept on the phone (IndexedDB, drafts.js) ---------- */

const pendingDrafts = new Map(); // draft key → () => value to keep, or null to forget it
let draftTimer = null;

/** Keeps `key` soon (debounced: the screens call this on every keystroke). */
function persistEdit(key, getValue) {
  pendingDrafts.set(key, getValue);
  clearTimeout(draftTimer);
  draftTimer = setTimeout(flushDrafts, 500);
}

/** Writes what is waiting right now: the screen changes, the page gets hidden, the key expired. */
function flushDrafts() {
  clearTimeout(draftTimer);
  for (const [key, getValue] of pendingDrafts) {
    const value = getValue();
    if (value) saveDraft(value, key);
    else clearDraft(key);
  }
  pendingDrafts.clear();
}

/** Pending updates of kept drafts after a collection save (followCollezioneDrafts); screens await it. */
let draftMoves = Promise.resolve();

/**
 * A collection renamed or deleted on this phone: the same commit rewrote its works (new
 * `aggiornataIl`), so their unsaved edits kept here would look out of date and be thrown away when
 * opened. Each of them moves to the new version and follows the new name ('' after a delete), unless
 * it had chosen another collection on purpose (drafts.js rebaseEdit). The new-work draft follows the
 * name too.
 */
function followCollezioneDrafts(result) {
  const deleted = result.action === 'delete-collezione';
  const from = deleted ? result.nome : result.previousNome;
  const to = deleted ? '' : result.collezione.nome;
  if (from == null || from === to) return; // a new collection, or the name did not change
  if (state.newDraft) {
    const next = followCollezione(state.newDraft.fields.collezione, from, to);
    if (next !== state.newDraft.fields.collezione) {
      state.newDraft.fields.collezione = next;
      persistDraft();
    }
  }
  const rewritten = result.rewritten || [];
  draftMoves = draftMoves
    .then(async () => {
      if (!state.store) return; // «Esci» meanwhile: every draft is gone
      if (!state.newDraft) {
        const stored = await loadDraft(NEW_WORK);
        const next = stored && followCollezione(stored.fields.collezione, from, to);
        if (stored && next !== stored.fields.collezione) await saveDraft({ ...stored, fields: { ...stored.fields, collezione: next } }, NEW_WORK);
      }
      for (const change of rewritten) {
        const stored = await loadDraft(workKey(change.slug));
        const moved = rebaseEdit(stored, change, from, to);
        if (moved !== stored) await saveDraft(moved, workKey(change.slug));
      }
    })
    .catch(() => {}); // best effort, like every draft
}

function dropDraft(key) {
  pendingDrafts.delete(key);
  clearDraft(key);
}

/** Keeps the new-work draft in IndexedDB. */
function persistDraft() {
  persistEdit(NEW_WORK, () => (state.newDraft && draftHasContent(state.newDraft) ? draftToStored(state.newDraft) : null));
}

function discardDraft() {
  dropDraft(NEW_WORK);
  releaseDraft(state.newDraft);
  state.newDraft = createDraft(null);
  mount(renderForm(app, { opera: null, draft: state.newDraft }));
}

/** Throws away the kept changes of a work or of the profile; `reopen` shows the saved version. */
function discardEdit(key, { reopen = true } = {}) {
  dropDraft(key);
  if (reopen) route();
}

/* ---------- login / logout ---------- */

async function fetchAuthConfig() {
  let res;
  try {
    res = await fetch(env.authFile, { cache: 'no-store' });
  } catch {
    throw new Error('Connessione assente: controlla la rete e riprova.');
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Non riesco a leggere la configurazione (errore ${res.status}). Riprova tra poco.`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    // a dev server may answer a missing file with an HTML page and status 200
    return text.trim().startsWith('<') ? null : { invalid: true };
  }
  return isAuthConfig(json) ? json : { invalid: true };
}

async function showLogin(message = '') {
  loginMessage = message;
  mount(loadingView());
  let config;
  try {
    config = await fetchAuthConfig();
  } catch (err) {
    return mount(renderMessage({ title: 'Connessione assente', text: err.message, onAction: () => showLogin(message) }));
  }
  const setupUrl = `${env.adminBase}setup/index.html${env.query}`;
  if (!config || config.invalid) {
    state.authConfig = null;
    return mount(renderNotConfigured(app, {
      setupUrl,
      problem: config ? 'Il file di accesso è danneggiato. Chiedi a Martino di rifare la configurazione.' : '',
    }));
  }
  state.authConfig = config;
  mount(renderLogin(app, { message, email: storageGet(EMAIL_KEY) || '' }));
}

/**
 * Chrome (Android) shows "Salvare la password?" reliably only when asked through the Credential
 * Management API; Safari (iPhone) offers it by itself after the form submit.
 */
function offerToSavePassword(email, password) {
  try {
    if (typeof window.PasswordCredential !== 'function' || !navigator.credentials) return;
    navigator.credentials.store(new window.PasswordCredential({ id: email, password, name: 'TIZ Admin' })).catch(() => {});
  } catch {
    /* not supported */
  }
}

async function login(email, password) {
  if (!state.authConfig) throw new Error('Configurazione mancante: ricarica la pagina.');
  // Throws "E-mail o password non corretti" for any wrong e-mail or password.
  const opened = await decryptAuth(state.authConfig, email, password);
  const session = { owner: opened.owner, repo: opened.repo, branch: opened.branch, token: opened.token, apiBase: env.apiBase };
  const store = new Store(session, env);
  try {
    await store.verify();
  } catch (err) {
    // The password was right but GitHub refuses the key: only Martino can fix it.
    throw new Error(isKeyError(err) || err.kind === 'notfound' ? KEY_INVALID_MESSAGE : err.message);
  }
  if (!storageSet(SESSION_KEY, JSON.stringify(session), sessionStorageArea())) {
    toast('Questo browser non può ricordare l’accesso: dovrai rifarlo alla prossima apertura.');
  }
  storageSet(EMAIL_KEY, normalizeEmail(email));
  offerToSavePassword(email.trim(), password);
  loginMessage = '';
  start(store);
}

function start(store) {
  state.store = store;
  state.deployDisabled = false;
  route();
  if (!state.data) loadData();
  pollDeploy();
}

function resetState() {
  clearTimeout(deployTimer);
  parked = null;
  if (state.store) state.store.dispose();
  Object.assign(state, {
    store: null, data: null, loading: null, loadError: null, deploy: null, publishingSince: 0, lastResult: null,
    pendingPages: new Map(), savedCommits: new Map(),
  });
}

/**
 * The key does not work any more: back to the login with the explanation. Unsaved work is kept
 * (IndexedDB) and comes back after the next login: the #hash still points at the same screen.
 */
function expire() {
  flushDrafts();
  forgetSession();
  resetState();
  progress.hide();
  // On the Guida the login must not keep its address: its «Come si usa l’admin?» (#/guida) would then
  // change nothing, and the Guida's back arrow would lead to a topic instead of the login.
  if (currentRoute().page === 'guida') history.replaceState(history.state, '', location.pathname + location.search);
  showLogin(KEY_INVALID_MESSAGE);
}

/** "Esci": forgets the session, the cache and all unsaved work on this device. */
function logout() {
  forgetSession();
  browserCache.clear();
  clearTimeout(draftTimer);
  pendingDrafts.clear();
  releaseDraft(state.newDraft);
  state.newDraft = null;
  clearAllDrafts();
  resetState();
  history.replaceState({ tizIndex: 0 }, '', location.pathname + location.search);
  navIndex = 0;
  showLogin();
}

/** API passed to the screens. */
const app = {
  env,
  state,
  get store() {
    return state.store;
  },
  login,
  logout,
  reload: (opts) => loadData(opts),
  back,
  home: () => replaceHash('#/'),
  newWork: () => replaceHash('#/nuova'),
  collezioni: () => replaceHash('#/collezioni'),
  onSaved,
  handleError,
  saveOrder,
  saveCollezioniOrder,
  persistDraft,
  persistEdit,
  discardDraft,
  discardEdit,
  sitePage,
  /** «Non ricordi come si fa?» on «Le mie opere»: shown until she closes it (remembered on this device only). */
  guideNotice: () => !guideNoticeClosed && storageGet(GUIDE_NOTICE_KEY) !== '1',
  closeGuideNotice() {
    guideNoticeClosed = true;
    storageSet(GUIDE_NOTICE_KEY, '1');
  },
};

/* ---------- boot ---------- */

function boot() {
  // Never run inside a frame of another site (it could trick taps on "Elimina").
  // GitHub Pages cannot send X-Frame-Options, so the page checks it itself.
  if (window.top !== window.self) {
    root.textContent = 'Apri l’admin direttamente, non dentro un’altra pagina.';
    return;
  }
  if (!history.state || typeof history.state.tizIndex !== 'number') history.replaceState({ tizIndex: 0 }, '');
  navIndex = history.state.tizIndex;
  dropStaleStep(); // reloaded while a full-screen step (e.g. «Raddrizza») was open

  window.addEventListener('hashchange', () => {
    trackHistory();
    route();
  });
  // Back/forward between two entries with the same #hash fires no "hashchange": route anyway.
  window.addEventListener('popstate', () => {
    if (stepHandledBack()) return; // only a full-screen step (e.g. «Raddrizza») was closed
    if (location.hash === lastRoutedHash) {
      trackHistory();
      route();
    }
  });
  // iOS may kill a page in the background: keep the unsaved work first.
  window.addEventListener('pagehide', flushDrafts);
  // iOS Safari shows :active (the pressed look of buttons) only when the page listens to touches
  document.addEventListener('touchstart', () => {}, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return flushDrafts();
    if (!state.store) return;
    if (Date.now() - state.loadedAt > 60000 && currentView && (currentView.name === 'list' || currentView.name === 'collezioni')) loadData();
    pollDeploy();
  });
  window.addEventListener('beforeunload', (e) => {
    if (currentView && currentView.isDirty && currentView.isDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  const session = readSession();
  if (session) start(new Store(session, env));
  else if (currentRoute().page === 'guida') route(); // the Guida opened (or reloaded) before the login
  else showLogin();
}

boot();
