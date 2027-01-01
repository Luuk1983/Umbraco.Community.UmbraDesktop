import type { UmbraDesktopCompareEditor } from './editors';
import type { UmbraDesktopCompareType } from './labels';
import type { UmbraDesktopCompareLibraryItem } from './library';

/**
 * What a row needs to know beyond its own two values, handed down from the pane to every row and every
 * block in it, however deep.
 */
export interface UmbraDesktopCompareLookup {
  /** A page or element type by key, or undefined while it is being loaded. */
  typeOf(key: string): UmbraDesktopCompareType | undefined;
  /** The editor of a data type, or undefined while it is being loaded or when the site has no such editor. */
  editorOf(dataTypeKey: string | undefined): UmbraDesktopCompareEditor | undefined;
  /** An item of the Library in a language, or undefined while it is being loaded, when it is gone or out of reach. */
  libraryItem(key: string, culture: string | null | undefined): UmbraDesktopCompareLibraryItem | undefined;
  /** A language's name, or its code when it has none. */
  languageName(culture: string): string;
  /** A date the way this person has the desktop write them. */
  formatDate(date: Date, options: Intl.DateTimeFormatOptions): string;
  /** Whether a `valueSummary` is registered for an editor. */
  hasSummary(editorAlias: string): boolean;
  /** Whether this person may see a field inside a block, by the key of its property type. */
  mayView(propertyKey: string): boolean;
  /** Whether only what differs is shown, which inside a block leaves out its fields that are the same. */
  onlyChanges: boolean;
  /** Whether an uploaded file is still there. */
  fileExists(src: string): Promise<boolean>;
}
