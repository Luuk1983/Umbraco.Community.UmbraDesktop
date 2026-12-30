/** One stored value of a page: a field, in one language and segment. */
export interface UmbraDesktopCompareValue {
  /** The field's alias. */
  alias: string;
  /** The alias of the editor that wrote it, e.g. `Umbraco.TextBox`. */
  editorAlias: string;
  /** The language it belongs to, or null when all languages share it. */
  culture: string | null;
  /** The segment it belongs to, or null for none. */
  segment: string | null;
  /** What is stored. */
  value: unknown;
}

/** The page's name in one language and segment. */
export interface UmbraDesktopCompareName {
  /** The language, or null on a page that has none. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
  /** The name. */
  name: string;
}

/** One version of a page, with what a comparison reads and nothing else. */
export interface UmbraDesktopComparable {
  /** Every value it holds. */
  values: UmbraDesktopCompareValue[];
  /** Its names. */
  names: UmbraDesktopCompareName[];
  /**
   * The key of its template, null when it has none, and undefined when the answer did not say, as an
   * older version's does not. An unknown template is not compared.
   */
  template: string | null | undefined;
}

/** One field in two versions. */
export interface UmbraDesktopFieldDifference {
  /** The field's alias. */
  alias: string;
  /** The editor's alias, from whichever side names it. */
  editorAlias: string;
  /** The language, or null when all languages share it. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
  /** What the other version holds. */
  before: unknown;
  /** What the editor holds. */
  after: unknown;
  /** Whether an editor would call the two the same. */
  same: boolean;
}

/** Whether a block is shown in one language and segment, where that changed. */
export interface UmbraDesktopBlockShown {
  /** The language, or null for every language. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
  /** Whether it is shown in the editor's version. */
  now: boolean;
}

/** One block in two versions. */
export interface UmbraDesktopBlockDifference {
  /** The block's own key, which stays with it through every version. */
  key: string;
  /** The key of its element type, for its name and its fields' labels. */
  typeKey: string;
  /** The key of its settings' element type, when it has settings. */
  settingsTypeKey?: string;
  /** Which of the two versions have it. */
  presence: 'both' | 'added' | 'removed';
  /** How it moved, when it did. */
  moved?: 'up' | 'down' | 'elsewhere';
  /** Whether its width, height or another part of its place in a grid changed. */
  layoutChanged: boolean;
  /** The languages in which it came into view or went out of it. */
  shown: UmbraDesktopBlockShown[];
  /** Its fields, the same ones included. */
  fields: UmbraDesktopFieldDifference[];
  /** The fields of its settings, the same ones included. */
  settings: UmbraDesktopFieldDifference[];
  /** Whether nothing about it differs. */
  same: boolean;
}
