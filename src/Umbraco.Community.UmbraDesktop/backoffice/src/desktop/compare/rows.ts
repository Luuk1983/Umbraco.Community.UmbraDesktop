import { diffFields } from './field-diff';
import type { UmbraDesktopCompareField } from './labels';
import type { UmbraDesktopComparable, UmbraDesktopFieldDifference } from './types';

/** A language and segment of a page. */
export interface UmbraDesktopCompareVariant {
  /** The language, or null on a page that has none. */
  culture: string | null;
  /** The segment, or null for none. */
  segment: string | null;
}

/** One row of the pane: a field of the page, its name or its template. */
export interface UmbraDesktopCompareRow extends UmbraDesktopFieldDifference {
  /** What the row is about. A name and a template have no alias, and the pane has a label for them. */
  kind: 'name' | 'field' | 'template';
  /** The field's label, empty for a name and a template. */
  label: string;
  /** The key of the property type, when the page still has the field. */
  propertyKey?: string;
  /** The key of its data type, for the same fields. */
  dataTypeKey?: string;
  /** Whether all languages share it, on a page that has languages. */
  shared: boolean;
}

/** What two versions of a page come down to, for one language. */
export interface UmbraDesktopCompareResult {
  /** Every row, in the order of the page, the ones that are the same included. */
  rows: UmbraDesktopCompareRow[];
  /** The other languages and segments in which something differs. */
  otherVariants: UmbraDesktopCompareVariant[];
}

/**
 * Compare two versions of a page for one language and segment. Pure.
 *
 * What another language holds is not shown but never kept quiet either: `otherVariants` names it. That
 * is also why the whole page is compared each time and not only the language on screen.
 * @param before The other version.
 * @param after The editor's version.
 * @param fields The page's fields, in order.
 * @param variant The language and segment to show.
 * @param mayView Whether this person may see a field. One they may not see is left out entirely: the
 * editor does not show it either, and a mention of it would give away that it changed.
 * @returns The rows, and where else something differs.
 */
export function compareRows(
  before: UmbraDesktopComparable,
  after: UmbraDesktopComparable,
  fields: ReadonlyArray<UmbraDesktopCompareField>,
  variant: UmbraDesktopCompareVariant,
  mayView: (field: UmbraDesktopCompareField) => boolean = () => true,
): UmbraDesktopCompareResult {
  const hasLanguages = [...before.names, ...after.names].some((name) => name.culture !== null);
  const known = new Map(fields.map((field) => [field.alias, field]));
  const others = new Map<string, UmbraDesktopCompareVariant>();
  const noteOther = ({ culture, segment }: UmbraDesktopCompareVariant) => others.set(`${culture}|${segment}`, { culture, segment });

  /** Whether a value belongs on screen: this language's or every language's, and the same for segments. */
  const isShown = (value: UmbraDesktopCompareVariant & { alias: string }) =>
    (value.culture === variant.culture || value.culture === null) &&
    (value.segment === variant.segment || (value.segment === null && !known.get(value.alias)?.variesBySegment));

  const byAlias = new Map<string, UmbraDesktopFieldDifference[]>();
  for (const found of diffFields(before.values, after.values)) {
    const field = known.get(found.alias);
    if (field && !mayView(field)) continue;
    if (isShown(found)) byAlias.set(found.alias, [...(byAlias.get(found.alias) ?? []), found]);
    else if (!found.same) noteOther(found);
  }

  const nameIn = (page: UmbraDesktopComparable, { culture, segment }: UmbraDesktopCompareVariant) =>
    page.names.find((name) => name.culture === culture && name.segment === segment)?.name ?? '';
  for (const other of [...before.names, ...after.names]) {
    if (other.culture === variant.culture && other.segment === variant.segment) continue;
    if (nameIn(before, other) !== nameIn(after, other)) noteOther(other);
  }

  const nothing = { alias: '', editorAlias: '', culture: null, segment: null, label: '', shared: false };
  const rows: UmbraDesktopCompareRow[] = [
    {
      ...nothing,
      ...variant,
      kind: 'name',
      before: nameIn(before, variant),
      after: nameIn(after, variant),
      same: nameIn(before, variant) === nameIn(after, variant),
    },
  ];
  const addField = (found: UmbraDesktopFieldDifference, label: string, field?: UmbraDesktopCompareField) =>
    rows.push({
      ...found,
      kind: 'field',
      label,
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
  if (before.template !== undefined && after.template !== undefined) {
    rows.push({
      ...nothing,
      kind: 'template',
      before: before.template,
      after: after.template,
      same: before.template === after.template,
      shared: hasLanguages,
    });
  }
  return { rows, otherVariants: [...others.values()] };
}
