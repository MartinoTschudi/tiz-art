/**
 * Full-screen image viewer for artwork pages (markup: ImageViewer.astro). No dependencies.
 *
 * - Opens from any `[data-viewer-open="<index>"]` link inside the same `[data-viewer-gallery]`.
 *   The links point to the full-size JPEG, so without JavaScript they simply open the photo.
 * - <dialog>.showModal(): the rest of the page is inert (focus stays inside), Esc closes,
 *   focus returns to the link that opened it.
 * - Expand, don't swap: opened from a painting on the page, the painting grows from its frame into
 *   the viewer and shrinks back into it on close (a same-document view transition with a temporary
 *   shared name, `viewer-painting`). Without view transitions or with reduced motion it opens and
 *   closes at once.
 * - Keyboard: ← → previous/next (pan when zoomed, also ↑ ↓), + − zoom, 0 reset.
 * - Touch/mouse: swipe to change image, tap/click the painting to zoom in/out at that point,
 *   pinch or wheel to zoom, drag to pan; tap outside the painting closes. Past a limit (the edge of a
 *   zoomed painting, the only photo, the largest or smallest zoom while pinching) the painting
 *   follows a rubber band (lib/opera.ts → rubberBand) and springs back on release. After a swipe the
 *   next photo slides in from the side the finger came from (not with reduced motion).
 * - Zooming swaps in the full-size (largest) file.
 */

import { rubberBand } from './lib/opera';

interface ViewerImage {
  srcset: string;
  full: string;
  width: number;
  height: number;
  alt: string;
}

interface Point {
  x: number;
  y: number;
}

type Gesture =
  | { kind: 'drag'; start: Point; origin: Point; startTime: number; moved: boolean }
  | { kind: 'pinch'; startDistance: number; startScale: number; lastMid: Point };

const TAP_ZOOM = 2.5;
const MAX_ZOOM = 6;
const SWIPE_DISTANCE = 60; // px a swipe must travel to change image
const TAP_SLOP = 8; // px a tap may move
const TAP_TIME = 350; // ms
const KEY_PAN = 80; // px per arrow key when zoomed
/** view-transition-name shared, only while the painting grows or shrinks, by the frame and the viewer. */
const MORPH_NAME = 'viewer-painting';
/** Class on <html> while that transition runs (ImageViewer.astro times it). */
const MORPH_CLASS = 'tiz-viewer-vt';
/** The longest the grow waits for the viewer's photo to be decoded before it starts (ms). */
const DECODE_WAIT = 150;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

class ImageViewer {
  readonly #dialog: HTMLDialogElement;
  readonly #stage: HTMLElement;
  readonly #image: HTMLImageElement;
  readonly #images: ViewerImage[];
  readonly #counter: HTMLElement | null;
  readonly #announcer: HTMLElement;
  readonly #zoomButton: HTMLButtonElement;
  readonly #links: HTMLAnchorElement[];

  #index = 0;
  #opener: HTMLElement | null = null;
  /** Size of the image at zoom 1 and of the stage it is centred in. */
  #fit = { width: 0, height: 0, stageWidth: 0, stageHeight: 0 };
  #scale = 1;
  #x = 0;
  #y = 0;
  #pointers = new Map<number, Point>();
  #gesture: Gesture | null = null;
  #fullLoaded = new Set<number>();
  /** Counts the grow / shrink transitions: only the latest one cleans up after itself. */
  #morphRun = 0;
  /** Names the page's own view transitions give the frames (opera-<slug>), set aside during a morph. */
  #suspended: { element: HTMLElement; name: string }[] = [];

  constructor(gallery: HTMLElement, dialog: HTMLDialogElement) {
    this.#dialog = dialog;
    this.#stage = this.#part('stage');
    this.#image = this.#part<HTMLImageElement>('image');
    this.#announcer = this.#part('announcer');
    this.#zoomButton = this.#part<HTMLButtonElement>('zoom');
    this.#counter = dialog.querySelector('[data-viewer-counter]');
    this.#images = JSON.parse(dialog.dataset.images ?? '[]');

    this.#links = [...gallery.querySelectorAll<HTMLAnchorElement>('[data-viewer-open]')];
    this.#links.forEach((link) => {
      link.addEventListener('click', (event) => {
        // Let modified clicks (new tab, download…) keep the browser's default.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        this.open(Number(link.dataset.viewerOpen), link);
      });
    });

    this.#part('close').addEventListener('click', () => this.#close());
    dialog.querySelector('[data-viewer-prev]')?.addEventListener('click', () => this.#show(this.#index - 1));
    dialog.querySelector('[data-viewer-next]')?.addEventListener('click', () => this.#show(this.#index + 1));
    this.#zoomButton.addEventListener('click', () => this.#toggleZoom());

    dialog.addEventListener('keydown', (event) => this.#onKey(event));
    // Esc: shrink back like the close button. When the browser does not let the page hold the Esc
    // (cancel not cancelable), the dialog simply closes.
    dialog.addEventListener('cancel', (event) => {
      if (!event.cancelable) return;
      event.preventDefault();
      this.#close();
    });
    dialog.addEventListener('close', () => {
      this.#resetZoom();
      this.#opener?.focus();
    });

    dialog.addEventListener('pointerdown', (event) => this.#onPointerDown(event));
    dialog.addEventListener('pointermove', (event) => this.#onPointerMove(event));
    dialog.addEventListener('pointerup', (event) => this.#onPointerUp(event));
    dialog.addEventListener('pointercancel', (event) => this.#onPointerUp(event, true));
    dialog.addEventListener('wheel', (event) => this.#onWheel(event), { passive: false });
    new ResizeObserver(() => this.#dialog.open && this.#layout()).observe(this.#stage);
    // The low-resolution stand-in (see #placeholder) goes once the viewer's own file has loaded.
    this.#image.addEventListener('load', () => this.#placeholder(null));
    this.#image.addEventListener('error', () => this.#placeholder(null));
  }

  open(index: number, opener: HTMLElement) {
    if (this.#dialog.open) return;
    this.#opener = opener;
    const frame = this.#frameImage(opener);
    this.#morph(frame, true, () => {
      if (!this.#dialog.open) this.#dialog.showModal();
      this.#show(index);
      if (frame) this.#placeholder(frame);
    });
  }

  /** Closes the viewer; the painting shrinks back into its frame when that frame is on the page. */
  #close() {
    if (!this.#dialog.open) return;
    const link = this.#links.find((candidate) => candidate.dataset.viewerOpen === String(this.#index));
    this.#morph(link ? this.#frameImage(link) : null, false, () => this.#dialog.close());
  }

  /** The painting inside a viewer link, when it is shown on the page (not a hidden or faded slide). */
  #frameImage(link: HTMLElement): HTMLImageElement | null {
    const image = link.querySelector('img');
    if (!image || !image.complete || image.naturalWidth === 0) return null;
    return image.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false ? null : image;
  }

  /**
   * Runs `update` (open or close) as a view transition in which the frame's painting and the viewer's
   * become one element: `from` carries the shared name in the old state, `to` in the new one (a name
   * may be on one rendered element only, and the frame stays rendered under the modal dialog). The
   * frames' own names (opera-<slug>) are set aside meanwhile, or the stage painting would be drawn
   * over the dialog for the length of the transition.
   */
  #morph(frame: HTMLImageElement | null, opening: boolean, update: () => void) {
    if (!frame || reducedMotion() || typeof document.startViewTransition !== 'function') {
      update();
      return;
    }
    const run = ++this.#morphRun;
    const [from, to] = opening ? [frame, this.#image] : [this.#image, frame];
    this.#clearMorph();
    this.#suspendNames();
    from.style.viewTransitionName = MORPH_NAME;
    document.documentElement.classList.add(MORPH_CLASS);
    const transition = document.startViewTransition(async () => {
      from.style.viewTransitionName = '';
      to.style.viewTransitionName = MORPH_NAME;
      update();
      // The <img> keeps painting its previous photo until the new file is decoded: give it a short
      // moment (Doherty: well under 400 ms), so the painting does not grow out of the wrong photo.
      if (opening) await this.#decoded(DECODE_WAIT);
    });
    const cleanup = () => {
      if (run !== this.#morphRun) return; // a newer open / close took over
      this.#clearMorph();
      this.#restoreNames();
      document.documentElement.classList.remove(MORPH_CLASS);
    };
    transition.ready.catch(() => undefined); // skipped or refused: `update` has run all the same
    transition.finished.then(cleanup, cleanup);
  }

  /** Resolves once the viewer image is decoded, or after `ms` at the latest (never rejects). */
  #decoded(ms: number): Promise<void> {
    return Promise.race([
      this.#image.decode().catch(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, ms)),
    ]);
  }

  #clearMorph() {
    this.#image.style.viewTransitionName = '';
    this.#links.forEach((link) => link.querySelector('img')?.style.removeProperty('view-transition-name'));
  }

  #suspendNames() {
    if (this.#suspended.length > 0) return;
    for (const link of this.#links) {
      const name = link.style.viewTransitionName;
      if (!name) continue;
      this.#suspended.push({ element: link, name });
      link.style.viewTransitionName = 'none';
    }
  }

  #restoreNames() {
    this.#suspended.forEach(({ element, name }) => (element.style.viewTransitionName = name));
    this.#suspended = [];
  }

  /**
   * Shows the frame's already loaded picture behind the viewer image until the viewer's own (larger)
   * file has loaded: the painting is there at once (also in the view transition's new state) and gets
   * sharp a moment later. Same photo, same proportions, so it fills the image box exactly.
   */
  #placeholder(frame: HTMLImageElement | null) {
    if (frame && frame.currentSrc && !this.#image.complete) {
      this.#image.style.background = `url(${JSON.stringify(frame.currentSrc)}) center / 100% 100% no-repeat`;
    } else {
      this.#image.style.removeProperty('background');
    }
  }

  #part<T extends HTMLElement = HTMLElement>(name: string): T {
    const element = this.#dialog.querySelector<T>(`[data-viewer-${name}]`);
    if (!element) throw new Error(`Image viewer: [data-viewer-${name}] is missing`);
    return element;
  }

  #show(index: number) {
    const count = this.#images.length;
    this.#index = ((index % count) + count) % count;
    const image = this.#images[this.#index];
    this.#placeholder(null);
    this.#resetZoom();
    this.#layout();
    this.#image.removeAttribute('src');
    if (this.#fullLoaded.has(this.#index)) {
      this.#image.removeAttribute('srcset');
    } else {
      this.#image.srcset = image.srcset;
    }
    this.#image.src = image.full;
    this.#image.alt = image.alt;
    if (this.#counter) this.#counter.textContent = `${this.#index + 1} / ${count}`;
    this.#announcer.textContent = count > 1 ? `Immagine ${this.#index + 1} di ${count}: ${image.alt}` : image.alt;
    this.#preloadNeighbours();
  }

  /** Fits the image in the stage (never larger than its own pixels) and picks the srcset size. */
  #layout() {
    const image = this.#images[this.#index];
    const stage = this.#stage.getBoundingClientRect();
    const ratio = image.width / image.height;
    let width = Math.min(stage.width, image.width);
    let height = width / ratio;
    if (height > stage.height) {
      height = stage.height;
      width = height * ratio;
    }
    this.#fit = { width, height, stageWidth: stage.width, stageHeight: stage.height };
    this.#image.sizes = `${Math.ceil(width)}px`;
    this.#image.style.width = `${width}px`;
    this.#image.style.height = `${height}px`;
    this.#clampPan();
    this.#apply();
  }

  #preloadNeighbours() {
    if (this.#images.length < 2) return;
    for (const offset of [1, -1]) {
      const neighbour = this.#images[(this.#index + offset + this.#images.length) % this.#images.length];
      const preload = new Image();
      preload.sizes = this.#image.sizes;
      preload.srcset = neighbour.srcset;
    }
  }

  // ── Zoom & pan ────────────────────────────────────────────

  #maxZoom() {
    return clamp(this.#images[this.#index].width / this.#fit.width, TAP_ZOOM, MAX_ZOOM);
  }

  /**
   * Zooms keeping the painting point under (clientX, clientY) where it is. `elastic` (pinch): past the
   * largest or smallest zoom the painting follows a rubber band; #settleZoom brings it back.
   */
  #zoomTo(scale: number, clientX: number, clientY: number, elastic = false) {
    const stage = this.#stage.getBoundingClientRect();
    // Point relative to the stage centre (= the image centre when not panned).
    const px = clientX - (stage.left + stage.width / 2);
    const py = clientY - (stage.top + stage.height / 2);
    const next = elastic ? rubberBand(scale, 1, this.#maxZoom()) : clamp(scale, 1, this.#maxZoom());
    this.#x = px - ((px - this.#x) * next) / this.#scale;
    this.#y = py - ((py - this.#y) * next) / this.#scale;
    this.#scale = next;
    this.#clampPan();
    this.#apply();
    if (next > 1) this.#loadFull();
  }

  /** Back within the zoom limits after a pinch (animated by the image's transform transition). */
  #settleZoom(at: Point) {
    this.#zoomTo(this.#scale, at.x, at.y);
  }

  #zoomAtCentre(scale: number) {
    const stage = this.#stage.getBoundingClientRect();
    this.#zoomTo(scale, stage.left + stage.width / 2, stage.top + stage.height / 2);
  }

  #toggleZoom(at?: Point) {
    if (this.#scale > 1) {
      this.#resetZoom();
      this.#apply();
    } else if (at) {
      this.#zoomTo(TAP_ZOOM, at.x, at.y);
    } else {
      this.#zoomAtCentre(TAP_ZOOM);
    }
  }

  #resetZoom() {
    this.#scale = 1;
    this.#x = 0;
    this.#y = 0;
  }

  /** How far a zoomed image may move: until its edges reach the stage edges. */
  #panLimits() {
    return {
      maxX: Math.max(0, (this.#fit.width * this.#scale - this.#fit.stageWidth) / 2),
      maxY: Math.max(0, (this.#fit.height * this.#scale - this.#fit.stageHeight) / 2),
    };
  }

  #clampPan() {
    const { maxX, maxY } = this.#panLimits();
    this.#x = clamp(this.#x, -maxX, maxX);
    this.#y = clamp(this.#y, -maxY, maxY);
  }

  #apply() {
    this.#image.style.transform = `translate(${this.#x}px, ${this.#y}px) scale(${this.#scale})`;
    const zoomed = this.#scale > 1;
    this.#dialog.classList.toggle('is-zoomed', zoomed);
    this.#zoomButton.setAttribute('aria-pressed', String(zoomed));
  }

  /** Swaps in the full-size file once it is downloaded (no flash: same size, same position). */
  #loadFull() {
    const index = this.#index;
    if (this.#fullLoaded.has(index)) return;
    this.#fullLoaded.add(index);
    const full = new Image();
    full.src = this.#images[index].full;
    full
      .decode()
      .then(() => {
        if (this.#index !== index) return;
        this.#image.removeAttribute('srcset');
        this.#image.src = full.src;
      })
      .catch(() => this.#fullLoaded.delete(index));
  }

  // ── Input ─────────────────────────────────────────────────

  #onKey(event: KeyboardEvent) {
    const zoomed = this.#scale > 1;
    const pan = (dx: number, dy: number) => {
      this.#x += dx;
      this.#y += dy;
      this.#clampPan();
      this.#apply();
    };
    const actions: Record<string, () => void> = {
      ArrowLeft: () => (zoomed ? pan(KEY_PAN, 0) : this.#show(this.#index - 1)),
      ArrowRight: () => (zoomed ? pan(-KEY_PAN, 0) : this.#show(this.#index + 1)),
      ArrowUp: () => zoomed && pan(0, KEY_PAN),
      ArrowDown: () => zoomed && pan(0, -KEY_PAN),
      '+': () => this.#zoomAtCentre(this.#scale * 1.5),
      '=': () => this.#zoomAtCentre(this.#scale * 1.5),
      '-': () => this.#zoomAtCentre(this.#scale / 1.5),
      '0': () => {
        this.#resetZoom();
        this.#apply();
      },
    };
    const action = actions[event.key];
    // Arrow keys on a focused button still belong to the viewer; other keys keep their default.
    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    action();
  }

  #onPointerDown(event: PointerEvent) {
    if ((event.target as Element).closest('button')) return;
    this.#dialog.setPointerCapture(event.pointerId);
    this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.#startGesture();
  }

  /**
   * One pointer = drag (swipe or pan), two = pinch. A drag that continues a pinch is never a tap
   * (lifting the last finger must not undo the zoom).
   */
  #startGesture(afterPinch = false) {
    const points = [...this.#pointers.values()];
    // A drag gets .is-dragging (no transition) from its first move, so a settle that is still running
    // (e.g. after a pinch) can finish while the finger stays still.
    if (points.length >= 2) {
      this.#dialog.classList.add('is-dragging');
      this.#gesture = {
        kind: 'pinch',
        startDistance: distance(points[0], points[1]) || 1,
        startScale: this.#scale,
        lastMid: midpoint(points[0], points[1]),
      };
    } else if (points.length === 1) {
      this.#gesture = {
        kind: 'drag',
        start: points[0],
        origin: { x: this.#x, y: this.#y },
        startTime: performance.now(),
        moved: afterPinch,
      };
    }
  }

  #onPointerMove(event: PointerEvent) {
    if (!this.#pointers.has(event.pointerId) || !this.#gesture) return;
    this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...this.#pointers.values()];
    const gesture = this.#gesture;

    if (gesture.kind === 'pinch' && points.length >= 2) {
      const mid = midpoint(points[0], points[1]);
      this.#x += mid.x - gesture.lastMid.x;
      this.#y += mid.y - gesture.lastMid.y;
      gesture.lastMid = mid;
      this.#zoomTo((gesture.startScale * distance(points[0], points[1])) / gesture.startDistance, mid.x, mid.y, true);
      return;
    }
    if (gesture.kind !== 'drag') return;

    const point = points[0];
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    if (distance(point, gesture.start) > TAP_SLOP) gesture.moved = true;
    this.#dialog.classList.add('is-dragging');
    if (this.#scale > 1) {
      // Pan the zoomed painting; past its edges on a rubber band.
      const { maxX, maxY } = this.#panLimits();
      this.#x = rubberBand(gesture.origin.x + dx, -maxX, maxX);
      this.#y = rubberBand(gesture.origin.y + dy, -maxY, maxY);
    } else if (this.#images.length > 1) {
      // Swipe: the painting follows the finger horizontally (the photos wrap around: no edge).
      this.#x = dx;
    } else {
      // The only photo: nothing to swipe to, so it resists and springs back.
      this.#x = rubberBand(dx, 0, 0);
    }
    this.#apply();
  }

  #onPointerUp(event: PointerEvent, cancelled = false) {
    if (!this.#pointers.has(event.pointerId)) return;
    this.#pointers.delete(event.pointerId);
    const gesture = this.#gesture;
    this.#gesture = null;
    this.#dialog.classList.remove('is-dragging');

    // Pinch ended: back within the zoom limits; with one finger still down, continue as a pan.
    if (gesture?.kind === 'pinch') {
      this.#settleZoom(gesture.lastMid);
      if (this.#pointers.size > 0) this.#startGesture(true);
      return;
    }
    if (!gesture || cancelled) return this.#settle();

    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    const isTap = !gesture.moved && performance.now() - gesture.startTime < TAP_TIME;

    if (isTap) {
      // Hit-test by position: with pointer capture the event target is always the dialog.
      const box = this.#image.getBoundingClientRect();
      const onImage =
        event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      if (onImage) this.#toggleZoom({ x: event.clientX, y: event.clientY });
      else if (this.#scale === 1) this.#close();
      return;
    }
    if (this.#images.length > 1 && this.#scale === 1 && Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
      this.#show(this.#index + (dx < 0 ? 1 : -1));
      // The next photo comes in from the side the finger came from, as far off as the old one went.
      this.#slideIn(-dx);
      return;
    }
    this.#settle();
  }

  /** Back to rest after an incomplete swipe or a pull past an edge (the transform transition animates it). */
  #settle() {
    if (this.#scale === 1) {
      this.#x = 0;
      this.#y = 0;
    } else {
      this.#clampPan();
    }
    this.#apply();
  }

  /** Starts the photo just shown `offset` px to the side, then lets it settle to the centre. */
  #slideIn(offset: number) {
    if (reducedMotion()) return;
    this.#dialog.classList.add('is-dragging');
    this.#image.style.transform = `translate(${offset}px, 0px) scale(1)`;
    this.#image.getBoundingClientRect(); // commit the start position without a transition
    this.#dialog.classList.remove('is-dragging');
    this.#apply();
  }

  #onWheel(event: WheelEvent) {
    event.preventDefault();
    // Trackpad pinch arrives as ctrl+wheel with small deltas; a mouse wheel has large ones.
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
    this.#zoomTo(this.#scale * factor, event.clientX, event.clientY);
  }
}

/** Sets up every gallery on the page. */
export function initImageViewers() {
  document.querySelectorAll<HTMLElement>('[data-viewer-gallery]').forEach((gallery) => {
    const dialog = gallery.querySelector<HTMLDialogElement>('dialog[data-viewer]');
    if (dialog) new ImageViewer(gallery, dialog);
  });
}
