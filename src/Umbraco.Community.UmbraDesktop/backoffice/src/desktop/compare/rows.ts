import { diffFields, sameValue } from './field-diff';
import type { UmbraDesktopCompareField } from './labels';
import type { UmbraDesktopComparable, UmbraDesktopFieldDifference } from './types';

/** A language and segment of a page. */
export interface UmbraDesktopCompareVariant {
  /** The language, or null on a page that has none. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
}

/** One row of the pane: a field of the page, or its name. */
export interface UmbraDesktopCompareRow extends UmbraDesktopFieldDifference {
  /** What the row is about. A name has no alias, and the pane has a label for it. */
  kind: 'name' | 'field';
  /** The field's label, empty for a name. */
  label: string;
  /** What the field says under its label. */
  description?: string;
  /** The tab the field is on. */
  tab?: string;
  /** The group the field is in. */
  group?: string;
  /** The key of the property type, when the page still has the field. */
  propertyKey?: string;
  /** The key of its data type, for the same fields. */
  dataTypeKey?: string;
  /** Whether all languages share it, on a page that has languages. */
  shared: boolean;
}

/**
 * The page's name in one language and segment.
 * @param page The page.
 * @param variant The language and segment.
 * @returns The name, empty when it has none there.
 */
function nameIn(page: UmbraDesktopComparable, { culture, segment }: UmbraDesktopCompareVariant): string {
  return page.names.find((name) => name.culture === culture && name.segment === segment)?.name ?? '';
}

/**
 * Compare two versions of a page for one language and segment. Pure.
 * @param before The other version.
 * @param after The editor's version.
 * @param fields The page's fields, in order.
 * @param variant The language and segment to show.
 * @param mayView Whether this person may see a field. One they may not see is left out entirely: the
 * editor does not show it either, and a mention of it would give away that it changed.
 * @returns The page's name and every field, in the order of the page, the ones that are the same included.
 */
export function compareRows(
  before: UmbraDesktopComparable,
  after: UmbraDesktopComparable,
  fields: ReadonlyArray<UmbraDesktopCompareField>,
  variant: UmbraDesktopCompareVariant,
  mayView: (field: UmbraDesktopCompareField) => boolean = () => true,
): UmbraDesktopCompareRow[] {
  const hasLanguages = [...before.names, ...after.names].some((name) => name.culture !== null);
  const known = new Map(fields.map((field) => [field.alias, field]));

  /** Whether a value belongs on screen: this language's or every language's, and the same for segments. */
  const isShown = (value: UmbraDesktopCompareVariant & { alias: string }) =>
    (value.culture === variant.culture || value.culture === null) &&
    (value.segment === variant.segment || (value.segment === null && !known.get(value.alias)?.variesBySegment));

  const byAlias = new Map<string, UmbraDesktopFieldDifference[]>();
  // Only what is on screen is compared: another language can hold as many blocks as this one.
  for (const found of diffFields(before.values.filter(isShown), after.values.filter(isShown))) {
    byAlias.set(found.alias, [...(byAlias.get(found.alias) ?? []), found]);
  }

  const names = { before: nameIn(before, variant), after: nameIn(after, variant) };
  const rows: UmbraDesktopCompareRow[] = [
    { alias: '', editorAlias: '', ...variant, kind: 'name', label: '', shared: false, ...names, same: names.before === names.after },
  ];
  const addField = (found: UmbraDesktopFieldDifference, label: string, field?: UmbraDesktopCompareField) =>
    rows.push({
      ...found,
      kind: 'field',
      label,
      description: field?.description,
      tab: field?.tab,
      group: field?.group,
      propertyKey: field?.key,
      dataTypeKey: field?.dataTypeKey,
      shared: hasLanguages && found.culture === null,
    });
  for (const field of fields) {
    if (!mayView(field)) continue;
    const empty = { alias: field.alias, editorAlias: '', culture: null, segment: null, before: undefined, after: undefined, same: true };
    const culture = hasLanguages && field.variesByCulture ? variant.culture : null;
    for (const found of byAlias.get(field.alias) ?? [{ ...empty, culture }]) addField(found, field.label, field);
  }
  for (const [alias, found] of byAlias) if (!known.has(alias)) found.forEach((value) => addField(value, alias));
  return rows;
}

/**
 * Whether a field, or the page's name, was changed in the editor and not saved: its value then exists
 * nowhere else, and restoring over it loses it. Pure.
 * @param row The row.
 * @param saved The page as last saved.
 * @param now The page as it is in the editor.
 * @returns True when it was.
 */
export function isUnsaved(row: UmbraDesktopCompareRow, saved: UmbraDesktopComparable, now: UmbraDesktopComparable): boolean {
  if (row.kind === 'name') return nameIn(saved, row) !== nameIn(now, row);
  const held = (page: UmbraDesktopComparable) =>
    page.values.find((value) => value.alias === row.alias && value.culture === row.culture && value.segment === row.segment)?.value;
  return !sameValue(row.editorAlias, held(saved), held(now));
}
