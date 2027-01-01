import { realmOf } from '../beside/realm';
import type { UmbraDesktopWorkspaceEditor, UmbraDesktopWorkspaceSubject } from '../dirty-watcher';
import { previewReloadNeeded } from '../preview/preview-model';
import { previewTargetFromPath } from '../preview/preview-target';
import type { UmbraDesktopSettingsContext } from '../settings/settings.context';
import { UMBRADESKTOP_SETTINGS_CONTEXT } from '../settings/settings.context-token';
import type { UmbraDesktopWindow } from '../types';
import type { UmbraDesktopWindowManagerContext } from '../window-manager.context';
import { UMBRADESKTOP_WINDOW_MANAGER_CONTEXT } from '../window-manager.context-token';
import { restoreInto } from './apply';
import { UmbraDesktopCompareEditors } from './editors';
import { diffBlocksOf, toComparable } from './field-diff';
import { UmbraDesktopCompareTypes } from './labels';
import { UmbraDesktopCompareLibrary } from './library';
import type { UmbraDesktopCompareLookup } from './lookup';
import { mayReadProperty } from './property-right';
import type { UmbraDesktopCompareUser } from './property-right';
import { UmbraDesktopPublishedController } from './published.controller';
import { UmbraDesktopCompareRepository, UmbraDesktopVersionGone } from './repository';
import type { UmbraDesktopLivePage, UmbraDesktopVersionItem, UmbraDesktopVersionUser } from './repository';
import { compareRows, isUnsaved } from './rows';
import type { UmbraDesktopCompareRow, UmbraDesktopCompareVariant } from './rows';
import { showInEditor } from './show-in-editor';
import type { UmbraDesktopComparable, UmbraDesktopFieldDifference } from './types';
import { DOT_COLOUR, fieldLine, markedStyles, markedText } from './values/marked';
import { tabFromPath, tabsOf } from './tabs';
import type { UmbraDesktopCompareTab } from './tabs';
import { diffText } from './text-diff';
import './values/value.element.js';
import { css, customElement, html, nothing, repeat, state } from '@umbraco-cms/backoffice/external/lit';
import type { PropertyValues, TemplateResult } from '@umbraco-cms/backoffice/external/lit';
import { UMB_CURRENT_USER_CONTEXT } from '@umbraco-cms/backoffice/current-user';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import { umbConfirmModal } from '@umbraco-cms/backoffice/modal';
import '@umbraco-cms/backoffice/property';
import '@umbraco-cms/backoffice/user';
import { UmbValueSummaryCoordinatorContext } from '@umbraco-cms/backoffice/value-summary';

/** How long after the last keystroke the comparison is redone, in ms. */
const TYPING_PAUSE_MS = 300;

/** What stands for the published version where an older one has its key. */
const PUBLISHED = 'published';

/** Where the other version stands. `nothing` is a language that was never published. */
type Status = 'loading' | 'ready' | 'gone' | 'failed' | 'nothing';

/** The line above the footer: what just happened, until it is closed or no longer true. */
interface Notice {
  /** What it is about. What was restored is no longer news once the page is saved. */
  kind: 'restored' | 'published' | 'missing';
  /** What it says, one sentence each. The first is the news. */
  lines: string[];
}

/** The fields of one group of the page. */
interface Box {
  /** Its name, or undefined for the fields that are in no group. */
  headline?: string;
  /** Its fields. */
  rows: UmbraDesktopCompareRow[];
}

/**
 * What tells a row apart from the others.
 * @param row The row.
 * @returns Its key.
 */
const keyOf = (row: UmbraDesktopCompareRow) => `${row.kind}|${row.alias}|${row.culture}|${row.segment}`;

/**
 * The pane beside a document that shows another version of the same page, and marks what is not the same in
 * the editor (#246). Design: `docs/design/2026-12-29-compare-design.md` §14.
 *
 * **It shows the other version and nothing of the editor's,** which is right beside it. The fields look the
 * way they do there: Umbraco's own layout, its own editors, on the tabs and in the groups of the page.
 *
 * **It holds nothing.** The page is read off the owner window's open workspace each time, the other
 * version is fetched again when the pane is mounted again, and restoring writes into the owner's editor.
 * So docking, popping out and closing lose nothing, which is what attached content has to promise.
 *
 * **It follows three things.** What is typed, through the subject's `onChange`, a moment after it stops.
 * What is saved in the window, through the owner's `saves` counter. And every publish of the page, whoever
 * does it, through the event this package's server code sends: the window hears nothing of one while it
 * holds unsaved changes.
 */
@customElement('umbradesktop-compare')
export class UmbraDesktopCompareElement extends UmbLitElement {
  /** The document window this belongs to. Assigned by the app host before connecting. */
  public ownerId?: string;

  /** The document's key. Assigned by the app host before connecting. */
  public unique?: string;

  /** Asks the server. A property so a test can stand in for it. */
  public repository = new UmbraDesktopCompareRepository(this);

  /** Loads the types the labels come from. A property for the same reason. */
  public types: Pick<UmbraDesktopCompareTypes, 'get' | 'load'> = new UmbraDesktopCompareTypes(this);

  /** Finds the editor of each field. A property for the same reason. */
  public editors: Pick<UmbraDesktopCompareEditors, 'get' | 'load'> = new UmbraDesktopCompareEditors(this);

  /** Finds the Library items that blocks show. A property for the same reason. */
  public library: Pick<UmbraDesktopCompareLibrary, 'get' | 'load'> = new UmbraDesktopCompareLibrary(this);

  /** How long to wait after the last keystroke, in ms. A property so a test need not wait that long. */
  public typingPause = TYPING_PAUSE_MS;

  /** The language and segment being edited in the owner. */
  @state()
  private _editing: UmbraDesktopCompareVariant = { culture: null, segment: null };

  /** What is live, or undefined when nothing of the page is. */
  @state()
  private _live?: UmbraDesktopLivePage;

  /** The older versions, as far as they were asked for. */
  @state()
  private _versions: UmbraDesktopVersionItem[] = [];

  /** Where the next request for versions starts, or undefined when there are no more. */
  @state()
  private _moreFrom?: number;

  /** What is on screen: the published version or one of the older ones. */
  @state()
  private _chosen?: typeof PUBLISHED | UmbraDesktopVersionItem;

  /** Whether the list of versions is open. */
  @state()
  private _choosing = false;

  @state()
  private _status: Status = 'loading';

  /** The page's name and its fields. */
  @state()
  private _rows: UmbraDesktopCompareRow[] = [];

  /** The tab this person wants to see: the one they last went to, in the editor or here. */
  @state()
  private _tab?: string;

  /** The tab on screen. Another one when the wanted one has nothing to show. */
  #shownTab?: string;

  /** The tab the editor had open when last seen. */
  #editorTab?: string;

  /** Whether the fields that are the same are left out. */
  @state()
  private _onlyChanges = false;

  /** Whether this person may roll the page back. No until the page says yes. */
  @state()
  private _mayRollBack = false;

  /** What just happened. */
  @state()
  private _notice?: Notice;

  /** Whether restoring is under way. */
  @state()
  private _restoring = false;

  /** The names of the languages, by code. */
  @state()
  private _languages: ReadonlyMap<string, string> = new Map();

  /** What every row is handed. Replaced when something in it changed, which is what redraws the rows. */
  @state()
  private _lookup: UmbraDesktopCompareLookup = this.#newLookup();

  #manager?: UmbraDesktopWindowManagerContext;

  /** The owner as last seen. */
  #owner?: UmbraDesktopWindow;

  /** The other version, once it has arrived. */
  #other?: UmbraDesktopComparable;

  /** The signed-in person: who they are, and their rights on fields inside blocks. */
  #user?: UmbraDesktopCompareUser & { unique?: string };

  /** Who published what is live, as the list of versions says. */
  #publishedBy?: UmbraDesktopVersionUser;

  /** The desktop's settings, for how this person wants dates written. */
  #settings?: UmbraDesktopSettingsContext;

  /** The files that were asked after, by address. */
  #files = new Map<string, Promise<boolean>>();

  /** The way to listen to the page last listened to, by which another page is told apart. */
  #listeningTo?: UmbraDesktopWorkspaceEditor['onChange'];

  /** Stops listening to that page. */
  #stopListening?: () => void;

  /** Stops hearing which windows have other subjects. */
  #stopSubjects?: () => void;

  /** The comparison that waits for the typing to stop. */
  #timer?: ReturnType<typeof setTimeout>;

  /** Counts the requests for the other version, so a slow answer cannot replace a newer one. */
  #run = 0;

  /** The same for the list. */
  #listRun = 0;

  constructor() {
    super();
    // Umbraco's summaries ask this one for the names behind their keys, and show nothing without it.
    new UmbValueSummaryCoordinatorContext(this);
    this.consumeContext(UMBRADESKTOP_WINDOW_MANAGER_CONTEXT, (manager) => {
      this.#manager = manager;
      this.#stopSubjects?.();
      this.#stopSubjects = manager?.onSubjectsChanged((id) => {
        if (id === this.ownerId) this.#onSubjects();
      });
      if (manager) this.observe(manager.windows, (list) => this.#onWindows(list), '_umbraDesktopWindows');
    });
    this.consumeContext(UMB_CURRENT_USER_CONTEXT, (context) => {
      this.observe(
        context?.currentUser,
        (user) => {
          this.#user = user;
          this._lookup = this.#newLookup();
        },
        '_umbraDesktopUser',
      );
    });
    this.consumeContext(UMBRADESKTOP_SETTINGS_CONTEXT, (settings) => {
      this.#settings = settings;
      this.observe(settings?.locale, () => (this._lookup = this.#newLookup()), '_umbraDesktopLocale');
      this.observe(
        settings?.compareOnlyChanges,
        (only) => {
          this._onlyChanges = !!only;
          this._lookup = this.#newLookup();
        },
        '_umbraDesktopOnlyChanges',
      );
    });
    this.observe(umbExtensionsRegistry.byType('valueSummary'), () => (this._lookup = this.#newLookup()), '_umbraDesktopSummaries');
    new UmbraDesktopPublishedController(this, (unique) => {
      if (unique === this.unique) void this.#onPublished();
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
    this.#stopSubjects?.();
    this.#stopListening?.();
    this.#stopSubjects = this.#stopListening = this.#listeningTo = undefined;
  }

  // ---- What the pane reads ------------------------------------------------------------------------

  /**
   * The page as it is open in the owner.
   * @returns Its subject, or undefined while the owner is loading.
   */
  #subject(): UmbraDesktopWorkspaceSubject | undefined {
    const subjects = this.ownerId ? this.#manager?.subjectsOf(this.ownerId) : undefined;
    return subjects?.find((subject) => subject.entityType === 'document' && subject.unique === this.unique);
  }

  /**
   * A lookup over what is known now.
   * @returns A new object, so everything that was handed the last one is drawn again.
   */
  #newLookup(): UmbraDesktopCompareLookup {
    return {
      typeOf: (key) => this.types.get(key),
      libraryItem: (key, culture) => this.library.get(key, culture),
      editorOf: (dataTypeKey) => {
        const editor = dataTypeKey ? this.editors.get(dataTypeKey) : undefined;
        // A site can have fields of a package that is gone. Their values are then put in words.
        return editor && umbExtensionsRegistry.getByTypeAndFilter('propertyEditorUi', (m) => m.alias === editor.uiAlias).length ? editor : undefined;
      },
      languageName: (culture) => this._languages.get(culture) ?? culture,
      formatDate: (date, options) => this.#settings?.formatDateTime(date, options) ?? this.localize.date(date, options),
      hasSummary: (alias) =>
        umbExtensionsRegistry.getByTypeAndFilter('valueSummary', (manifest) => manifest.forValueType === alias).length > 0,
      mayView: (key) => mayReadProperty(this.#user, key),
      onlyChanges: this._onlyChanges,
      fileExists: (src) => {
        if (!this.#files.has(src)) this.#files.set(src, this.repository.fileExists(src));
        return this.#files.get(src)!;
      },
    };
  }

  // ---- Following the owner ------------------------------------------------------------------------

  /**
   * Follow the owner window: the language it edits, and its saves.
   * @param list The current windows.
   */
  #onWindows(list: ReadonlyArray<UmbraDesktopWindow>): void {
    const owner = list.find((w) => w.id === this.ownerId);
    if (!owner) return;
    const previous = this.#owner;
    this.#owner = owner;
    const target = previewTargetFromPath(owner.location ?? '');
    const editing = { culture: target?.culture ?? null, segment: target?.segment ?? null };
    const moved = target?.unique === this.unique && (editing.culture !== this._editing.culture || editing.segment !== this._editing.segment);
    if (moved || (!previous && target)) this._editing = editing;
    // Only when the editor goes to another tab, so looking around in the pane is not undone by a save.
    const tab = target?.unique === this.unique ? tabFromPath(owner.location ?? '') : undefined;
    if (tab && tab !== this.#editorTab) this._tab = this.#editorTab = tab;
    if (!previous) {
      this.#onSubjects();
      return;
    }
    const reload = previewReloadNeeded(previous, owner);
    // Saved or discarded, so there is nothing left to say about what was put in the editor. Somebody else's
    // publish is still news: with nothing unsaved, that is what made the window load its page again.
    if (moved || ((reload || (previous.dirty && !owner.dirty)) && this._notice?.kind !== 'published')) this._notice = undefined;
    if (moved) this._chosen = undefined;
    if (moved || reload) void this.#start();
  }

  /** The owner has a page, or another copy of it: listen to it, and start over. */
  #onSubjects(): void {
    const subject = this.#subject();
    const onChange = subject?.editor?.onChange;
    if (onChange === this.#listeningTo) return;
    this.#stopListening?.();
    this.#listeningTo = onChange;
    this.#stopListening = onChange?.(() => this.#onChange());
    this.#askRollbackRight(subject?.editor);
    if (subject) void this.#start();
  }

  /**
   * Ask the page whether this person may roll it back.
   * @param editor The page's editor, or undefined when it has gone.
   */
  #askRollbackRight(editor: UmbraDesktopWorkspaceEditor | undefined): void {
    this._mayRollBack = false;
    const host = editor?.host as Element | undefined;
    const stop = host && realmOf(host.ownerDocument?.defaultView)?.watchRollbackRight?.(host, (allowed) => (this._mayRollBack = allowed));
    const stopListening = this.#stopListening;
    this.#stopListening = () => {
      stopListening?.();
      stop?.();
    };
  }

  /** Something in the editor changed: compare again once it has been quiet for a moment. */
  #onChange(): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#compare(), this.typingPause);
  }

  /**
   * The page was published or taken offline, here or by somebody else: get what is live now, and say what
   * happened unless this person did it.
   */
  async #onPublished(): Promise<void> {
    const { culture } = this._editing;
    const before = this._live?.since.get(culture);
    const shown = this._chosen;
    if (!(await this.#start())) return;
    const live = this._live?.since.has(culture);
    const by = this.#publishedBy;
    if (!live) {
      if (before !== undefined) this._notice = { kind: 'published', lines: [this.localize.term('umbraDesktop_compareTakenOffline')] };
      return;
    }
    if (by && by.key === this.#user?.unique) return;
    this._notice = {
      kind: 'published',
      lines: [
        by ? this.localize.term('umbraDesktop_comparePublishedBy', by.name) : this.localize.term('umbraDesktop_compareJustPublished'),
        ...(shown === PUBLISHED ? [this.localize.term('umbraDesktop_compareNowShown')] : []),
      ],
    };
  }

  // ---- Choosing and loading -----------------------------------------------------------------------

  /**
   * Read what there is for the language being edited, keep what is on screen when it is still there, and
   * load it.
   * @returns Whether it got to the end, and was not overtaken by a later one.
   */
  async #start(): Promise<boolean> {
    if (!this.#subject() || !this.unique) return false;
    const run = ++this.#listRun;
    const { culture } = this._editing;
    let live: UmbraDesktopLivePage | undefined;
    let list: Awaited<ReturnType<UmbraDesktopCompareRepository['versions']>>;
    try {
      [live, list] = await Promise.all([this.repository.published(this.unique), this.repository.versions(this.unique, culture), this.#languageNames()]);
    } catch (error) {
      if (run === this.#listRun) this.#fail(error);
      return false;
    }
    if (run !== this.#listRun) return false;
    this._live = live;
    this.#publishedBy = list.publishedBy;
    this._versions = list.items;
    this._moreFrom = list.more ? list.next : undefined;
    const isLive = !!live?.since.has(culture);
    // An older version stays even when it is not in this first part of the list: somebody asked for more.
    const kept = this._chosen === PUBLISHED ? (isLive ? PUBLISHED : undefined) : this._chosen;
    const chosen = kept ?? (isLive ? PUBLISHED : list.items[0]);
    if (chosen) return this.#choose(chosen);
    this._chosen = undefined;
    this._status = 'nothing';
    return true;
  }

  /** Get the names of the page's languages, once. */
  async #languageNames(): Promise<void> {
    const page = toComparable(this.#subject()?.getPersistedData());
    const missing = page.names.flatMap(({ culture }) => (culture && !this._languages.has(culture) ? [culture] : []));
    if (!missing.length) return;
    this._languages = new Map([...this._languages, ...(await this.repository.languageNames([...new Set(missing)]))]);
    this._lookup = this.#newLookup();
  }

  /**
   * When something was, with the year only when it is not this one, and today by that name.
   * @param stored The date.
   * @returns The words.
   */
  #when(stored: string): string {
    const date = new Date(stored);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      const today = new Intl.RelativeTimeFormat(this.localize.lang(), { numeric: 'auto' }).format(0, 'day');
      return `${today}, ${this._lookup.formatDate(date, { hour: 'numeric', minute: '2-digit' })}`;
    }
    const year = date.getFullYear() === now.getFullYear() ? {} : ({ year: 'numeric' } as const);
    return this._lookup.formatDate(date, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', ...year });
  }

  /**
   * The same where it starts a line, since today is written without a capital inside a sentence.
   * @param stored The date.
   * @returns The words.
   */
  #startsWithWhen(stored: string): string {
    const when = this.#when(stored);
    return when.charAt(0).toLocaleUpperCase() + when.slice(1);
  }

  /**
   * Show a version.
   * @param chosen The published one, or an older one.
   * @returns Whether it got to the end, and was not overtaken by a later one.
   */
  async #choose(chosen: NonNullable<typeof this._chosen>): Promise<boolean> {
    const run = ++this.#run;
    const idOf = (version: typeof this._chosen) => (typeof version === 'object' ? version.id : version);
    // The fields stay on screen while the same version is fetched again, so a save does not blink.
    if (idOf(chosen) !== idOf(this._chosen) || this._status !== 'ready') {
      this._status = 'loading';
      this.#other = undefined;
    }
    this._chosen = chosen;
    try {
      const other = chosen === PUBLISHED ? this._live?.page : await this.repository.version(chosen.id);
      if (run !== this.#run) return false;
      this.#other = other;
      await this.#compare();
      return run === this.#run;
    } catch (error) {
      if (run === this.#run) this.#fail(error);
      return false;
    }
  }

  /**
   * Say that a version is gone or could not be loaded. The one that is gone stays named in the header until
   * another is chosen, and the list is read again without it.
   * @param error What went wrong.
   */
  #fail(error: unknown): void {
    this.#other = undefined;
    this._rows = [];
    if (error instanceof UmbraDesktopVersionGone) {
      this._status = 'gone';
      void this.#readVersions(0);
      return;
    }
    console.error('[UmbraDesktop] Compare could not load a version', error);
    this._status = 'failed';
  }

  /**
   * Read a part of the list of versions.
   * @param from Where to start: 0 replaces what is there, anything else adds to it.
   */
  async #readVersions(from: number): Promise<void> {
    const run = ++this.#listRun;
    const list = await this.repository.versions(this.unique!, this._editing.culture, from);
    if (run !== this.#listRun) return;
    this._versions = from ? [...this._versions, ...list.items] : list.items;
    this._moreFrom = list.more ? list.next : undefined;
  }

  // ---- Comparing ----------------------------------------------------------------------------------

  /** Compare what is in the editor with the other version, and draw it. */
  async #compare(): Promise<void> {
    clearTimeout(this.#timer);
    const subject = this.#subject();
    const other = this.#other;
    if (!subject || !other) return;
    const typeKey = this.#typeKey(subject);
    const typeLoaded = await this.types.load([typeKey]);
    const fields = this.types.get(typeKey)?.fields ?? [];
    // Before the first fields are drawn, so a value is not put in words first and then in its editor.
    const editorsLoaded = await this.editors.load(fields.map((field) => field.dataTypeKey ?? ''));
    if (other !== this.#other) return;
    if (typeLoaded || editorsLoaded) this._lookup = this.#newLookup();
    const { editor } = subject;
    const editing = this._editing;
    this._rows = compareRows(
      other,
      toComparable(subject.getData()),
      fields,
      editing,
      (field) =>
        editor?.mayView(field.key, { culture: field.variesByCulture ? editing.culture : null, segment: field.variesBySegment ? editing.segment : null }, editing) ??
        true,
    );
    this._status = 'ready';
    await this.#nameTheBlocks(this._rows);
  }

  /**
   * The key of the page's type.
   * @param subject The page.
   * @returns The key.
   */
  #typeKey(subject: UmbraDesktopWorkspaceSubject): string {
    return (subject.getData() as { documentType?: { unique?: string; id?: string } } | undefined)?.documentType?.unique ?? '';
  }

  /**
   * Get the types of the blocks in the fields, for their names, their icons and their editors, and the
   * items of the Library some of them show. The fields
   * are on screen already, and are drawn again when these arrive.
   * @param rows The fields.
   */
  async #nameTheBlocks(rows: ReadonlyArray<UmbraDesktopCompareRow>): Promise<void> {
    const types = new Set<string>();
    const items = new Set<string>();
    const collect = (fields: ReadonlyArray<UmbraDesktopFieldDifference>) => {
      for (const field of fields) {
        for (const block of diffBlocksOf(field.before, field.after)) {
          types.add(block.typeKey);
          if (block.libraryKey) items.add(block.libraryKey);
          if (block.settingsTypeKey) types.add(block.settingsTypeKey);
          collect(block.fields);
          collect(block.settings);
        }
      }
    };
    collect(rows);
    const [typesLoaded, itemsLoaded] = await Promise.all([this.types.load(types), this.library.load(items)]);
    const inBlocks = [...types].flatMap((key) => this.types.get(key)?.fields ?? []);
    const editorsLoaded = await this.editors.load(inBlocks.map((field) => field.dataTypeKey ?? ''));
    if (typesLoaded || itemsLoaded || editorsLoaded) this._lookup = this.#newLookup();
  }

  // ---- What somebody does in the pane -------------------------------------------------------------

  /**
   * Another version was chosen from the list.
   * @param chosen The version.
   */
  #onChoose(chosen: NonNullable<typeof this._chosen>): void {
    this.#list?.hidePopover();
    this._notice = undefined;
    void this.#choose(chosen);
  }

  /** The list of versions, once it is drawn. */
  get #list(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('#versions');
  }

  /**
   * The list opened or closed. Open, it is as wide as the button it belongs to, and starts at the version on
   * screen.
   * @param event The browser's own.
   */
  #onListToggle = (event: ToggleEvent) => {
    this._choosing = event.newState === 'open';
    if (!this._choosing) return;
    const button = this.renderRoot.querySelector<HTMLElement>('.pick');
    this.#list?.style.setProperty('--list-width', `${button?.offsetWidth ?? 0}px`);
    this.#list?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
  };

  /**
   * Walk through the list with the arrow keys, as through any list of this kind.
   * @param event The key.
   */
  #onListKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const options = [...(this.#list?.querySelectorAll<HTMLElement>('button') ?? [])];
    const at = options.indexOf((this.renderRoot as ShadowRoot).activeElement as HTMLElement);
    options[Math.min(Math.max(at + step, 0), options.length - 1)]?.focus();
  };

  /**
   * Only the changes, or the whole version. Kept for this person, so the next comparison opens the same way.
   * @param event From the switch.
   */
  #onOnlyChanges = (event: Event) => {
    const only = (event.target as HTMLInputElement).checked;
    this._onlyChanges = only;
    this._lookup = this.#newLookup();
    this.#settings?.setCompareOnlyChanges(only);
  };

  /**
   * Show another tab of the version, from its top. The editor stays where it is.
   * @param path The tab.
   */
  #onTab(path: string): void {
    this._tab = path;
    this.renderRoot.querySelector('.body')?.scrollTo(0, 0);
  }

  /**
   * Bring a field on screen in the editor.
   * @param row The field.
   */
  async #onShow(row: UmbraDesktopCompareRow): Promise<void> {
    const host = this.#subject()?.editor?.host as Element | undefined;
    if (!host) return;
    // The pane can be a window of its own, on top of the page it is about.
    this.#manager?.focus(this.ownerId!);
    const found = await showInEditor(host, { alias: row.kind === 'name' ? undefined : row.alias, tab: row.tab });
    if (!found) this._notice = { kind: 'missing', lines: [this.localize.term('umbraDesktop_compareShowFailed', this.#label(row))] };
  }

  /**
   * Whether this person may put this version of a field in the editor.
   * @param row The field.
   * @returns True when they may, and there is something to put there.
   */
  #mayRestore(row: UmbraDesktopCompareRow): boolean {
    const editor = this.#subject()?.editor;
    if (row.same || !editor || !this._mayRollBack || editor.isReadOnly(this._editing)) return false;
    // A language that did not exist yet has no older name, and a page cannot be without one.
    if (row.kind === 'name') return !!row.before;
    return !!row.propertyKey && editor.mayEdit(row.propertyKey, { culture: row.culture, segment: row.segment }, this._editing);
  }

  /**
   * The fields that were changed and not saved.
   * @param rows The fields to look at.
   * @returns Those of them.
   */
  #unsaved(rows: ReadonlyArray<UmbraDesktopCompareRow>): UmbraDesktopCompareRow[] {
    const subject = this.#subject();
    const saved = toComparable(subject?.getPersistedData());
    const now = toComparable(subject?.getData());
    return rows.filter((row) => isUnsaved(row, saved, now));
  }

  /**
   * Put one field of this version in the editor. Asks first when what is there was never saved: that value
   * is nowhere else.
   * @param row The field.
   */
  async #onRestore(row: UmbraDesktopCompareRow): Promise<void> {
    if (this.#unsaved([row]).length) {
      const content = html`${this.localize.term('umbraDesktop_compareReplaceQuestion', this.#label(row))}`;
      const headline = this.localize.term('umbraDesktop_compareReplaceHeadline');
      if (!(await this.#ask(headline, content, this.localize.term('umbraDesktop_compareReplaceConfirm'), true))) return;
    }
    await this.#restore([keyOf(row)]);
  }

  /** Put every field that differs in the editor. Always asks, and says what that does. */
  #onRestoreAll = async () => {
    // What was typed until now counts too.
    await this.#compare();
    const differing = this._rows.filter((row) => !row.same);
    const rows = differing.filter((row) => this.#mayRestore(row));
    if (!rows.length) return;
    const unsaved = this.#unsaved(rows);
    const line = (key: string, list: ReadonlyArray<UmbraDesktopCompareRow>) =>
      list.length ? html`<p>${this.localize.term(`umbraDesktop_${key}`, this.localize.list(list.map((row) => this.#label(row))))}</p>` : nothing;
    const content = html`${line('compareRestoreAllQuestion', rows)} ${line('compareRestoreAllUnsaved', unsaved)}
    ${line(
      'compareRestoreAllShared',
      rows.filter((row) => row.shared),
    )}
    ${line(
      'compareRestoreAllReadOnly',
      differing.filter((row) => row.propertyKey && !rows.includes(row)),
    )}`;
    const headline = this.localize.term(rows.length === 1 ? 'umbraDesktop_compareRestoreAllOne' : 'umbraDesktop_compareRestoreAllMany', rows.length);
    if (!(await this.#ask(headline, content, this.localize.term('umbraDesktop_compareRestore'), unsaved.length > 0))) return;
    await this.#restore(rows.map(keyOf));
  };

  /**
   * Ask before something is replaced.
   * @param headline The question.
   * @param content What it does. A template, since the names of fields in it are not markup.
   * @param confirmLabel What yes is called.
   * @param loses Whether something is lost by it.
   * @returns The answer.
   */
  async #ask(headline: string, content: TemplateResult, confirmLabel: string, loses: boolean): Promise<boolean> {
    try {
      await umbConfirmModal(this, { headline, content, confirmLabel, color: loses ? 'danger' : 'positive' });
      return true;
    } catch {
      return false; // cancelled
    }
  }

  /**
   * Put fields of this version in the editor, and say so.
   * @param keys Which ones.
   */
  async #restore(keys: ReadonlyArray<string>): Promise<void> {
    if (this._restoring) return;
    this._restoring = true;
    try {
      await this.#compare();
      const editor = this.#subject()?.editor;
      const rows = this._rows.filter((row) => keys.includes(keyOf(row)) && this.#mayRestore(row));
      if (!editor || !rows.length) return;
      const outcome = await restoreInto(editor, rows, this._editing);
      await this.#compare();
      const failed = [...outcome.failed, ...outcome.readOnly];
      const done = rows.filter((row) => !failed.includes(row));
      const term = (key: string, ...args: Array<string | number>) => this.localize.term(`umbraDesktop_${key}`, ...args);
      this._notice = {
        kind: 'restored',
        lines: [
          ...(done.length
            ? [done.length === 1 ? term('compareRestoredOne', this.#label(done[0])) : term('compareRestoredMany', done.length), term('compareSaveToKeep')]
            : []),
          ...(failed.length ? [term('compareRestoreFailed', this.localize.list(failed.map((row) => this.#label(row))))] : []),
        ],
      };
    } finally {
      this._restoring = false;
    }
  }

  // ---- Drawing ------------------------------------------------------------------------------------

  /** The language being edited, by name, or undefined on a page without languages. */
  get #language(): string | undefined {
    return this._editing.culture ? this._lookup.languageName(this._editing.culture) : undefined;
  }

  /**
   * What a row is about.
   * @param row The row.
   * @returns The words.
   */
  #label(row: UmbraDesktopCompareRow): string {
    return row.kind === 'name' ? this.localize.term('general_name') : this.localize.string(row.label);
  }

  /**
   * One version in the list.
   * @param version The published one, or an older one.
   * @returns The template.
   */
  #renderOption(version: NonNullable<typeof this._chosen>) {
    const published = version === PUBLISHED;
    const id = published ? PUBLISHED : version.id;
    const current = published ? this._chosen === PUBLISHED : typeof this._chosen === 'object' && this._chosen.id === id;
    const [name, about] = published ? this.#published() : [this.#startsWithWhen(version.date), version.user?.name];
    return html`<button type="button" class="option" data-version=${id} aria-current=${current ? 'true' : 'false'} @click=${() => this.#onChoose(version)}>
      ${published
        ? html`<span class="round"><umb-icon name="icon-globe"></umb-icon></span>`
        : version.user
          ? html`<umb-user-avatar .name=${version.user.name} .imgUrls=${[...version.user.avatars]} aria-hidden="true"></umb-user-avatar>`
          : html`<span class="round"><umb-icon name="icon-user"></umb-icon></span>`}
      <span class="names"><b>${name}</b>${about ? html`<small>${about}</small>` : nothing}</span>
      ${current ? html`<umb-icon name="icon-check"></umb-icon>` : nothing}
    </button>`;
  }

  /**
   * What the published version is called.
   * @returns Its name, and since when it is live.
   */
  #published(): [string, string | undefined] {
    const since = this._live?.since.get(this._editing.culture);
    return [this.localize.term('umbraDesktop_comparePublished'), since && this.localize.term('umbraDesktop_compareLiveSince', this.#when(since))];
  }

  /**
   * The header: which version this is, as one large button that opens the list of them. As high as the
   * header of the editor beside it.
   * @returns The header, empty while there is nothing to choose.
   */
  #renderHeader() {
    const chosen = this._chosen;
    if (!chosen) return html`<header></header>`;
    const [name, about] =
      chosen === PUBLISHED
        ? this.#published()
        : [this.localize.term('umbraDesktop_compareOlderVersion'), [this.#startsWithWhen(chosen.date), chosen.user?.name].filter(Boolean).join(', ')];
    const label = this.localize.term('umbraDesktop_compareChoose');
    const isLive = !!this._live?.since.has(this._editing.culture);
    return html`<header>
      <button type="button" class="pick" popovertarget="versions" aria-haspopup="true" aria-expanded=${this._choosing ? 'true' : 'false'}>
        <span class="round chosen"><umb-icon name=${chosen === PUBLISHED ? 'icon-globe' : 'icon-history'}></umb-icon></span>
        <span class="names"><span class="spoken">${label}: </span><b>${name}</b>${about ? html`<small>${about}</small>` : nothing}</span>
        <umb-icon name=${this._choosing ? 'icon-navigation-up' : 'icon-navigation-down'}></umb-icon>
      </button>
      <uui-popover-container id="versions" placement="bottom-start" margin="4" @toggle=${this.#onListToggle} @keydown=${this.#onListKey}>
        <div class="list" role="group" aria-label=${label}>
          ${isLive ? this.#renderOption(PUBLISHED) : nothing}
          ${this._versions.length
            ? html`<div class="group ${isLive ? 'after' : ''}">
                  <umb-icon name="icon-history"></umb-icon>
                  <b>${this.localize.term('umbraDesktop_compareHistory')}</b>
                  <small>${this.localize.term('umbraDesktop_compareHistoryHint')}</small>
                </div>
                ${repeat(
                  this._versions,
                  (version) => version.id,
                  (version) => this.#renderOption(version),
                )}`
            : nothing}
          ${this._moreFrom === undefined
            ? nothing
            : html`<button type="button" class="more" @click=${() => this.#readVersions(this._moreFrom!)}>
                ${this.localize.term('umbraDesktop_compareMore')}
              </button>`}
        </div>
      </uui-popover-container>
    </header>`;
  }

  /**
   * What can be done with a field, beside its name, which is where the editor has its own menu for it. Only
   * icons: there are two of these for every field that differs, and written out they were louder than the fields.
   * @param row The field.
   * @returns The buttons, or nothing for a field that is not in the editor.
   */
  #renderActions(row: UmbraDesktopCompareRow) {
    if (row.kind === 'field' && !row.propertyKey) return nothing;
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    const label = this.#label(row);
    return html`<span slot="action-menu" class="actions">
      ${this.#mayRestore(row)
        ? html`<button
            type="button"
            class="restore"
            title=${term('compareRestore')}
            aria-label=${term('compareRestoreField', label)}
            ?disabled=${this._restoring}
            @click=${() => this.#onRestore(row)}>
            <umb-icon name="icon-undo"></umb-icon>
          </button>`
        : nothing}
      <button type="button" class="show" title=${term('compareShow')} aria-label=${term('compareShowField', label)} @click=${() => this.#onShow(row)}>
        <umb-icon name="icon-target"></umb-icon>
      </button>
    </span>`;
  }

  /**
   * One field: its name and description beside its value or above it, which Umbraco's own layout decides by
   * the room there is.
   * @param row The field.
   * @returns The template.
   */
  #renderRow(row: UmbraDesktopCompareRow) {
    const term = (key: string, ...args: string[]) => this.localize.term(key, ...args);
    return html`<umb-property-layout
      class="row ${row.same ? '' : 'differs'}"
      .alias=${row.alias}
      .label=${row.kind === 'name' ? '#general_name' : row.label}
      .description=${row.description}>
      ${this.#renderActions(row)}
      <div slot="description">
        ${row.shared ? html`<div class="shared">${term('content_sharedAcrossCultures')}</div>` : nothing}
        ${row.same ? nothing : html`<span class="spoken">${term('umbraDesktop_compareDiffers')}</span>`}
      </div>
      <div slot="editor">
        ${row.kind === 'name'
          ? html`<div class="name">${markedText(diffText(String(row.before), String(row.after)), term) || nothing}</div>`
          : html`<umbradesktop-compare-value
              .editorAlias=${row.editorAlias}
              .older=${row.before}
              .newer=${row.after}
              .same=${row.same}
              .dataTypeKey=${row.dataTypeKey}
              .variant=${this._editing}
              .lookup=${this._lookup}></umbradesktop-compare-value>`}
      </div>
    </umb-property-layout>`;
  }

  /**
   * The fields of a tab in the boxes they are in on the page. What has left the page comes last, apart.
   * @param rows The fields to show, in the order of the page.
   * @returns The boxes.
   */
  #boxes(rows: ReadonlyArray<UmbraDesktopCompareRow>): Box[] {
    const boxes: Box[] = [];
    let last: string | undefined;
    for (const row of rows) {
      const place = JSON.stringify([!row.propertyKey, row.group]);
      if (place !== last) boxes.push({ headline: row.propertyKey ? row.group : this.localize.term('umbraDesktop_compareFieldsGone'), rows: [] });
      boxes[boxes.length - 1].rows.push(row);
      last = place;
    }
    return boxes;
  }

  /**
   * The fields to show, by tab.
   * @returns The tabs with something on them, and whether the page has more than one, which is when the editor
   * draws them.
   */
  #tabs(): { tabs: UmbraDesktopCompareTab[]; several: boolean } {
    const fields = this._rows.filter((row) => row.kind === 'field');
    const all = tabsOf(fields);
    return { tabs: this._onlyChanges ? tabsOf(fields.filter((row) => !row.same)) : all, several: all.length > 1 };
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const { tabs } = this.#tabs();
    const shows = (path: string | undefined) => tabs.some((tab) => tab.path === path);
    this.#shownTab = shows(this._tab) ? this._tab : shows(this.#shownTab) ? this.#shownTab : tabs[0]?.path;
  }

  /**
   * What is between the header and the fields: the name of the page when it was another one, since the editor
   * has that above its tabs as well, and the tabs.
   */
  #renderTop() {
    if (this._status !== 'ready') return nothing;
    const name = this._rows.find((row) => row.kind === 'name' && !row.same);
    const { tabs, several } = this.#tabs();
    const differs = this.localize.term('umbraDesktop_compareDiffers');
    return html`${name ? html`<div class="top">${this.#renderRow(name)}</div>` : nothing}
      ${several && tabs.length
        ? html`<uui-tab-group>
            ${repeat(
              tabs,
              (tab) => tab.path,
              (tab) => {
                const label = this.localize.string(tab.name ?? '#general_generic');
                return html`<uui-tab
                  data-tab=${tab.path}
                  label=${tab.differs ? `${label}, ${differs}` : label}
                  .active=${tab.path === this.#shownTab}
                  @click=${() => this.#onTab(tab.path)}
                  >${label}${tab.differs ? html`<span slot="extra" class="dot" title=${differs}></span>` : nothing}</uui-tab
                >`;
              },
            )}
          </uui-tab-group>`
        : nothing}`;
  }

  /**
   * The words for a page on which nothing differs. They name the language, so they never say anything about
   * another one.
   * @returns The headline and the line under it.
   */
  #noDifferences(): [string, string] {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    return [
      this.#language ? term('compareNoneIn', this.#language) : term('compareNone'),
      term(this._chosen === PUBLISHED ? 'compareNonePublished' : 'compareNoneVersion'),
    ];
  }

  /**
   * One message in place of the fields.
   * @param icon Its icon.
   * @param headline What it says.
   * @param line What that means, when there is more to say.
   * @param more A class, or something to press.
   * @returns The template.
   */
  #renderFull(icon: string, headline: string, line?: string, more: { good?: boolean; action?: TemplateResult } = {}) {
    return html`<div class="full ${more.good ? 'good' : ''}">
      <span class="sign"><umb-icon name=${icon}></umb-icon></span>
      <h3>${headline}</h3>
      ${line ? html`<p>${line}</p>` : nothing}${more.action ?? nothing}
    </div>`;
  }

  /** What is between the header and the footer. */
  #renderBody() {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    switch (this._status) {
      case 'loading':
        return html`<div class="full"><uui-loader></uui-loader></div>`;
      case 'gone':
        return this.#renderFull('icon-history', term('compareGone'), term('compareGoneHint'));
      case 'failed':
        return this.#renderFull('icon-alert', term('compareFailed'), undefined, {
          action: html`<uui-button look="secondary" label=${term('compareTryAgain')} @click=${() => this.#start()}></uui-button>`,
        });
      case 'nothing':
        return this.#renderFull(
          'icon-globe',
          term('compareNothing'),
          this.#language ? term('compareNothingYetIn', this.#language) : term('compareNothingYet'),
        );
      default:
        break;
    }
    const differing = this._rows.filter((row) => !row.same);
    if (!differing.length && this._onlyChanges) {
      const [headline, line] = this.#noDifferences();
      return this.#renderFull('icon-check', headline, line, { good: true });
    }
    const boxes = this.#boxes(this.#tabs().tabs.find((tab) => tab.path === this.#shownTab)?.rows ?? []);
    return html`
      ${differing.length
        ? nothing
        : html`<div class="strip good equal">
            <umb-icon name="icon-check"></umb-icon>
            <div><b>${this.#noDifferences()[0]}.</b> ${this.#noDifferences()[1]}</div>
          </div>`}
      ${boxes.map(
        (box) =>
          html`<uui-box .headline=${box.headline ? this.localize.string(box.headline) : null}>
            ${repeat(box.rows, keyOf, (row) => this.#renderRow(row))}
          </uui-box>`,
      )}
    `;
  }

  /** What just happened, above the footer. The element is always there, or a screen reader would not hear it. */
  #renderNotice() {
    const notice = this._notice;
    const [news, ...rest] = notice?.lines ?? [];
    const look = { restored: 'good', published: 'info', missing: 'info' } as const;
    const icon = { restored: 'icon-check', published: 'icon-globe', missing: 'icon-alert' } as const;
    return html`<div role="status">
      ${notice
        ? html`<div class="strip notice ${look[notice.kind]}">
            <umb-icon name=${icon[notice.kind]}></umb-icon>
            <div><b>${news}</b> ${rest.join(' ')}</div>
            <button type="button" class="close" aria-label=${this.localize.term('general_close')} @click=${() => (this._notice = undefined)}>
              <umb-icon name="icon-wrong"></umb-icon>
            </button>
          </div>`
        : nothing}
    </div>`;
  }

  /** The footer, level with the editor's own: what of the version is shown, and restoring all of it. */
  #renderFooter() {
    if (this._status !== 'ready') return nothing;
    const changes = this._rows.filter((row) => !row.same).length;
    const label = this.localize.term('umbraDesktop_compareOnlyChanges', changes);
    return html`<footer>
      <uui-toggle class="only" label=${label} .checked=${this._onlyChanges} @change=${this.#onOnlyChanges}></uui-toggle>
      ${this._rows.some((row) => this.#mayRestore(row))
        ? html`<uui-button
            class="restore-all"
            look="secondary"
            label=${this.localize.term('umbraDesktop_compareRestoreAll')}
            ?disabled=${this._restoring}
            @click=${this.#onRestoreAll}>
            <umb-icon name="icon-undo"></umb-icon> ${this.localize.term('umbraDesktop_compareRestoreAll')}
          </uui-button>`
        : nothing}
    </footer>`;
  }

  override render() {
    if (!this.#subject()) return html`<div class="full"><p>${this.localize.term('umbraDesktop_compareWaiting')}</p></div>`;
    return html`${this.#renderHeader()} ${this.#renderTop()}
      <div class="body">${this.#renderBody()}</div>
      ${this.#renderNotice()} ${this.#renderFooter()}`;
  }

  static override styles = [
    markedStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--uui-color-surface);
        color: var(--uui-color-text);
        line-height: 1.5;
      }
      button {
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }
      button:focus-visible {
        outline: 2px solid var(--uui-color-focus);
        outline-offset: 1px;
      }
      small {
        color: var(--uui-color-text-alt);
        font-size: 12px;
      }
      h3 {
        margin: 0;
        font-size: 18px;
        line-height: 1.3;
      }
      /* As high as the header and the footer of the editor beside it, by Umbraco's own measures, so the
         lines run on from the one into the other. */
      header,
      footer {
        flex: none;
        display: flex;
        align-items: center;
        box-sizing: border-box;
        padding: 0 var(--uui-size-space-5);
      }
      header {
        height: var(--umb-header-layout-height, 70px);
        border-bottom: 1px solid var(--uui-color-border);
      }
      footer {
        height: var(--umb-footer-layout-height, 54px);
        justify-content: space-between;
        gap: var(--uui-size-space-3);
        border-top: 1px solid var(--uui-color-border);
      }
      .pick {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-3);
        width: 100%;
        height: 50px;
        padding: 0 var(--uui-size-space-3) 0 var(--uui-size-space-2);
        border: 1px solid var(--uui-color-border-emphasis);
        border-radius: var(--uui-border-radius);
        background: var(--uui-color-surface);
      }
      .pick:hover,
      .option:hover,
      .more:hover {
        background: var(--uui-color-surface-emphasis);
      }
      .names {
        flex: 1;
        min-width: 0;
      }
      .names b,
      .names small {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        line-height: 1.35;
      }
      .pick b {
        font-size: 16px;
      }
      .round {
        flex: none;
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: var(--uui-color-surface-alt);
        color: var(--uui-color-interactive);
      }
      .round.chosen {
        background: var(--uui-color-default);
        color: var(--uui-color-default-contrast);
      }
      .list {
        box-sizing: border-box;
        width: var(--list-width);
        max-height: min(60vh, 520px);
        overflow-y: auto;
        padding: var(--uui-size-space-2) 0;
        border: 1px solid var(--uui-color-border);
        border-radius: var(--uui-border-radius);
        background: var(--uui-color-surface);
        box-shadow: var(--uui-shadow-depth-3);
      }
      .option {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-3);
        width: 100%;
        padding: var(--uui-size-space-2) var(--uui-size-space-4);
        border: 0;
        background: none;
      }
      .option:focus-visible,
      .more:focus-visible {
        outline-offset: -2px;
      }
      .option[aria-current='true'] {
        background: var(--uui-color-surface-emphasis);
      }
      umb-user-avatar {
        flex: none;
        font-size: 12px;
        width: 32px;
      }
      .group {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-2);
        padding: var(--uui-size-space-3) var(--uui-size-space-4) var(--uui-size-space-2);
      }
      .group.after {
        margin-top: var(--uui-size-space-2);
        border-top: 1px solid var(--uui-color-divider);
      }
      .group small {
        margin-left: auto;
      }
      .more {
        display: block;
        width: calc(100% - 2 * var(--uui-size-space-4));
        margin: var(--uui-size-space-2) var(--uui-size-space-4);
        padding: var(--uui-size-space-2);
        border: 1px dashed var(--uui-color-border-emphasis);
        border-radius: var(--uui-border-radius);
        background: none;
        text-align: center;
      }
      /* Only the fields scroll. */
      .body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        background: var(--uui-color-background);
      }
      /* The space above and between the boxes, and in them, is the editor's, so they start level with its own. */
      uui-box,
      .equal {
        margin: var(--uui-size-layout-1) var(--uui-size-space-5);
      }
      uui-box {
        --uui-box-default-padding: 0 var(--uui-size-space-5);
      }
      /* The line stands at the edge of the box, or of the pane. */
      .row {
        position: relative;
      }
      .row.differs::before {
        ${fieldLine('var(--uui-size-space-5)')}
        top: var(--uui-size-layout-1);
        bottom: var(--uui-size-layout-1);
      }
      .top {
        flex: none;
        padding: 0 var(--uui-size-space-5);
        border-bottom: 1px solid var(--uui-color-border);
      }
      .top .row {
        padding: var(--uui-size-space-4) 0;
      }
      .top .row.differs::before {
        top: var(--uui-size-space-4);
        bottom: var(--uui-size-space-4);
      }
      /* Its own height is that of whatever it is in, which here is the whole pane. */
      uui-tab-group {
        flex: none;
        height: auto;
        border-bottom: 1px solid var(--uui-color-border);
      }
      .dot {
        position: absolute;
        top: 12px;
        right: 6px;
        width: 8px;
        height: 8px;
        border: 1px solid color-mix(in srgb, ${DOT_COLOUR} 70%, #000);
        border-radius: 50%;
        background: ${DOT_COLOUR};
      }
      .shared {
        color: var(--uui-color-text-alt);
      }
      .name {
        box-sizing: border-box;
        min-height: var(--uui-size-11);
        padding: 5px var(--uui-size-space-3);
        border: 1px solid var(--uui-color-disabled-standalone, var(--uui-color-border));
        border-radius: var(--uui-border-radius);
        background: var(--uui-color-disabled);
        overflow-wrap: anywhere;
      }
      /* In the line of the name, without making that line any higher. */
      .actions {
        display: inline-flex;
        gap: 2px;
        margin: -6px 0 -6px var(--uui-size-space-1);
        vertical-align: middle;
      }
      .actions button {
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: var(--uui-border-radius);
        background: none;
        color: var(--uui-color-interactive);
      }
      .actions button:hover {
        background: var(--uui-color-surface-emphasis);
        color: var(--uui-color-interactive-emphasis);
      }
      .actions button:disabled {
        color: var(--uui-color-disabled-contrast);
        cursor: default;
      }
      .strip {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-3);
        padding: var(--uui-size-space-3) var(--uui-size-space-5);
      }
      .strip > div {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .strip umb-icon {
        flex: none;
      }
      .strip.good {
        background: color-mix(in srgb, var(--uui-color-positive) 16%, var(--uui-color-surface));
      }
      .strip.info {
        background: color-mix(in srgb, var(--uui-color-default) 12%, var(--uui-color-surface));
      }
      .equal {
        border-radius: var(--uui-border-radius);
      }
      .close {
        flex: none;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: var(--uui-border-radius);
        background: none;
      }
      .full {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--uui-size-space-2);
        min-height: 100%;
        padding: var(--uui-size-space-6) var(--uui-size-layout-2);
        text-align: center;
      }
      .full p {
        margin: 0;
        max-width: 300px;
        font-size: 15px;
      }
      .sign {
        display: grid;
        place-items: center;
        width: 68px;
        height: 68px;
        margin-bottom: var(--uui-size-space-3);
        border-radius: 50%;
        background: var(--uui-color-surface);
        font-size: 32px;
      }
      .full.good .sign {
        background: var(--uui-color-positive);
        color: var(--uui-color-positive-contrast);
      }
    `,
  ];
}

export default UmbraDesktopCompareElement;
export { UmbraDesktopCompareElement as element };

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare': UmbraDesktopCompareElement;
  }
}
