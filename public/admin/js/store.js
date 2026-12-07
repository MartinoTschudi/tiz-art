/**
 * The admin's data layer: the GitHub repository of the website is the database.
 *
 *   src/content/opere/<slug>/opera.json + its photos   one folder per artwork
 *   src/content/profilo/profilo.json (+ portrait)       the "Chi sono" page
 *   src/content/collezioni/collezioni.json              the collections (series), in their order
 *
 * Reading always goes to the GitHub API (the deployed site can be minutes behind).
 * Every save is ONE commit; the push starts .github/workflows/deploy.yml, which rebuilds and
 * publishes the site. Photos are uploaded as blobs once, before the commit, so a retry on a moved
 * branch only rebuilds the small JSON part; «Riprova» reuses the photos already uploaded too.
 *
 * Saving twice must never do harm:
 *  - a new photo keeps the same random part in its file name (`upload.id`, kept in the draft), so a
 *    new work whose first save reached GitHub without the phone knowing (answer lost, page closed)
 *    is recognised by its photos and saved into the same folder instead of creating a copy;
 *  - an edit carries `base`, the `aggiornataIl` / `aggiornatoIl` of the version the form was opened
 *    with: if the file changed since, the save stops instead of silently undoing that change
 *    (unless the file already holds exactly this edit: then an earlier attempt worked).
 */
import { GitHubClient, GitHubError, KEY_INVALID_MESSAGE } from './github.js';
import {
  OPERE_DIR, PROFILO_DIR, COLLEZIONI_DIR, OPERA_FILE, PROFILO_FILE, COLLEZIONI_FILE,
  slugify, uniqueSlug, validateOpera, validateProfilo, serializeOpera, serializeProfilo, normalizeOpera,
  compareOpere, nextOrdine, imageFileName, portraitFileName, commitMessage, imageRefName, untitledName, isUntitledName,
  validateCollezioni, serializeCollezioni, collezioneSlug, collezioniWithImplicit, inCollezione, sameCollezione,
  sameCollezioneName, usableCollezioni,
} from './model.js';
import { mapLimit, randomId } from './util.js';

export const WORKFLOW_FILE = 'deploy.yml';
const CACHE_PREFIX = 'tiz-admin:blob:';

/** A save that would break the rules: plain Italian message, nothing was written. */
export class StoreError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StoreError';
    this.kind = 'store';
  }
}

/** Long-lived cache of JSON texts by blob SHA (a SHA never changes content). */
export const browserCache = {
  get(sha) {
    try {
      return localStorage.getItem(CACHE_PREFIX + sha);
    } catch {
      return null;
    }
  },
  set(sha, text) {
    try {
      localStorage.setItem(CACHE_PREFIX + sha, text);
    } catch {
      /* storage full or disabled: the cache is only an optimisation */
    }
  },
  /** Forgets the texts that are no longer part of the repository. */
  prune(keepShas) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith(CACHE_PREFIX) && !keepShas.has(key.slice(CACHE_PREFIX.length))) localStorage.removeItem(key);
      }
    } catch {
      /* ignore */
    }
  },
  clear() {
    this.prune(new Set());
  },
};

/** Workflow run → 'running' | 'online' | 'error' | null (cancelled / skipped: nothing to say). */
export function runState(run) {
  if (!run) return null;
  if (run.status !== 'completed') return 'running';
  if (run.conclusion === 'success') return 'online';
  if (['failure', 'timed_out', 'startup_failure', 'action_required'].includes(run.conclusion)) return 'error';
  return null;
}

/** Collection actions of the Store (their results go through withCollezioni). */
const COLLEZIONI_ACTIONS = new Set(['collezione', 'delete-collezione', 'reorder-collezioni']);

/**
 * `data.collezioni` with its implicit part (names found only in the works) worked out again from
 * `data.opere`, e.g. after a work got a new `collezione`. Data without collezioni is returned as it is.
 */
function withImplicit(data, defined = null) {
  if (!data.collezioni) return data;
  const own = defined || data.collezioni.list.filter((c) => !c.implicit);
  return { ...data, collezioni: { ...data.collezioni, list: collezioniWithImplicit(own, data.opere) } };
}

/**
 * The loaded data (Store.load) with a save of this phone already in it: the reload that follows
 * takes a moment (longer on a slow connection, and it can fail), and a screen opened meanwhile must
 * show what was saved, or saving it again would silently undo the first save.
 * Collection saves are handed on to withCollezioni.
 * @param {{opere: Array<{slug: string, data: object, outdated?: boolean}>, profilo: object|null, collezioni?: object}} data
 * @param {{action: string, slug?: string, opera?: object, profilo?: object}} result  of saveOpera / deleteOpera / saveProfilo
 *   (or of a collection action)
 */
export function withSaved(data, result) {
  if (COLLEZIONI_ACTIONS.has(result.action)) return withCollezioni(data, result);
  if (result.action === 'profilo') return { ...data, profilo: result.profilo };
  const opere = data.opere.filter((o) => o.slug !== result.slug);
  if (result.action === 'create' || result.action === 'update') {
    const files = new Set([OPERA_FILE, ...result.opera.immagini.map(imageRefName)]);
    opere.push({ slug: result.slug, sha: null, files, data: result.opera, outdated: false });
    opere.sort(compareOpere);
  }
  return withImplicit({ ...data, opere });
}

/**
 * The loaded data with the new order of reorder() (`ordini`: slug → ordine). reorder() rewrote the
 * works whose `ordine` changed in the current format, so those are no longer `outdated`.
 */
export function withOrder(data, ordini) {
  const opere = data.opere
    .map((o) => {
      const ordine = ordini[o.slug];
      if (ordine === undefined) return o;
      return { ...o, data: { ...o.data, ordine }, outdated: Boolean(o.outdated) && o.data.ordine === ordine };
    })
    .sort(compareOpere);
  return withImplicit({ ...data, opere }); // implicit collections follow the works' order
}

/**
 * The loaded data with a collection action of this phone in it (saveCollezione, deleteCollezione,
 * reorderCollezioni): the collections as written, and the works the same commit rewrote (a renamed
 * collection's new name, or `collezione: ""` after a delete), so the next screen shows them at once.
 * @param {{opere: Array<object>, collezioni: {list: Array<object>, aggiornatoIl: string|null, problems: string[]}}} data
 * @param {{collezioni: Array<object>, aggiornatoIl: string|null, opere: Array<{slug: string, data: object}>}} result
 */
export function withCollezioni(data, result) {
  const changed = new Map(result.opere.map((o) => [o.slug, o.data]));
  const opere = data.opere.map((o) => (changed.has(o.slug) ? { ...o, data: changed.get(o.slug), outdated: false } : o));
  const collezioni = { list: [], problems: [], ...data.collezioni, aggiornatoIl: result.aggiornatoIl };
  return withImplicit({ ...data, opere, collezioni }, result.collezioni);
}

function assertValid(problems, what) {
  if (problems.length) {
    throw new StoreError(`Non posso salvare ${what}: ${problems[0]}. Controlla i campi e riprova.`);
  }
}

/** Thumbnail index published by the site (section 6); null when missing. */
async function fetchThumbnailIndex(env) {
  const res = await fetch(`${env.adminBase}anteprime.json`, { cache: 'no-cache' });
  if (!res.ok) return null;
  const json = await res.json();
  return json && typeof json === 'object' ? json : null;
}

/** Only same-origin absolute paths from the index are used as image URLs. */
const isSitePath = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//');

/** The file of a folder that holds the new photo with this random id ("03-k2x9qa.jpg"), or null. */
const fileWithId = (files, id) => [...files].find((f) => f.endsWith(`-${id}.jpg`)) || null;

/** Same artwork apart from the time of the save? */
const sameOpera = (a, b) => serializeOpera({ ...a, aggiornataIl: '' }) === serializeOpera({ ...b, aggiornataIl: '' });
const sameProfilo = (a, b) => serializeProfilo({ ...a, aggiornatoIl: '' }) === serializeProfilo({ ...b, aggiornatoIl: '' });

export const CHANGED_MEANWHILE_OPERA = 'Quest’opera è stata cambiata dopo che l’hai aperta. Torna alle opere, tocca ↻ e riaprila.';
export const CHANGED_MEANWHILE_PROFILO = 'Il profilo è stato cambiato dopo che l’hai aperto. Torna alle opere, tocca ↻ e riaprilo.';
export const CHANGED_MEANWHILE_COLLEZIONE = 'Questa collezione è stata cambiata dopo che l’hai aperta. Torna alle opere, tocca ↻ e riaprila.';

const COLLEZIONI_PATH = `${COLLEZIONI_DIR}/${COLLEZIONI_FILE}`;
/** A collection entry with exactly the keys of collezioni.json (no `implicit` flag). */
const plainEntry = ({ nome, periodo, testo, inHome }) => ({ nome, periodo, testo, inHome });
/** What an implicit collection (a name found only in the works) stands for. */
const implicitEntry = (nome) => ({ nome, periodo: '', testo: '', inHome: false });

export class Store {
  /**
   * @param {{owner: string, repo: string, branch: string, token: string}} session
   * @param {ReturnType<import('./env.js').resolveEnv>} env
   * @param {{fetchImpl?: Function, cache?: object|null, fetchIndex?: Function, now?: () => Date, retryDelay?: number}} [options]
   *   all injectable for tests
   */
  constructor(session, env, { fetchImpl, cache = browserCache, fetchIndex, now = () => new Date(), retryDelay } = {}) {
    this.owner = session.owner;
    this.repo = session.repo;
    this.branch = session.branch || 'main';
    this.env = env;
    this.cache = cache;
    this.gh = new GitHubClient({ ...session, apiBase: env.apiBase }, { fetchImpl, persist: cache, retryDelay });
    this.fetchIndex = fetchIndex || (() => fetchThumbnailIndex(env));
    this.now = now;
    this.head = null; // branch tip seen by the last load
    this.index = null; // anteprime.json
    this.previews = new Map(); // repo path → object URL of a photo uploaded from this device
    this.uploaded = new WeakMap(); // photo Blob → blob SHA already on GitHub (a retry skips the upload)
  }

  /** Throws a GitHubError when the key cannot read (or cannot write to) the repository. */
  async verify() {
    const info = await this.gh.getRepo();
    if (info && info.permissions && info.permissions.push === false) {
      throw new GitHubError(KEY_INVALID_MESSAGE, { status: 403, kind: 'forbidden' });
    }
  }

  /* ---------- reading ---------- */

  /**
   * Every artwork folder of a tree: Map(slug → { slug, sha (of opera.json) | null, files: Set(names) }).
   */
  static folders(files) {
    const folders = new Map();
    const prefix = `${OPERE_DIR}/`;
    for (const [path, entry] of files) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) continue;
      const slug = rest.slice(0, slash);
      const name = rest.slice(slash + 1);
      if (!folders.has(slug)) folders.set(slug, { slug, sha: null, files: new Set() });
      const folder = folders.get(slug);
      folder.files.add(name);
      if (name === OPERA_FILE) folder.sha = entry.sha;
    }
    return folders;
  }

  /**
   * Reads every opera.json of a tree. A broken file is reported, it never blocks the list.
   * Each work is { slug, sha, files, data, outdated }: `data` is normalised (normalizeOpera: a file
   * saved before `colore` existed reads as colore null), and `outdated` is true when the file is not
   * exactly what the admin would write for it, so «Salva» rewrites it even without a change.
   */
  async readOpere(files) {
    const folders = Store.folders(files);
    const problems = [];
    const read = await mapLimit([...folders.values()], 6, async (folder) => {
      if (!folder.sha) {
        problems.push(`La cartella «${folder.slug}» non contiene opera.json.`);
        return null;
      }
      let text;
      let data;
      try {
        text = await this.gh.readText(folder.sha);
        data = normalizeOpera(JSON.parse(text));
      } catch (err) {
        if (err instanceof GitHubError) throw err;
        problems.push(`I dati dell’opera «${folder.slug}» non sono leggibili.`);
        return null;
      }
      const invalid = validateOpera(data);
      if (invalid.length) problems.push(`L’opera «${folder.slug}» ha dati non validi (${invalid[0]}).`);
      return { ...folder, data, outdated: !invalid.length && serializeOpera(data) !== text };
    });
    return { folders, opere: read.filter(Boolean).sort(compareOpere), problems };
  }

  async readProfilo(files) {
    const entry = files.get(`${PROFILO_DIR}/${PROFILO_FILE}`);
    if (!entry) return null;
    try {
      return { sha: entry.sha, data: JSON.parse(await this.gh.readText(entry.sha)) };
    } catch (err) {
      if (err instanceof GitHubError) throw err;
      return null;
    }
  }

  /**
   * Reads collezioni.json: { sha, file, problems }. `file` = { collezioni, aggiornatoIl } as stored, or
   * null when there is no file (no collections: valid) or it cannot be read. A file that breaks the
   * rules is still returned (its problems listed): writing over it validates the whole new file.
   */
  async readCollezioni(files) {
    const entry = files.get(COLLEZIONI_PATH);
    if (!entry) return { sha: null, file: null, problems: [] };
    let file;
    try {
      file = JSON.parse(await this.gh.readText(entry.sha));
    } catch (err) {
      if (err instanceof GitHubError) throw err;
      return { sha: entry.sha, file: null, problems: ['Il file delle collezioni non è leggibile.'] };
    }
    const invalid = validateCollezioni(file);
    const problems = invalid.length ? [`Le collezioni hanno dati non validi (${invalid[0]}).`] : [];
    if (!file || typeof file !== 'object' || !Array.isArray(file.collezioni)) return { sha: entry.sha, file: null, problems };
    return { sha: entry.sha, file, problems };
  }

  /**
   * Loads everything the admin shows.
   * `collezioni.list` = the entries of collezioni.json in their order, then the implicit collections
   * (names found only in the works, flagged `implicit: true`; see collezioniWithImplicit).
   * @returns {Promise<{head: object, opere: Array<{slug: string, data: object, files: Set<string>, outdated: boolean}>,
   *                    profilo: object|null, problems: string[],
   *                    collezioni: {list: Array<{nome: string, periodo: string, testo: string, inHome: boolean, implicit?: true}>,
   *                                 aggiornatoIl: string|null, problems: string[]}}>}  (see readOpere)
   */
  async load() {
    const index = Promise.resolve()
      .then(() => this.fetchIndex())
      .catch(() => null); // thumbnails are optional
    const head = await this.gh.getHead();
    const files = await this.gh.listFiles(head.treeSha);
    const [{ opere, problems }, profilo, stored] = await Promise.all([
      this.readOpere(files), this.readProfilo(files), this.readCollezioni(files),
    ]);
    this.head = head;
    this.index = await index;
    if (this.cache && this.cache.prune) {
      this.cache.prune(new Set([...opere.map((o) => o.sha), profilo && profilo.sha, stored.sha].filter(Boolean)));
    }
    // Entries are normalised (a missing «testo» reads as ''): the forms always open; the problems
    // stay listed in collezioni.problems.
    const defined = stored.file ? usableCollezioni(stored.file.collezioni) : [];
    const collezioni = {
      list: collezioniWithImplicit(defined, opere),
      aggiornatoIl: stored.file && typeof stored.file.aggiornatoIl === 'string' ? stored.file.aggiornatoIl : null,
      problems: stored.problems,
    };
    return { head, opere, profilo: profilo && profilo.data, problems, collezioni };
  }

  /* ---------- images ---------- */

  /** Where to show a repository image from, best first: this device's copy, the site's thumbnail, the raw file. */
  imageSources(path, indexed) {
    const sources = [];
    if (this.previews.has(path)) sources.push(this.previews.get(path));
    if (isSitePath(indexed)) sources.push(indexed);
    if (this.head) sources.push(this.env.rawUrl(this.owner, this.repo, this.head.commitSha, path));
    return sources;
  }

  /** @param {string} ref  "./01.jpg" as written in opera.json */
  operaImageSources(slug, ref) {
    const name = imageRefName(ref);
    if (!name) return [];
    const indexed = this.index && this.index.opere && this.index.opere[slug] && this.index.opere[slug].immagini;
    return this.imageSources(`${OPERE_DIR}/${slug}/${name}`, indexed && indexed[ref]);
  }

  portraitSources(ref) {
    const name = imageRefName(ref);
    if (!name) return [];
    const indexed = this.index && this.index.profilo && this.index.profilo.ritratto;
    return this.imageSources(`${PROFILO_DIR}/${name}`, indexed && indexed[ref]);
  }

  /** Frees the object URLs of uploaded photos (logout). */
  dispose() {
    for (const url of this.previews.values()) URL.revokeObjectURL(url);
    this.previews.clear();
  }

  /**
   * Uploads the new photos (blobs do not depend on the branch: done once, before the commit).
   * A photo uploaded by an earlier attempt of this session is not sent again (blobs are content
   * addressed, so its SHA stays valid). `onProgress` gets `done` = photos finished so far.
   */
  async uploadPhotos(uploads, onProgress) {
    const shas = [];
    // One at a time: phones on mobile data cope better, and each photo is 1–3 MB of base64.
    for (const upload of uploads) {
      onProgress({ phase: 'upload', done: shas.length, total: uploads.length });
      let sha = this.uploaded.get(upload.blob);
      if (!sha) {
        sha = await this.gh.createBlob(upload.blob);
        this.uploaded.set(upload.blob, sha);
      }
      shas.push(sha);
    }
    onProgress({ phase: 'upload', done: shas.length, total: uploads.length });
    return shas;
  }

  /* ---------- writing ---------- */

  /**
   * Creates (slug = null) or updates an artwork. One commit.
   * @param {{slug: string|null, fields: object, photos: Array<{file: string} | {upload: {blob: Blob, preview?: Blob, id?: string}}>,
   *          base?: string|null}} change
   *   fields = parseOperaForm(...).fields, with titolo '' when she left it empty («Senza titolo n. N»,
   *   chosen here from the works at the commit); photos in display order (the first is the cover);
   *   base = `aggiornataIl` of the version the form was opened with (edits only)
   * @param {(p: {phase: 'upload'|'commit', done?: number, total?: number}) => void} [onProgress]
   * @returns {Promise<{action: 'create'|'update', slug: string, opera: object, commitSha: string}>}
   */
  async saveOpera({ slug, fields, photos, base = null }, onProgress = () => {}) {
    const isNew = !slug;
    // The random part of a new photo's name is chosen once per photo (normally when it is prepared,
    // see photos.js), so every attempt of this save uses the same file names.
    for (const p of photos) if (p.upload && !p.upload.id) p.upload.id = randomId(6);
    const names = photos.map((p, i) => (p.upload ? imageFileName(i + 1, p.upload.id) : p.file));
    if (new Set(names).size !== names.length) throw new StoreError('La stessa foto compare due volte: togline una.');
    const uploadIdx = photos.map((p, i) => (p.upload ? i : -1)).filter((i) => i >= 0);
    const shas = await this.uploadPhotos(uploadIdx.map((i) => photos[i].upload), onProgress);

    onProgress({ phase: 'commit' });
    let result = null;
    let saved = names; // file names as committed
    const done = await this.gh.commit({
      prepare: async (head) => {
        const files = await this.gh.listFiles(head.treeSha);
        const { folders, opere } = await this.readOpere(files);
        let target = slug;
        let previous = null;
        if (isNew) {
          // A folder that already holds one of these new photos was created by an earlier attempt of
          // this same save (the phone never got the answer): save into it, never a second copy.
          previous = opere.find((o) => uploadIdx.some((i) => fileWithId(o.files, photos[i].upload.id))) || null;
        } else {
          previous = opere.find((o) => o.slug === slug);
          if (!previous) throw new StoreError('Quest’opera non esiste più: forse è stata eliminata da un altro dispositivo.');
        }
        // Title left empty: a work already called «Senza titolo n. N» keeps its name, any other gets
        // the next number among the works as they are now (not as the phone loaded them).
        const titolo = fields.titolo || (previous && isUntitledName(previous.data.titolo)
          ? previous.data.titolo
          : untitledName(opere.filter((o) => o !== previous).map((o) => o.data?.titolo)));
        if (isNew && !previous) target = uniqueSlug(slugify(titolo), new Set(folders.keys()));
        else if (isNew) target = previous.slug;
        const dir = `${OPERE_DIR}/${target}/`;
        for (const [i, p] of photos.entries()) {
          if (!p.upload && !files.has(dir + p.file)) {
            throw new StoreError(`La foto ${i + 1} non esiste più: toglila con × e aggiungila di nuovo.`);
          }
        }
        // A new photo already in the folder keeps its name (the earlier attempt may have numbered it differently).
        const fileNames = names.map((n, i) => (photos[i].upload && previous && fileWithId(previous.files, photos[i].upload.id)) || n);
        const now = this.now().toISOString();
        const opera = {
          ...fields,
          titolo,
          immagini: fileNames.map((n) => `./${n}`),
          ordine: previous ? previous.data.ordine : nextOrdine(opere.map((o) => o.data.ordine)),
          creataIl: previous ? previous.data.creataIl : now,
          aggiornataIl: now,
        };
        assertValid(validateOpera(opera), 'l’opera');
        result = { action: isNew ? 'create' : 'update', slug: target, opera };
        saved = fileNames;

        const changedMeanwhile = !isNew && base && previous.data.aggiornataIl !== base;
        if ((isNew && previous) || changedMeanwhile) {
          // …unless a picture itself changed since (e.g. straightened): same name, other content
          const samePictures = uploadIdx.every((i, k) => (files.get(dir + fileNames[i]) || {}).sha === shas[k]);
          // Same data, including the random names of this form's new photos: the stored version is
          // this form's own earlier attempt, whatever happened to its pictures since.
          const mine = sameOpera(previous.data, opera);
          if (mine && samePictures) {
            result.opera = previous.data; // exactly this was saved already: nothing to write
            return null;
          }
          // Someone saved this work after the form was opened: writing the whole form would undo it.
          if (changedMeanwhile && !mine) throw new StoreError(CHANGED_MEANWHILE_OPERA);
        }

        const keep = new Set([OPERA_FILE, ...fileNames]);
        const deletes = [...files.keys()].filter((p) => p.startsWith(dir) && !keep.has(p.slice(dir.length)));
        return {
          message: commitMessage(previous ? 'update' : 'create', opera.titolo),
          files: [
            { path: dir + OPERA_FILE, text: serializeOpera(opera) },
            ...uploadIdx.map((i, k) => ({ path: dir + fileNames[i], sha: shas[k] })),
          ],
          deletes,
        };
      },
    });
    for (const i of uploadIdx) {
      const preview = photos[i].upload.preview;
      if (preview) this.previews.set(`${OPERE_DIR}/${result.slug}/${saved[i]}`, URL.createObjectURL(preview));
    }
    return { ...result, commitSha: done.commitSha };
  }

  /** Deletes the artwork's whole folder. One commit. */
  async deleteOpera(slug, onProgress = () => {}) {
    onProgress({ phase: 'commit' });
    let titolo = slug;
    await this.gh.commit({
      prepare: async (head) => {
        const files = await this.gh.listFiles(head.treeSha);
        const dir = `${OPERE_DIR}/${slug}/`;
        const deletes = [...files.keys()].filter((p) => p.startsWith(dir));
        if (!deletes.length) return null; // already gone
        const json = files.get(dir + OPERA_FILE);
        if (json) {
          try {
            titolo = JSON.parse(await this.gh.readText(json.sha)).titolo || slug;
          } catch (err) {
            if (err instanceof GitHubError) throw err; // broken JSON: delete it anyway
          }
        }
        return { message: commitMessage('delete', titolo), files: [], deletes };
      },
    });
    return { action: 'delete', slug, titolo };
  }

  /**
   * New order: `slugs` first-to-last get ordine 10, 20, 30…; works added meanwhile on another
   * device (not in `slugs`) stay in front. Only changed files are written. One commit.
   */
  async reorder(slugs, onProgress = () => {}) {
    onProgress({ phase: 'commit' });
    let ordini = {};
    const res = await this.gh.commit({
      prepare: async (head) => {
        const files = await this.gh.listFiles(head.treeSha);
        const { opere } = await this.readOpere(files);
        const bySlug = new Map(opere.map((o) => [o.slug, o]));
        const wanted = slugs.filter((s) => bySlug.has(s));
        const others = opere.filter((o) => !wanted.includes(o.slug)).map((o) => o.slug); // already sorted
        const writes = [];
        ordini = {};
        [...others, ...wanted].forEach((s, i) => {
          const { data } = bySlug.get(s);
          const ordine = (i + 1) * 10;
          ordini[s] = ordine;
          if (data.ordine === ordine) return;
          const opera = { ...data, ordine };
          assertValid(validateOpera(opera), `«${data.titolo || s}»`);
          writes.push({ path: `${OPERE_DIR}/${s}/${OPERA_FILE}`, text: serializeOpera(opera) });
        });
        return writes.length ? { message: commitMessage('reorder'), files: writes } : null;
      },
    });
    // ordini: slug → its new `ordine`, for every work (the admin shows the new order at once)
    return { action: 'reorder', skipped: Boolean(res.skipped), ordini };
  }

  /**
   * Saves the profile. `ritratto`: null (no portrait) | { file } (keep) | { upload } (new photo).
   * `base`: `aggiornatoIl` of the version the screen was opened with.
   * The previous portrait file is deleted when it is replaced or removed. One commit.
   */
  async saveProfilo({ motto, bio, ritratto, base = null }, onProgress = () => {}) {
    const upload = ritratto && ritratto.upload;
    if (upload && !upload.id) upload.id = randomId(6);
    const uploadName = upload ? portraitFileName(upload.id) : null; // same name on every attempt
    const [uploadSha] = upload ? await this.uploadPhotos([upload], onProgress) : [];

    onProgress({ phase: 'commit' });
    let saved = null;
    const done = await this.gh.commit({
      prepare: async (head) => {
        const files = await this.gh.listFiles(head.treeSha);
        const previous = await this.readProfilo(files);
        const name = uploadName || (ritratto && ritratto.file) || null;
        if (ritratto && ritratto.file && !files.has(`${PROFILO_DIR}/${ritratto.file}`)) {
          throw new StoreError('Il ritratto non esiste più: aggiungilo di nuovo.');
        }
        const profilo = { motto, bio, ritratto: name ? `./${name}` : null, aggiornatoIl: this.now().toISOString() };
        assertValid(validateProfilo(profilo), 'il profilo');
        saved = profilo;
        if (base && previous && previous.data.aggiornatoIl !== base) {
          if (sameProfilo(previous.data, profilo)) {
            saved = previous.data; // an earlier attempt saved exactly this
            return null;
          }
          throw new StoreError(CHANGED_MEANWHILE_PROFILO);
        }
        const writes = [{ path: `${PROFILO_DIR}/${PROFILO_FILE}`, text: serializeProfilo(profilo) }];
        if (uploadSha) writes.push({ path: `${PROFILO_DIR}/${uploadName}`, sha: uploadSha });
        const old = previous && imageRefName(previous.data.ritratto);
        const deletes = old && old !== name && files.has(`${PROFILO_DIR}/${old}`) ? [`${PROFILO_DIR}/${old}`] : [];
        return { message: commitMessage('profilo'), files: writes, deletes };
      },
    });
    if (upload && upload.preview) this.previews.set(`${PROFILO_DIR}/${uploadName}`, URL.createObjectURL(upload.preview));
    return { action: 'profilo', profilo: saved, commitSha: done.commitSha };
  }

  /* ---------- collections ---------- */

  /**
   * The works and collezioni.json at `head`, for a collection commit. `defined` = the file's list
   * normalised as load() shows it (usableCollezioni; [] when there is no file), so the entry the form
   * was opened with compares equal, and the commit writes every entry in the contract's form. An
   * unreadable file stops the save: writing a new one would silently drop every collection in it.
   */
  async readForCollezioni(head) {
    const files = await this.gh.listFiles(head.treeSha);
    const [{ opere }, stored] = await Promise.all([this.readOpere(files), this.readCollezioni(files)]);
    if (stored.sha && !stored.file) {
      throw new StoreError('Il file delle collezioni non è leggibile, quindi non posso cambiarlo. Avvisa Martino.');
    }
    return { opere, stored, defined: stored.file ? usableCollezioni(stored.file.collezioni) : [] };
  }

  /**
   * Creates (nome = null) or updates a collection. One commit, which also renames the collection in
   * every work that carries its old name in any spelling (the same slug, CONTRACTS.md 4.4: new
   * `collezione` and `aggiornataIl`). An implicit collection (a name found only in the works) becomes
   * an entry of collezioni.json, at the end.
   * @param {{nome: string|null, fields: {nome: string, periodo: string, testo: string, inHome: boolean}, base?: object|null}} change
   *   nome = the collection's name when the form was opened (null for a new one);
   *   fields = parseCollezioneForm(...).fields;
   *   base = the entry as the form was opened with (from load().collezioni.list; edits only): if the
   *   stored one differs, the save stops with CHANGED_MEANWHILE_COLLEZIONE
   * @returns {Promise<{action: 'collezione', created: boolean, previousNome: string|null, collezione: object,
   *   collezioni: object[], aggiornatoIl: string|null, opere: Array<{slug: string, data: object}>,
   *   rewritten: Array<{slug: string, from: string, to: string}>, commitSha: string}>}
   *   collezioni / aggiornatoIl = collezioni.json as it is now; opere = the works this commit rewrote
   *   (or, when nothing was written, the collection's works as they are); rewritten = the works this
   *   commit rewrote with their `aggiornataIl` before (`from`) and now (`to`), so this phone's unsaved
   *   edits of them can follow (app.js)
   */
  async saveCollezione({ nome = null, fields, base = null }, onProgress = () => {}) {
    onProgress({ phase: 'commit' });
    const entry = plainEntry(fields);
    const isNew = nome == null;
    const renamed = !isNew && entry.nome !== nome;
    let result = null;
    const done = await this.gh.commit({
      prepare: async (head) => {
        const { opere, stored, defined } = await this.readForCollezioni(head);
        const index = isNew ? -1 : defined.findIndex((c) => sameCollezioneName(c.nome, nome));
        const members = isNew ? [] : opere.filter((o) => inCollezione(o, nome));
        // The works a rename writes: those not already carrying the new name exactly.
        const toRename = renamed ? members.filter((o) => o.data.collezione !== entry.nome) : [];
        const previous = index >= 0 ? defined[index] : members.length ? implicitEntry(nome) : null;
        const unchanged = () => {
          // Nothing to write: show the works of the collection as they are now.
          result = {
            action: 'collezione', created: isNew || index < 0, previousNome: nome, collezione: entry,
            collezioni: defined, aggiornatoIl: stored.file ? stored.file.aggiornatoIl : null,
            opere: opere.filter((o) => inCollezione(o, entry.nome)).map(({ slug, data }) => ({ slug, data })),
            rewritten: [],
          };
          return null;
        };
        // An earlier attempt of this same save reached GitHub (answer lost, «Riprova»).
        const savedAlready = defined.some((c) => sameCollezione(c, entry)) && !toRename.length;
        if (!isNew && !previous) {
          if (savedAlready) return unchanged();
          throw new StoreError('Questa collezione non esiste più: forse è stata eliminata da un altro dispositivo.');
        }
        if (previous && base && !sameCollezione(previous, base)) {
          if (savedAlready) return unchanged();
          throw new StoreError(CHANGED_MEANWHILE_COLLEZIONE);
        }
        if (isNew && savedAlready) return unchanged();
        // The name must give a slug of its own (the collection's address); a work's name that is not
        // a collection yet may be taken over exactly (that defines it).
        const slug = collezioneSlug(entry.nome);
        const taken = collezioniWithImplicit(defined, opere).filter((c, i) => {
          if (c.implicit) return !sameCollezioneName(c.nome, nome) && c.nome !== entry.nome;
          return isNew || i !== index;
        });
        const clash = taken.find((c) => collezioneSlug(c.nome) === slug);
        if (clash) throw new StoreError(`C’è già una collezione «${clash.nome}»: scegli un altro nome.`);
        if (index >= 0 && sameCollezione(previous, entry)) return unchanged();

        const now = this.now().toISOString();
        const list = [...defined];
        if (index >= 0) list[index] = entry;
        else list.push(entry);
        const file = { collezioni: list, aggiornatoIl: now };
        assertValid(validateCollezioni(file), 'la collezione');
        const writes = [{ path: COLLEZIONI_PATH, text: serializeCollezioni(file) }];
        const rewritten = [];
        const changes = [];
        for (const o of toRename) {
          const opera = { ...o.data, collezione: entry.nome, aggiornataIl: now };
          assertValid(validateOpera(opera), `«${o.data.titolo || o.slug}»`);
          writes.push({ path: `${OPERE_DIR}/${o.slug}/${OPERA_FILE}`, text: serializeOpera(opera) });
          rewritten.push({ slug: o.slug, data: opera });
          changes.push({ slug: o.slug, from: o.data.aggiornataIl, to: now });
        }
        result = {
          action: 'collezione', created: index < 0, previousNome: nome, collezione: entry,
          collezioni: list, aggiornatoIl: now, opere: rewritten, rewritten: changes,
        };
        return { message: commitMessage(index < 0 ? 'create-collezione' : 'update-collezione', entry.nome), files: writes };
      },
    });
    return { ...result, commitSha: done.commitSha };
  }

  /**
   * Deletes a collection: its entry leaves collezioni.json and its works (every spelling of its name,
   * see inCollezione) get `collezione: ""` (they stay on the site, without a collection). One commit.
   * For an implicit collection only the works change. Deleting one that is already gone writes nothing.
   * @returns {Promise<{action: 'delete-collezione', nome: string, collezioni: object[], aggiornatoIl: string|null,
   *   opere: Array<{slug: string, data: object}>, rewritten: Array<{slug: string, from: string, to: string}>,
   *   skipped: boolean}>}  opere / rewritten as in saveCollezione
   */
  async deleteCollezione(nome, onProgress = () => {}) {
    onProgress({ phase: 'commit' });
    let result = null;
    const res = await this.gh.commit({
      prepare: async (head) => {
        const { opere, stored, defined } = await this.readForCollezioni(head);
        const index = defined.findIndex((c) => sameCollezioneName(c.nome, nome));
        const members = opere.filter((o) => inCollezione(o, nome));
        result = {
          action: 'delete-collezione', nome, collezioni: defined, aggiornatoIl: stored.file ? stored.file.aggiornatoIl : null,
          opere: [], rewritten: [],
        };
        if (index < 0 && !members.length) return null; // already gone
        const now = this.now().toISOString();
        const writes = [];
        if (index >= 0) {
          const file = { collezioni: defined.filter((_, i) => i !== index), aggiornatoIl: now };
          assertValid(validateCollezioni(file), 'le collezioni');
          writes.push({ path: COLLEZIONI_PATH, text: serializeCollezioni(file) });
          Object.assign(result, { collezioni: file.collezioni, aggiornatoIl: now });
        }
        for (const o of members) {
          const opera = { ...o.data, collezione: '', aggiornataIl: now };
          assertValid(validateOpera(opera), `«${o.data.titolo || o.slug}»`);
          writes.push({ path: `${OPERE_DIR}/${o.slug}/${OPERA_FILE}`, text: serializeOpera(opera) });
          result.opere.push({ slug: o.slug, data: opera });
          result.rewritten.push({ slug: o.slug, from: o.data.aggiornataIl, to: now });
        }
        return { message: commitMessage('delete-collezione', nome), files: writes };
      },
    });
    return { ...result, skipped: Boolean(res.skipped) };
  }

  /**
   * New order of the collections: `names` first to last (implicit ones listed here become entries of
   * collezioni.json). Names are matched by slug, like the works (a name spelt differently meanwhile is
   * the same collection, and no two entries can share a slug). Collections added meanwhile on another
   * device (not in `names`) follow at the end, where a new one goes; names that no longer exist are
   * left out. Only collezioni.json is written. One commit, none when the order is already this one.
   * @param {string[]} names
   * @returns {Promise<{action: 'reorder-collezioni', collezioni: object[], aggiornatoIl: string|null, opere: [],
   *   rewritten: [], skipped: boolean}>}
   */
  async reorderCollezioni(names, onProgress = () => {}) {
    onProgress({ phase: 'commit' });
    let result = null;
    const res = await this.gh.commit({
      prepare: async (head) => {
        const { opere, stored, defined } = await this.readForCollezioni(head);
        const bySlug = new Map(collezioniWithImplicit(defined, opere).map((c) => [collezioneSlug(c.nome), plainEntry(c)]));
        const wanted = [...new Set(names.map((n) => collezioneSlug(n)))].filter((slug) => bySlug.has(slug));
        const list = [...wanted.map((slug) => bySlug.get(slug)), ...defined.filter((c) => !wanted.includes(collezioneSlug(c.nome)))];
        result = {
          action: 'reorder-collezioni', collezioni: defined, aggiornatoIl: stored.file ? stored.file.aggiornatoIl : null,
          opere: [], rewritten: [],
        };
        if (JSON.stringify(list) === JSON.stringify(defined)) return null; // already in this order
        const now = this.now().toISOString();
        const file = { collezioni: list, aggiornatoIl: now };
        assertValid(validateCollezioni(file), 'le collezioni');
        Object.assign(result, { collezioni: list, aggiornatoIl: now });
        return { message: commitMessage('reorder-collezioni'), files: [{ path: COLLEZIONI_PATH, text: serializeCollezioni(file) }] };
      },
    });
    return { ...result, skipped: Boolean(res.skipped) };
  }

  /* ---------- publishing ---------- */

  /** Latest publish of the site: { state, url, createdAt } or null. */
  async deployStatus() {
    const run = await this.gh.latestRun(WORKFLOW_FILE);
    return run ? { state: runState(run), url: run.html_url || null, createdAt: run.created_at || null } : null;
  }
}
