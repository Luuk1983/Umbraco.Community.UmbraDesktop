import type { UmbraDesktopCompareRow } from './rows';
import { encodeFolderName } from '@umbraco-cms/backoffice/router';

/** A tab of the page, as the pane shows it. */
export interface UmbraDesktopCompareTab {
  /** What core's editor calls it in an address, and in the marks it puts on its tabs. */
  path: string;
  /** Its name, or undefined for the one that holds what is outside the tabs. */
  name?: string;
  /** Whether something on it differs. */
  differs: boolean;
  /** Its fields, in the order of the page. */
  rows: UmbraDesktopCompareRow[];
}

/**
 * The tab in the address of a document: after its variant, or after the view with the fields. Core names that
 * view only when somebody pressed it, since it is the first one.
 */
const TAB_ROUTE = /\/workspace\/document\/edit\/[^/]+\/[^/]+(?:\/view\/content)?\/(?:root|tab\/([^/?#]+))(?:[/?#]|$)/;

/**
 * What core's editor calls a tab in an address.
 * @param name The tab's name, or undefined for what is outside the tabs.
 * @returns The last part of the address.
 */
export const tabPath = (name: string | undefined): string => (name === undefined ? 'root' : `tab/${encodeFolderName(name)}`);

/**
 * The tabs the fields are on, in the order of the page. What is outside the tabs comes first, where core has
 * it too. A field that has left the page is on no tab at all, and goes to the end of the first one. Pure.
 * @param rows The fields, in the order of the page.
 * @returns The tabs, none of them empty.
 */
export function tabsOf(rows: ReadonlyArray<UmbraDesktopCompareRow>): UmbraDesktopCompareTab[] {
  const byPath = new Map<string, UmbraDesktopCompareTab>();
  const add = (row: UmbraDesktopCompareRow, name: string | undefined, path = tabPath(name)) => {
    const tab = byPath.get(path) ?? { path, name, differs: false, rows: [] };
    byPath.set(path, tab);
    tab.rows.push(row);
    tab.differs ||= !row.same;
  };
  for (const row of rows) if (row.propertyKey) add(row, row.tab);
  const [first] = byPath.values();
  for (const row of rows) if (!row.propertyKey) add(row, first?.name);
  return [...byPath.values()];
}

/**
 * The tab a document window has open, read off its address. Pure.
 * @param pathname The frame's `location.pathname`.
 * @returns The tab's path, or undefined when the address names none: before the first tab was pressed, and
 * in another view, such as Info.
 */
export function tabFromPath(pathname: string): string | undefined {
  const found = TAB_ROUTE.exec(pathname);
  if (!found) return undefined;
  const [, name] = found;
  if (name === undefined) return tabPath(undefined);
  try {
    // An address may have its letters written out or not. Core's own way to write them settles it.
    return tabPath(decodeURIComponent(name));
  } catch {
    return `tab/${name}`;
  }
}
