/**
 * «Guida»: a walkthrough of everything Tiziana can do in the admin, in Italian, one step at a time.
 *
 *   #/guida          «Cosa vuoi fare?»: one big row per topic (icon, title, one line)
 *   #/guida/<id>     one topic: «Passo 2 di 5», a short title, 1–3 short sentences and, when it helps,
 *                    the button or label she will see, drawn with the admin's own styles; «Indietro» /
 *                    «Avanti», the last step «Ho capito». A swipe left / right does the same.
 *
 * It needs no data, so it works before the login too (the login screen links to it) and while the
 * works are loading. The content is in ../guida-testi.js (plain data, checked by
 * scripts/test/admin-guida.test.mjs). «Indietro» on the first step, the back arrow and «Ho capito»
 * go back to where she came from: the menu, the login, or the screen whose «?» she tapped.
 */
import { h, icon, topbar, stickyBar } from '../ui.js';
import { GUIDA, AIUTO, topicById } from '../guida-testi.js';

/** Address of the menu and of one topic. */
export const GUIDA_HASH = '#/guida';
export const topicHash = (id) => `${GUIDA_HASH}/${encodeURIComponent(id)}`;

/** The «?» of a screen's top bar for AIUTO[key]; `beforeLeave` may ask first (resolves false = stay). */
export function helpButton(key, { beforeLeave = null } = {}) {
  const topic = topicById(AIUTO[key]);
  return h(
    'button',
    {
      type: 'button',
      class: 'icon-btn help-btn',
      'aria-label': topic ? `Guida: ${topic.titolo}` : 'Guida',
      onClick: async () => {
        if (beforeLeave && !(await beforeLeave())) return;
        location.hash = topic ? topicHash(topic.id) : GUIDA_HASH;
      },
    },
    icon('help'),
  );
}

/* ---------- what she will see, drawn like the real thing (never tappable) ---------- */

/** One item of a step's `vedi` (see guida-testi.js). */
function drawn(v) {
  const ic = v.icona ? icon(v.icona) : null;
  switch (v.tipo) {
    case 'primario':
      return h('span', { class: 'btn btn-primary' }, ic, v.testo);
    case 'secondario':
      return h('span', { class: 'btn btn-secondary' }, ic, v.testo);
    case 'piccolo':
      return h('span', { class: 'btn btn-secondary btn-small' }, ic, v.testo);
    case 'pericolo':
      return h('span', { class: 'btn btn-danger-outline' }, ic, v.testo);
    case 'conferma':
      return h('span', { class: 'btn btn-danger' }, ic, v.testo);
    case 'foto':
      return h('span', { class: 'btn btn-photo' }, ic, h('span', {}, v.testo));
    case 'strumento':
      return h('span', { class: 'tile-straighten' }, ic, v.testo);
    case 'copertina':
      return h('span', { class: 'tile-badge' }, icon('star'), v.testo);
    case 'fai-copertina':
      return h('span', { class: 'tile-cover' }, v.testo);
    case 'interruttore':
      return h(
        'span',
        { class: 'switch-row' },
        h('span', { class: 'switch-text' }, h('span', { class: 'switch-label' }, v.testo)),
        h('span', { class: `switch${v.acceso ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
        h('span', { class: 'sr-only' }, v.acceso ? ' (acceso)' : ' (spento)'),
      );
    case 'etichetta':
      return h('span', { class: `badge badge-${v.stile || 'hidden'}` }, ic, v.testo);
    case 'stato':
      return h('span', { class: `deploy deploy-${v.stile || 'online'}` }, h('span', { class: 'deploy-dot', 'aria-hidden': 'true' }), h('span', {}, v.testo));
    case 'sito':
      // the end of the © line at the bottom of every page of the site
      return h(
        'span',
        { class: 'guida-sito' },
        h('span', {}, `© ${new Date().getFullYear()} Tiziana Tschudi Belloli · `),
        h('span', { class: 'guida-sito-link' }, v.testo),
      );
    case 'chiudi':
      return h('span', { class: 'guida-chiudi', 'aria-hidden': 'true' }, icon('close'));
    case 'frecce':
      return h(
        'span',
        { class: 'guida-frecce', 'aria-hidden': 'true' },
        h('span', { class: 'icon-btn move-btn' }, icon('up')),
        h('span', { class: 'icon-btn move-btn' }, icon('down')),
      );
    case 'icona':
      return h('span', { class: 'icon-btn guida-icona', 'aria-hidden': 'true' }, ic);
    default:
      return null;
  }
}

/* ---------- the menu ---------- */

function renderMenu(app) {
  const row = (t) =>
    h(
      'a',
      { class: 'guida-row', href: topicHash(t.id) },
      h('span', { class: 'guida-row-icon', 'aria-hidden': 'true' }, icon(t.icona)),
      h('span', { class: 'guida-row-body' }, h('span', { class: 'guida-row-title' }, t.titolo), h('span', { class: 'guida-row-desc' }, t.descrizione)),
      icon('chevron', 'icon row-chevron'),
    );
  const el = h(
    'div',
    { class: 'screen' },
    topbar({ title: 'Guida', subtitle: 'TIZ · Admin', onBack: () => app.back(), backLabel: 'Indietro' }),
    h(
      'main',
      { class: 'content guida' },
      h('h2', { class: 'guida-heading' }, 'Cosa vuoi fare?'),
      h('p', { class: 'guida-intro' }, 'Tocca un argomento: te lo spiego passo per passo.'),
      h('nav', { class: 'guida-rows', 'aria-label': 'Argomenti della Guida' }, GUIDA.map(row)),
      h('p', { class: 'guida-foot' }, 'Per qualsiasi dubbio, chiama Martino.'),
    ),
  );
  return { el, name: 'guida' };
}

/* ---------- one topic, step by step ---------- */

function renderSteps(app, topic, { fromMenu }) {
  const steps = topic.passi;
  let index = 0;
  const leave = () => app.back(GUIDA_HASH);

  const counter = h('p', { class: 'guida-counter', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const dots = h('div', { class: 'guida-dots', 'aria-hidden': 'true' }, steps.map(() => h('span')));
  const card = h('section', { class: 'guida-step', 'aria-labelledby': 'guida-step-title' });
  const prevBtn = h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => go(-1) }, icon('back'), 'Indietro');
  const nextBtn = h('button', { type: 'button', class: 'btn btn-primary', onClick: () => go(1) });

  function show({ focus }) {
    const step = steps[index];
    const last = index === steps.length - 1;
    counter.textContent = `Passo ${index + 1} di ${steps.length}`;
    [...dots.children].forEach((dot, i) => {
      dot.className = i < index ? 'is-done' : i === index ? 'is-current' : '';
    });
    const title = h('h2', { class: 'guida-step-title', id: 'guida-step-title', tabindex: '-1' }, step.titolo);
    const items = (step.vedi || []).map(drawn).filter(Boolean);
    card.replaceChildren(
      title,
      ...step.testo.map((t) => h('p', { class: 'guida-text' }, t)),
      ...(items.length
        ? [h('div', { class: 'guida-vedi' }, h('p', { class: 'guida-vedi-label' }, 'Sullo schermo trovi questo:'), h('div', { class: 'guida-vedi-items' }, items))]
        : []),
    );
    nextBtn.replaceChildren(...(last ? [icon('check'), 'Ho capito'] : ['Avanti', icon('chevron')]));
    if (focus) {
      window.scrollTo(0, 0);
      title.focus({ preventScroll: true });
    }
  }

  /** «Avanti» / «Indietro»; past either end she leaves the walkthrough. */
  function go(delta) {
    const next = index + delta;
    if (next < 0 || next >= steps.length) return leave();
    index = next;
    show({ focus: true });
  }

  // A swipe across the card turns the page (the buttons stay the way to do it).
  // Touches that start near the screen's edges are the phone's own back gesture: ignored.
  let touch = null;
  card.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touch = e.touches.length === 1 && t.clientX > 30 && t.clientX < window.innerWidth - 30 ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  card.addEventListener('touchend', (e) => {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    if (dx < 0 && index < steps.length - 1) go(1);
    else if (dx > 0 && index > 0) go(-1);
  }, { passive: true });

  const el = h(
    'div',
    { class: 'screen' },
    topbar({ title: topic.titolo, subtitle: 'Guida', onBack: leave, backLabel: 'Indietro' }),
    h(
      'main',
      { class: 'content guida' },
      h('div', { class: 'guida-progress' }, counter, dots),
      card,
      // Opened from a screen's «?»: the other topics are one tap away too.
      fromMenu ? null : h('p', { class: 'guida-all' }, h('a', { class: 'btn btn-ghost btn-small', href: GUIDA_HASH }, icon('help'), 'Tutti gli argomenti della Guida')),
    ),
    stickyBar(h('div', { class: 'bar-row guida-bar' }, prevBtn, nextBtn)),
  );
  show({ focus: false });
  requestAnimationFrame(() => card.querySelector('.guida-step-title')?.focus({ preventScroll: true }));
  return { el, name: 'guida' };
}

/**
 * @param {object} app  app API: back(fallback)
 * @param {{topicId?: string, fromMenu?: boolean}} [opts]  topicId '' = the menu; fromMenu: the
 *   walkthrough was opened from the menu (else from a screen's «?» or a reload)
 */
export function renderGuida(app, { topicId = '', fromMenu = false } = {}) {
  const topic = topicId ? topicById(topicId) : null;
  return topic ? renderSteps(app, topic, { fromMenu }) : renderMenu(app);
}
