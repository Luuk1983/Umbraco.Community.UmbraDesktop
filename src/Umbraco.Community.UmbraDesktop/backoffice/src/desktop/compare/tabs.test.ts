import { expect } from '@open-wc/testing';
import type { UmbraDesktopCompareRow } from './rows';
import { tabFromPath, tabsOf } from './tabs';

/** The tabs of the pane: the ones of the page, in its order, and the one the editor has open. */

/** A field on a tab. */
const field = (alias: string, tab: string | undefined, same = true, propertyKey: string | undefined = alias) =>
  ({ kind: 'field', alias, tab, same, propertyKey }) as UmbraDesktopCompareRow;
const shape = (rows: UmbraDesktopCompareRow[]) => tabsOf(rows).map(({ name, differs, rows: held }) => [name, differs, held.map((row) => row.alias).join()]);

describe('the tabs of a page', () => {
  it('puts each field on its tab, and says which tabs have something that differs', () => {
    expect(shape([field('a', 'Content'), field('b', 'Content', false), field('c', 'SEO')])).to.deep.equal([
      ['Content', true, 'a,b'],
      ['SEO', false, 'c'],
    ]);
  });

  it('puts what is outside the tabs on one of its own, first', () => {
    expect(shape([field('a', undefined), field('b', 'Content')])).to.deep.equal([
      [undefined, false, 'a'],
      ['Content', false, 'b'],
    ]);
  });

  it('puts a field that has left the page at the end of the first tab, not on one that is not there', () => {
    expect(shape([field('a', 'Content'), field('b', 'SEO'), { ...field('old', undefined, false), propertyKey: undefined }])).to.deep.equal([
      ['Content', true, 'a,old'],
      ['SEO', false, 'b'],
    ]);
  });
});

describe('the tab the editor has open', () => {
  const at = '/umbraco/section/content/workspace/document/edit/80ed3b99-70f0-4e8c-8988-aa4090fb2c9f/en-US';

  it('is read off the address, the way core writes it', () => {
    const [content, root] = tabsOf([field('a', 'Média & more'), field('b', undefined)]);
    // Core leaves the view out of the address of the first one, which is the one with the fields.
    expect(tabFromPath(`${at}/root`)).to.equal(root.path);
    expect(tabFromPath(`${at}/${content.path}`)).to.equal(content.path);
    expect(tabFromPath(`${at}/view/content/root`)).to.equal(root.path);
    expect(tabFromPath(`${at}/view/content/${content.path}`)).to.equal(content.path);
    expect(tabFromPath(decodeURIComponent(`${at}/view/content/${content.path}`)), 'written out').to.equal(content.path);
  });

  it('is unknown while the address names none, as in another view', () => {
    expect(tabFromPath(at)).to.equal(undefined);
    expect(tabFromPath(`${at}/view/info`)).to.equal(undefined);
    expect(tabFromPath(`${at}/view/of-a-package/root`)).to.equal(undefined);
  });
});
