import type { UmbraDesktopWorkspaceSubject } from '../../dirty-watcher';
import { toComparable } from '../field-diff';
import type { UmbraDesktopCompareSource } from './source';

/** The last saved version's place in the list. */
export const LAST_SAVE_SOURCE_ID = 'last-save';

/**
 * The page as it was last saved, which the open workspace holds beside what is being typed. Nothing is
 * fetched: this is the version the editor's own unsaved marker compares with.
 * @param subject The page that is open.
 * @param label Its name in the list.
 * @param from What the comparison goes from.
 * @returns The source.
 */
export function lastSaveSource(subject: () => UmbraDesktopWorkspaceSubject | undefined, label: string, from: string): UmbraDesktopCompareSource {
  return { kind: 'last-save', id: LAST_SAVE_SOURCE_ID, label, from, load: async () => toComparable(subject()?.getPersistedData()) };
}
