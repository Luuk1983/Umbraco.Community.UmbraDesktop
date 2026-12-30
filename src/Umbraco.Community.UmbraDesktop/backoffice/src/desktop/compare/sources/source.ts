import type { UmbraDesktopComparable } from '../types';

/**
 * Something the editor's version can be compared with.
 *
 * Small on purpose, since this is what keeps Compare one feature: what does not fit here belongs to
 * the source itself or to the button it brings, never as an exception in the comparison (design §8).
 */
export interface UmbraDesktopCompareSource {
  /** Which kind this is. The pane decides by it which button to offer. */
  kind: 'published' | 'last-save' | 'version';
  /** What tells it apart from the others in the list. */
  id: string;
  /** Its name in the list. */
  label: string;
  /** What the comparison goes from, in the line above the rows. */
  from: string;
  /**
   * The other version. Rejects with `UmbraDesktopVersionGone` when it does not exist any more.
   * @returns The page as it was there.
   */
  load(): Promise<UmbraDesktopComparable>;
}
