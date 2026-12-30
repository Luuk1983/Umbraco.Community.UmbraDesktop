import { expect } from '@open-wc/testing';
import { orderedFields, UmbraDesktopCompareTypes } from './labels';
import type { UmbraDesktopCompareContentType } from './labels';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';

/** A content type for a test, with only what the order reads. */
function type(unique: string, more: Partial<UmbraDesktopCompareContentType>): UmbraDesktopCompareContentType {
  return { unique, name: unique, icon: '', containers: [], properties: [], variesByCulture: true, ...more };
}

const field = (alias: string, container: string | null, sortOrder: number) => ({
  unique: `p-${alias}`,
  alias,
  name: alias.toUpperCase(),
  container: container ? { id: container } : null,
  sortOrder,
  variesByCulture: false,
  variesBySegment: false,
});

describe('orderedFields', () => {
  it('follows the tabs, the groups and the fields as the editor shows them', () => {
    const page = type('page', {
      containers: [
        { id: 'seo', name: 'SEO', type: 'Tab', parent: null, sortOrder: 2 },
        { id: 'main', name: 'Main', type: 'Tab', parent: null, sortOrder: 1 },
        { id: 'texts', name: 'Texts', type: 'Group', parent: { id: 'main' }, sortOrder: 5 },
        { id: 'media', name: 'Media', type: 'Group', parent: { id: 'main' }, sortOrder: 3 },
      ],
      properties: [field('robots', 'seo', 0), field('body', 'texts', 1), field('title', 'texts', 0), field('image', 'media', 9), field('loose', 'main', 7)],
    });
    expect(orderedFields([page]).map((f) => f.alias)).to.deep.equal(['loose', 'image', 'title', 'body', 'robots']);
  });

  it('puts what has no tab first', () => {
    const page = type('page', {
      containers: [
        { id: 'tab', name: 'Tab', type: 'Tab', parent: null, sortOrder: 0 },
        { id: 'group', name: 'Group', type: 'Group', parent: null, sortOrder: 4 },
      ],
      properties: [field('c', 'tab', 0), field('b', 'group', 0), field('a', null, 3)],
    });
    expect(orderedFields([page]).map((f) => f.alias)).to.deep.equal(['a', 'b', 'c']);
  });

  it('merges a composition into the group of the same name, by the place the page itself gives it', () => {
    const page = type('page', {
      containers: [
        { id: '1', name: 'Content', type: 'Group', parent: null, sortOrder: 1 },
        { id: '2', name: 'Extra', type: 'Group', parent: null, sortOrder: 2 },
      ],
      properties: [field('a', '1', 0), field('d', '2', 0), field('c', '1', 5)],
    });
    const composition = type('comp', {
      containers: [{ id: '9', name: 'Content', type: 'Group', parent: null, sortOrder: 50 }],
      properties: [field('b', '9', 2)],
    });
    expect(orderedFields([page, composition]).map((f) => f.alias)).to.deep.equal(['a', 'b', 'c', 'd']);
  });

  it('gives each field its own label', () => {
    expect(orderedFields([type('page', { properties: [field('a', null, 0)] })])[0]).to.include({ label: 'A', key: 'p-a' });
  });
});

describe('UmbraDesktopCompareTypes', () => {
  /** Types on a stand-in server, and what was asked of it. */
  function types(known: Record<string, UmbraDesktopCompareContentType>) {
    const asked: string[] = [];
    const host = new UmbElementControllerHost(document.createElement('div'));
    const loader = new UmbraDesktopCompareTypes(host, async (key) => {
      asked.push(key);
      if (!known[key]) throw new Error('gone');
      return known[key];
    });
    return { loader, asked };
  }
  const part = (key: string, alias: string, compositions: string[] = []) =>
    type(key, { properties: [field(alias, null, 0)], compositions: compositions.map((unique) => ({ contentType: { unique } })) });

  it('puts the fields of the compositions with those of the type, however deep', async () => {
    const { loader } = types({ page: part('page', 'a', ['seo']), seo: part('seo', 'b', ['base']), base: part('base', 'c') });
    await loader.load(['page']);
    expect(loader.get('page')?.fields.map((f) => f.alias)).to.have.members(['a', 'b', 'c']);
    expect(loader.get('page')?.name).to.equal('page');
  });

  it('fetches each type once, whoever asks', async () => {
    const { loader, asked } = types({ page: part('page', 'a', ['seo']), other: part('other', 'd', ['seo']), seo: part('seo', 'b') });
    const [first] = await Promise.all([loader.load(['page', 'other']), loader.load(['page'])]);
    expect(first).to.equal(true);
    expect(await loader.load(['page'])).to.equal(false);
    expect(asked.sort()).to.deep.equal(['other', 'page', 'seo']);
  });

  it('settles for no labels when a type cannot be read, so nothing waits for it', async () => {
    const { loader } = types({});
    await loader.load(['gone']);
    expect(loader.get('gone')).to.deep.equal({ name: '', fields: [] });
  });
});
