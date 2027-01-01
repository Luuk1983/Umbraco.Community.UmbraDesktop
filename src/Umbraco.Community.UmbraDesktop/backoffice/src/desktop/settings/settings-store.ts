import type {
  UmbraDesktopLauncherLayout,
  UmbraDesktopLauncherLayoutGroup,
  UmbraDesktopLocaleSettings,
  UmbraDesktopReopenWindows,
  UmbraDesktopSettings,
  UmbraDesktopWallpaperRef,
} from './types';
import { UMBRADESKTOP_DEFAULT_WALLPAPER_ID } from './wallpapers.generated';
import { UMBRADESKTOP_DEFAULT_THEME_ID } from '../theme/themes/index';

/**
 * Reading and writing desktop settings, as pure functions over strings — no DOM, no storage.
 * The context owns the actual `localStorage` access; keeping the parsing here is what makes the
 * fallback matrix below directly testable.
 */

/** Prefix of the per-user `localStorage` key. */
const STORAGE_KEY_PREFIX = 'umbradesktop:settings';

/**
 * Favourites for a user who has never pinned anything. The seed applies only when nothing is
 * stored: a user who deliberately unpins everything keeps an empty list.
 */
export const UMBRADESKTOP_DEFAULT_PINNED: ReadonlyArray<string> = ['content', 'media', 'log-viewer'];

/** What a user gets before they have chosen anything, and whenever their stored payload is unreadable. */
export const UMBRADESKTOP_DEFAULT_SETTINGS: UmbraDesktopSettings = {
  v: 1,
  wallpaper: { kind: 'builtin', id: UMBRADESKTOP_DEFAULT_WALLPAPER_ID },
  theme: UMBRADESKTOP_DEFAULT_THEME_ID,
  pinned: [...UMBRADESKTOP_DEFAULT_PINNED],
  bootIntoDesktop: false,
  reopenWindows: 'session',
  viewsBeside: true,
  taskbarFeatures: {},
  wallpaperFollowsTheme: false,
  locale: { source: 'backoffice', hourCycle: 'auto' },
};

/**
 * The `localStorage` key holding one user's settings. Scoped by user so two accounts sharing a
 * machine — or a browser where someone logs out and back in as somebody else — do not inherit
 * each other's desktop.
 * @param userUnique The current user's unique id.
 * @returns The storage key.
 */
export function settingsStorageKey(userUnique: string): string {
  return `${STORAGE_KEY_PREFIX}:${userUnique}`;
}

/**
 * Whether a decoded value is a wallpaper reference this version understands. A ref that names a
 * built-in image that no longer exists still passes here — that is resolved against the
 * catalogue when the wallpaper is painted, not when it is read.
 * @param value The decoded `wallpaper` property.
 * @returns True when the value is a usable reference.
 */
function isWallpaperRef(value: unknown): value is UmbraDesktopWallpaperRef {
  if (typeof value !== 'object' || value === null) return false;
  const ref = value as Partial<UmbraDesktopWallpaperRef> & { kind?: unknown };
  switch (ref.kind) {
    case 'none':
      return true;
    case 'builtin':
      return typeof (ref as { id?: unknown }).id === 'string';
    case 'media':
      return typeof (ref as { unique?: unknown }).unique === 'string';
    default:
      return false;
  }
}

/**
 * Whether a decoded value is a list of pinned app aliases.
 * @param value The decoded `pinned` property.
 * @returns True when the value is a usable list.
 */
function isPinnedList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/**
 * Whether a decoded value is a map of taskbar feature choices.
 *
 * Strict about the *values* and deliberately permissive about the keys: an unknown id is kept,
 * because the feature registry drops what it cannot match when it reads the map, and a build that
 * pruned ids it had never heard of would silently reset a newer build's features the one time
 * somebody rolled back. A non-boolean anywhere fails the whole map rather than that one key —
 * anything other than a boolean here is corruption, not an older shape, so there is no partial
 * reading worth preserving.
 * @param value The decoded `taskbarFeatures` property.
 * @returns True when the value is a usable map.
 */
function isFeatureMap(value: unknown): value is Record<string, boolean> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every((entry) => typeof entry === 'boolean');
}

/**
 * Whether a decoded value is a boot preference this version understands.
 *
 * Stricter than a truthiness check on purpose: only a real boolean counts, so a payload carrying
 * `"yes"` or `1` takes the default rather than booting somebody into the desktop on the strength of
 * a coercion.
 * @param value The decoded `bootIntoDesktop` property.
 * @returns True when the value is a usable preference.
 */
function isBootPreference(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Whether a decoded value is one of the three answers to when windows are reopened.
 *
 * Strict, and a stored boolean is not one of them: an early build of this setting stored `true` or
 * `false`, and reading those as anything but the default would guess at what somebody meant by a
 * switch that no longer exists.
 * @param value The decoded `reopenWindows` property.
 * @returns True when the value is a usable choice.
 */
function isReopenWindows(value: unknown): value is UmbraDesktopReopenWindows {
  return value === 'off' || value === 'session' || value === 'persistent';
}

/**
 * Whether a decoded value is a wallpaper-follows-theme preference this version understands.
 *
 * Strict about the type for the same reason {@link isBootPreference} is: a coercion would let a
 * payload carrying `"no"` switch the preference *on*, and this one takes a wallpaper the user chose
 * and replaces it.
 * @param value The decoded `wallpaperFollowsTheme` property.
 * @returns True when the value is a usable preference.
 */
function isWallpaperFollowsTheme(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Whether a decoded value is a theme id this version can store. An id naming a theme that no
 * longer exists still passes here — that is resolved against the catalogue when the theme is
 * applied, not when it is read, exactly as with wallpaper references.
 * Stricter than the id checks inside `isWallpaperRef`, which accept any string: an empty theme id
 * can only be corruption, and rejecting it here means such a payload takes the default instead of
 * carrying a value no catalogue could ever match.
 * @param value The decoded `theme` property.
 * @returns True when the value is a usable id.
 */
function isThemeId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Read a stored locale preference, one field at a time.
 *
 * Unlike the guards above this returns a value rather than narrowing a type, because the two fields
 * recover **independently**: a `source` written by a later build must not also cost the user their
 * clock override. Anything that is not an object at all takes both defaults, since there is no
 * half of it worth keeping.
 * @param value The decoded `locale` property.
 * @returns A usable locale preference, always safe to mutate.
 */
function readLocale(value: unknown): UmbraDesktopLocaleSettings {
  const fallback = { ...UMBRADESKTOP_DEFAULT_SETTINGS.locale };
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const stored = value as { source?: unknown; hourCycle?: unknown };
  return {
    source: stored.source === 'backoffice' || stored.source === 'browser' ? stored.source : fallback.source,
    hourCycle:
      stored.hourCycle === 'auto' || stored.hourCycle === 'h12' || stored.hourCycle === 'h23'
        ? stored.hourCycle
        : fallback.hourCycle,
  };
}

/**
 * The strings in a decoded list, or an empty list when it is not one.
 * @param value A decoded property that should be a list of strings.
 * @returns Its string entries, in order.
 */
function stringsIn(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/**
 * Read a stored launcher layout, recovering what it can.
 *
 * Anything that is not an object with a list of groups is **absent**, which costs the user their
 * arrangement and nothing else: the launcher falls back to the catalogue's grouping, and the
 * wallpaper, theme and pins beside it are read independently. Within a readable layout a broken
 * group is dropped on its own and a stray non-string is filtered out on its own, so one bad entry
 * never costs the rest.
 * @param value The decoded `layout` property.
 * @returns A usable layout, or `undefined`.
 */
function readLayout(value: unknown): UmbraDesktopLauncherLayout | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const stored = value as { groups?: unknown; removed?: unknown; deletedGroups?: unknown };
  if (!Array.isArray(stored.groups)) return undefined;

  const seen = new Set<string>();
  const groups: UmbraDesktopLauncherLayoutGroup[] = [];
  for (const candidate of stored.groups) {
    if (typeof candidate !== 'object' || candidate === null) continue;
    const group = candidate as { id?: unknown; label?: unknown; apps?: unknown };
    if (typeof group.id !== 'string' || group.id.length === 0 || seen.has(group.id)) continue;
    if (group.label !== null && typeof group.label !== 'string') continue;
    seen.add(group.id);
    groups.push({ id: group.id, label: group.label, apps: stringsIn(group.apps) });
  }
  return { groups, removed: stringsIn(stored.removed), deletedGroups: stringsIn(stored.deletedGroups) };
}

/**
 * Decode a stored payload into settings. Never throws, and never returns something partially
 * valid: anything unreadable — absent, malformed, or a version this build predates — yields a
 * fresh copy of the defaults. A silently reset preference is a far better failure than a blank
 * desktop.
 *
 * Within a payload this build *does* understand, each field recovers **independently**: a
 * wallpaper reference it cannot read does not cost the user their Favourites, and vice versa.
 *
 * That independence is also why the version stays at 1 as fields are added. A field absent from an
 * older payload simply takes its default, so adding one needs no migration, while bumping the
 * version would make every payload written by an earlier build unreadable and reset the wallpaper,
 * theme and Favourites of every user who had one.
 * @param raw The raw string from storage, or `null` when nothing is stored.
 * @returns Valid settings, always safe to mutate.
 */
export function parseSettings(raw: string | null): UmbraDesktopSettings {
  const fallback = (): UmbraDesktopSettings => ({
    v: 1,
    wallpaper: { ...UMBRADESKTOP_DEFAULT_SETTINGS.wallpaper },
    theme: UMBRADESKTOP_DEFAULT_SETTINGS.theme,
    pinned: [...UMBRADESKTOP_DEFAULT_PINNED],
    bootIntoDesktop: UMBRADESKTOP_DEFAULT_SETTINGS.bootIntoDesktop,
    reopenWindows: UMBRADESKTOP_DEFAULT_SETTINGS.reopenWindows,
    viewsBeside: UMBRADESKTOP_DEFAULT_SETTINGS.viewsBeside,
    taskbarFeatures: {},
    wallpaperFollowsTheme: UMBRADESKTOP_DEFAULT_SETTINGS.wallpaperFollowsTheme,
    locale: { ...UMBRADESKTOP_DEFAULT_SETTINGS.locale },
  });

  if (!raw) return fallback();

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return fallback();
  }

  if (typeof decoded !== 'object' || decoded === null) return fallback();

  const payload = decoded as {
    v?: unknown;
    wallpaper?: unknown;
    pinned?: unknown;
    theme?: unknown;
    bootIntoDesktop?: unknown;
    reopenWindows?: unknown;
    viewsBeside?: unknown;
    taskbarFeatures?: unknown;
    wallpaperFollowsTheme?: unknown;
    locale?: unknown;
    layout?: unknown;
    compareOnlyChanges?: unknown;
  };
  if (payload.v !== 1) return fallback();

  const settings = fallback();
  if (isWallpaperRef(payload.wallpaper)) settings.wallpaper = payload.wallpaper;
  if (isThemeId(payload.theme)) settings.theme = payload.theme;
  if (isPinnedList(payload.pinned)) settings.pinned = payload.pinned;
  if (isBootPreference(payload.bootIntoDesktop)) settings.bootIntoDesktop = payload.bootIntoDesktop;
  if (isReopenWindows(payload.reopenWindows)) settings.reopenWindows = payload.reopenWindows;
  if (typeof payload.viewsBeside === 'boolean') settings.viewsBeside = payload.viewsBeside;
  if (isFeatureMap(payload.taskbarFeatures)) settings.taskbarFeatures = { ...payload.taskbarFeatures };
  if (isWallpaperFollowsTheme(payload.wallpaperFollowsTheme)) {
    settings.wallpaperFollowsTheme = payload.wallpaperFollowsTheme;
  }
  // Assigned rather than guarded, because this one reads each field separately — see readLocale.
  settings.locale = readLocale(payload.locale);
  // Assigned only when readable: an absent layout is the ordinary case, not a default to write.
  const layout = readLayout(payload.layout);
  if (layout) settings.layout = layout;
  if (typeof payload.compareOnlyChanges === 'boolean') settings.compareOnlyChanges = payload.compareOnlyChanges;
  return settings;
}

/**
 * Whether a stored payload is one this build can actually read, as opposed to one
 * {@link parseSettings} would silently hand back the defaults for.
 *
 * {@link parseSettings} cannot answer this, and deliberately: it returns the defaults for anything
 * unreadable, which is right for painting a desktop and wrong for deciding whether something is
 * worth copying. The migration needs the distinction, because copying an unreadable payload means
 * writing *defaults* onto the account and recording the migration as done — and the browser's copy
 * is then overwritten by the account's, so the original is gone.
 *
 * The case that matters is not a corrupt payload, it is a payload from a **later** build: `v: 2`
 * reads as unreadable here, and somebody moving between builds would have their real settings
 * replaced by defaults with nothing having failed.
 * @param raw The raw string from storage, or `null` when nothing is stored.
 * @returns True when this build understands the payload well enough to move it.
 */
export function isReadableSettingsPayload(raw: string | null): boolean {
  if (!raw) return false;

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return false;
  }

  if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) return false;

  return (decoded as { v?: unknown }).v === 1;
}

/**
 * Encode settings for storage.
 * @param settings The settings to persist.
 * @returns The JSON payload.
 */
export function serialiseSettings(settings: UmbraDesktopSettings): string {
  return JSON.stringify(settings);
}
