import type { UmbraDesktopWorkspaceEditor } from '../dirty-watcher';
import { TOGGLE_EDITOR } from './field-diff';
import type { UmbraDesktopCompareRow, UmbraDesktopCompareVariant } from './rows';

/** What restoring could not do. */
export interface UmbraDesktopRestoreResult {
  /** The rows that were left alone, because this person may not edit them. */
  readOnly: UmbraDesktopCompareRow[];
  /** The rows the editor refused, for example because the field has left the page. */
  failed: UmbraDesktopCompareRow[];
}

/**
 * What to put in a field to give it its older value.
 * @param row The row.
 * @returns A copy the editor may keep, freeze or change.
 */
function olderValue(row: UmbraDesktopCompareRow): unknown {
  if (row.before === undefined || row.before === null) return row.editorAlias === TOGGLE_EDITOR ? false : undefined;
  return structuredClone(row.before);
}

/**
 * Put an older version in the open editor. Nothing is saved: afterwards the page holds unsaved
 * changes, exactly as if somebody had typed them.
 *
 * It takes the rows on screen, which are the language shown and the shared fields, so what is restored
 * is what the pane showed and nothing else. Umbraco's own rollback call is not used because it saves at
 * once, and a draft that was never published is then gone for good (design §6).
 * @param editor The open editor.
 * @param rows The rows the pane shows.
 * @param variant The language and segment they are for.
 * @returns What was left out, for the pane to say.
 */
export async function restoreInto(
  editor: UmbraDesktopWorkspaceEditor,
  rows: ReadonlyArray<UmbraDesktopCompareRow>,
  variant: UmbraDesktopCompareVariant,
): Promise<UmbraDesktopRestoreResult> {
  const result: UmbraDesktopRestoreResult = { readOnly: [], failed: [] };
  for (const row of rows) {
    if (row.same) continue;
    const own = { culture: row.culture, segment: row.segment };
    if (row.kind === 'field' && row.propertyKey && !editor.mayEdit(row.propertyKey, own, variant)) {
      result.readOnly.push(row);
      continue;
    }
    try {
      if (row.kind === 'field') await editor.setValue(row.alias, olderValue(row), own);
      else if (row.kind === 'template') editor.setTemplate?.(typeof row.before === 'string' ? row.before : null);
      // A language that did not exist yet has no older name, and a page cannot be without one.
      else if (row.before) editor.setName(String(row.before), own);
    } catch {
      result.failed.push(row);
    }
  }
  return result;
}
