import { UMB_SUBMITTABLE_WORKSPACE_CONTEXT } from '@umbraco-cms/backoffice/workspace';
import { jsonStringComparison } from '@umbraco-cms/backoffice/observable-api';
import { UmbVariantId } from '@umbraco-cms/backoffice/variant';
import { aliasesOf, watchProvidedContexts, watchUnprovidedContext } from './frame-context.js';

/**
 * Watches a window's frame for unsaved changes, so the desktop can mark the window and can ask
 * before any of its three exits — close, reload, Exit — throws the work away.
 *
 * A window's content is a same-origin iframe, so the shell can reach into it; `chrome-injector.ts`
 * is the precedent for that. Reading *state* out of it is harder than injecting CSS into it, for
 * one specific reason worth knowing before changing anything here — see {@link watchWorkspaceDirtyState}.
 */

/**
 * The context alias and api alias, split out of the token exactly as `UmbContextProvider` splits
 * them, so a rename in core breaks the import rather than silently matching nothing.
 *
 * `toString()` rather than the token's fields because only `contextAlias` is public on it —
 * `apiAlias` is protected — and the two have to be taken from one place or they can disagree.
 */
const [WORKSPACE_CONTEXT_ALIAS, WORKSPACE_API_ALIAS] = aliasesOf(UMB_SUBMITTABLE_WORKSPACE_CONTEXT);

/** Only what this module needs of an Umbraco observable. */
interface Subscribable<T> {
  subscribe(next: (value: T) => void): { unsubscribe: () => void };
}

/**
 * A workspace context this module can compare: one that publishes both halves of the comparison.
 *
 * `data` is the workspace's current data — what the editor is holding — and `persistedData` is the
 * same data as last saved. Every editable workspace the desktop can open derives from
 * `UmbEntityDetailWorkspaceContextBase`, which declares both as public observables.
 */
interface ComparableWorkspace {
  /** The workspace's current data. */
  data: Subscribable<unknown>;
  /** The workspace's data as last saved. */
  persistedData: Subscribable<unknown>;
  /** The subject's unique id, when this workspace has one. */
  unique?: Subscribable<string | null | undefined>;
  /** The subject's entity type, when this workspace has one. */
  entityType?: Subscribable<string | undefined>;
  /** Re-fetch and apply in place. */
  reload?: () => Promise<void>;
  /** The server's copy, without applying it. */
  loadWithoutPersist?: () => Promise<unknown>;
  /** Set one field, on a workspace that edits content. The three below come with it. */
  setPropertyValue?: (alias: string, value: unknown, variantId: UmbVariantId) => Promise<void>;
  /** Set the name in one language. */
  setName?: (name: string, variantId: UmbVariantId) => void;
  /** Set the template, on a document. */
  setTemplate?: (unique: string | null) => void;
  /** Whether a language is read-only. A rule here permits being read-only, not editing. */
  readOnlyGuard?: { rules: Subscribable<unknown>; getIsPermittedForVariant(variantId: UmbVariantId): boolean };
  /** Whether a field may be seen. */
  propertyViewGuard?: PropertyGuard;
  /** Whether a field may be edited. */
  propertyWriteGuard?: PropertyGuard;
}

/** Only what this module needs of Umbraco's guard on single fields. */
interface PropertyGuard {
  /** Its rules, which arrive after the data does. */
  rules: Subscribable<unknown>;
  /**
   * Whether it lets one field through.
   * @param variantId The language and segment of the value.
   * @param propertyType The field.
   * @param datasetVariantId The language and segment being edited, which a shared field may depend on.
   */
  getIsPermittedForVariantAndProperty(variantId: UmbVariantId, propertyType: { unique: string }, datasetVariantId: UmbVariantId): boolean;
}

/** A language and segment, as plain data. */
interface Variant {
  /** The language, or null for every language. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
}

/**
 * The editing half of a content workspace: what lets something outside the page fill in its fields, as
 * Compare does when it restores an older version (#246).
 *
 * It never saves. A value set here lands in the open editor as if it was typed there, the unsaved
 * marker included.
 */
export interface UmbraDesktopWorkspaceEditor {
  /** Set a field in one language and segment. Rejects when the page has no such field. */
  setValue(alias: string, value: unknown, variant: Variant): Promise<void>;
  /** Set the page's name in one language and segment. */
  setName(name: string, variant: Variant): void;
  /** Set the page's template, or none. Absent on a workspace that has no template. */
  setTemplate?(unique: string | null): void;
  /**
   * Hear about every change of what the editor holds, or of what this person may do with it.
   *
   * The same function for as long as the page behind it is the same one, although the subject around it
   * is rebuilt on every keystroke, so a listener can tell a new page from an old one by it.
   * @param listener Called after each change, on every keystroke.
   * @returns Stops listening.
   */
  onChange(listener: () => void): () => void;
  /** Whether this person may see a field: its key, the value's variant and the variant being edited. */
  mayView(propertyKey: string, variant: Variant, editing: Variant): boolean;
  /** Whether this person may edit a field, asked the same way. */
  mayEdit(propertyKey: string, variant: Variant, editing: Variant): boolean;
  /** Whether a language is read-only for this person, or for everybody because the page is in the recycle bin. */
  isReadOnly(variant: Variant): boolean;
  /** The element in the page the workspace lives on, for asking something in the page's own terms. */
  host: EventTarget;
}

/**
 * The parts of a workspace context the server-event router needs, lifted out of the frame's realm
 * into plain functions the shell can hold.
 *
 * Functions rather than the instance itself, so nothing outside this module depends on the shape of
 * a core class, and so a subject stays valid to *read* even as the data behind it moves: the two
 * getters close over the values this module is already subscribed to, which is what lets the router
 * fetch and compare against a live pair rather than a snapshot taken when the event arrived.
 */
export interface UmbraDesktopWorkspaceSubject {
  /** The entity type, e.g. `document`. */
  entityType: string;
  /** The entity's unique id, which is the GUID a server event carries as its `key`. */
  unique: string;
  /** Re-fetch and apply in place, keeping scroll position, the open tab and split view. */
  reload: () => Promise<void>;
  /**
   * The server's current copy, without applying it to the workspace.
   *
   * Optional: it is declared on `UmbEntityDetailWorkspaceContextBase`, and a comparable workspace
   * that lacks it simply cannot be classified rather than being an exception to handle. Design R3.
   * Core only added it in 17.6.0, which is why that is the packages' floor: below it no document
   * window could be classified, and the guard never warned.
   */
  loadWithoutPersist?: () => Promise<unknown>;
  /** What this workspace last saved, live. */
  getPersistedData: () => unknown;
  /** What the editor is holding, live. */
  getData: () => unknown;
  /** How to fill in its fields. Only on a workspace that edits content. */
  editor?: UmbraDesktopWorkspaceEditor;
  /**
   * Set by an element app's subject only, never by a frame's workspace (#176). Its presence is what
   * marks the subject as an app's: an app's unsaved work (the Image Editor's pixels) is in nothing
   * the router can compare, so the router decides by these two versions instead of by
   * {@link getData} and {@link getPersistedData}, which an app subject leaves `undefined`.
   */
  version?: {
    /** The version the app holds: the update date of what it opened or last saved. */
    held(): string | null | undefined;
    /** The server's version now. Rejects with a cause carrying `status: 404` when the entity is gone. */
    server(): Promise<string | null | undefined>;
  };
}

/** What a frame currently is, as far as the shell is concerned. */
export interface UmbraDesktopFrameState {
  /** Whether anything in the frame is holding unsaved changes. */
  dirty: boolean;
  /** What the frame's workspaces are showing, for matching server events against. */
  subjects: ReadonlyArray<UmbraDesktopWorkspaceSubject>;
  /**
   * How many times a document's saved version has changed since it loaded, across the frame.
   *
   * A count rather than a flag, because what a listener wants is "it changed again", and a flag that
   * is already true cannot say that twice. Covers the editor's own save and publish and a clean
   * window's refresh after somebody else saved; a discard is not counted, since it leaves the saved
   * version alone. This is what an attached preview reloads on.
   */
  saves: number;
}

/** One tracked workspace: its live subscriptions, its last dirty answer and what it is showing. */
interface TrackedWorkspace {
  /** Drops every subscription. */
  release: () => void;
  /** Whether this workspace is currently holding unsaved changes. */
  dirty: boolean;
  /** How many times its saved version has changed since its current document loaded. */
  saves: number;
  /** The subject it is showing, or undefined until its unique and entity type both arrive. */
  subject?: UmbraDesktopWorkspaceSubject;
}

/**
 * Whether an instance is a workspace context this module can compare.
 *
 * Two gates, and both matter. The token's own discriminator is what "is a workspace context" means
 * to Umbraco, so it is asked rather than re-stated here. The observable pair is what makes the
 * workspace *comparable*: a context without it — Log Viewer's, any dashboard's — is not an
 * exception to handle but simply not a match, which is why nothing in the desktop names those apps.
 * @param instance The context instance a provider answered with.
 * @returns True when this instance can be watched for unsaved changes.
 */
function isComparableWorkspace(instance: unknown): instance is ComparableWorkspace {
  const discriminate = UMB_SUBMITTABLE_WORKSPACE_CONTEXT.getDiscriminator?.();
  if (discriminate && !discriminate(instance as never)) return false;
  const candidate = instance as Partial<ComparableWorkspace>;
  return (
    typeof candidate?.data?.subscribe === 'function' &&
    typeof candidate?.persistedData?.subscribe === 'function'
  );
}

/**
 * Whether a workspace's two halves differ, i.e. whether it holds unsaved changes.
 *
 * This is core's own comparison — `jsonStringComparison` is the function
 * `UmbEntityWorkspaceDataManager.getHasUnpersistedChanges()` calls — but not core's own *method*,
 * deliberately. That method `console.warn`s on every call that finds changes, which core gets away
 * with because it only asks once, on navigate-away. Anything that *watches* dirtiness asks on every
 * change, and every one of those calls would write a warning to the console. See design §3.1.
 *
 * A half that is still `undefined` means the workspace has not finished loading, and a workspace
 * that has not loaded cannot have unsaved work — that guard is also what stops the dot flashing on
 * during the tick between core setting the persisted half and setting the current one.
 * @param persisted The data as last saved.
 * @param current The data the editor is holding.
 * @returns True when the two differ.
 */
export function hasUnsavedChanges(persisted: unknown, current: unknown): boolean {
  if (persisted === undefined || current === undefined) return false;
  return jsonStringComparison(persisted, current) === false;
}

/**
 * The editing half of a workspace, when it has one.
 * @param workspace The workspace context, from inside the frame.
 * @param host The element it is provided from.
 * @param listeners Where a listener is kept; whoever tracks the workspace calls them.
 * @returns The editor, or undefined for a workspace without fields.
 */
function editorOf(workspace: ComparableWorkspace, host: EventTarget, listeners: Set<() => void>): UmbraDesktopWorkspaceEditor | undefined {
  if (!workspace.setPropertyValue || !workspace.setName) return undefined;
  const id = (variant: Variant) => UmbVariantId.Create(variant);
  const passes = (guard: PropertyGuard | undefined, key: string, variant: Variant, editing: Variant) =>
    guard ? guard.getIsPermittedForVariantAndProperty(id(variant), { unique: key }, id(editing)) : true;
  return {
    setValue: (alias, value, variant) => workspace.setPropertyValue!(alias, value, id(variant)),
    setName: (name, variant) => workspace.setName!(name, id(variant)),
    setTemplate: workspace.setTemplate ? (unique) => workspace.setTemplate!(unique) : undefined,
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mayView: (key, variant, editing) => passes(workspace.propertyViewGuard, key, variant, editing),
    mayEdit: (key, variant, editing) => passes(workspace.propertyWriteGuard, key, variant, editing),
    isReadOnly: (variant) => workspace.readOnlyGuard?.getIsPermittedForVariant(id(variant)) ?? false,
    host,
  };
}

/**
 * Watch a frame's document for the workspaces inside it, reporting each time what the frame is —
 * whether anything in it holds unsaved changes, and what its workspaces are showing — changes.
 *
 * **Why it listens for provides instead of asking.** A context request travels *up* the tree, so a
 * probe element parked at the document root is an ancestor of every workspace and its request rises
 * away from them, never to them. That breaks exactly the case that matters most — a window hosting
 * a whole section, whose workspace mounts far below the frame root. What does reach the document is
 * `umb:context-provide`, which every provider fires on connect with `bubbles` and `composed` set.
 * So this listens for that, takes the provider's own element off the event's composed path, and
 * asks *it* directly. It fires again on every navigation inside the window, which is what makes
 * opening a second document in the same window work with no extra machinery.
 *
 * `onChange` is called only when the reported state changes, never on start: an already-dirty
 * window re-reports dirty on every keystroke, and passing that through would repaint the desktop
 * per character.
 * @param doc The frame's document.
 * @param onChange Called with the frame's new state each time it changes.
 * @returns A function that stops watching and drops every subscription.
 */
export function watchWorkspaceDirtyState(
  doc: Document,
  onChange: (state: UmbraDesktopFrameState) => void,
): () => void {
  /**
   * A comparable string standing for one frame state, which is how a report is suppressed.
   *
   * Over the whole answer rather than over the dirty boolean alone, because the answer now has two
   * halves and either can move on its own: a window navigating from one clean document to another
   * changes nothing about dirtiness and everything about what an event should match. The identity of
   * the subject's functions is deliberately not part of it, so re-evaluating the same document — as
   * every keystroke does — does not count as a change.
   * @param dirty Whether anything in the frame holds unsaved changes.
   * @param subjects What the frame's workspaces are showing.
   * @returns A string equal for two states the desktop would draw identically.
   */
  const signatureOf = (
    dirty: boolean,
    subjects: ReadonlyArray<UmbraDesktopWorkspaceSubject>,
    saves: number,
  ): string => `${dirty}|${subjects.map((s) => `${s.entityType}:${s.unique}`).join(',')}|${saves}`;

  const tracked = new Map<object, TrackedWorkspace>();
  /**
   * The signature last handed to `onChange`, seeded with the state a frame starts in: nothing
   * tracked and nothing dirty.
   *
   * Seeded rather than left undefined, and that is what keeps "never on start" true. Tracking a
   * workspace evaluates it before its observables have delivered anything, so the first `publish`
   * of a freshly opened window computes the empty signature; against an unset baseline that counts
   * as a change and every window would report clean-with-no-subjects the moment it loaded.
   */
  let reported = signatureOf(false, [], 0);
  let stopped = false;

  /** Push the frame's state out, but only when it has actually changed. */
  const publish = () => {
    const entries = [...tracked.values()];
    const dirty = entries.some((entry) => entry.dirty);
    const subjects = entries
      .map((entry) => entry.subject)
      .filter((subject): subject is UmbraDesktopWorkspaceSubject => subject !== undefined);
    const saves = entries.reduce((total, entry) => total + entry.saves, 0);
    const signature = signatureOf(dirty, subjects, saves);
    if (signature === reported) return;
    reported = signature;
    onChange({ dirty, subjects, saves });
  };

  /**
   * Subscribe to a workspace's halves and its identity, and keep its entry up to date.
   * @param workspace The workspace context to track.
   * @param provider The element it was provided from, which is where it will announce going away.
   */
  const track = (workspace: ComparableWorkspace, provider: EventTarget) => {
    const key = workspace as unknown as object;
    if (stopped || tracked.has(key)) return;
    let persisted: unknown;
    let current: unknown;
    let unique: string | null | undefined;
    let entityType: string | undefined;
    /**
     * Which document `persisted` was last set for. A new saved version only counts as a save when
     * it is the same document's: navigating inside the window loads another document's, which is a
     * load and not a save, whatever order core sets the unique and the data in.
     */
    let persistedFor: string | null | undefined;
    const entry: TrackedWorkspace = { dirty: false, saves: 0, release: () => {} };
    /** Whoever follows what is in the editor. Told last, when the subject reads the new state. */
    const listeners = new Set<() => void>();
    const editor = editorOf(workspace, provider, listeners);
    const tell = () => [...listeners].forEach((listener) => listener());
    /**
     * Recompute this entry's dirty answer and its subject, then publish the frame's total.
     *
     * The subject is rebuilt rather than patched, because a navigation inside the window moves the
     * unique on the same context instance and the subject is what an event is matched against. Its
     * getters close over the `persisted` and `current` variables above rather than copying them, so
     * a subject handed out earlier still reads the pair in force now: the router asks after an
     * await, by which time the editor has been typing.
     */
    const evaluate = () => {
      entry.dirty = hasUnsavedChanges(persisted, current);
      entry.subject =
        unique && entityType && workspace.reload
          ? {
              entityType,
              unique,
              reload: () => workspace.reload!(),
              loadWithoutPersist: workspace.loadWithoutPersist
                ? () => workspace.loadWithoutPersist!()
                : undefined,
              getPersistedData: () => persisted,
              getData: () => current,
              editor,
            }
          : undefined;
      publish();
    };
    // Registered before subscribing, because every observable emits its current value straight
    // away and `evaluate` has to find the entry already in the map to publish a truthful total.
    tracked.set(key, entry);
    const subs = [
      workspace.persistedData.subscribe((value) => {
        const changed =
          persisted !== undefined && value !== undefined && jsonStringComparison(persisted, value) === false;
        if (changed && persistedFor === unique) entry.saves += 1;
        persisted = value;
        persistedFor = unique;
        evaluate();
        tell();
      }),
      workspace.data.subscribe((value) => {
        current = value;
        evaluate();
        tell();
      }),
      // Optional, and absent is not an error: a workspace with no identity to publish simply has no
      // subject, so nothing outside this module has to know which workspaces those are. Design R3.
      workspace.unique?.subscribe((value) => {
        unique = value;
        evaluate();
      }),
      workspace.entityType?.subscribe((value) => {
        entityType = value;
        evaluate();
      }),
      // What this person may do is worked out by the page after its data has arrived.
      ...(editor
        ? [workspace.readOnlyGuard, workspace.propertyViewGuard, workspace.propertyWriteGuard].map((guard) => guard?.rules.subscribe(tell))
        : []),
    ];
    // Dropping a workspace when its provider goes away is what makes navigating inside a window go
    // clean rather than leaving the mark behind. Heard on the provider's own element, because that
    // is the only place it can be heard at all — `watchUnprovidedContext` explains why at length.
    const stopWithdrawal = watchUnprovidedContext(provider, workspace, () => {
      const entry = tracked.get(key);
      if (!entry) return;
      entry.release();
      tracked.delete(key);
      publish();
    });
    entry.release = () => {
      for (const sub of subs) sub?.unsubscribe();
      stopWithdrawal();
      listeners.clear();
    };
  };

  // Why this listens for provides rather than asking, and why it takes the provider off the
  // composed path, is `frame-context.ts`'s whole subject. The alias check the old inline version
  // did here now happens in the request itself, which the provider answers only on a match.
  const stopWatching = watchProvidedContexts(
    doc,
    WORKSPACE_CONTEXT_ALIAS,
    WORKSPACE_API_ALIAS,
    (instance, provider) => {
      if (!isComparableWorkspace(instance)) return false;
      track(instance, provider);
      return true;
    },
  );

  return () => {
    stopped = true;
    stopWatching();
    for (const entry of tracked.values()) entry.release();
    tracked.clear();
  };
}
