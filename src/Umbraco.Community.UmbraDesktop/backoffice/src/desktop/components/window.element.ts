import type { UmbraDesktopApp, Rect, UmbraDesktopAppSubject, UmbraDesktopPane, UmbraDesktopWindow } from '../types';
import { UMBRADESKTOP_STRIP_BUTTON_PADDING, UMBRADESKTOP_STRIP_ICON_BOX } from './strip-button.js';
import type { UmbraDesktopResizeEdges } from '../window-model';
import { clampResizeOrigin, clampWindowPosition, isResizable, resizeRect, restoreDragPosition, windowName } from '../window-model';
import { startFrameWatches, UmbraDesktopFrameThemeController } from '../frame-watches.js';
import type { UmbraDesktopFrameSink } from '../frame-watches.js';
import { progressCaption } from '../progress/progress.js';
import type { UmbraDesktopTask } from '../progress/progress.js';
import { UMBRADESKTOP_PROGRESS_TRACK_DEFAULT, progressStyles, renderProgress } from '../progress/progress-view.js';
import { UMBRADESKTOP_NOTIFICATION_CENTRE_CONTEXT } from '../notifications/notification-centre.context-token.js';
import type { UmbraDesktopNotificationCentreContext } from '../notifications/notification-centre.context.js';
import {
  UMBRADESKTOP_BODY_LOAD_TIMEOUT_MS,
  UMBRADESKTOP_CONTROL_WIDTH,
  UMBRADESKTOP_DEFAULT_METRICS,
  UMBRADESKTOP_TITLEBAR_BORDER,
  UMBRADESKTOP_TITLEBAR_HEIGHT,
  UMBRADESKTOP_UNSAVED_MARKER_SIZE,
  UMBRADESKTOP_WINDOW_BORDER,
  UMBRADESKTOP_WINDOW_KEEP_VISIBLE,
  UMBRADESKTOP_WINDOW_MIN_SIZE,
  UMBRADESKTOP_PATH_HEIGHT,
  UMBRADESKTOP_PATH_LINE,
  UMBRADESKTOP_OPEN_HELP_EVENT,
  UMBRADESKTOP_CHROME_ICON_PX,
  UMBRADESKTOP_DIALOG_FLASH_STEPS,
  UMBRADESKTOP_DIALOG_FLASH_STEP_MS,
} from '../constants';
import { minWindowSizeForContent } from '../window-chrome.js';
import { buildCrumbs, windowShowsPath } from '../path/crumbs.js';
import { watchFramePath } from '../path/path-watcher.js';
import type { UmbraDesktopPathCrumb, UmbraDesktopPathView } from '../path/types.js';
// Side-effect import, exactly as with the notices element above: registering
// `<umbradesktop-window-path>` is what makes the strip in `render` resolve to something, and
// nothing else in the bundle imports that module, so without this line Vite tree-shakes it out and
// a section window silently paints no path.
import './window-path.element.js';
// Side-effect import, as with `app-host.element.js` below: registering
// `<umbradesktop-window-notices>` is what makes the stack in `render` resolve to something.
import './window-notices.element.js';
import { noticeIconName, windowNotices, worstSeverity } from '../notices/notices.js';
import { UMBRADESKTOP_WINDOW_MANAGER_CONTEXT } from '../window-manager.context-token';
import type { UmbraDesktopWindowManagerContext } from '../window-manager.context';
import { UmbraDesktopThemeStyles } from '../theme/theme-styles.controller.js';
import { UMBRADESKTOP_THEME_CONTEXT } from '../theme/theme.context-token.js';
import { css, customElement, html, keyed, nothing, property, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
// Side-effect import: registering `<umbradesktop-app-host>` is what makes the element branch of
// `#renderBody` resolve to something. Nothing else in the bundle imports that module, so without
// this line Vite tree-shakes it out and an element window paints an empty body — invisibly to both
// gates, since `tsc` still type-checks the file and the host's own test imports it directly.
import './app-host.element.js';
// Side-effect import, on the same terms as the three above: registering `<umbradesktop-loader>` is
// what makes the overlay in `render` resolve to something, and an unregistered custom element
// paints nothing without complaining — which on this one would look exactly like a window that
// loaded instantly, right up until a slow one showed a blank cover instead.
import './loader.element.js';
import './window-pane.element.js';
import {
  UMBRADESKTOP_PANE_HIDE_EVENT,
  UMBRADESKTOP_PANE_POPOUT_EVENT,
  UmbraDesktopWindowPaneElement,
  type UmbraDesktopPaneActionDetail,
  type UmbraDesktopPaneDragDetail,
} from './window-pane.element.js';
import {
  liftMotion,
  paneMotion,
  prefersReducedMotion,
  rememberLift,
  takeLift,
  UMBRADESKTOP_PANE_CLOSE_MS,
  UMBRADESKTOP_PANE_EASING,
  UMBRADESKTOP_PANE_LIFT_MS,
  UMBRADESKTOP_PANE_OPEN_MS,
} from '../windows/pane-motion.js';
import { attachedKind, dialogOf, paneTotal } from '../window-group.js';
import { dialogApp } from '../windows/dialog-request.js';
import { attachedPageAlias, attachedPaths, createAttachedAppApp, createAttachedPageApp, readAttachedRequest } from '../windows/attached-page.js';
import { previewTargetFromPath, withoutWorkspaceView } from '../preview/preview-target.js';
import type { UmbraDesktopPreviewTarget } from '../preview/preview-target.js';
import { createPreviewApp, UMBRADESKTOP_PREVIEW_APP_ALIAS } from '../preview/preview-model.js';
import { UmbraDesktopCompareAvailability } from '../compare/availability.controller.js';
import { createCompareApp, UMBRADESKTOP_COMPARE_APP_ALIAS } from '../compare/compare-model.js';
import { besideAppAlias, besideContentIds, createBesideApp } from '../beside/beside-model.js';
import type { UmbraDesktopBesideView } from '../beside/beside-model.js';
import { besideOfferIn, shownViewIn, watchFrameViews } from '../beside/beside-offer.js';
import { announceWindowFrame, forgetWindowFrame } from '../beside/owner-frames.js';
import { UMBRADESKTOP_SETTINGS_CONTEXT } from '../settings/settings.context-token.js';
import { UMBRADESKTOP_APP_CATALOGUE_CONTEXT } from '../app-catalogue.context-token.js';
import { UmbraDesktopFrameSessionController } from '../session/frame-session.js';
import { backofficePathFromBaseHref } from '../boot/backoffice-path.js';

/** The eight resize handles: direction (for the cursor class) + which edges each pulls. */
const RESIZE_HANDLES: ReadonlyArray<{ dir: string; edges: UmbraDesktopResizeEdges }> = [
  { dir: 'n', edges: { top: true } },
  { dir: 's', edges: { bottom: true } },
  { dir: 'e', edges: { right: true } },
  { dir: 'w', edges: { left: true } },
  { dir: 'ne', edges: { top: true, right: true } },
  { dir: 'nw', edges: { top: true, left: true } },
  { dir: 'se', edges: { bottom: true, right: true } },
  { dir: 'sw', edges: { bottom: true, left: true } },
];

/**
 * How far the pointer must travel across a maximized titlebar before the drag un-maximizes the
 * window. Without it a bare click — or the first half of the double-click that toggles maximize —
 * would shrink the window out from under the user.
 */
const RESTORE_DRAG_THRESHOLD = 5;

/**
 * How far a pane's header must be dragged, in any direction, before the pane tears off into a
 * floating window: a short, deliberate pull, the way a browser tab comes away from its strip. More
 * than {@link RESTORE_DRAG_THRESHOLD}, because that one only separates a click from a drag, and a
 * pane that popped out whenever a click on its header wobbled would be worse than one that needs
 * pulling. The first version waited for the pointer to leave the window altogether, which on a wide
 * window was most of the way across the screen.
 */
const PANE_TEAR_OFF_THRESHOLD = 12;

/**
 * A single draggable desktop window. Its body is whichever kind the app's `content` names: a
 * backoffice iframe, or one self-contained app element (see `#renderBody`). Presentational state
 * comes from the `window` property; all mutations go through the manager.
 *
 * The chrome injection, the theme mirroring and the reload belong to the iframe kind alone, because
 * all of it exists to manage a second booting backoffice. Mostly the element kind misses them by
 * construction rather than by a flag, since those paths start from `iframe.body`, which an element
 * window has not got; `render` and `willUpdate` are the two that branch on `content.kind`
 * explicitly, and they say so where they do.
 *
 * `.focus-catcher` is the one piece of iframe machinery an element body does reach on purpose, and
 * its own comment in `render` explains why it is kept there.
 */
@customElement('umbradesktop-window')
export class UmbraDesktopWindowElement extends UmbLitElement {
  @property({ attribute: false })
  window?: UmbraDesktopWindow;

  @state()
  private _dragging = false;

  /**
   * Whether something is being dragged over the page: items between windows, or files from the OS.
   * The focus catcher lets a drag through while it is, since a drag is not a click (see the
   * catcher's comment in `render`).
   */
  @state()
  private _dragOverPage = false;

  @state()
  private _loading = true;

  /**
   * The desktop chrome theme id in force, stamped onto an element app so it may branch.
   *
   * An element app lives in this document, so it inherits every desktop token by ordinary CSS
   * inheritance and needs nothing from here to look right. This is for the app that wants to do
   * more than take colours: a game whose board is square under Windows 98 and rounded under macOS
   * has to know which it is, and an attribute it can select on is a cheaper contract than a context
   * it has to consume.
   *
   * Stamped on the app host, which forwards it to the app's own element. Both, not either: an app
   * with a shadow root selects on itself with `:host([data-umbradesktop-theme='win98'])` (design
   * D9, which rejects the ancestor form `:host-context` because Firefox has never shipped it),
   * while an app that renders into light DOM has no `:host` at all and reads the attribute from its
   * parent instead.
   *
   * `@state` rather than a `#`-private field with a `requestUpdate()` beside every assignment. Two
   * reasons, in order: decorators cannot be applied to a `#`-private name, so "make it reactive"
   * and "keep it `#`" are not both available; and of the two remaining shapes this is the one where
   * forgetting is impossible — a theme change that scheduled no render would leave the attribute on
   * last session's theme, silently, since nothing else in this element reads the field. `@state`
   * also dirty-checks, so the identical re-emissions an observable produces cost nothing, where a
   * bare `requestUpdate()` would re-render for each.
   *
   * Empty until the theme context resolves, and the empty string renders *no* attribute rather than
   * an empty one — see `#renderBody`.
   */
  @state()
  private _chromeThemeId = '';

  /**
   * The crumbs the frame's current route resolves to, for the windows that draw a path strip.
   *
   * `@state` for the same reason `_chromeThemeId` is: the watcher reports from outside the render
   * cycle, and a plain field would leave the strip showing wherever the window happened to be when
   * it last rendered for some other reason.
   */
  @state()
  private _crumbs: UmbraDesktopPathCrumb[] = [];

  /**
   * Whether the frame is showing a document, which is what offers a preview of it.
   *
   * From the dirty watcher's subjects, the one place that already knows what the frame's workspaces
   * are showing. Cleared on every frame load along with them.
   */
  @state()
  private _document = false;

  /**
   * The workspace view this window shows, for the path strip to name, and whether it can open beside
   * the editor, which puts the side-panel button on it (issue #131). Re-read from the frame whenever
   * its router renders or routes, and when the setting or the opt-out lists change; cleared on every
   * frame load.
   */
  @state()
  private _view?: UmbraDesktopPathView;

  /** The alias of the view `_view` names, which is what finds it among the attached content. */
  #viewAlias?: string;

  /** The person's setting for Open beside; on until the settings context says otherwise. */
  #viewsBeside = true;

  /** Every workspace view alias on the desktop's and the packages' opt-out lists. */
  #notBeside: ReadonlySet<string> = new Set();

  /** Stops watching the frame's router for the view on screen; see `#startBesideWatch`. */
  #stopBesideWatch?: () => void;

  /** Stops hearing which windows show something else. */
  #stopSubjects?: () => void;

  /** A pending re-read of the view on screen, so a burst of router events costs one. */
  #besideTimer?: number;

  /**
   * Bumped by an attached window's reload, and the key its body is committed under, so a reload
   * remounts the content. See `#renderBody`.
   */
  @state()
  private _bodyGeneration = 0;

  /**
   * Whether this window has a dialog open (#179), which keeps it waiting: its content is dimmed
   * under a scrim, out of reach of the pointer and the keyboard, while its titlebar and frame still
   * move, resize and minimize it. Read from the window list, since the dialog is a window of its own.
   */
  @state()
  private _dialogOpen = false;

  /**
   * Whether this dialog is flashing, because somebody clicked the window it keeps waiting. The flash
   * is the theme's own active and inactive titlebar, swapped a few times as Windows does, so every
   * theme flashes in its own colours.
   */
  @state()
  private _flashing = false;

  /** Whether the flash draws the dialog inactive at this moment. See {@link _flashing}. */
  @state()
  private _flashOff = false;

  /** The dialog's `flashes` at the last update, to see it move. */
  #flashes = 0;

  /** The running flash's timer. */
  #flashTimer?: number;

  /**
   * What this app window has open beside it, for its app's `attached` property (#144): each key the
   * app opened a page under, and the page it is on. Read from the whole window list, because a
   * floating page is a window of its own and its routes do not touch this window's state. Replaced
   * only when the answer changes, so the app is not told the same thing on every move and focus.
   */
  @state()
  private _attached: Readonly<Record<string, string>> = {};

  /**
   * Every dock zone on offer; this window draws the ones that are its own. See the manager's
   * `dockZones` for why the owner draws them rather than the desktop.
   */
  @state()
  private _dockZones: ReadonlyArray<{ side: string; rect: Rect; active: boolean; ownerId: string }> = [];

  /**
   * The active theme's geometry, which is what turns the app's **content** minimum into the
   * window minimum this element writes into its own inline style.
   *
   * Read from the theme context rather than from the window manager, even though the manager holds
   * the same object for its own sizing. The manager arrives through `consumeContext` into a
   * `#`-private field with no `requestUpdate` beside it, so a render that read it before the
   * context resolved would keep whatever minimum it computed then; this lands in reactive state on
   * the same observable the theme id does, so a theme change re-renders the frame with the new
   * floor. Two readers of one source, not two sources.
   *
   * Starts on the base chrome's metrics, which is also what the Umbraco theme publishes, so the
   * gap before a theme resolves is a real geometry rather than zeroes.
   */
  @state()
  private _metrics = UMBRADESKTOP_DEFAULT_METRICS;

  #manager?: UmbraDesktopWindowManagerContext;

  /**
   * Stops the current frame's shared watches (`frame-watches.ts`): unsaved changes, uploads, location,
   * Help and notifications. Replaced on every frame load, because a reload hands us a new document
   * and the listeners on the old one are gone with it, and called on disconnect so a closed window
   * leaves nothing subscribed inside a frame that is about to die.
   */
  #stopFrameWatches?: () => void;

  /**
   * Stops the current frame's path watcher. Replaced and released on exactly the same occasions as
   * {@link #stopFrameWatches}, and for the same reason. Window-only, so not one of the shared watches.
   */
  #stopPathWatch?: () => void;

  /** Where this window's notifications go instead of into its own frame. */
  #notifications?: UmbraDesktopNotificationCentreContext;

  #startPointer = { x: 0, y: 0 };
  #startRect = { x: 0, y: 0 };
  #startSurface = { left: 0, top: 0, w: 0, h: 0 };
  #pendingRestore = false;
  #resizing = false;
  #resizeEdges: UmbraDesktopResizeEdges = {};
  #resizeStartPointer = { x: 0, y: 0 };
  #resizeStartRect: Rect = { x: 0, y: 0, w: 0, h: 0 };

  /** Keeps the frame on the desktop's light or dark theme; see `UmbraDesktopFrameThemeController`. */
  #frameTheme = new UmbraDesktopFrameThemeController(this, () => this.#frameDocument(), () => this.#onReload());

  /** Locks the desktop instead when the frame lands on core's sign-in page (#160, design §7). */
  #frameSession = new UmbraDesktopFrameSessionController(this);

  /** Stops watching the current frame's own session; see `UmbraDesktopFrameSessionController.watch`. */
  #stopSessionWatch?: () => void;

  constructor() {
    super();
    // Adopts the active theme's window-surface stylesheet into this element's shadow root.
    new UmbraDesktopThemeStyles(this, 'window');
    this.consumeContext(UMBRADESKTOP_WINDOW_MANAGER_CONTEXT, (ctx) => {
      this.#manager = ctx ?? undefined;
      if (ctx) this.observe(ctx.dockZones, (zones) => (this._dockZones = zones ?? []), '_umbraDesktopDockZones');
      if (ctx) this.observe(ctx.windows, (list) => this.#readWindows(list), '_umbraDesktopAttachedPages');
      // What the document is decides whether Compare has anything to do, and it arrives after the window has.
      this.#stopSubjects?.();
      this.#stopSubjects = ctx?.onSubjectsChanged?.((id) => {
        if (id !== this.window?.id) return;
        this.#compareAvailability.follow(ctx.subjectsOf(id).find((subject) => subject.entityType === 'document'));
        this.requestUpdate();
      });
    });
    this.consumeContext(UMBRADESKTOP_NOTIFICATION_CENTRE_CONTEXT, (ctx) => {
      this.#notifications = ctx ?? undefined;
    });
    // The desktop's chrome theme, which is a different thing from Umbraco's light/dark above: that
    // one decides a *variant*, this one decides which of the five chromes is being painted. Only an
    // element app needs it, and only an app that branches structurally rather than on colour, so
    // this is the whole of the plumbing — see `_chromeThemeId`.
    //
    // `resolved` and not a `themeId` observable, because there is no such observable and this does
    // not warrant adding one: `resolved` carries the theme in force, and reading `theme.id` off it
    // is how the context's own `metrics` reaches `theme.metrics`.
    this.consumeContext(UMBRADESKTOP_THEME_CONTEXT, (context) => {
      if (!context) return;
      this.observe(
        context.resolved,
        (resolved) => {
          this._chromeThemeId = resolved?.theme.id ?? '';
          // The same subscription carries the geometry, because it is the same fact: `resolved`
          // holds the theme in force, and `theme.metrics` is how the theme context's own `metrics`
          // observable is fed. A window with no theme resolved falls back to the base chrome's.
          this._metrics = resolved?.theme.metrics ?? UMBRADESKTOP_DEFAULT_METRICS;
        },
        'observeChromeThemeId',
      );
    });
    // Open beside's setting and opt-out lists (issue #131). Turning the setting off also closes the
    // views open beside this window, at once rather than after a reload (design §7).
    this.consumeContext(UMBRADESKTOP_SETTINGS_CONTEXT, (context) => {
      if (!context) return;
      this.observe(
        context.viewsBeside,
        (enabled) => {
          this.#viewsBeside = enabled !== false;
          if (!this.#viewsBeside) this.#closeBesideViews();
          this.#scheduleBesideCheck();
        },
        '_umbraDesktopViewsBeside',
      );
    });
    this.consumeContext(UMBRADESKTOP_APP_CATALOGUE_CONTEXT, (context) => {
      if (!context) return;
      this.observe(
        context.viewsNotBeside,
        (aliases) => {
          this.#notBeside = new Set(aliases);
          this.#scheduleBesideCheck();
        },
        '_umbraDesktopViewsNotBeside',
      );
    });
  }

  override connectedCallback() {
    super.connectedCallback();
    document.addEventListener('dragenter', this.#onPageDragEnter, true);
    for (const type of ['drop', 'dragend', 'pointermove']) document.addEventListener(type, this.#onPageDragEnd, true);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('dragenter', this.#onPageDragEnter, true);
    for (const type of ['drop', 'dragend', 'pointermove']) document.removeEventListener(type, this.#onPageDragEnd, true);
    this._dragOverPage = false;
    clearInterval(this.#flashTimer);
    this.#stopFrameWatches?.();
    this.#stopFrameWatches = undefined;
    this.#stopPathWatch?.();
    this.#stopPathWatch = undefined;
    this.#stopSessionWatch?.();
    this.#stopSessionWatch = undefined;
    this.#stopBesideWatch?.();
    this.#stopBesideWatch = undefined;
    this.#stopSubjects?.();
    this.#stopSubjects = undefined;
    window.clearTimeout(this.#besideTimer);
    if (this.window) forgetWindowFrame(this.window.id);
  }

  /**
   * The document inside this window's frame, when it is ours to touch. `contentDocument` is null
   * for a cross-origin frame, which is the one case there is nothing to be done about.
   * @returns The frame's document, or undefined.
   */
  #frameDocument(): Document | undefined {
    const iframe = this.renderRoot?.querySelector('iframe.body') as HTMLIFrameElement | null;
    return iframe?.contentDocument ?? undefined;
  }

  #onIframeLoad(e: Event) {
    const iframe = e.target as HTMLIFrameElement;
    if (!this.window) return;
    // A frame sent to core's sign-in page is not a page this window is on: it stays covered, starts
    // no watches (the location watch would record the sign-in page as where to reopen it), and the
    // desktop locks instead. Sent back to the last page it was on once signed in again.
    this.#stopSessionWatch?.();
    this.#stopSessionWatch = undefined;
    const content = this.window.app.content;
    const returnTo = this.window.location ?? (content.kind === 'iframe' ? content.url : '');
    if (this.#frameSession.landed(iframe, backofficePathFromBaseHref(document.baseURI), returnTo)) {
      this._loading = true;
      return;
    }
    // The frame's own session, watched from out here because a frame that starts up signed out never
    // loads this package, and so never runs its session modals (#160).
    this.#stopSessionWatch = this.#frameSession.watch(iframe);
    // Keep the loader up until the header is actually stripped, so the booting
    // backoffice (with its own header) never flashes into view.
    // Every backoffice window reports its location, strip or not, since every one of them can be
    // reopened.
    this.#stopFrameWatches = startFrameWatches(iframe, this.#frameSink(), [
      'chrome',
      'uploads',
      'dirty',
      'location',
      'help',
      'notifications',
    ]);
    this.#startPathWatch(iframe);
    this.#startBesideWatch(iframe);
    // Told after the watches, so a view beside this window remounts against a page whose own
    // watchers are already running.
    if (this.window) announceWindowFrame(this.window.id, iframe);
    // A frame boots on the stored alias, so it is normally already right — but a theme changed
    // while it was still loading would have been missed, and the reload path lands here too.
    this.#frameTheme.apply();
    // Safety net: reveal anyway if the shell never reports ready. The same deadline the element
    // path gives its own loader, for the reason the constant carries.
    window.setTimeout(() => (this._loading = false), UMBRADESKTOP_BODY_LOAD_TIMEOUT_MS);
  }

  /**
   * Take the window's overlay down for an element body, which never raises it again.
   *
   * `_loading` starts `true` so the booting backoffice never flashes into view, and `#onIframeLoad`
   * is what lowers it again. An element body has no load event of its own and the app host paints
   * its own spinner while the dynamic import is in flight, so leaving the flag set would cover that
   * spinner with a second one and spin the reload glyph forever. Clearing it here rather than in
   * `render` because `render` may not write reactive state: Lit warns about it and it costs a
   * second render pass. `willUpdate` is the hook that exists for exactly this, and a write from it
   * lands in the update already in flight.
   *
   * The kind check is the load-bearing half, not a tidiness one: without it the overlay comes down
   * on the first update of an *iframe* window too, which is the flash of the booting backoffice's
   * own header that `_loading = true` exists to prevent and that `#onIframeLoad` is built to time.
   * `window-body.test.ts` asserts both directions so dropping it fails rather than looks fine.
   * @param changed The properties this update is for.
   */
  override willUpdate(changed: Map<string, unknown>) {
    const flashes = this.window?.flashes ?? 0;
    if (flashes > this.#flashes) this.#flash();
    this.#flashes = flashes;
    // Chained up even though neither `UmbLitElement` nor the element-api mixin defines it today:
    // a base class gaining a `willUpdate` in an Umbraco minor would otherwise break silently.
    super.willUpdate(changed);
    if (changed.has('window') && this.window?.app.content.kind === 'element') this._loading = false;
  }

  /**
   * Where this window's frame watches report: the manager, under this window's id, and this element
   * for what it draws itself. Built per load; the reports read `this.window` when they arrive, since
   * the window's state object is replaced on every manager update.
   * @returns The sink.
   */
  #frameSink(): UmbraDesktopFrameSink {
    const id = this.window?.id ?? '';
    const centre = this.#notifications;
    return {
      chromeProfile: this.window?.app.chromeProfile,
      // Attached content is narrower than the backoffice's own minimum by design (#144).
      narrow: !!this.window?.owner,
      // Keep the loader up until the header is actually stripped, so the booting backoffice (with its
      // own header) never flashes into view.
      loaded: () => (this._loading = false),
      setDirty: (dirty) => this.#manager?.setDirty(id, dirty),
      setSubjects: (subjects) => {
        this.#manager?.setSubjects(id, subjects);
        this._document = subjects.some((s) => s.entityType === 'document');
      },
      setSaves: (saves) => this.#manager?.setSaves(id, saves),
      setLocation: (location) => this.#manager?.setLocation(id, location),
      setTasks: (tasks) => this.#manager?.setTasks(id, 'frame', tasks),
      openHelp: (target) =>
        this.dispatchEvent(new CustomEvent(UMBRADESKTOP_OPEN_HELP_EVENT, { detail: { target }, bubbles: true, composed: true })),
      // No centre, no watcher: a watcher hides the frame's toasts once it is listening, so starting
      // one with nowhere to send what it hears would swallow every notification in the window. A
      // window outside a desktop keeps drawing its own, which is the direction to fail in.
      notifications: centre ? { centre, sourceId: id, source: () => this.window?.app.name ?? '' } : undefined,
    };
  }

  /**
   * Watch the freshly loaded frame for where it is, so the path strip can say so.
   *
   * Restarted rather than reused on each load, exactly as the dirty watch is: a reload replaces the
   * frame's document and takes the previous watcher's listeners with it. The crumbs are reset to the
   * window's own root at the same time, so a window never shows the last document's path over the
   * new one's while the new one is still resolving — and a window that lands somewhere with no
   * ancestry at all keeps a strip saying where it is rather than an empty bar.
   *
   * Returns early for a window that draws no strip, so a Log Viewer or a game never pays for
   * subscriptions nothing renders.
   * @param iframe The window's freshly loaded frame.
   */
  #startPathWatch(iframe: HTMLIFrameElement) {
    this.#stopPathWatch?.();
    this.#stopPathWatch = undefined;
    const w = this.window;
    const doc = iframe.contentDocument;
    if (!w || !doc || !windowShowsPath(w.app)) return;
    this._crumbs = buildCrumbs(w.app, [], undefined);
    this.#stopPathWatch = watchFramePath(doc, (path) => {
      // Re-read the app rather than closing over `w.app`: a window's app never changes, but its
      // state object is replaced on every manager update, and reading through `this.window` is how
      // the rest of this element does it.
      const app = this.window?.app;
      if (!app) return;
      this._crumbs = buildCrumbs(app, path.structure, path.currentName, path.activeVariant, path.language);
    });
  }

  /**
   * Open something about the document this window is showing beside it, or close it when it is open.
   *
   * A toggle, because the strip's button shows as pressed while its content is open, pane or floating,
   * and pressing a pressed button is how you let it go. The document and variant are read off the
   * frame's route at the moment the editor asks, because the route is the one place that says which
   * variant is being edited; the window's subjects know the document but not the language. Titled after
   * the document, from the strip's own current crumb.
   * @param alias The kind of content.
   * @param titleTerm The title's term, which takes the document's name.
   * @param create Builds the app from what the frame shows and the title.
   * @param floating Whether to open it as a window of its own.
   */
  #toggleBesideDocument(
    alias: string,
    titleTerm: string,
    create: (ownerId: string, target: UmbraDesktopPreviewTarget, title: string) => UmbraDesktopApp,
    floating: boolean,
  ) {
    const w = this.window;
    if (!w || !this.#manager) return;
    const open = attachedKind(this.#manager.getWindows(), w.id, alias);
    if (open) {
      if (open.kind === 'pane') void this.#hidePane(open.pane.id);
      else this.#manager.closeAttached(w.id, open.window.id);
      return;
    }
    const iframe = this.renderRoot.querySelector('iframe.body') as HTMLIFrameElement | null;
    let pathname = '';
    try {
      pathname = iframe?.contentWindow?.location.pathname ?? '';
    } catch {
      // A frame that navigated cross-origin has no readable route, and nothing to show beside it.
    }
    const target = previewTargetFromPath(pathname);
    if (!target) return;
    const current = this._crumbs.find((c) => c.current)?.label ?? w.app.name;
    const title = this.localize.term(titleTerm, this.localize.string(current));
    this.#manager.openAttached(w.id, create(w.id, target, title), 'right', { floating });
  }

  /** Open a preview of the document this window is showing, or close the one already open (#21). */
  #onPreview = (event: CustomEvent<{ floating?: boolean }>) =>
    this.#toggleBesideDocument(UMBRADESKTOP_PREVIEW_APP_ALIAS, 'umbraDesktop_previewTitle', createPreviewApp, !!event.detail?.floating);

  /** Knows whether the document has another version to compare it with (#246). */
  #compareAvailability = new UmbraDesktopCompareAvailability(this, () => this.requestUpdate());

  /**
   * Whether the document this window is showing has no other version yet.
   * @param w The window.
   * @returns True once that is known.
   */
  #hasNothingToCompare(w: UmbraDesktopWindow): boolean {
    const unique = !w.owner && previewTargetFromPath(w.location ?? '')?.unique;
    const subject = unique && this.#manager?.subjectsOf(w.id).find((s) => s.entityType === 'document' && s.unique === unique);
    return !!subject && this.#compareAvailability.hasNothing(subject.unique, subject.getPersistedData());
  }

  /** Open a comparison of the document this window is showing, or close the one already open (#246). */
  #onCompare = (event: CustomEvent<{ floating?: boolean }>) =>
    this.#toggleBesideDocument(
      UMBRADESKTOP_COMPARE_APP_ALIAS,
      'umbraDesktop_compareTitle',
      (ownerId, target, title) => createCompareApp(ownerId, target.unique, title),
      !!event.detail?.floating,
    );

  /**
   * Watch the freshly loaded frame for the workspace view on screen, to offer it beside the editor
   * (issue #131).
   *
   * Re-read whenever the frame's router has rendered or routed. Restarted on each load, like the
   * other watches. A document window only: not an attached window, which cannot own one, and not a
   * window without a path strip, which has nowhere to put the button.
   * @param iframe The window's freshly loaded frame.
   */
  #startBesideWatch(iframe: HTMLIFrameElement) {
    this.#stopBesideWatch?.();
    this.#stopBesideWatch = undefined;
    this._view = undefined;
    const w = this.window;
    const frame = iframe.contentWindow;
    if (!w || !frame || w.owner || !windowShowsPath(w.app)) return;
    this.#stopBesideWatch = watchFrameViews(frame, () => this.#scheduleBesideCheck());
    this.#scheduleBesideCheck();
  }

  /**
   * Re-read the view on screen soon: once straight after the router's event, which comes after it
   * has put the new view in, and once more after the view has had time to render itself, since a
   * router slot inside its shadow root only exists once it has (rule 6). Timers rather than frames,
   * so a window in a background tab still follows.
   */
  #scheduleBesideCheck() {
    window.clearTimeout(this.#besideTimer);
    this.#besideTimer = window.setTimeout(() => {
      this.#checkBeside();
      this.#besideTimer = window.setTimeout(() => this.#checkBeside(), 400);
    }, 0);
  }

  /**
   * Read the view on screen and whether it may open beside the editor, and update the strip.
   * @returns The view to offer beside the editor, or undefined.
   */
  #checkBeside(): UmbraDesktopBesideView | undefined {
    const w = this.window;
    const frame = (this.renderRoot?.querySelector('iframe.body') as HTMLIFrameElement | null)?.contentWindow;
    const watched = !!w && !!frame && !w.owner && windowShowsPath(w.app);
    const shown = watched ? shownViewIn(frame!)?.view : undefined;
    const offer = watched ? besideOfferIn(frame!, this.#viewsBeside, this.#notBeside) : undefined;
    this.#viewAlias = shown?.alias;
    const next: UmbraDesktopPathView | undefined = shown
      ? { label: shown.meta?.label || shown.name || shown.alias, icon: shown.meta?.icon, beside: !!offer }
      : undefined;
    // Compared by value, so a re-read that finds the same view does not re-render the strip.
    if (JSON.stringify(next) !== JSON.stringify(this._view)) this._view = next;
    return offer;
  }

  /** Close every workspace view open beside this window, as panes or floating. */
  #closeBesideViews() {
    const w = this.window;
    if (!w || !this.#manager) return;
    for (const id of besideContentIds(this.#manager.getWindows(), w.id)) this.#manager.closeAttached(w.id, id);
  }

  /**
   * Open the view on screen beside the editor, and send the window back to its first view (issue
   * #131, design §2). As a window of its own on Shift-click, which the strip reports as `floating`.
   *
   * Checked again first, because a view may build its router after the button appeared, and the
   * button must never open something that then does not work. Opening a view already open beside
   * this window focuses it, since each view is its own attached kind. Titled after the view and the
   * document, from the strip's own current crumb.
   */
  #onBeside = (event: CustomEvent<{ floating?: boolean }>) => {
    const w = this.window;
    // A toggle while the view is open beside this window, as Preview is: pressing the pressed
    // button closes it, and the window stays on the view, which reads as moving it back. Shift-click
    // asks for a window, and one is already open in some form, so that only brings it forward.
    const open =
      w && this.#manager && this.#viewAlias
        ? attachedKind(this.#manager.getWindows(), w.id, besideAppAlias(this.#viewAlias))
        : undefined;
    if (w && this.#manager && open) {
      if (event.detail?.floating) this.#manager.focus(open.kind === 'pane' ? w.id : open.window.id);
      else if (open.kind === 'pane') void this.#hidePane(open.pane.id);
      else this.#manager.closeAttached(w.id, open.window.id);
      return;
    }
    const view = this.#checkBeside();
    if (!w || !view || !this.#manager) return;
    const current = this._crumbs.find((c) => c.current)?.label ?? w.app.name;
    const label = view.meta?.label || view.name || view.alias;
    const title = this.localize.term('umbraDesktop_besideTitle', this.localize.string(label), this.localize.string(current));
    this.#manager.openAttached(w.id, createBesideApp(w.id, view, title), 'right', { floating: !!event.detail?.floating });
    const frame = (this.renderRoot.querySelector('iframe.body') as HTMLIFrameElement | null)?.contentWindow;
    if (!frame) return;
    const pathname = frame.location.pathname;
    const first = withoutWorkspaceView(pathname);
    // Through the frame's own history, which its router patches, as a tab click would route.
    if (first !== pathname) frame.history.pushState(null, '', first);
  };

  /**
   * A registered app said whether it holds unsaved work, through the attribute its host watches.
   *
   * The app-window half of what the frame's dirty watch does for an iframe, and it lands on the
   * same `setDirty`, which is the point: the titlebar marker, the taskbar marker and the close guard
   * need no idea which kind of window they are guarding. What the app shows, if anything the server
   * can change, comes separately with {@link #onAppSubject} (#176).
   * @param event The host's report.
   */
  #onAppDirty = (event: CustomEvent<{ dirty: boolean }>) => {
    const id = this.window?.id;
    if (id) this.#manager?.setDirty(id, event.detail.dirty);
  };

  /**
   * A registered app asked to close its window, from a Close command of its own. The same
   * `requestClose` the close button calls, so unsaved work is asked about first. Stopped here: the
   * request is about this window and nothing above it. The template names the event as a literal,
   * since Lit binds no interpolated event names; `window-app-close.test.ts` dispatches it through
   * `UMBRADESKTOP_CLOSE_REQUEST_EVENT`, so the two cannot drift apart unnoticed.
   * @param event The app's request.
   */
  #onAppCloseRequest = (event: Event) => {
    event.stopPropagation();
    const id = this.window?.id;
    if (id) void this.#manager?.requestClose(id);
  };

  /**
   * A registered app's work, as its host collected it from the app's `umbradesktop-task` events.
   * The app-window half of the frame's upload watch, landing on the same `setTasks` under its own
   * source, so the manager sums the two rather than one overwriting the other. Issue #108 D5.
   * @param event The host's report.
   */
  #onAppTasks = (event: CustomEvent<{ tasks: ReadonlyArray<UmbraDesktopTask> }>) => {
    const id = this.window?.id;
    if (id) this.#manager?.setTasks(id, 'app', event.detail.tasks);
  };

  /**
   * Route the frame to a crumb the strip reported.
   *
   * Guarded by `confirmDiscard`, for the same reason the reload button is: leaving a workspace
   * throws away whatever it is holding, and the shell asks before it does that. Declining leaves the
   * frame exactly where it was, because nothing has happened at the point the answer comes back.
   *
   * The href arrives as core wrote it, which is usually base-relative — `section/media`, meant to be
   * resolved against the frame document's `<base href="/umbraco/">`. Resolving it against `baseURI`
   * here rather than pasting it onto a path is what stops a crumb clicked from a deep route landing
   * on `/umbraco/section/media/workspace/media/edit/<guid>/section/media`.
   * @param event The strip's navigate event.
   */
  async #onCrumbNavigate(event: CustomEvent<{ href: string }>) {
    const w = this.window;
    if (!w || w.app.content.kind !== 'iframe') return;
    const iframe = this.renderRoot?.querySelector('iframe.body') as HTMLIFrameElement | null;
    const frameWindow = iframe?.contentWindow;
    const doc = iframe?.contentDocument;
    if (!frameWindow || !doc) return;

    const mayDiscard = this.#manager ? await this.#manager.confirmDiscard(w.id) : true;
    if (!mayDiscard) return;

    const target = new URL(event.detail.href, doc.baseURI);
    // A route change rather than a load, so the window keeps the backoffice it has already booted.
    // The backoffice's router acts on the history entry, so the push and the event are both needed:
    // pushing alone changes the URL and renders nothing.
    frameWindow.history.pushState(null, '', target.pathname + target.search);
    frameWindow.dispatchEvent(new PopStateEvent('popstate'));
  }

  /**
   * Handle the titlebar's reload button: ask first when the frame is holding unsaved changes,
   * since reloading discards them exactly as closing the window would.
   *
   * Deliberately separate from {@link #onReload}, which must stay silent. Its other caller is
   * the frame theme controller, reloading a frame to pick up a theme whose CSS is a loader function
   * rather than a link — a display preference the user did not aim at this window, and one that
   * would otherwise interrogate every dirty window the moment the backoffice theme changed.
   *
   * The button this handles is drawn for an iframe body only, so this is the iframe path by
   * construction. An element app is never watched for unsaved changes in the first place — the
   * watcher starts from `#onIframeLoad`, which such a window has not got — so it closes without a
   * question, which is the same call the reload button's own removal made about a game's state.
   */
  async #onReloadClick() {
    if (!this.window) return;
    // No manager means nothing knows this window is dirty, so there is nothing to warn about —
    // reload rather than swallowing the click, which is what `await this.#manager?.…` would do.
    const mayDiscard = this.#manager ? await this.#manager.confirmDiscard(this.window.id) : true;
    if (mayDiscard) this.#onReload();
  }

  /**
   * Reload the hosted app, the way F5 would in a browser tab. Windows host a full backoffice
   * document, so a stale list or a change made elsewhere can only be picked up by re-fetching —
   * and pressing F5 on the desktop itself would reload the whole desktop instead.
   *
   * **An iframe operation only, and the control that calls it is drawn only on an iframe window.**
   * It used to recreate an element app too, under a titlebar button relabelled "Restart" (design
   * D14), and that button is gone: on an element window it did nothing that closing the window and
   * opening it again does not, since the element is destroyed either way, and it cost a fixed 46px
   * of a titlebar that turned out not to have 46px to spare. An iframe is the case where reload is
   * genuinely different from close-and-reopen, because it re-fetches a remote document in place and
   * keeps the window's route, size and position.
   */
  #onReload() {
    const w = this.window;
    // Narrowed rather than asserted, and it earns its keep twice: it is what lets the frame's own
    // `url` be read below, and it is the guard for the caller that is not the button — the theme
    // sync falls back to a reload for a theme whose CSS cannot be mirrored, and it must not act on
    // a window that has no frame to reload.
    if (!w || w.app.content.kind !== 'iframe') return;
    const iframe = this.renderRoot?.querySelector('iframe.body') as HTMLIFrameElement | null;
    if (!iframe) return;
    // Cover the frame again: the reloading backoffice re-renders its own header before the
    // chrome styles are re-injected, which would otherwise flash into view.
    this._loading = true;
    try {
      // Same-origin backoffice: reload in place, so the window keeps whatever route the user
      // navigated to inside it.
      iframe.contentWindow?.location.reload();
    } catch {
      // Cross-origin document — `location.reload()` is off limits there. Re-pointing the frame
      // always reloads, at the cost of returning to the app's entry route.
      iframe.src = w.app.content.url;
    }
  }

  /**
   * The smallest this window may be, in the frame's own sizing box.
   *
   * One place, because two callers must agree: the inline `min-width`/`min-height` this element
   * renders, and the clamp `#onResizeMove` applies while a handle is being dragged. A resize
   * clamped to one number while the CSS enforced another is a window that fights the pointer.
   * @param w The window being sized.
   * @returns The minimum window size under the active theme.
   */
  #minWindowSize(w: UmbraDesktopWindow) {
    const own = minWindowSizeForContent(
      w.app.minSize,
      UMBRADESKTOP_WINDOW_MIN_SIZE,
      this._metrics,
      // Same term the manager spends when it opens the window, from the same predicate, so the
      // size a window opens at and the size it may be dragged to cannot disagree about the strip.
      (windowShowsPath(w.app) ? this._metrics.pathbarHeight : 0) + (w.owner ? this._metrics.pathbarHeight : 0),
    );
    // Plus every pane at the width it has, from the same function the manager's floor uses, so a
    // resize squeezes the window's own content and never a pane out of it.
    return { w: own.w + paneTotal(w), h: own.h };
  }

  /**
   * Position and size of the desktop surface this window is laid out against — the frame's offset
   * parent. Measured once per drag so the clamp costs no layout work per pointer move.
   * @returns The surface rectangle in client coordinates, falling back to the viewport if the
   * frame is not laid out yet.
   */
  #surfaceRect(): { left: number; top: number; w: number; h: number } {
    const frame = this.renderRoot?.querySelector('.frame') as HTMLElement | null;
    const surface = frame?.offsetParent as HTMLElement | null;
    if (!surface) return { left: 0, top: 0, w: window.innerWidth, h: window.innerHeight };
    const box = surface.getBoundingClientRect();
    return { left: box.left, top: box.top, w: surface.clientWidth, h: surface.clientHeight };
  }

  /**
   * Take pointer capture, and carry on if the browser refuses.
   *
   * Capture is how a drag survives the pointer leaving the titlebar — and leaving it is the whole
   * point, since every snap zone is somewhere else. But `setPointerCapture` throws for a pointer id
   * the browser has no active pointer for, and thrown from the first line of a `pointerdown`
   * handler that takes the rest of the handler with it: the drag would never start at all. The
   * drag itself does not depend on capture; it depends on getting the moves, which it still gets
   * for as long as the pointer is over the titlebar.
   * @param e The pointer event whose target should take capture.
   */
  #capture(e: PointerEvent) {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // No capture; the drag runs uncaptured rather than not at all.
    }
  }

  #onTitlePointerDown = (e: PointerEvent) => {
    if (!this.window) return;
    this.#startPointer = { x: e.clientX, y: e.clientY };
    this.#startSurface = this.#surfaceRect();
    this.#capture(e);
    if (this.window.state === 'maximized' || this.window.snapped) {
      // Arm the drag rather than starting it — a window that fills a half or the whole desktop only
      // gives that up once the pointer proves the intent by moving.
      this.#pendingRestore = true;
      return;
    }
    this._dragging = true;
    this.#startRect = { x: this.window.rect.x, y: this.window.rect.y };
  };

  /**
   * Turn a drag on a maximized or snapped titlebar into a drag of the restored window, the way
   * Windows and macOS do: past the movement threshold the window gives up the area it was filling
   * and comes back to its previous size, arriving under the pointer, and the drag carries on from
   * there.
   *
   * The two cases differ only in where the size being restored to is kept. A maximized window is
   * laid out at 100% and never overwrote its `rect`, so `rect` is its own restore rectangle; a
   * snapped one had to overwrite `rect` to be drawn as a half at all, and kept the original in
   * `restoreRect`.
   * @param e The pointer move being handled.
   */
  #restoreUnderPointer(e: PointerEvent) {
    const w = this.window;
    if (!w) return;
    const travelled = Math.max(
      Math.abs(e.clientX - this.#startPointer.x),
      Math.abs(e.clientY - this.#startPointer.y),
    );
    if (travelled < RESTORE_DRAG_THRESHOLD) return;
    const size = w.snapped ? (w.restoreRect ?? w.rect) : w.rect;
    const pos = restoreDragPosition(e.clientX - this.#startSurface.left, this.#startSurface, size);
    this.#pendingRestore = false;
    this._dragging = true;
    // Re-anchor the drag to where the window now is, so the next move is a delta from here.
    this.#startPointer = { x: e.clientX, y: e.clientY };
    this.#startRect = pos;
    if (w.snapped) this.#manager?.unsnapTo(w.id, pos.x, pos.y);
    else this.#manager?.restoreTo(w.id, pos.x, pos.y);
  }

  #onTitlePointerMove = (e: PointerEvent) => {
    if (this.#pendingRestore) this.#restoreUnderPointer(e);
    if (!this._dragging || !this.window) return;
    const dx = e.clientX - this.#startPointer.x;
    const dy = e.clientY - this.#startPointer.y;
    // Clamped so a window can never be dragged out of reach: the titlebar stays on the desktop.
    const { x, y } = clampWindowPosition(
      { ...this.window.rect, x: this.#startRect.x + dx, y: this.#startRect.y + dy },
      this.#startSurface,
      // The active theme's margins; falls back to the Umbraco theme's until the manager context
      // resolves (the two are identical today, so there is no visible gap in practice).
      // The manager publishes the active theme's margins; the constant only covers the moment
      // before `consumeContext` has resolved. It stays correct because the Umbraco theme builds
      // its own metrics from this same constant — the two are one value, not two that agree.
      this.#manager?.keep ?? UMBRADESKTOP_WINDOW_KEEP_VISIBLE,
    );
    this.#manager?.move(this.window.id, x, y);
    // Only once the drag has travelled: a window already parked against an edge sits inside that
    // edge's snap zone, and offering to snap it there the instant its titlebar is touched would
    // turn every click on such a window into a resize.
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= RESTORE_DRAG_THRESHOLD) {
      this.#manager?.previewSnap(this.window.id, {
        x: e.clientX - this.#startSurface.left,
        y: e.clientY - this.#startSurface.top,
      });
    }
  };

  #onTitlePointerUp = (e: PointerEvent) => {
    // Before the flags are cleared, because a snap is what this drag turned out to be asking for.
    // `commitSnap` is a no-op when nothing was on offer, so an ordinary drag ends here untouched.
    if (this.window) this.#manager?.commitSnap(this.window.id);
    this._dragging = false;
    this.#pendingRestore = false;
    this.#release(e);
  };

  /**
   * End a titlebar drag the browser took back before the pointer was released.
   *
   * The browser sends this instead of `pointerup` when it claims a pointer mid-gesture: an
   * operating-system gesture, a touch it decides is a pan, a lost capture. Without it the drag stayed
   * switched on with no `pointerup` coming to end it, and the next `pointermove` over the titlebar,
   * even a mouse passing by with no button down, carried on dragging the window. Unlike a release it
   * withdraws the snap on offer rather than taking it: nobody let go over that edge. The window
   * stays wherever the drag had already put it, since every move was applied as it happened.
   * @param e The cancelled pointer's event.
   */
  #onTitlePointerCancel = (e: PointerEvent) => {
    this.#manager?.clearSnapPreview();
    this._dragging = false;
    this.#pendingRestore = false;
    this.#release(e);
  };

  /**
   * Give up the pointer capture a gesture took, and carry on if there was none.
   * @param e The event that ended the gesture, whose target took capture in `#capture`.
   */
  #release(e: PointerEvent) {
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Nothing was captured — see `#capture`.
    }
  }

  #onResizeDown = (e: PointerEvent, edges: UmbraDesktopResizeEdges) => {
    if (!this.window || this.window.state !== 'normal') return;
    e.stopPropagation();
    this.#manager?.focus(this.window.id);
    this.#resizing = true;
    this.#resizeEdges = edges;
    this.#resizeStartPointer = { x: e.clientX, y: e.clientY };
    this.#resizeStartRect = { ...this.window.rect };
    this.#capture(e);
  };

  #onResizeMove = (e: PointerEvent) => {
    if (!this.#resizing || !this.window) return;
    const dx = e.clientX - this.#resizeStartPointer.x;
    const dy = e.clientY - this.#resizeStartPointer.y;
    // Origin-clamped for the same reason as the drag: pulling the top edge up past the desktop
    // would take the titlebar — the only grab handle — with it.
    const rect = clampResizeOrigin(
      resizeRect(this.#resizeStartRect, this.#resizeEdges, dx, dy, this.#minWindowSize(this.window)),
    );
    this.#manager?.resize(this.window.id, rect);
  };

  /**
   * End a resize, whether the pointer was released or the browser cancelled it.
   *
   * One handler for both because a resize has nothing to commit: every move already resized the
   * window, so ending it is only a matter of switching it off. Listening for `pointercancel` too is
   * what stops a cancelled resize carrying on under the next pointer to cross the handle. See
   * `#onTitlePointerCancel`.
   * @param e The `pointerup` or `pointercancel` event.
   */
  #onResizeEnd = (e: PointerEvent) => {
    this.#resizing = false;
    this.#release(e);
  };

  #onFocus = () => {
    if (this.window) this.#manager?.focus(this.window.id);
  };

  /**
   * The element inside the app that last had keyboard focus: the playfield, the text box, the
   * button. Given back when the window is activated again, the way an operating system window
   * remembers its focused control, rather than whatever the app would focus first.
   */
  #lastFocus?: HTMLElement;

  /** Whether the window was active and shown at the last update, to see it become so. */
  #wasActive = false;

  /** Whether the window was minimized at the last update, to see it become so. */
  #wasMinimized = false;

  /**
   * Remember what inside the app took focus. The first node of the composed path, so a control
   * inside the app's own shadow root is remembered rather than the app element around it.
   * @param event The focusin, from anywhere in the window's body.
   */
  #onBodyFocusIn = (event: FocusEvent) => {
    const target = event.composedPath()[0];
    if (target instanceof HTMLElement && this.#appHost?.contains(this.#hostOf(target))) this.#lastFocus = target;
  };

  /**
   * Keep a click on the window's own chrome from taking focus out of the app, and bring it back
   * to the app when it was somewhere else.
   *
   * A mousedown's default moves focus to the nearest focusable ancestor of what was pressed, and
   * nothing in the titlebar, the frame's edges or the resize handles is one, so pressing any of
   * them put focus on the page body: an app that pauses when it loses focus paused on a resize, and
   * one that takes the keyboard lost it until it was clicked again. Preventing the default leaves
   * focus where it was, which is only right when it was already in the app. When it was on something
   * outside, a taskbar control say, the window does not change from inactive to active, so nothing
   * else would hand the app the keyboard, and the next Space would press that control again.
   *
   * A press inside the app itself is the app's business and is left alone, and so is a press in an
   * attached pane, whose content is its own, and every press in an iframe window, whose focus is its
   * frame's own.
   * @param event The mousedown, anywhere on the frame.
   */
  #onFrameMouseDown = (event: MouseEvent) => {
    if (this.window?.app.content.kind !== 'element') return;
    const path = event.composedPath();
    if (this.#appHost && path.includes(this.#appHost)) return;
    if (path.some((node) => node instanceof UmbraDesktopWindowPaneElement)) return;
    event.preventDefault();
    void this.#giveAppFocus();
  };

  /**
   * A press on the focus catcher of an inactive element window: activate it, and stop the press
   * from moving focus. Prevented at pointerdown rather than mousedown, because activating removes
   * the catcher, and the mousedown that follows would land on whatever is underneath it, inside the
   * app, where a press on anything not focusable moves focus to the page body.
   * @param event The pointerdown on the catcher.
   */
  #onCatcherPointerDown = (event: PointerEvent) => {
    if (this.window?.app.content.kind === 'element') event.preventDefault();
    this.#onFocus();
  };

  /** A drag came over the page, from inside it or from the OS. */
  #onPageDragEnter = () => {
    this._dragOverPage = true;
  };

  /**
   * A drag ended: dropped, or let go. Files dragged off the page and let go elsewhere send neither,
   * so the pointer moving again ends it too: the browser sends no pointer event during a drag. Not
   * dragleave, whose `relatedTarget` Chrome leaves empty inside the page as well.
   */
  #onPageDragEnd = () => {
    if (this._dragOverPage) this._dragOverPage = false;
  };

  /** The app host in the body, for an element window once it has rendered. */
  get #appHost(): HTMLElement | undefined {
    return this.shadowRoot?.querySelector<HTMLElement>('umbradesktop-app-host') ?? undefined;
  }

  /**
   * The outermost element in this document's light tree that holds `node`, walking out of any
   * shadow roots on the way: for a control inside an app's shadow root, the app element itself.
   * @param node The node to place.
   * @returns The element to test containment against.
   */
  #hostOf(node: Node): Node {
    let current = node;
    for (let root = current.getRootNode(); root instanceof ShadowRoot && root !== this.shadowRoot; root = current.getRootNode()) {
      current = root.host;
    }
    return current;
  }

  /**
   * Whether keyboard focus is already somewhere inside this window's app, or in one of its attached
   * panes, where it is the pane's and giving it to the app would pull it out from under the user.
   * @param host The app host.
   * @returns True when the focused element, however deep in shadow roots, is in the app or a pane.
   */
  #focusIsInside(host: HTMLElement): boolean {
    // Focus anywhere under this window's shadow root, retargeted to the element in it that holds
    // it: the app element for a control deep in the app's own shadow root, the pane for one in a pane.
    const active = this.shadowRoot?.activeElement;
    return !!active && (host.contains(active) || active instanceof UmbraDesktopWindowPaneElement);
  }

  /**
   * Take keyboard focus from wherever it is, for a window whose app has nothing to take it.
   *
   * Pressing another window's titlebar or body used to move focus to the page body, so the app being
   * left always lost the keyboard. Those presses no longer move focus, so without this the keyboard
   * stayed where it was: in the window behind, where a game ran on and steered on the arrow keys and
   * an editor took what was typed next. This leaves focus on the page body, as that press did.
   *
   * By way of this window's own frame, rather than by blurring whatever has focus, because of Safari:
   * blurring an iframe element does not take focus out of the frame there, so a backoffice window
   * behind kept every key (measured in Safari and in WebKit, 2026-09-30; Chrome and Firefox do let
   * go). Focusing something in this document takes focus out of any frame in every browser, and
   * blurring that leaves the page body. The frame is focusable only for that moment, so a click on
   * the window's chrome never lands focus on it.
   */
  #blurFocused(): void {
    const frame = this.shadowRoot?.querySelector<HTMLElement>('.frame');
    if (!frame || !document.activeElement || document.activeElement === document.body) return;
    frame.tabIndex = -1;
    frame.focus({ preventScroll: true });
    frame.blur();
    frame.removeAttribute('tabindex');
  }

  /**
   * Give the app keyboard focus now that its window is active, unless it already has it.
   *
   * To the control that last had focus in it, or to the app element itself when nothing has yet,
   * which is the case for an app that has just opened. An app element that is not focusable simply
   * does not take it, and an app that focuses something of its own when it first renders has done
   * so by the time this runs, so it is left alone. After the app has mounted, because a window that
   * has just opened is active before its app has loaded.
   *
   * This is what lets a keyboard app come back to where it was by every route into its window: a
   * click on its body (through the focus catcher), on its titlebar, or on its taskbar button, where
   * focus would otherwise stay on the button and the next Space would press it again.
   *
   * When the app takes nothing, focus is still taken from wherever it was, so the keyboard never
   * stays with a window that is no longer active. See `#blurFocused`.
   */
  async #giveAppFocus(): Promise<void> {
    const host = this.#appHost as (HTMLElement & { mountComplete?: Promise<void> }) | undefined;
    if (!host) return;
    await host.mountComplete;
    if (!this.window?.active || this.window.state === 'minimized' || this.#focusIsInside(host)) return;
    const remembered = this.#lastFocus?.isConnected && host.contains(this.#hostOf(this.#lastFocus)) ? this.#lastFocus : undefined;
    (remembered ?? (host.firstElementChild as HTMLElement | null))?.focus({ preventScroll: true });
    if (!this.#focusIsInside(host)) this.#blurFocused();
  }

  /**
   * Take the keyboard out of this window as it is minimized.
   *
   * A hidden window must not keep the keyboard: a game that pauses when it loses focus would run on
   * out of sight, and keys would go to something nobody can see. A press on the minimize button no
   * longer moves focus (see `#onFrameMouseDown`), so without this it is left to the browser to notice
   * that the focused element is hidden. Chrome, Firefox and Safari notice at once; WebKit did not
   * always in time for the test that pins it (measured 2026-09-30). This does not wait for either.
   */
  #releaseFocus(): void {
    let active = this.shadowRoot?.activeElement ?? null;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (active instanceof HTMLElement || active instanceof SVGElement) active.blur();
  }

  /**
   * Hand the app the keyboard whenever its window becomes active and shown: opened, clicked,
   * brought forward from the taskbar or restored. Take it back when the window is minimized.
   * Element windows only; an iframe window's focus is its frame's.
   * @param changed The properties this update is for.
   */
  override updated(changed: Map<string, unknown>) {
    super.updated(changed);
    const w = this.window;
    const active = !!w && w.app.content.kind === 'element' && w.active && w.state !== 'minimized';
    const minimized = !!w && w.app.content.kind === 'element' && w.state === 'minimized';
    if (active && !this.#wasActive) void this.#giveAppFocus();
    if (minimized && !this.#wasMinimized) this.#releaseFocus();
    this.#wasActive = active;
    this.#wasMinimized = minimized;
    if (changed.has('window')) this.#movePanes();
  }

  /**
   * Double-clicking the titlebar toggles maximize/restore, as on Windows/GNOME/KDE. Does nothing for
   * a `resizable: false` window, as on Windows, where double-clicking Minesweeper's titlebar did not
   * maximize it either. The manager would refuse anyway; this just does not ask.
   */
  #onTitleDblClick = () => {
    if (!this.window || !isResizable(this.window)) return;
    const maximized = this.window.state === 'maximized';
    this.#manager?.setState(this.window.id, maximized ? 'normal' : 'maximized');
  };

  /**
   * A crisp, font-independent window-control glyph drawn as inline SVG. Stroke and fill are set
   * in CSS via `currentColor`, so the mark follows the button's text colour (and turns white on
   * the close button's danger hover).
   * @param kind Which control the glyph represents.
   * @returns The SVG template for that control.
   */
  #controlGlyph(kind: 'reload' | 'minimize' | 'maximize' | 'restore' | 'close') {
    const glyphs = {
      // A near-full ring with a *solid* arrowhead, the way Chrome and Material draw refresh. The
      // stroked right-angle arrowhead that Lucide (and so Umbraco's own icon-refresh) uses is only
      // a couple of pixels of mark at this size and reads as a nick in the circle, not an arrow.
      reload: html`<svg class="glyph ring" viewBox="0 0 16 16">
        <path d="M8 2.6 A5.4 5.4 0 1 0 13.4 8"></path>
        <path class="solid" d="M7.6 0.5 L11.7 2.6 L7.6 4.7 Z"></path>
      </svg>`,
      minimize: html`<svg class="glyph" viewBox="0 0 12 12"><line x1="2.5" y1="6.5" x2="9.5" y2="6.5"></line></svg>`,
      maximize: html`<svg class="glyph" viewBox="0 0 12 12"><rect x="2.5" y="2.5" width="7" height="7"></rect></svg>`,
      restore: html`<svg class="glyph" viewBox="0 0 12 12">
        <rect x="2.5" y="3.5" width="6" height="6"></rect>
        <path d="M4.5 3.5 V2 H9.5 V7 H8"></path>
      </svg>`,
      close: html`<svg class="glyph" viewBox="0 0 12 12">
        <line x1="3" y1="3" x2="9" y2="9"></line>
        <line x1="9" y1="3" x2="3" y2="9"></line>
      </svg>`,
    };
    return glyphs[kind];
  }

  /**
   * The window body: a backoffice iframe, or a self-contained app element.
   *
   * The element branch deliberately carries none of the iframe branch's machinery: no chrome
   * injection, no theme mirroring, no reload-in-place, because all three exist to manage a booting
   * second backoffice and there is not one here. The app host owns its own load state, including a
   * spinner for the dynamic import and a timeout for one that never resolves, so this window does
   * not put an overlay over it either.
   *
   * The element is committed plainly, with no `keyed` wrapper. There used to be one, keyed on an
   * `_appInstance` counter, and it was what made the titlebar's Restart button mean anything: a
   * changed key throws the old element away instead of reusing it with its board still on screen.
   * That button is gone (see `#onReload`), nothing else ever bumped the counter, and a key nothing
   * changes is a key. Lit reuses this element across every other re-render, which is exactly what
   * the theme binding below depends on.
   *
   * `.alias` is passed for the host's console diagnostics only, because a load failure is otherwise
   * unattributable: the error says what went wrong and the host has no idea which of the installed
   * apps it went wrong for. This is the only place that knows, and it is one property away. The host
   * treats it as non-reactive precisely so passing it here cannot restart a running app.
   *
   * `data-umbradesktop-theme` is an attribute on the host, so a theme change re-commits it on the
   * element already mounted rather than replacing that element. That is the difference between
   * recolouring a game and restarting one, and it is why the plain commit above matters: a `keyed`
   * wrapper whose key moved on a theme change would restart every app in every window the moment
   * somebody switched theme. The host takes it from there — it reads the attribute back as a reactive property and
   * writes it onto the app's own element, which is where an app's `:host(...)` selector can see it.
   *
   * `|| nothing` rather than the raw value, so an unresolved theme renders no attribute at all.
   * `data-umbradesktop-theme=""` would still match `[data-umbradesktop-theme]`, which hands an app
   * a positive existence check and an unusable value; absent is a state an app can actually
   * recognise. The attribute's name is `UMBRADESKTOP_THEME_ATTRIBUTE`, spelled out here only
   * because Lit's `html` interpolates attribute values and not their names — `window-body.test.ts`
   * reads it back through the constant so the two cannot drift apart unnoticed.
   * @param w The window to render the body of.
   * @returns The body template.
   */
  #renderBody(w: UmbraDesktopWindow) {
    if (w.app.content.kind === 'element') {
      const host = html`<umbradesktop-app-host
        class="body"
        data-umbradesktop-theme=${this._chromeThemeId || nothing}
        .alias=${w.app.alias}
        .props=${w.app.content.props}
        .load=${w.app.content.element}
        @umbradesktop-app-dirty=${this.#onAppDirty}
        @umbradesktop-close-request=${this.#onAppCloseRequest}
        @umbradesktop-app-tasks=${this.#onAppTasks}
        @umbradesktop-app-location=${this.#onAppLocation}
        @umbradesktop-app-subject=${this.#onAppSubject}
        @umbradesktop-app-title=${this.#onAppTitle}
        @umbradesktop-app-focus=${this.#onAppFocus}
        .attached=${w.owner ? undefined : this._attached}
        @umbradesktop-open-attached=${this.#onOpenAttached}
        @umbradesktop-close-attached=${this.#onCloseAttached}
        @umbradesktop-open-dialog=${this.#onOpenDialog}
        @umbradesktop-close-dialog=${this.#onCloseDialog}></umbradesktop-app-host>`;
      // Keyed only for attached content, whose reload is a remount: it fetches what it shows when it
      // connects. An ordinary element app keeps the plain commit this method's doc argues for, and a
      // window never changes between the two, so neither path ever remounts the other's app.
      return w.owner && !w.dialog ? keyed(this._bodyGeneration, host) : host;
    }
    return html`<iframe class="body" src=${w.app.content.url} @load=${this.#onIframeLoad}></iframe>`;
  }

  /**
   * Records where an app says it is, for the layout to reopen it there (Help design D7): the app's
   * half of what `#onIframeLoad` does for a frame. Stopped here, because the window is the one
   * listener it is for, and a report that escaped would reach the desktop as if a window had moved.
   * An empty string clears the location (#137): the app is nowhere, as an editor whose image failed
   * to open is.
   * @param event The app's {@link UMBRADESKTOP_APP_LOCATION_EVENT}.
   */
  #onAppLocation = (event: Event): void => {
    event.stopPropagation();
    const location = (event as CustomEvent<{ location?: unknown }>).detail?.location;
    const w = this.window;
    if (w && typeof location === 'string') this.#manager?.setLocation(w.id, location);
  };

  /**
   * Records which entity an app says it shows (#176), as a subject the server-event router matches
   * events against: the app's half of what the frame's dirty watch reports for a backoffice page.
   * The router decides an app's subject by version (`version` on the subject), since the app's
   * unsaved work is nothing it can compare, and the banner's Discard mine calls the app's `reload`.
   * Null clears it. A detail that is not a subject or null is ignored. Stopped here for the reason
   * {@link #onAppLocation} gives.
   * @param event The app's {@link UMBRADESKTOP_APP_SUBJECT_EVENT}.
   */
  #onAppSubject = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    const detail = (event as CustomEvent<{ subject?: unknown }>).detail;
    if (!w || !detail || !('subject' in detail)) return;
    const subject = detail.subject as UmbraDesktopAppSubject | null;
    if (subject === null) {
      this.#manager?.setSubjects(w.id, []);
      return;
    }
    if (!isAppSubject(subject)) return;
    this.#manager?.setSubjects(w.id, [
      {
        entityType: subject.entityType,
        unique: subject.unique,
        reload: () => subject.reload(),
        getPersistedData: () => undefined,
        getData: () => undefined,
        version: { held: () => subject.version(), server: () => subject.serverVersion() },
      },
    ]);
  };

  /**
   * Names the window after what an app says it shows (#144), as the Media Manager names each window
   * after its folder. Stopped here for the reason {@link #onAppLocation} gives. Anything but a string
   * says nothing and is ignored; an empty string gives the window its app's name back.
   * @param event The app's {@link UMBRADESKTOP_APP_TITLE_EVENT}.
   */
  #onAppTitle = (event: Event): void => {
    event.stopPropagation();
    const title = (event as CustomEvent<{ title?: unknown }>).detail?.title;
    const w = this.window;
    if (w && typeof title === 'string') this.#manager?.setTitle(w.id, title);
  };

  /**
   * Bring this window forward because its app asked (#144), as a click on its taskbar button would:
   * the group rises with it and a minimised window comes back. Stopped here, like the app's other
   * events.
   * @param event The app's {@link UMBRADESKTOP_APP_FOCUS_EVENT}.
   */
  #onAppFocus = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    if (w) this.#manager?.focus(w.id);
  };

  /**
   * Flash this dialog: its titlebar goes inactive and active again a few times. A flash already
   * running starts over.
   */
  #flash(): void {
    clearInterval(this.#flashTimer);
    let step = 0;
    this._flashing = true;
    this._flashOff = true;
    this.#flashTimer = window.setInterval(() => {
      step += 1;
      this._flashOff = step % 2 === 0;
      if (step < UMBRADESKTOP_DIALOG_FLASH_STEPS) return;
      clearInterval(this.#flashTimer);
      this._flashing = false;
      this._flashOff = false;
    }, UMBRADESKTOP_DIALOG_FLASH_STEP_MS);
  }

  /**
   * A press on the content of a window kept waiting by its dialog: the dialog comes forward and
   * flashes, and the press goes no further.
   * @param event The press.
   */
  #onScrimPointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
    event.preventDefault();
    if (this.window) this.#manager?.flashDialog(this.window.id);
  };

  /**
   * An app asked for a dialog over its window (#179). Opened when the request reads and the window
   * is an ordinary one with no dialog open, and then the event is cancelled, which is how the app
   * knows; otherwise nothing opens. Stopped here, like the app's other events.
   * @param event The app's {@link UMBRADESKTOP_APP_OPEN_DIALOG_EVENT}.
   */
  #onOpenDialog = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    const app = w ? dialogApp(w.id, (event as CustomEvent).detail) : undefined;
    if (w && app && this.#manager?.openDialog(w.id, app)) event.preventDefault();
  };

  /**
   * A dialog's content asked to close it (#179), having been answered. Stopped here, like the app's
   * other events; ignored in a window that is not a dialog.
   * @param event The content's {@link UMBRADESKTOP_APP_CLOSE_DIALOG_EVENT}.
   */
  #onCloseDialog = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    if (w?.dialog) this.#manager?.close(w.id);
  };

  /**
   * Keep what this window shows of the others in step with the window list: its app's attached pages,
   * and whether it has a dialog open.
   * @param list The open windows.
   */
  #readWindows(list: ReadonlyArray<UmbraDesktopWindow>): void {
    this.#readAttached(list);
    const w = this.window;
    const open = !!w && !w.owner && dialogOf(list, w.id) !== undefined;
    if (open !== this._dialogOpen) this._dialogOpen = open;
  }

  /**
   * Keep `_attached` in step with the window list, for an ordinary app window.
   * @param list The open windows.
   */
  #readAttached(list: ReadonlyArray<UmbraDesktopWindow>): void {
    const w = this.window;
    if (!w || w.owner || w.app.content.kind !== 'element') return;
    const next = attachedPaths(list, w.id);
    if (JSON.stringify(next) !== JSON.stringify(this._attached)) this._attached = next;
  }

  /**
   * An app asked for a backoffice page beside its window (#144). Opened as attached content, a pane
   * where it fits and a window where it does not or where the app asked to float. A key already open
   * is routed instead, inside its frame, so core asks about unsaved changes first, or only renamed
   * when it is already on that page; it comes forward either way. Stopped here, like the app's other events, and refused for an attached window, which
   * cannot own one, and for a path off the backoffice.
   * @param event The app's {@link UMBRADESKTOP_APP_OPEN_ATTACHED_EVENT}.
   */
  #onOpenAttached = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    const request = readAttachedRequest((event as CustomEvent).detail);
    if (!w || w.owner || !request || !this.#manager) return;
    const open = attachedKind(this.#manager.getWindows(), w.id, attachedPageAlias(w.id, request.key));
    if ('app' in request) {
      // One of the app's own element apps (#141): opened once, then only named again, since an
      // element has no page to route. An alias the person cannot launch opens nothing.
      const source = this.#manager.findApp(request.app);
      if (open) {
        const id = open.kind === 'pane' ? open.pane.id : open.window.id;
        this.#manager.focus(open.kind === 'pane' ? w.id : id);
        this.#manager.relabelAttached(w.id, id, { name: request.name || source?.name || '', icon: request.icon || source?.icon || '' });
        return;
      }
      const app = source && createAttachedAppApp(w.id, request, source);
      if (app) this.#manager.openAttached(w.id, app, 'right', { floating: request.floating });
      return;
    }
    if (!open) {
      this.#manager.openAttached(w.id, createAttachedPageApp(w.id, request), 'right', { floating: request.floating });
      return;
    }
    const id = open.kind === 'pane' ? open.pane.id : open.window.id;
    this.#manager.focus(open.kind === 'pane' ? w.id : id);
    // Asked for the page it is already on, which core may have extended with a view: it is named
    // again rather than routed, which would reset that view.
    const at = (open.kind === 'pane' ? open.pane.location : open.window.location) ?? '';
    const here = at === request.path || at.startsWith(`${request.path}/`) || at.startsWith(`${request.path}?`);
    if (here) this.#manager.relabelAttached(w.id, id, { name: request.name, icon: request.icon });
    else this.#manager.routeAttached(w.id, id, { path: request.path, name: request.name, icon: request.icon });
  };

  /**
   * An app asked for the page under a key to close (#144), which asks first when it holds unsaved
   * changes. Stopped here, like the open event.
   * @param event The app's {@link UMBRADESKTOP_APP_CLOSE_ATTACHED_EVENT}.
   */
  #onCloseAttached = (event: Event): void => {
    event.stopPropagation();
    const w = this.window;
    const key = (event as CustomEvent<{ key?: unknown }>).detail?.key;
    if (!w || typeof key !== 'string' || !this.#manager) return;
    const open = attachedKind(this.#manager.getWindows(), w.id, attachedPageAlias(w.id, key));
    if (open) void this.#manager.requestCloseAttached(w.id, open.kind === 'pane' ? open.pane.id : open.window.id);
  };

  /**
   * The strip under a floating attached window's titlebar: what it belongs to, in words, and the
   * button that docks it back there.
   *
   * The desktop's rather than the content's, so every kind of attached content has it without
   * drawing its own, and in the same place and at the same height as a pane's header, because it is
   * that header's other half: pop out lives there while docked, dock lives here while floating. It
   * replaced a link glyph before the title, which nobody could have been expected to read.
   * @param w The window.
   * @returns The strip, or nothing on a window that is not attached to anything.
   */
  #renderAttachedStrip(w: UmbraDesktopWindow) {
    // A dialog is not content that docks: it is answered and gone.
    if (!w.owner || w.dialog || !this.#manager) return nothing;
    const owner = this.#manager.getWindows().find((o) => o.id === w.owner);
    const ownerName = owner ? windowName(owner, (value) => this.localize.string(value)) : '';
    const canDock = this.#manager.canDock(w.id);
    return html`<div class="attached-strip">
      <span class="attached-strip-text"
        >${this.localize.term('umbraDesktop_attachedTo')} <span class="attached-strip-owner">${ownerName}</span></span
      >
      <button
        class="attached-dock"
        type="button"
        ?disabled=${!canDock}
        title=${canDock
          ? this.localize.term('umbraDesktop_dock')
          : w.dirty
            ? this.localize.term('umbraDesktop_attachedUnsaved')
            : this.localize.term('umbraDesktop_dockNoRoom', ownerName)}
        @click=${() => this.#manager?.dock(w.id)}>
        <!-- Umbraco's pop-in, the pair of the pop-out on the pane header, so the two buttons read as
             each other's opposite. -->
        <umb-icon name="icon-window-popin"></umb-icon>
        <span class="attached-dock-label">${this.localize.term('umbraDesktop_dock')}</span>
      </button>
    </div>`;
  }

  /**
   * The dock zones that are this window's own, while one of its attached windows is dragged: drawn
   * inside its frame, in the frame's own coordinates, with a label saying what letting go there does.
   * @param w The window.
   * @returns The zones, or nothing.
   */
  #renderDockZones(w: UmbraDesktopWindow) {
    const mine = this._dockZones.filter((z) => z.ownerId === w.id);
    if (!mine.length) return nothing;
    // The frame is positioned at its rect, or at the surface's corner when maximized, and the zones
    // arrive in surface coordinates, so they are drawn relative to that corner.
    const origin = w.state === 'maximized' ? { x: 0, y: 0 } : { x: w.rect.x, y: w.rect.y };
    return mine.map(
      (zone) => html`<div
        class="dock-zone ${zone.active ? 'active' : ''}"
        data-side=${zone.side}
        aria-hidden="true"
        style="left:${zone.rect.x - origin.x}px; top:${zone.rect.y - origin.y}px; width:${zone.rect.w}px; height:${zone.rect.h}px;">
        <span class="dock-zone-label"
          >${this.localize.term(zone.active ? 'umbraDesktop_dockRelease' : 'umbraDesktop_dockHere')}</span
        >
      </div>`,
    );
  }

  /**
   * The panes on one side of the window's own content, each behind a splitter.
   *
   * The left side is drawn outermost first, so on either side the pane opened last is the one
   * furthest from the content, which is where the manager's dock ghost promised it would go.
   * @param w The window.
   * @param side Which side to draw.
   * @returns The panes' template.
   */
  #renderPanes(w: UmbraDesktopWindow, side: 'left' | 'right') {
    const panes = (w.panes ?? []).filter((p) => p.side === side);
    const ordered = side === 'left' ? [...panes].reverse() : panes;
    return ordered.map((pane) => {
      const splitter = html`<div
        class="splitter"
        @pointerdown=${(e: PointerEvent) => this.#onSplitterDown(e, pane)}
        @pointermove=${this.#onSplitterMove}
        @pointerup=${this.#onSplitterUp}
        ?inert=${this._dialogOpen}></div>`;
      const body = html`<umbradesktop-window-pane
        class="pane"
        style="width:${pane.width}px"
        .pane=${pane}
        .ownerId=${w.id}
        .themeId=${this._chromeThemeId}
        ?inactive=${!w.active}
        ?inert=${this._dialogOpen}></umbradesktop-window-pane>`;
      return side === 'left' ? html`${body}${splitter}` : html`${splitter}${body}`;
    });
  }

  /**
   * A pane being pulled out by its header, carried by this window because the pane itself is gone
   * the moment it undocks. Until the pointer has travelled {@link PANE_TEAR_OFF_THRESHOLD} nothing
   * has happened; after that `floatingId` is the window the pane became, and the drag moves it.
   */
  #paneDrag?: {
    paneId: string;
    pointerId: number;
    clientX: number;
    clientY: number;
    grabX: number;
    grabY: number;
    surface: { left: number; top: number; w: number; h: number };
    floatingId?: string;
    origin?: { x: number; y: number };
    startPointer?: { x: number; y: number };
  };

  /**
   * The panes drawn at the last update, so the next one can tell a pane that just opened from one
   * that was already there. Undefined until the first update: a window that mounts with a pane, as
   * one restored after a reload does, shows it in place rather than sliding it out.
   */
  #shownPanes?: Set<string>;

  /**
   * What undoes a slide back in, by pane: the motion holds its last frame until the manager's update
   * has actually taken the pane out, so the pane cannot flash back into view in between.
   */
  #leaving = new Map<string, () => void>();

  /**
   * Where the frame was before a pane popped out of it, so the next update can close the gap it
   * left gradually rather than at once.
   */
  #shrinkFrom?: { x: number; w: number };

  /**
   * After each update: slide out a pane that has just opened, finish a pane that has slid back in,
   * close the gap a popped-out pane left, and, for a window that was a pane a moment ago, lift it off
   * from where that pane was. See `windows/pane-motion.ts`.
   */
  #movePanes(): void {
    const w = this.window;
    if (!w) return;
    const current = new Set((w.panes ?? []).map((p) => p.id));
    if (!this.#shownPanes) {
      const from = takeLift(w.id);
      const frame = this.#frameElement();
      if (from && frame && w.state === 'normal' && !prefersReducedMotion()) {
        frame.animate(liftMotion(from, w.rect), { duration: UMBRADESKTOP_PANE_LIFT_MS, easing: UMBRADESKTOP_PANE_EASING });
      }
    } else {
      for (const id of current) if (!this.#shownPanes.has(id)) void this.#slidePane(id, false);
    }
    for (const [id, undo] of this.#leaving) {
      if (current.has(id)) continue;
      undo();
      this.#leaving.delete(id);
    }
    if (this.#shrinkFrom) this.#closeGap(this.#shrinkFrom);
    this.#shrinkFrom = undefined;
    this.#shownPanes = current;
  }

  /**
   * The window's frame, the element its rectangle is drawn on.
   * @returns The frame, once rendered.
   */
  #frameElement(): HTMLElement | null {
    return this.renderRoot.querySelector('.frame') as HTMLElement | null;
  }

  /**
   * Slide a pane out of its window, or back in. Plays the keyframes `paneMotion` works out, holding
   * the editor at its width meanwhile so its page does not reflow, and resolves once it is done.
   *
   * Only the outermost pane on its side moves: one further in would slide under its neighbour. And
   * nothing moves when the system asks for reduced motion.
   * @param paneId The pane.
   * @param closing True to slide it back in, which leaves it at its last frame until it is gone.
   */
  async #slidePane(paneId: string, closing: boolean): Promise<void> {
    const w = this.window;
    const pane = w?.panes?.find((p) => p.id === paneId);
    if (!w || !pane || prefersReducedMotion()) return;
    const sameSide = (w.panes ?? []).filter((p) => p.side === pane.side);
    if (sameSide[sameSide.length - 1]?.id !== paneId) return;
    const frame = this.#frameElement();
    const column = this.renderRoot.querySelector('.column') as HTMLElement | null;
    const body = [...this.renderRoot.querySelectorAll('umbradesktop-window-pane')].find(
      (el) => (el as UmbraDesktopWindowPaneElement).pane?.id === paneId,
    ) as HTMLElement | undefined;
    if (!frame || !column || !body) return;
    const splitter = (pane.side === 'right' ? body.previousElementSibling : body.nextElementSibling) as HTMLElement | null;
    const maximized = w.state === 'maximized';
    const motion = paneMotion({
      side: pane.side,
      grew: maximized ? 0 : (pane.grew ?? 0),
      span: body.offsetWidth + (splitter?.offsetWidth ?? 0),
      rect: { x: w.rect.x, w: w.rect.w },
    });
    // The editor holds the width it ends at plus whatever it reaches into the pane's place, through
    // a negative margin on the pane's side, so the frame's width can move round it.
    // Read before letting go of flex: an editor taken out of flex falls back to its content's own
    // width, which for the content section is its tree, and the first live run slid the pane out
    // beside an editor 300px wide.
    const held = column.offsetWidth;
    const columnStyle = column.style.cssText;
    column.style.flex = 'none';
    column.style.width = `${held + motion.overlap}px`;
    column.style.setProperty(pane.side === 'right' ? 'margin-right' : 'margin-left', `${-motion.overlap}px`);
    frame.classList.add('pane-moving', motion.under ? 'pane-under' : 'pane-over');
    // Hide keeps the opening icon while it rides out, then turns round (window-pane.element).
    const paneElement = body as UmbraDesktopWindowPaneElement;
    if (!closing) paneElement.opening = true;
    const options: KeyframeAnimationOptions = {
      duration: closing ? UMBRADESKTOP_PANE_CLOSE_MS : UMBRADESKTOP_PANE_OPEN_MS,
      easing: UMBRADESKTOP_PANE_EASING,
      direction: closing ? 'reverse' : 'normal',
      fill: 'both',
    };
    const animations = [body.animate(motion.pane, options)];
    if (splitter) animations.push(splitter.animate(motion.pane, options));
    if (motion.frame && !maximized) animations.push(frame.animate(motion.frame, options));
    const undo = () => {
      paneElement.opening = false;
      for (const animation of animations) animation.cancel();
      column.style.cssText = columnStyle;
      frame.classList.remove('pane-moving', 'pane-under', 'pane-over');
    };
    await Promise.all(animations.map((a) => a.finished)).catch(() => undefined);
    if (closing) this.#leaving.set(paneId, undo);
    else undo();
  }

  /**
   * Put a pane away: slide it back in, then close it. Its own hide button and the toggle that opened
   * it both come here, so it goes the same way whichever was pressed.
   * @param paneId The pane.
   */
  async #hidePane(paneId: string): Promise<void> {
    const w = this.window;
    if (!w || !this.#manager) return;
    // Straight away with nothing to play, as a close always was: no tick for anything to see the
    // pane half gone.
    if (!prefersReducedMotion()) await this.#slidePane(paneId, true);
    this.#manager.closeAttached(w.id, paneId);
  }

  /**
   * A pane's hide button was pressed, after it asked about unsaved changes where it had to: claimed,
   * so the pane leaves the closing to this window, which slides it in first.
   * @param event The pane's {@link UMBRADESKTOP_PANE_HIDE_EVENT}.
   */
  #onPaneHide = (event: CustomEvent<UmbraDesktopPaneActionDetail>): void => {
    event.preventDefault();
    void this.#hidePane(event.detail.paneId);
  };

  /**
   * A pane's pop-out button was pressed: note where the pane is, for the window it becomes to lift
   * off from, and where the frame is, to close the gap it leaves gradually, then pop it out.
   * @param event The pane's {@link UMBRADESKTOP_PANE_POPOUT_EVENT}.
   */
  #onPanePopout = (event: CustomEvent<UmbraDesktopPaneActionDetail>): void => {
    event.preventDefault();
    const w = this.window;
    const frame = this.#frameElement();
    const body = event.target as HTMLElement;
    if (!w || !this.#manager || !frame) return;
    const box = body.getBoundingClientRect();
    const frameBox = frame.getBoundingClientRect();
    // On the desktop, as the window's rectangle is: the frame's offset in its container, plus the
    // pane's offset in the frame. Read from the frame rather than the window's rectangle, which a
    // maximized window does not draw at.
    rememberLift(event.detail.paneId, {
      x: frame.offsetLeft + box.left - frameBox.left,
      y: frame.offsetTop + box.top - frameBox.top,
    });
    if (w.state === 'normal') this.#shrinkFrom = { x: frame.offsetLeft, w: frame.offsetWidth };
    this.#manager.undock(w.id, event.detail.paneId);
  };

  /**
   * Close the gap a popped-out pane left, by moving the frame's edge back from where it was. The
   * editor is held at the width it ends at, so its page does not reflow on the way.
   * @param from Where the frame was.
   */
  #closeGap(from: { x: number; w: number }): void {
    const w = this.window;
    const frame = this.#frameElement();
    const column = this.renderRoot.querySelector('.column') as HTMLElement | null;
    if (!w || !frame || !column || prefersReducedMotion() || (from.x === w.rect.x && from.w === w.rect.w)) return;
    // Read before letting go of flex, for the reason #slidePane gives.
    const held = column.offsetWidth;
    const columnStyle = column.style.cssText;
    column.style.flex = 'none';
    column.style.width = `${held}px`;
    frame.classList.add('pane-moving');
    const animation = frame.animate(
      [
        { left: `${from.x}px`, width: `${from.w}px`, minWidth: '0px' },
        { left: `${w.rect.x}px`, width: `${w.rect.w}px`, minWidth: '0px' },
      ],
      { duration: UMBRADESKTOP_PANE_LIFT_MS, easing: UMBRADESKTOP_PANE_EASING },
    );
    void animation.finished
      .catch(() => undefined)
      .then(() => {
        column.style.cssText = columnStyle;
        frame.classList.remove('pane-moving');
      });
  }

  #onPaneDragStart = (e: CustomEvent<UmbraDesktopPaneDragDetail>) => {
    const frame = this.renderRoot.querySelector('.frame') as HTMLElement | null;
    if (!frame) return;
    this.#paneDrag = { ...e.detail, surface: this.#surfaceRect() };
    try {
      frame.setPointerCapture(e.detail.pointerId);
    } catch {
      // No capture; the drag runs uncaptured rather than not at all. See `#capture`.
    }
  };

  #onPaneDragMove = (e: PointerEvent) => {
    const drag = this.#paneDrag;
    const w = this.window;
    if (!drag || !w || !this.#manager) return;
    const pointer = { x: e.clientX - drag.surface.left, y: e.clientY - drag.surface.top };
    if (!drag.floatingId) {
      const pressed = { x: drag.clientX - drag.surface.left, y: drag.clientY - drag.surface.top };
      const travelled = Math.max(Math.abs(pointer.x - pressed.x), Math.abs(pointer.y - pressed.y));
      if (travelled < PANE_TEAR_OFF_THRESHOLD) return;
      const at = { x: pointer.x - drag.grabX, y: pointer.y - drag.grabY };
      drag.floatingId = this.#manager.undock(w.id, drag.paneId, at);
      drag.origin = at;
      drag.startPointer = pointer;
      return;
    }
    const floating = this.#manager.getWindows().find((f) => f.id === drag.floatingId);
    if (!floating || !drag.origin || !drag.startPointer) return;
    const { x, y } = clampWindowPosition(
      {
        ...floating.rect,
        x: drag.origin.x + (pointer.x - drag.startPointer.x),
        y: drag.origin.y + (pointer.y - drag.startPointer.y),
      },
      drag.surface,
      this.#manager.keep,
    );
    this.#manager.move(floating.id, x, y);
    // So it can go straight back: near the owner's edge the dock ghost is on offer, as for any drag
    // of a floating attached window.
    this.#manager.previewSnap(floating.id, pointer);
  };

  #onPaneDragUp = (e: PointerEvent) => {
    const drag = this.#paneDrag;
    if (!drag) return;
    this.#paneDrag = undefined;
    if (drag.floatingId) this.#manager?.commitSnap(drag.floatingId);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Nothing was captured; see `#capture`.
    }
  };

  /** The splitter drag in progress: which pane, where the pointer started, and its width then. */
  #splitter?: { paneId: string; side: 'left' | 'right'; startX: number; startWidth: number };

  #onSplitterDown = (e: PointerEvent, pane: UmbraDesktopPane) => {
    e.stopPropagation();
    // A drag across the window must not drag a text selection with it; see the pane header's own.
    e.preventDefault();
    if (this.window) this.#manager?.focus(this.window.id);
    this.#splitter = { paneId: pane.id, side: pane.side, startX: e.clientX, startWidth: pane.width };
    this.#capture(e);
  };

  #onSplitterMove = (e: PointerEvent) => {
    const drag = this.#splitter;
    if (!drag || !this.window) return;
    // A pane on the right grows as its splitter moves left, one on the left as it moves right.
    const dx = e.clientX - drag.startX;
    const width = drag.side === 'right' ? drag.startWidth - dx : drag.startWidth + dx;
    this.#manager?.setPaneWidth(this.window.id, drag.paneId, width);
  };

  #onSplitterUp = (e: PointerEvent) => {
    this.#splitter = undefined;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    } catch {
      // Nothing was captured; see `#capture`.
    }
  };

  override render() {
    const w = this.window;
    if (!w) return null;
    // `minSize` is the app's content box, so the chrome is added here — and floored at what the
    // chrome itself needs, because this inline `min-width` beats the frame's own CSS minimum and
    // an app's number must not be able to push a window control off the end of the titlebar.
    const min = this.#minWindowSize(w);
    const maximized = w.state === 'maximized';
    const resizable = isResizable(w);
    // One button, two meanings, so the label has to say which. On the iframe path a reload
    // re-fetches and keeps whatever route the user navigated to inside the frame, so nothing of
    // theirs is lost; on the element path the instance is discarded, and for a game that is the
    // board. Naming both "Reload" promised a refresh to someone four minutes into Minesweeper.
    // "Restart" rather than "New game" because the shell cannot know the app is a game: all it
    // knows is that this kind starts over. The button stays unguarded either way, since F5 costs a
    // browser game its state too and people understand that.
    const style = maximized
      ? `left:0; top:0; width:100%; height:100%; z-index:${w.z};`
      : `left:${w.rect.x}px; top:${w.rect.y}px; width:${w.rect.w}px; height:${w.rect.h}px; z-index:${w.z}; min-width:${min.w}px; min-height:${min.h}px;`;
    return html`
      <div
        class="frame ${w.active && !this._flashOff ? 'active' : ''}"
        style=${style}
        ?flashing=${this._flashing}
        ?hidden=${w.state === 'minimized'}
        @pointerdown=${this.#onFocus}
        @mousedown=${this.#onFrameMouseDown}
        @pointermove=${this.#onPaneDragMove}
        @pointerup=${this.#onPaneDragUp}
        @umbradesktop-pane-drag=${this.#onPaneDragStart}
        @umbradesktop-pane-hide=${this.#onPaneHide}
        @umbradesktop-pane-popout=${this.#onPanePopout}>
        <div
          class="titlebar"
          @pointerdown=${this.#onTitlePointerDown}
          @pointermove=${this.#onTitlePointerMove}
          @pointerup=${this.#onTitlePointerUp}
          @pointercancel=${this.#onTitlePointerCancel}
          @dblclick=${this.#onTitleDblClick}>
          <span class="title">
            <!-- The icon in an anchor, because the progress ring is drawn round it. A theme that
                 draws progress elsewhere makes the anchor static. Issue #108 D6. -->
            <span class="progress-anchor">
              <umb-icon class="app-icon" name=${w.app.icon}></umb-icon>
              ${renderProgress(
                w.progress,
                progressCaption(
                  w.progress,
                  (key, ...args) => this.localize.term(key, ...args),
                  (value) => this.localize.string(value),
                ),
              )}
            </span>
            <span class="title-text">${windowName(w, (value) => this.localize.string(value))}</span>
            ${(() => {
              const notices = windowNotices(w);
              const worst = worstSeverity(notices);
              if (!worst) return '';
              const icon = noticeIconName(worst);
              const label =
                worst === 'info'
                  ? this.localize.term('umbraDesktop_unsavedChanges')
                  : this.localize.term(notices[0].title);
              // One slot, never two markers: this is a change of what fills it, not an addition
              // beside the dot.
              //
              // `info` keeps `.dirty` exactly as #20 shipped it, because all five themes style
              // that class, `unsaved-marker.test.ts` keys off it and `docs/developer/theming.md` documents
              // it for readers outside this repository — renaming it would silently drop every
              // theme's styling of the one state whose appearance must not change.
              //
              // `warning` and `error` are a different element, `.notice-marker`, because they are
              // no longer a dot: severity is carried by the icon's shape, so a yellow triangle and
              // a red circle-x say something a coloured dot cannot. Keeping them on `.dirty` would
              // hand every theme's dot styling — a border radius, a size in the caption's own
              // units — to a glyph it was never written for.
              return icon
                ? html`<umb-icon
                    class="notice-marker notice-${worst}"
                    name=${icon}
                    role="img"
                    title=${label}
                    aria-label=${label}></umb-icon>`
                : html`<span class="dirty notice-${worst}" title=${label} aria-label=${label}></span>`;
            })()}
          </span>
          <span
            class="controls"
            @pointerdown=${(e: PointerEvent) => e.stopPropagation()}
            @dblclick=${(e: MouseEvent) => e.stopPropagation()}>
            <!-- Reload is drawn for an iframe body and not for an element one. For an iframe it
                 re-fetches a booting backoffice in place, which nothing else in the shell can do.
                 For an element app it threw the instance away and built another, which is what
                 closing the window and opening it again already does — so it was a destructive
                 button whose only distinction was keeping the window's rect, and it took 46px of
                 titlebar from apps whose windows are small enough to need every pixel: a
                 nine-by-nine game asks for a 274px window, and four controls plus its own name
                 wanted 311px of it. -->
            ${w.app.content.kind === 'iframe' || (w.owner && !w.dialog)
              ? html`<button
                  class="ctrl ctrl-reload ${this._loading || w.refreshing ? 'busy' : ''}"
                  title="Reload"
                  aria-label="Reload"
                  @click=${() => (w.app.content.kind === 'iframe' ? this.#onReloadClick() : (this._bodyGeneration += 1))}>
                  ${this.#controlGlyph('reload')}
                </button>`
              : nothing}
            <!-- Left out of a dialog, which goes away with its owner and has no taskbar button to come
                 back from. One control fewer errs the safe way for the drag clamp, as below. -->
            ${w.dialog
              ? nothing
              : html`<button
                  class="ctrl ctrl-minimize"
                  title="Minimize"
                  aria-label="Minimize"
                  @click=${() => this.#manager?.setState(w.id, 'minimized')}>
                  ${this.#controlGlyph('minimize')}
                </button>`}
            <!-- Left out entirely for a resizable: false window, as Windows does for a window that
                 cannot be maximized, rather than drawn disabled. Every theme lays these controls out
                 in flex, so the rest close up. The theme's controls-width metric then over-counts by
                 one button, which errs the safe way: the drag clamp keeps a little more titlebar on
                 screen than it strictly has to. -->
            ${resizable
              ? html`<button
                  class="ctrl ctrl-maximize"
                  title=${maximized ? 'Restore' : 'Maximize'}
                  aria-label=${maximized ? 'Restore' : 'Maximize'}
                  @click=${() => this.#manager?.setState(w.id, maximized ? 'normal' : 'maximized')}>
                  ${this.#controlGlyph(maximized ? 'restore' : 'maximize')}
                </button>`
              : nothing}
            <!-- 'close' is kept alongside 'ctrl-close' because '.ctrl.close:hover' still keys off
                 it for the red hover state — dropping it would silently kill that hover. -->
            <button
              class="ctrl ctrl-close close"
              title="Close"
              aria-label="Close"
              @click=${() => this.#manager?.requestClose(w.id)}>
              ${this.#controlGlyph('close')}
            </button>
          </span>
        </div>
        <!-- Above the notices, deliberately: the path is part of the window's frame, saying where
             its content is, while a notice is something that happened to that content. Ordering
             them the other way round would put a strip describing the content between the content
             and the thing warning about it. -->
        <!-- The window's own content is a column, and its panes sit beside it from the titlebar
             down. The path strip and the notices are in the column because both are about the
             column's content, not the pane's. Rendered on every window, panes or not: adding the
             wrapper only once a pane opens would recreate the frame below it and reload the
             document the editor is working in. -->
        <div class="main">
          ${this.#renderPanes(w, 'left')}
          <div class="column" ?inert=${this._dialogOpen}>
            ${this.#renderAttachedStrip(w)}
        ${windowShowsPath(w.app)
          ? html`<umbradesktop-window-path
              .busy=${this._loading}
              .crumbs=${this._crumbs}
              .previewable=${this._document && !w.owner}
              .previewActive=${attachedKind(this.#manager?.getWindows() ?? [], w.id, UMBRADESKTOP_PREVIEW_APP_ALIAS) !== undefined}
              .previewDocked=${attachedKind(this.#manager?.getWindows() ?? [], w.id, UMBRADESKTOP_PREVIEW_APP_ALIAS)?.kind === 'pane'}
              .comparable=${this._document && !w.owner && !!previewTargetFromPath(w.location ?? '')}
              .compareNothing=${this.#hasNothingToCompare(w)}
              .compareActive=${attachedKind(this.#manager?.getWindows() ?? [], w.id, UMBRADESKTOP_COMPARE_APP_ALIAS) !== undefined}
              .compareDocked=${attachedKind(this.#manager?.getWindows() ?? [], w.id, UMBRADESKTOP_COMPARE_APP_ALIAS)?.kind === 'pane'}
              .view=${this._view && this.#viewAlias
                ? {
                    ...this._view,
                    open: attachedKind(this.#manager?.getWindows() ?? [], w.id, besideAppAlias(this.#viewAlias)) !== undefined,
                    docked: attachedKind(this.#manager?.getWindows() ?? [], w.id, besideAppAlias(this.#viewAlias))?.kind === 'pane',
                  }
                : this._view}
              @umbradesktop-path-beside=${this.#onBeside}
              @umbradesktop-path-preview=${this.#onPreview}
              @umbradesktop-path-compare=${this.#onCompare}
              @umbradesktop-path-navigate=${this.#onCrumbNavigate}></umbradesktop-window-path>`
          : nothing}
        <umbradesktop-window-notices .window=${w}></umbradesktop-window-notices>
        <div class="bodywrap" @focusin=${this.#onBodyFocusIn}>
          ${this.#renderBody(w)}
          <!-- Kept for both body kinds, deliberately. It exists because an inactive iframe
               swallows the pointer event that should have focused its window, so the catcher takes
               the click instead. An element body needs no such help: a click on it bubbles to the
               frame's own '@pointerdown'. Leaving the catcher up anyway costs an inactive element
               window its first click, and that is the intended trade: click-to-focus then act is
               what every OS window does, and a stray click landing on a card or a mine in a window
               the user was not looking at is the worse outcome. 'window-body.test.ts' pins it so
               the catcher cannot quietly become iframe-only. A drag is not a click: while one is over
               the page the catcher lets it through, so a drop can land in an inactive window. -->
          ${!w.active
            ? html`<div class="focus-catcher" ?drag-through=${this._dragOverPage} @pointerdown=${this.#onCatcherPointerDown}></div>`
            : ''}
          ${this._loading ? html`<div class="loading"><umbradesktop-loader></umbradesktop-loader></div>` : ''}
        </div>
          </div>
          ${this.#renderPanes(w, 'right')}
          ${this._dialogOpen ? html`<div class="dialog-scrim" @pointerdown=${this.#onScrimPointerDown}></div>` : nothing}
        </div>
        ${this.#renderDockZones(w)}
        ${w.state === 'normal' && resizable
          ? RESIZE_HANDLES.map(
              (rh) => html`<div
                class="rh rh-${rh.dir}"
                @pointerdown=${(e: PointerEvent) => this.#onResizeDown(e, rh.edges)}
                @pointermove=${this.#onResizeMove}
                @pointerup=${this.#onResizeEnd}
                @pointercancel=${this.#onResizeEnd}></div>`,
            )
          : ''}
      </div>
    `;
  }

  static override styles = [
    progressStyles,
    css`
      /* The title bar's colours for the progress ring, from its own tokens: the ring sits on the
         caption, so it takes the caption's ground into account, as the taskbar's does the bar's. */
      .titlebar .progress {
        --_progress-fill: var(--umbradesktop-titlebar-progress-fill, var(--uui-color-interactive-emphasis, #3544b1));
        --_progress-track: var(--umbradesktop-titlebar-progress-track, ${UMBRADESKTOP_PROGRESS_TRACK_DEFAULT});
        --_progress-failed: var(--umbradesktop-titlebar-progress-failed, var(--uui-color-danger, #d42054));
      }
      .frame {
        position: absolute;
        display: flex;
        flex-direction: column;
        background: var(--umbradesktop-window-background, var(--uui-color-surface));
        /* The px values here and on '.titlebar'/'.ctrl' below are interpolated rather than
           written, because the Umbraco theme's 'metrics' are the sum of exactly these boxes — see
           UMBRADESKTOP_WINDOW_KEEP_VISIBLE. A literal in one place and a sum in the other is how
           'trailing' came to describe three buttons for as long as there have been four. */
        border: var(--umbradesktop-window-border, ${UMBRADESKTOP_WINDOW_BORDER}px solid var(--uui-color-border));
        border-radius: var(--umbradesktop-window-radius, var(--uui-border-radius, 3px));
        box-shadow: var(--umbradesktop-window-shadow, var(--uui-shadow-depth-3));
        overflow: hidden;
        /* Interpolated rather than written, like the geometry above: a normal window's inline
           style carries a minimum derived from the app and the active theme's chrome and beats
           these, so what these two actually govern is a *maximized* window, whose inline style has
           no minimum at all. They were literals with a comment asking whoever changed the constant
           to remember them. */
        min-width: ${UMBRADESKTOP_WINDOW_MIN_SIZE.w}px;
        min-height: ${UMBRADESKTOP_WINDOW_MIN_SIZE.h}px;
      }
      /* Focus is shown the way Windows/GNOME/KDE all show it: the active window is the
         crisp, elevated one (full-strength titlebar + deeper shadow) and inactive windows
         recede (muted titlebar, flatter shadow) — no header tint. */
      .frame.active {
        box-shadow: var(--umbradesktop-window-shadow-active, var(--uui-shadow-depth-5));
      }
      .titlebar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--uui-size-space-2);
        /* No vertical or right padding: the controls run full height and flush to the
           top-right edge, so the corner buttons are easy targets (Fitts's law). */
        padding: 0 0 0 var(--uui-size-space-3);
        min-height: var(--umbradesktop-titlebar-height, ${UMBRADESKTOP_TITLEBAR_HEIGHT}px);
        background: var(--umbradesktop-titlebar-background, var(--uui-color-surface));
        border-bottom: var(
          --umbradesktop-titlebar-border-bottom,
          ${UMBRADESKTOP_TITLEBAR_BORDER}px solid var(--uui-color-border)
        );
        cursor: move;
        user-select: none;
        /* The titlebar is the drag handle, so a finger on it drags the window rather than panning
           the page. Without this a touchscreen (or DevTools' device mode) takes the first few
           pixels of a drag for a pan and sends 'pointercancel', and the window never moves. The
           resize handles below have the same rule for the same reason. Taps on the controls still
           arrive as clicks: this stops panning and zooming, not tapping. */
        touch-action: none;
      }
      .frame:not(.active) .title,
      .frame:not(.active) .controls {
        opacity: var(--umbradesktop-titlebar-inactive-opacity, 0.5);
      }
      /* The caption gives way before a control does, and these three rules are the whole of it.

         A flex item's own 'min-width' is 'auto', meaning "at least my min-content", and a caption
         is one unbreakable word as far as min-content is concerned. So this item held the row open
         at its full natural width and the controls were pushed straight off the frame's right
         edge: at the minimum window a nine-by-nine game declares, 'Minesweeper' plus four 46px
         buttons wants 311px of a 274px titlebar, and 37px of the close button was outside the
         frame. The chrome publishes 'leading + trailing + grab' as the narrowest window it can be
         drawn in and the resize floor is derived from it, but that was arithmetic the layout never
         honoured, which is why the number was right and the button was still gone.

         A caption that truncates still reads. A close button that is not there does not. */
      .title {
        display: inline-flex;
        align-items: center;
        gap: var(--uui-size-space-2);
        min-width: 0;
        font-weight: 700;
        font-size: calc(var(--uui-type-small-size) + 2px);
        /* Pinned (rather than left to inherit) so the title can be themed independently of the
           rest of the titlebar text; the fallback is just the color it already inherited. */
        color: var(--umbradesktop-titlebar-text, var(--uui-color-text));
      }
      /* '.app-icon' rather than a bare '.title umb-icon', which is what this was until the severity
         marker became an icon too: there are now two 'umb-icon's in this caption, and a selector
         that cannot tell them apart hands the marker the app icon's geometry. macOS is the reason
         it matters rather than a tidiness argument — its 'window.css.ts' sets 'display: none' on
         the app icon, because a macOS titlebar shows no icon at all, and a marker sharing that
         selector would be invisible in that theme. Every theme's rule was renamed with this one. */
      .title .app-icon {
        font-size: ${UMBRADESKTOP_CHROME_ICON_PX}px;
        /* The icon is the app's identity and is the same 18px at every width: the text beside it
           is what yields. */
        flex: 0 0 auto;
      }
      .title-text {
        /* Lato sits high in its line box; nudge the title down ~1px so it optically
           centers against the icon, matching the taskbar. */
        transform: translateY(1px);
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      /* The unsaved marker. Deliberately not an alarm colour: it states a fact about the document,
         and the dialog is where the consequence lives — an always-red dot in every titlebar you
         have edited reads as an error. Chaining the colour to the titlebar's own text is also what
         makes it come out right under every theme without a theme touching it: Win98's white-on-navy
         caption and the macOS light caption both hand it a colour that already contrasts. */
      .dirty {
        flex: none;
        width: var(--umbradesktop-titlebar-dirty-size, ${UMBRADESKTOP_UNSAVED_MARKER_SIZE}px);
        height: var(--umbradesktop-titlebar-dirty-size, ${UMBRADESKTOP_UNSAVED_MARKER_SIZE}px);
        border-radius: 50%;
        background: var(
          --umbradesktop-titlebar-dirty-color,
          var(--umbradesktop-titlebar-text, var(--uui-color-text))
        );
      }
      /* Severity on the one marker slot. 'info' chains to the existing dirty token, so a theme that
         has never heard of notices keeps painting exactly what it painted before. Note the
         specificity: these are '.dirty.notice-*', so a theme that ever styles the marker with a
         bare '.dirty' rule rather than through the tokens would lose to them. No shipped theme has
         such a rule — 'unsaved-marker.test.ts' scans for them — and the fix if one appears is to
         give the theme the token, not to reach for '!important'. */
      .dirty.notice-info {
        background: var(
          --umbradesktop-notice-info-color,
          var(--umbradesktop-titlebar-dirty-color, var(--umbradesktop-titlebar-text, var(--uui-color-text)))
        );
      }
      /* The two severities above 'info' are an icon in the same slot, not a coloured dot. A dot can
         only encode severity as hue, which is weak — nobody reads a yellow dot as danger — and is
         the one thing this design says colour must never be. Both glyphs are stroked in
         'currentColor' by Umbraco, so 'color' is the whole of the plumbing.

         Its own size token read here rather than the dirty dot's: the dot is a mark in a line of
         caption text and is right at ${UMBRADESKTOP_UNSAVED_MARKER_SIZE}px, and a glyph at that
         size is a smudge. The fallback is stated relative to the caption's own font size so it
         tracks a theme that resets the caption's type — Win98's 11px MS Sans Serif caption and
         Windows 11's 12px Segoe one both get a marker in proportion without setting the token. */
      .notice-marker {
        flex: none;
        line-height: 1;
        font-size: var(--umbradesktop-notice-marker-size, 1.15em);
      }
      .notice-marker.notice-warning {
        color: var(--umbradesktop-notice-warning-color, var(--uui-color-warning-standalone));
      }
      .notice-marker.notice-error {
        color: var(--umbradesktop-notice-error-color, var(--uui-color-danger-standalone));
      }
      .controls {
        display: inline-flex;
        align-self: stretch;
        /* Never shrinks. 'trailingControlsWidth' is published to the drag clamp and to
           'chromeMinWindowSize' as a fact about this chrome, so the buttons keep their width at
           every window size and the caption above absorbs the difference. */
        flex: 0 0 auto;
        /* Sit above the resize handles so the top/corner handles never steal clicks
           from the minimize/maximize/close buttons. */
        position: relative;
        z-index: 5;
      }
      .ctrl {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--umbradesktop-control-width, ${UMBRADESKTOP_CONTROL_WIDTH}px);
        height: 100%;
        padding: 0;
        border: none;
        border-radius: 0;
        background: transparent;
        color: var(--umbradesktop-control-color, var(--uui-color-text));
        cursor: pointer;
      }
      .ctrl .glyph {
        width: 14px;
        height: 14px;
        stroke: currentColor;
        stroke-width: 1.2;
        fill: none;
        stroke-linecap: square;
      }
      /* The ring is drawn in a 16-unit box rather than 12, so it needs its own size and the
         round caps a curve wants — the straight glyphs keep their square caps. */
      .ctrl .glyph.ring {
        width: 16px;
        height: 16px;
        stroke-width: 1.6;
        stroke-linecap: round;
      }
      .ctrl .glyph .solid {
        fill: currentColor;
        stroke: none;
      }
      /* Spins clockwise, with the arrow, for as long as the frame is loading — so it doubles as
         the window's tab spinner on open, not just on an explicit reload. */
      .ctrl.busy .glyph.ring {
        /* Explicit, because an inline SVG's transform-origin is not reliably its own centre. */
        transform-origin: 50% 50%;
        animation: umbradesktop-reload-spin 0.8s linear infinite;
      }
      @keyframes umbradesktop-reload-spin {
        to {
          transform: rotate(360deg);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .ctrl.busy .glyph.ring {
          animation: none;
        }
      }
      .ctrl:hover {
        background: var(--umbradesktop-control-hover-background, rgba(0, 0, 0, 0.07));
      }
      /* Windows/KDE close affordance: red fill + white mark on hover. */
      .ctrl.close:hover {
        background: var(--umbradesktop-control-close-hover-background, var(--uui-color-danger, #d42054));
        color: var(--umbradesktop-control-close-hover-color, #fff);
      }
      /* 'min-height: 0' and 'overflow: hidden' are what keep a window's own edge safe from what is
         inside it, and both are load-bearing rather than tidiness.

         A flex item's 'min-height' is 'auto', which means "at least my content", so a body taller
         than the window made '.bodywrap' grow past the frame's content box instead of being
         contained by it. Under a theme whose frame ring is padding inside its own rect — Win98's
         3px bevel — the overflow paints straight over that ring, and the reported symptom was a
         window with no bottom bevel until it was dragged a little larger. The sizing arithmetic in
         'window-chrome.ts' is what stops a *correctly declared* app overflowing at all; this is
         what stops any app that overflows anyway from taking a chrome affordance with it, which is
         the repo's own rule read from the app's side: an affordance that disappears is a bug.

         'min-width' likewise, for the horizontal axis and for '.body' as a flex item of this row. */
      .bodywrap {
        position: relative;
        flex: 1;
        display: flex;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
      }
      .body {
        flex: 1;
        border: none;
        width: 100%;
        min-width: 0;
        min-height: 0;
        /* Clips at the app's own box rather than at the wrapper's padding edge, which is where
           'overflow: hidden' above stops: a theme with a sunken well (Win98 again) pads '.bodywrap'
           by the well's depth, and an overflowing app would otherwise paint over that bevel while
           leaving the frame's outer one intact. An iframe body is unaffected — it scrolls its own
           document. */
        overflow: hidden;
        background: var(--umbradesktop-window-body-background, var(--uui-color-background));
      }
      .loading {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--umbradesktop-window-background, var(--uui-color-surface));
      }
      [hidden] {
        display: none !important;
      }
      .focus-catcher {
        position: absolute;
        inset: 0;
        z-index: 1;
      }
      .focus-catcher[drag-through] {
        pointer-events: none;
      }
      .rh {
        position: absolute;
        z-index: 3;
        touch-action: none;
      }
      .rh-n {
        top: 0;
        left: 0;
        right: 0;
        height: 6px;
        cursor: ns-resize;
      }
      .rh-s {
        bottom: 0;
        left: 0;
        right: 0;
        height: 6px;
        cursor: ns-resize;
      }
      .rh-e {
        top: 0;
        bottom: 0;
        right: 0;
        width: 6px;
        cursor: ew-resize;
      }
      .rh-w {
        top: 0;
        bottom: 0;
        left: 0;
        width: 6px;
        cursor: ew-resize;
      }
      .rh-ne {
        top: 0;
        right: 0;
        width: 12px;
        height: 12px;
        z-index: 4;
        cursor: nesw-resize;
      }
      .rh-nw {
        top: 0;
        left: 0;
        width: 12px;
        height: 12px;
        z-index: 4;
        cursor: nwse-resize;
      }
      .rh-se {
        bottom: 0;
        right: 0;
        width: 12px;
        height: 12px;
        z-index: 4;
        cursor: nwse-resize;
      }
      .rh-sw {
        bottom: 0;
        left: 0;
        width: 12px;
        height: 12px;
        z-index: 4;
        cursor: nesw-resize;
      }
      /* The row under the titlebar: the window's own content column, and its panes beside it. Both
         are always here, panes or not, so opening a pane never recreates the frame in the column. */
      .main {
        flex: 1;
        display: flex;
        min-height: 0;
        /* For the dialog scrim, which covers the content and the panes and leaves the titlebar free. */
        position: relative;
      }
      /* Over a window its dialog keeps waiting (#179). A token, so a theme can give it its own wash. */
      .dialog-scrim {
        position: absolute;
        inset: 0;
        background: var(--umbradesktop-dialog-scrim, rgb(0 0 0 / 0.18));
      }
      .column {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .pane {
        flex: none;
      }
      /* The splitter between the content and a pane. Its width and colours are tokens, so a theme
         that draws its dividers as a bevel or a hairline restyles this one with them. */
      .splitter {
        flex: none;
        width: var(--umbradesktop-pane-splitter-width, 5px);
        cursor: ew-resize;
        background: var(--umbradesktop-pane-splitter-background, var(--uui-color-divider));
      }
      .splitter:hover {
        background: var(--umbradesktop-pane-splitter-hover-background, var(--uui-color-divider-emphasis));
      }
      /* While a pane slides (windows/pane-motion.ts). The row clips what slides past the window's
         edge, and the editor is lifted onto its own layer with a face of its own, so a pane can pass
         under it, coming out of it like a drawer, or over it where the window could not grow. The
         row's own face is what shows in the gap a popped-out pane leaves while the edge closes. */
      .frame.pane-moving .main {
        overflow: hidden;
        background: var(--umbradesktop-pane-header-background, var(--umbradesktop-path-background, var(--uui-color-surface-alt)));
      }
      .frame.pane-moving .column {
        position: relative;
        z-index: 1;
        background: var(--umbradesktop-window-background, var(--uui-color-surface));
      }
      .frame.pane-under .pane,
      .frame.pane-under .splitter {
        position: relative;
        z-index: 0;
      }
      .frame.pane-over .pane,
      .frame.pane-over .splitter {
        position: relative;
        z-index: 2;
      }
      /* A place a floating attached window can dock, drawn inside this window for as long as one
         of its attached windows is dragged. Dashed while it is only on offer, solid and filled once
         the pointer is in it. Above this window's own
         body, catcher and resize handles; below every window stacked above this one, which is what
         lets the window being dragged pass over it. */
      .dock-zone {
        position: absolute;
        z-index: 6;
        box-sizing: border-box;
        pointer-events: none;
        display: flex;
        align-items: center;
        justify-content: center;
        border: var(--umbradesktop-dock-zone-border, 2px dashed rgba(255, 255, 255, 0.7));
        border-radius: var(--umbradesktop-dock-zone-radius, 6px);
        background: var(--umbradesktop-dock-zone-background, rgba(27, 38, 79, 0.25));
      }
      /* The zone the pointer is in. Its own tokens rather than the snap ghost's: the ghost is drawn
         over the wallpaper and is a translucent white for that, which over a white window is
         nothing at all, so the zone went from visible to invisible at the one moment it mattered.
         Solid and in the backoffice's own interactive colour, so aiming at it is unmistakable. */
      .dock-zone.active {
        border: var(--umbradesktop-dock-zone-active-border, 3px solid var(--uui-color-interactive-emphasis, #2152a3));
        background: var(
          --umbradesktop-dock-zone-active-background,
          color-mix(in srgb, var(--uui-color-interactive, #3544b1) 30%, transparent)
        );
      }
      .dock-zone.active .dock-zone-label {
        background: var(--umbradesktop-dock-zone-active-label-background, var(--uui-color-interactive-emphasis, #2152a3));
      }
      .dock-zone-label {
        padding: 6px 12px;
        border-radius: var(--umbradesktop-dock-zone-radius, 6px);
        background: var(--umbradesktop-dock-zone-label-background, rgba(0, 0, 0, 0.6));
        color: var(--umbradesktop-dock-zone-label-text, #ffffff);
        font-size: 13px;
      }
      /* The strip under a floating attached window's titlebar. Drawn from the pane header's tokens,
         because it is the same strip in its other place, and those fall back to the path strip's,
         because in both places it sits where a section window's path strip does. So a theme that has
         styled its path strip has styled this, and one that has not gets the same neutral strip in
         both. The height is the path strip's too, which is the theme's pathbarHeight and what the
         window sizing pays for it at. */
      .attached-strip {
        flex: none;
        display: flex;
        align-items: center;
        gap: 8px;
        box-sizing: border-box;
        height: var(--umbradesktop-path-height, ${UMBRADESKTOP_PATH_HEIGHT}px);
        /* The same at both ends, as the path strip is, so the words start as far in as Dock ends. A
           size container, for Dock's padding: see strip-button.ts. */
        padding: 0 var(--umbradesktop-path-padding, 8px);
        container-type: size;
        background: var(--umbradesktop-pane-header-background, var(--umbradesktop-path-background, var(--uui-color-surface-alt)));
        border-bottom: var(
          --umbradesktop-pane-header-border,
          var(--umbradesktop-path-border-bottom, ${UMBRADESKTOP_PATH_LINE}px solid var(--uui-color-border))
        );
        color: var(--umbradesktop-pane-header-text, var(--umbradesktop-path-text, var(--uui-color-text)));
        font-size: var(--umbradesktop-pane-header-font-size, var(--umbradesktop-path-font-size, 13px));
      }
      .attached-strip-owner {
        font-weight: 600;
      }
      /* Centred on their capitals, as the pane header's title is (window-pane.element), with the same
         padding for descenders inside the text's clip. */
      .attached-strip-text,
      .attached-dock-label {
        text-box: trim-both cap alphabetic;
      }
      .attached-strip-text {
        padding-block: 0.3em;
        flex: 1;
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      /* A toolbar button, as the pane header's controls and the path strip's Preview are: no face
         and no border until hovered, then the theme's strip-button hover. A bordered white button
         here read as a form control dropped onto the chrome, in every theme. */
      .attached-dock {
        flex: none;
        align-self: stretch;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 0;
        border-radius: var(--umbradesktop-strip-button-radius, 3px);
        /* The space its icon leaves above and below, on the left and after the label too. */
        padding: 0 ${UMBRADESKTOP_STRIP_BUTTON_PADDING};
        background: none;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }
      .attached-dock:hover:not([disabled]) {
        background: var(
          --umbradesktop-strip-button-hover-background,
          var(--umbradesktop-path-link-hover-background, var(--uui-color-surface-emphasis))
        );
        color: var(--umbradesktop-strip-button-hover-text, var(--umbradesktop-path-text, var(--uui-color-text)));
        box-shadow: var(--umbradesktop-strip-button-hover-shadow, none);
      }
      .attached-dock[disabled] {
        cursor: default;
        opacity: 0.55;
      }
      .attached-dock umb-icon {
        flex: none;
        font-size: var(--umbradesktop-strip-icon-size, 16px);
        width: ${UMBRADESKTOP_STRIP_ICON_BOX};
        height: ${UMBRADESKTOP_STRIP_ICON_BOX};
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-window': UmbraDesktopWindowElement;
  }
}

/**
 * Whether a reported subject has every member the desktop calls, so a malformed report is ignored
 * rather than failing later inside the server-event router.
 * @param subject What the app sent.
 * @returns True for a usable subject.
 */
function isAppSubject(subject: unknown): subject is UmbraDesktopAppSubject {
  const s = subject as Partial<UmbraDesktopAppSubject> | null;
  return (
    !!s &&
    typeof s === 'object' &&
    typeof s.entityType === 'string' &&
    typeof s.unique === 'string' &&
    !!s.unique &&
    typeof s.version === 'function' &&
    typeof s.serverVersion === 'function' &&
    typeof s.reload === 'function'
  );
}
