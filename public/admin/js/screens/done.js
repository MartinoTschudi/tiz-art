/**
 * Success screen after a save: "Fatto! «…» è salvata" and the publish status line under it.
 * "Vedi sul sito" turns on only when the publish of this save is finished: before that a new work
 * has no page yet (the site's 404) and an edited one still shows the old version.
 * After a collection's save or delete the main button goes back to «Collezioni».
 */
import { h, icon, stickyBar, siteButton } from '../ui.js';
import { PROFILE } from '../drafts.js';
import { inCollezione } from '../model.js';
import { deployLine } from './list.js';
import { seriePage } from './collezioni.js';

/**
 * Text and public page (slug | PROFILE | seriePage | null) for a save result. `live`: the status line
 * under the text says when it is online, so the text does not say it again. `data` = the loaded data
 * with this save in it (a collection is on the site only with a published work).
 */
function describe(result, live, data) {
  switch (result.action) {
    case 'collezione': {
      const { nome } = result.collezione;
      const shown = Boolean(data) && data.opere.some((o) => o.data.pubblicata && inCollezione(o, nome));
      if (!shown) return { text: `La collezione «${nome}» è salvata. Sul sito si vede quando ha almeno un quadro visibile.`, page: null };
      return { text: live ? `La collezione «${nome}» è salvata.` : `La collezione «${nome}» è salvata: sarà sul sito tra circa 2 minuti.`, page: seriePage(nome) };
    }
    case 'delete-collezione':
      return { text: `La collezione «${result.nome}» è stata eliminata. I suoi quadri restano sul sito, senza collezione.`, page: null };
    case 'delete':
      return { text: `«${result.titolo}» è stata eliminata. Sparirà dal sito tra circa 2 minuti.`, page: null };
    case 'profilo':
      return { text: live ? 'Il profilo è salvato.' : 'Il profilo sarà aggiornato sul sito tra circa 2 minuti.', page: PROFILE };
    default:
      return result.opera.pubblicata
        ? { text: live ? `«${result.opera.titolo}» è salvata.` : `«${result.opera.titolo}» sarà online tra circa 2 minuti.`, page: result.slug }
        : { text: `«${result.opera.titolo}» è salvata ma nascosta: non si vede sul sito.`, page: null };
  }
}

/**
 * @param {object} app  app API: state, home, newWork, collezioni, sitePage
 * @param {object} result  what the store returned
 */
export function renderDone(app, result) {
  const data = app.state.data;
  const { page } = describe(result, false, data);
  const textEl = h('p', { class: 'done-text' });
  // After a new work the next step is often another one; after an edit, back to the list.
  const isCreate = result.action === 'create';
  const home = (className) => h('button', { type: 'button', class: `btn btn-block ${className}`, onClick: () => app.home() }, 'Torna alle opere');
  const isCollezione = result.action === 'collezione' || result.action === 'delete-collezione';
  const collezioni = (className) =>
    h('button', { type: 'button', class: `btn btn-block ${className}`, onClick: () => app.collezioni() }, 'Torna alle collezioni');
  const another = (className) =>
    h('button', { type: 'button', class: `btn btn-block ${className}`, onClick: () => app.newWork() }, icon('plus'), 'Aggiungi un’altra opera');
  const status = h('div', { class: 'status-box done-status' });
  const link = h('div', { class: 'done-link' });

  function update() {
    const line = page ? deployLine(app.state.deploy) : null;
    // the short text only while the status line says when it will be online
    textEl.textContent = describe(result, Boolean(line), data).text;
    status.replaceChildren(...[line].filter(Boolean));
    if (page) link.replaceChildren(siteButton(app.sitePage(page), 'btn btn-secondary btn-block'));
  }

  const el = h(
    'div',
    { class: 'screen' },
    h(
      'main',
      { class: 'content done' },
      h('div', { class: 'done-check', 'aria-hidden': 'true' }, icon('check')),
      h('h1', { class: 'done-title' }, 'Fatto!'),
      textEl,
      page ? status : null,
      page ? link : null,
      isCreate || isCollezione ? home('btn-ghost') : result.action === 'update' ? another('btn-ghost') : null,
    ),
    stickyBar(isCreate ? another('btn-primary btn-xl') : isCollezione ? collezioni('btn-primary btn-xl') : home('btn-primary btn-xl')),
  );
  update();
  return { el, name: 'done', onDeploy: update };
}
