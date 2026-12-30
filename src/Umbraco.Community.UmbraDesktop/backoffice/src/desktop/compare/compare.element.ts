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
import { diffBlocksOf, toComparable } from './field-diff';
import { UmbraDesktopCompareEditors } from './editors';
import { UmbraDesktopCompareTypes } from './labels';
import type { UmbraDesktopCompareLookup } from './lookup';
import { mayReadProperty } from './property-right';
import type { UmbraDesktopCompareUser } from './property-right';
import { UmbraDesktopCompareRepository, UmbraDesktopVersionGone } from './repository';
import type { UmbraDesktopVersionItem } from './repository';
import { compareRows } from './rows';
import type { UmbraDesktopCompareResult, UmbraDesktopCompareRow, UmbraDesktopCompareVariant } from './rows';
import { LAST_SAVE_SOURCE_ID, lastSaveSource } from './sources/last-save';
import { isPublished, PUBLISHED_SOURCE_ID, publishedSource } from './sources/published';
import type { UmbraDesktopCompareSource } from './sources/source';
import { versionSource } from './sources/version';
import type { UmbraDesktopComparable, UmbraDesktopFieldDifference } from './types';
import { beforeAfter, markedStyles, markedText } from './values/marked';
import { diffText } from './text-diff';
import './values/value.element.js';
import { css, customElement, html, nothing, repeat, state } from '@umbraco-cms/backoffice/external/lit';
import { UMB_CURRENT_USER_CONTEXT } from '@umbraco-cms/backoffice/current-user';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import { umbConfirmModal } from '@umbraco-cms/backoffice/modal';
import { UmbValueSummaryCoordinatorContext } from '@umbraco-cms/backoffice/value-summary';

/** How long after the last keystroke the comparison is redone, in ms. */
const TYPING_PAUSE_MS = 300;

/** The value of the option that asks for more versions, which is not one to compare with. */
const MORE_OPTION = 'more';

/** The value of the option that only explains the list. */
const HINT_OPTION = 'hint';

/** Where the other version stands. */
type Status = 'loading' | 'ready' | 'gone' | 'failed';

/** What the pane says after restoring. */
interface Restored {
  /** The labels of the fields that were left alone. */
  readOnly: string[];
  /** The labels of the fields the editor refused. */
  failed: string[];
}

/** One option of the list, as `uui-select` takes them. */
interface Option {
  name: string;
  value: string;
  group: string;
  selected?: boolean;
  disabled?: boolean;
}

/**
 * The pane beside a document that shows what differs between what is in its editor and another version
 * of the same page (#246). Design: `docs/design/2026-12-29-compare-design.md`.
 *
 * **It holds nothing.** The page is read off the owner window's open workspace each time, the other
 * version is fetched again when the pane is mounted again, and restoring writes into the owner's editor.
 * So docking, popping out and closing lose nothing, which is what attached content has to promise.
 *
 * **It compares the whole page and draws one language,** since a pane that kept quiet about the others
 * would call a page unchanged that is not.
 *
 * **It follows two things.** What is typed, through the subject's `onChange`, a moment after it stops.
 * And what is saved, through the owner's `saves` counter, which is when the other version is fetched
 * again: a publish makes a new published version and a new older one.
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

  /** How long to wait after the last keystroke, in ms. A property so a test need not wait that long. */
  public typingPause = TYPING_PAUSE_MS;

  /** The language and segment being edited in the owner. */
  @state()
  private _editing: UmbraDesktopCompareVariant = { culture: null, segment: null };

  /** Another language somebody chose to look at, or undefined to follow the editor. */
  @state()
  private _chosenVariant?: UmbraDesktopCompareVariant;

  /** The older versions, as far as they were asked for. */
  @state()
  private _versions: UmbraDesktopVersionItem[] = [];

  /** Where the next request for versions starts, or undefined when there are no more. */
  @state()
  private _moreFrom?: number;

  /** What is compared with, once it is known what there is. */
  @state()
  private _source?: UmbraDesktopCompareSource;

  @state()
  private _status: Status = 'loading';

  /** What the two versions come down to. */
  @state()
  private _result?: UmbraDesktopCompareResult;

  /** Whether the fields that are the same are shown too. */
  @state()
  private _showSame = false;

  /** Whether this person may roll the page back. No until the page says yes. */
  @state()
  private _mayRollBack = false;

  /** Set after restoring, until the version changes or the page is saved. */
  @state()
  private _restored?: Restored;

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

  /** The signed-in person, for the rights on fields inside blocks. */
  #user?: UmbraDesktopCompareUser;

  /** The desktop's settings, for how this person wants dates written. */
  #settings?: UmbraDesktopSettingsContext;

  /** The names of templates, by key. */
  #templates = new Map<string, string | undefined>();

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
    });
    this.observe(umbExtensionsRegistry.byType('valueSummary'), () => (this._lookup = this.#newLookup()), '_umbraDesktopSummaries');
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

  /** The language and segment on screen. */
  get #variant(): UmbraDesktopCompareVariant {
    return this._chosenVariant ?? this._editing;
  }

  /**
   * A lookup over what is known now.
   * @returns A new object, so everything that was handed the last one is drawn again.
   */
  #newLookup(): UmbraDesktopCompareLookup {
    return {
      typeOf: (key) => this.types.get(key),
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
    if (!previous) {
      this.#onSubjects();
      return;
    }
    if (moved) {
      this._chosenVariant = undefined;
      void this.#start();
    } else if (previewReloadNeeded(previous, owner)) {
      this._restored = undefined;
      void this.#start();
    } else if (previous.dirty && !owner.dirty) {
      // Saved or discarded, so there is nothing left to say about what was put in the editor.
      this._restored = undefined;
    }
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

  // ---- Choosing and loading -----------------------------------------------------------------------

  /** Read the list for the language on screen, keep what was chosen when it is still there, and load it. */
  async #start(): Promise<void> {
    const subject = this.#subject();
    if (!subject || !this.unique) return;
    const run = ++this.#listRun;
    const { culture } = this.#variant;
    const names = this.#languageNames();
    const [list] = await Promise.all([this.repository.versions(this.unique, culture), names]);
    if (run !== this.#listRun) return;
    this._versions = list.items;
    this._moreFrom = list.more ? list.next : undefined;
    const sources = this.#sources();
    const kept = sources.find((source) => source.id === this._source?.id);
    await this.#choose(kept ?? sources[0]);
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
   * Everything the page can be compared with, in the order of the list. The first is what it opens on:
   * the published version, or the last saved one when this language was never published.
   * @returns The sources.
   */
  #sources(): UmbraDesktopCompareSource[] {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    const live = isPublished(this.#subject()?.getPersistedData(), this.#variant.culture);
    return [
      ...(live ? [publishedSource(this.repository, this.unique!, term('comparePublished'), term('compareFromPublished'))] : []),
      lastSaveSource(() => this.#subject(), term('compareLastSave'), term('compareFromLastSave')),
      ...this._versions.map((version) => {
        const when = this.#when(version.date);
        return versionSource(this.repository, version.id, [when, version.user].filter(Boolean).join(', '), term('compareFromVersion', when));
      }),
    ];
  }

  /**
   * When a version was made, with the year only when it is not this one.
   * @param date The date.
   * @returns The words.
   */
  #when(date: string): string {
    const sameYear = new Date(date).getFullYear() === new Date().getFullYear();
    return this._lookup.formatDate(new Date(date), {
      day: 'numeric',
      month: 'long',
      hour: 'numeric',
      minute: '2-digit',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
  }

  /**
   * Compare with something else.
   * @param source What to compare with.
   */
  async #choose(source: UmbraDesktopCompareSource): Promise<void> {
    const run = ++this.#run;
    // The rows stay on screen while the same version is fetched again, so a save does not blink.
    if (source.id !== this._source?.id) {
      this._status = 'loading';
      this.#other = undefined;
    }
    this._source = source;
    try {
      const other = await source.load();
      if (run !== this.#run) return;
      this.#other = other;
      await this.#compare();
    } catch (error) {
      if (run !== this.#run) return;
      this.#other = undefined;
      this._result = undefined;
      const gone = error instanceof UmbraDesktopVersionGone;
      if (!gone) console.error('[UmbraDesktop] Compare could not load a version', error);
      this._status = gone ? 'gone' : 'failed';
      if (gone) await this.#rereadList();
    }
  }

  /** Read the list again after a version in it turned out to be gone. What was chosen stays named. */
  async #rereadList(): Promise<void> {
    const run = ++this.#listRun;
    const list = await this.repository.versions(this.unique!, this.#variant.culture);
    if (run !== this.#listRun) return;
    this._versions = list.items;
    this._moreFrom = list.more ? list.next : undefined;
  }

  /** Get the next part of the list. */
  async #loadMore(): Promise<void> {
    if (this._moreFrom === undefined) return;
    const run = ++this.#listRun;
    const list = await this.repository.versions(this.unique!, this.#variant.culture, this._moreFrom);
    if (run !== this.#listRun) return;
    this._versions = [...this._versions, ...list.items];
    this._moreFrom = list.more ? list.next : undefined;
  }

  // ---- Comparing ----------------------------------------------------------------------------------

  /** Compare what is in the editor with the other version, and draw it. */
  async #compare(): Promise<void> {
    clearTimeout(this.#timer);
    const subject = this.#subject();
    if (!subject || !this._source) return;
    // Always read afresh for the last save: it is in memory, and a discard changes nothing else.
    const other = this._source.kind === 'last-save' ? await this._source.load() : this.#other;
    const typeKey = this.#typeKey(subject);
    if (!other) return;
    const typeLoaded = await this.types.load([typeKey]);
    const fields = this.types.get(typeKey)?.fields ?? [];
    // Before the first rows are drawn, so a value is not put in words first and then in its editor.
    const editorsLoaded = await this.editors.load(fields.map((field) => field.dataTypeKey ?? ''));
    if (typeLoaded || editorsLoaded) this._lookup = this.#newLookup();
    const { editor } = subject;
    const editing = this.#variant;
    const result = compareRows(
      other,
      toComparable(subject.getData()),
      fields,
      editing,
      (field) =>
        editor?.mayView(field.key, { culture: field.variesByCulture ? editing.culture : null, segment: field.variesBySegment ? editing.segment : null }, editing) ??
        true,
    );
    this._result = result;
    this._status = 'ready';
    await this.#nameTheRest(result.rows);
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
   * Get the names the rows need and do not have yet: of the blocks in them, and of the template. The
   * rows are on screen already, and are drawn again with the names when they arrive.
   * @param rows The rows.
   */
  async #nameTheRest(rows: ReadonlyArray<UmbraDesktopCompareRow>): Promise<void> {
    const types = new Set<string>();
    const collect = (fields: ReadonlyArray<UmbraDesktopFieldDifference>) => {
      for (const field of fields) {
        for (const block of diffBlocksOf(field.before, field.after)) {
          types.add(block.typeKey);
          if (block.settingsTypeKey) types.add(block.settingsTypeKey);
          collect(block.fields);
          collect(block.settings);
        }
      }
    };
    collect(rows);
    const template = rows.find((row) => row.kind === 'template');
    const templates = [template?.before, template?.after].filter((key): key is string => typeof key === 'string' && !this.#templates.has(key));
    const names = Promise.all(templates.map(async (key) => this.#templates.set(key, await this.repository.templateName(key))));
    const [typesLoaded] = await Promise.all([this.types.load(types), names]);
    const inBlocks = [...types].flatMap((key) => this.types.get(key)?.fields ?? []);
    const editorsLoaded = await this.editors.load(inBlocks.map((field) => field.dataTypeKey ?? ''));
    if (typesLoaded || editorsLoaded || templates.length) this._lookup = this.#newLookup();
  }

  // ---- What somebody does in the pane -------------------------------------------------------------

  /** Another version was chosen from the list. */
  #onSelect = async (event: Event) => {
    const { value } = event.target as HTMLSelectElement;
    if (value === MORE_OPTION) {
      await this.#loadMore();
      return;
    }
    const source = this.#sources().find((candidate) => candidate.id === value);
    if (!source) return;
    this._restored = undefined;
    await this.#choose(source);
  };

  /**
   * Show another language, or go back to the one being edited.
   * @param variant The language and segment, or undefined to go back.
   */
  #showVariant(variant: UmbraDesktopCompareVariant | undefined): void {
    this._chosenVariant = variant;
    this._restored = undefined;
    void this.#start();
  }

  /** Try a version again that could not be loaded. */
  #retry = () => {
    if (this._source) void this.#choose(this._source);
  };

  /** Put the version on screen in the editor, having asked when that replaces something unsaved. */
  #onRestore = async () => {
    const editor = this.#subject()?.editor;
    if (!editor || !this._result || this._restoring) return;
    if (this.#owner?.dirty) {
      try {
        await umbConfirmModal(this, {
          headline: this.localize.term('umbraDesktop_compareRestoreHeadline'),
          content: html`${this.localize.term('umbraDesktop_compareRestoreQuestion')}`,
          confirmLabel: this.localize.term('umbraDesktop_compareRestoreConfirm'),
          color: 'danger',
        });
      } catch {
        return; // cancelled
      }
    }
    this._restoring = true;
    try {
      // Whatever was typed until now is compared too, so the last word before the click is replaced as well.
      await this.#compare();
      const outcome = await restoreInto(editor, this._result.rows, this.#variant);
      await this.#compare();
      const labels = (rows: ReadonlyArray<UmbraDesktopCompareRow>) => rows.map((row) => this.#label(row));
      this._restored = { readOnly: labels(outcome.readOnly), failed: labels(outcome.failed) };
    } finally {
      this._restoring = false;
    }
  };

  // ---- Drawing ------------------------------------------------------------------------------------

  /**
   * The name of a language and segment.
   * @param variant The language and segment.
   * @returns The words.
   */
  #variantName(variant: UmbraDesktopCompareVariant): string {
    return [variant.culture && this._lookup.languageName(variant.culture), variant.segment].filter(Boolean).join(', ') || this.localize.term('general_default');
  }

  /**
   * What a row is about.
   * @param row The row.
   * @returns The words.
   */
  #label(row: UmbraDesktopCompareRow): string {
    if (row.kind === 'name') return this.localize.term('general_name');
    if (row.kind === 'template') return this.localize.term('template_template');
    return this.localize.string(row.label);
  }

  /** The list of what there is to compare with. */
  #renderPicker() {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    const current = term('compareCurrent');
    const older = term('compareOlder');
    const sources = this.#sources();
    // A version that turned out to be gone stays named until another is chosen, or the list would jump
    // to its first line while the pane talks about something else.
    if (this._source && !sources.some((source) => source.id === this._source!.id)) sources.push(this._source);
    const options: Option[] = [
      ...sources.map((source) => ({
        name: source.label,
        value: source.id,
        group: source.id === PUBLISHED_SOURCE_ID || source.id === LAST_SAVE_SOURCE_ID ? current : older,
        selected: source.id === this._source?.id,
      })),
      ...(this._moreFrom === undefined ? [] : [{ name: term('compareMore'), value: MORE_OPTION, group: older }]),
      { name: term('compareOlderHint'), value: HINT_OPTION, group: older, disabled: true },
    ];
    return html`<div class="picker">
      <div class="label" id="with">${term('compareWith')}</div>
      <uui-select label=${term('compareWith')} .options=${options} @change=${this.#onSelect}></uui-select>
      ${this._source ? html`<p class="hint">${this._source.from}</p>` : nothing}
      ${this._chosenVariant
        ? html`<p class="hint">
            ${term('compareShowing', this.#variantName(this._chosenVariant))}
            <button type="button" class="link back" @click=${() => this.#showVariant(undefined)}>
              ${term('compareBack', this.#variantName(this._editing))}
            </button>
          </p>`
        : nothing}
    </div>`;
  }

  /**
   * The two values of a row.
   * @param row The row.
   * @returns The template.
   */
  #renderValue(row: UmbraDesktopCompareRow) {
    const term = (key: string) => this.localize.term(key);
    if (row.kind === 'name') {
      const [before, after] = [String(row.before), String(row.after)];
      return row.same && !before ? html`<span class="empty">${term('umbraDesktop_compareEmpty')}</span>` : markedText(diffText(before, after), term);
    }
    if (row.kind === 'template') {
      const name = (key: unknown) => (typeof key === 'string' ? (this.#templates.get(key) ?? term('umbraDesktop_compareUnknown')) : '');
      if (row.same) return name(row.before) || html`<span class="empty">${term('umbraDesktop_compareEmpty')}</span>`;
      return beforeAfter(name(row.before), name(row.after), term);
    }
    return html`<umbradesktop-compare-value
      .editorAlias=${row.editorAlias}
      .older=${row.before}
      .newer=${row.after}
      .same=${row.same}
      .dataTypeKey=${row.dataTypeKey}
      .variant=${this.#variant}
      .showNewer=${!!this._chosenVariant}
      .lookup=${this._lookup}></umbradesktop-compare-value>`;
  }

  /**
   * Rows.
   * @param rows The rows.
   * @returns The template.
   */
  #renderRows(rows: ReadonlyArray<UmbraDesktopCompareRow>) {
    return repeat(
      rows,
      (row) => `${row.kind}|${row.alias}|${row.culture}|${row.segment}`,
      (row) => html`<div class="row ${row.same ? 'same-row' : ''}">
        <div class="heading">
          <span class="label">${this.#label(row)}</span>
          ${row.shared ? html`<span class="mark">${this.localize.term('umbraDesktop_compareAllLanguages')}</span>` : nothing}
        </div>
        ${this.#renderValue(row)}
      </div>`,
    );
  }

  /** The rows that differ, how many do not, and where else something does. */
  #renderResult(result: UmbraDesktopCompareResult) {
    const differing = result.rows.filter((row) => !row.same);
    const same = result.rows.filter((row) => row.same);
    return html`
      ${differing.length ? this.#renderRows(differing) : html`<p class="none">${this.localize.term('umbraDesktop_compareNone')}</p>`}
      ${same.length
        ? html`<button
            type="button"
            class="link line same"
            aria-expanded=${this._showSame ? 'true' : 'false'}
            @click=${() => (this._showSame = !this._showSame)}>
            <span class="chevron" aria-hidden="true"></span>
            ${this.localize.term(same.length === 1 ? 'umbraDesktop_compareSameOne' : 'umbraDesktop_compareSameMany', same.length)}
          </button>`
        : nothing}
      ${this._showSame ? this.#renderRows(same) : nothing}
      ${result.otherVariants.map(
        (variant) =>
          html`<button type="button" class="link line other-variant" @click=${() => this.#showVariant(variant)}>
            ${this.localize.term('umbraDesktop_compareOtherDiffers', this.#variantName(variant))}
          </button>`,
      )}
    `;
  }

  /** What the pane shows under the list. */
  #renderBody() {
    if (this._status === 'gone' || this._status === 'failed') {
      return html`<div class="message" role="status">
        ${this.localize.term(this._status === 'gone' ? 'umbraDesktop_compareGone' : 'umbraDesktop_compareFailed')}
        ${this._status === 'failed'
          ? html`<uui-button look="secondary" label=${this.localize.term('umbraDesktop_compareTryAgain')} @click=${this.#retry}></uui-button>`
          : nothing}
      </div>`;
    }
    if (this._status === 'loading' || !this._result) return html`<div class="waiting-for"><uui-loader></uui-loader></div>`;
    return this.#renderResult(this._result);
  }

  /** What was restored, and what was not. */
  #renderRestored() {
    const restored = this._restored;
    if (!restored) return nothing;
    const list = (labels: string[]) => this.localize.list(labels);
    return html`<div class="restored" role="status">
      <strong>${this.localize.term('umbraDesktop_compareRestored')}</strong>
      ${restored.readOnly.length ? html`<div>${this.localize.term('umbraDesktop_compareRestoreReadOnly', list(restored.readOnly))}</div>` : nothing}
      ${restored.failed.length ? html`<div>${this.localize.term('umbraDesktop_compareRestoreFailed', list(restored.failed))}</div>` : nothing}
    </div>`;
  }

  /**
   * The button that puts this version in the editor. Not for the last save, which Umbraco's own discard
   * goes back to, and only for somebody who may both roll back and edit.
   * @returns The bar, or nothing.
   */
  #renderRestore() {
    const editor = this.#subject()?.editor;
    if (this._status !== 'ready' || !editor || !this._mayRollBack || !this._source || this._source.kind === 'last-save') return nothing;
    if (editor.isReadOnly(this.#variant)) return nothing;
    const label = this.localize.term(this._source.kind === 'published' ? 'umbraDesktop_compareRestorePublished' : 'umbraDesktop_compareRestore');
    const nothingToDo = !this._result?.rows.some((row) => !row.same);
    return html`<div class="bar">
      <span class="hint">${this.localize.term('umbraDesktop_compareRestoreHint')}</span>
      <uui-button
        class="restore"
        look="primary"
        label=${label}
        ?disabled=${nothingToDo || this._restoring}
        @click=${this.#onRestore}>${label}</uui-button>
    </div>`;
  }

  override render() {
    if (!this.#subject()) return html`<div class="message">${this.localize.term('umbraDesktop_compareWaiting')}</div>`;
    return html`${this.#renderRestored()} ${this.#renderPicker()}
      <div class="body">${this.#renderBody()}</div>
      ${this.#renderRestore()}`;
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
        line-height: 1.45;
      }
      .picker,
      .row,
      .bar,
      .restored {
        padding: var(--uui-size-space-3) var(--uui-size-space-4);
      }
      .picker {
        flex: none;
        border-bottom: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
      }
      .picker .label {
        margin-bottom: var(--uui-size-space-1);
      }
      uui-select {
        display: block;
        width: 100%;
      }
      .hint {
        margin: var(--uui-size-space-2) 0 0;
        color: var(--uui-color-text-alt);
        font-size: 13px;
      }
      /* Only the rows scroll: the list above them and the button below them stay in reach. */
      .body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
      }
      .row {
        border-bottom: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
      }
      .heading {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--uui-size-space-1) var(--uui-size-space-2);
        margin-bottom: 2px;
      }
      .label {
        font-weight: 700;
      }
      .link {
        border: 0;
        padding: 0;
        background: none;
        font: inherit;
        color: var(--uui-color-interactive);
        text-align: left;
        cursor: pointer;
      }
      .link:hover {
        color: var(--uui-color-interactive-emphasis);
        text-decoration: underline;
      }
      .link:focus-visible {
        outline: 2px solid var(--uui-color-focus);
        outline-offset: -2px;
      }
      .line {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-2);
        width: 100%;
        padding: var(--uui-size-space-3) var(--uui-size-space-4);
        border-bottom: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
      }
      .chevron {
        flex: none;
        width: 5px;
        height: 5px;
        border: solid currentColor;
        border-width: 0 1.5px 1.5px 0;
        rotate: -45deg;
      }
      [aria-expanded='true'] > .chevron {
        rotate: 45deg;
      }
      .none {
        margin: 0;
        padding: var(--uui-size-space-4);
        border-bottom: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
      }
      .bar {
        flex: none;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--uui-size-space-2) var(--uui-size-space-3);
        border-top: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
      }
      .bar .hint {
        margin: 0;
      }
      .restored {
        flex: none;
        border-left: 4px solid var(--uui-color-positive-standalone);
        background: var(--uui-color-surface-alt);
      }
      .message,
      .waiting-for {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--uui-size-space-3);
        padding: var(--uui-size-space-6) var(--uui-size-space-4);
        text-align: center;
        color: var(--uui-color-text-alt);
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
