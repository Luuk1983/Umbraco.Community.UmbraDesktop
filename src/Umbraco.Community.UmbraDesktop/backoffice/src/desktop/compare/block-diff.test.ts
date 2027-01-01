import { expect } from '@open-wc/testing';
import { CAPTURED_KEYS as K, CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { diffBlocks } from './block-diff';
import { diffFields } from './field-diff';

/** One block for a test: its key, its text, and where it sits. */
interface Given {
  key: string;
  text?: string;
  settings?: string;
  span?: number;
  areas?: Record<string, Given[]>;
}

/** A block editor's value the way Umbraco stores it, from a short description. */
function blocks(given: Given[], exposed: Array<[string, string | null]> = []) {
  const contentData: unknown[] = [];
  const settingsData: unknown[] = [];
  const all: Given[] = [];
  const text = (value: string) => [{ alias: 'text', editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value }];
  const place = (list: Given[]): unknown[] =>
    list.map((b) => {
      all.push(b);
      contentData.push({ key: b.key, contentTypeKey: 'type', values: text(b.text ?? '') });
      if (b.settings !== undefined) settingsData.push({ key: `s-${b.key}`, contentTypeKey: 'settings', values: text(b.settings) });
      return {
        contentKey: b.key,
        settingsKey: b.settings === undefined ? null : `s-${b.key}`,
        columnSpan: b.span ?? 12,
        rowSpan: 1,
        areas: Object.entries(b.areas ?? {}).map(([key, items]) => ({ key, items: place(items) })),
      };
    });
  const layout = { 'Umbraco.BlockGrid': place(given) };
  const expose = (exposed.length ? exposed : all.map((b) => [b.key, null] as [string, string | null])).map(([contentKey, culture]) => ({
    contentKey,
    culture,
    segment: null,
  }));
  return { layout, contentData, settingsData, expose };
}

const diff = (before: unknown, after: unknown) => diffBlocks(before, after, diffFields);

/** What each block that differs is said to have done, by key. */
const said = (before: unknown, after: unknown) =>
  Object.fromEntries(
    diff(before, after)
      .filter((b) => !b.same)
      .map((b) => [
        b.key,
        [
          b.presence === 'both' ? '' : b.presence,
          b.moved ? `moved ${b.moved}` : '',
          b.fields.some((f) => !f.same) && b.presence === 'both' ? 'changed' : '',
          b.settings.some((f) => !f.same) && b.presence === 'both' ? 'settings' : '',
          b.layoutChanged ? 'layout' : '',
          ...b.shown.map((s) => `${s.now ? 'shown' : 'hidden'} ${s.culture ?? ''}`.trim()),
        ]
          .filter(Boolean)
          .join(', '),
      ]),
  );

describe('diffBlocks', () => {
  it('reads what happened to the blocks of a real page', () => {
    const list = (page: typeof CAPTURED_NOW | typeof CAPTURED_OLD, alias: string) => page.values.find((v) => v.alias === alias)!.value;
    const inList = said(list(CAPTURED_OLD, 'blocks'), list(CAPTURED_NOW, 'blocks'));
    expect(inList[K.third]).to.equal('added');
    expect(inList[K.loved]).to.contain('changed');
    // Two blocks swapped places, and one of the two is said to have moved, not both.
    expect(Object.values(inList).filter((s) => s.includes('moved'))).to.have.length(1);
    expect(said(list(CAPTURED_OLD, 'grid'), list(CAPTURED_NOW, 'grid'))).to.deep.equal({ [K.grid]: 'changed, layout', [K.gridAdded]: 'added' });
  });

  it('finds an added and a removed block, and puts the added one where the editor has it', () => {
    const before = blocks([{ key: 'a' }, { key: 'gone' }, { key: 'b' }]);
    const after = blocks([{ key: 'a' }, { key: 'b' }, { key: 'new' }]);
    expect(said(before, after)).to.deep.equal({ gone: 'removed', new: 'added' });
    expect(diff(before, after).map((b) => b.key)).to.deep.equal(['a', 'gone', 'b', 'new']);
  });

  it('puts a block that was added at the top at the top', () => {
    expect(diff(blocks([{ key: 'a' }]), blocks([{ key: 'new' }, { key: 'a' }])).map((b) => b.key)).to.deep.equal(['new', 'a']);
  });

  it('is in the order of the older version, which is the one on screen', () => {
    const list = (keys: string) => blocks([...keys].map((key) => ({ key })));
    expect(diff(list('abc'), list('cxba')).map((b) => b.key)).to.deep.equal(['a', 'b', 'c', 'x']);
  });

  it('says one block moved when one block moved, and which way', () => {
    const list = (keys: string) => blocks([...keys].map((key) => ({ key })));
    expect(said(list('abcd'), list('bcda'))).to.deep.equal({ a: 'moved down' });
    expect(said(list('abcd'), list('dabc'))).to.deep.equal({ d: 'moved up' });
  });

  it('does not call the others moved when one is added or removed before them', () => {
    const list = (keys: string) => blocks([...keys].map((key) => ({ key })));
    expect(said(list('abc'), list('xabc'))).to.deep.equal({ x: 'added' });
    expect(said(list('abc'), list('bc'))).to.deep.equal({ a: 'removed' });
  });

  it('says a block moved and changed when it did both', () => {
    const before = blocks([{ key: 'a', text: 'old' }, { key: 'b' }, { key: 'c' }]);
    const after = blocks([{ key: 'b' }, { key: 'c' }, { key: 'a', text: 'new' }]);
    expect(said(before, after)).to.deep.equal({ a: 'moved down, changed' });
  });

  it('counts the settings as fields of the block', () => {
    expect(said(blocks([{ key: 'a', settings: 'red' }]), blocks([{ key: 'a', settings: 'blue' }]))).to.deep.equal({ a: 'settings' });
  });

  it('finds a different width', () => {
    expect(said(blocks([{ key: 'a', span: 12 }]), blocks([{ key: 'a', span: 6 }]))).to.deep.equal({ a: 'layout' });
  });

  it('looks inside the areas of a grid', () => {
    const before = blocks([{ key: 'row', areas: { left: [{ key: 'a', text: 'old' }], right: [{ key: 'b' }] } }]);
    const after = blocks([{ key: 'row', areas: { left: [{ key: 'a', text: 'new' }, { key: 'b' }], right: [] } }]);
    expect(said(before, after)).to.deep.equal({ a: 'changed', b: 'moved elsewhere' });
  });

  it('looks inside a block in a block', () => {
    const outer = (text: string) => {
      const value = blocks([{ key: 'outer' }]) as { contentData: Array<{ values: unknown[] }> };
      value.contentData[0].values = [
        { alias: 'inner', editorAlias: 'Umbraco.BlockList', culture: null, segment: null, value: blocks([{ key: 'inner', text }]) },
      ];
      return value;
    };
    expect(said(outer('old'), outer('new'))).to.deep.equal({ outer: 'changed' });
    expect(said(outer('old'), outer('old'))).to.deep.equal({});
  });

  it('finds a block that is hidden in one language', () => {
    const before = blocks([{ key: 'a' }], [['a', 'en-US'], ['a', 'nl-NL']]);
    const after = blocks([{ key: 'a' }], [['a', 'en-US']]);
    expect(said(before, after)).to.deep.equal({ a: 'hidden nl-NL' });
  });

  it('gives every field of an added and a removed block, so it can be read', () => {
    const [added] = diff(undefined, blocks([{ key: 'a', text: 'hello' }]));
    expect(added.fields.map((f) => [f.before, f.after])).to.deep.equal([[undefined, 'hello']]);
    const [removed] = diff(blocks([{ key: 'a', text: 'hello' }]), null);
    expect(removed.fields.map((f) => [f.before, f.after])).to.deep.equal([['hello', undefined]]);
  });

  it('takes the order in a rich text from the text, and leaves out what the text no longer names', () => {
    const value = blocks([{ key: 'a' }, { key: 'b' }]);
    const found = diffBlocks(value, value, diffFields, { before: ['a', 'b'], after: ['a'] });
    expect(found.map((b) => [b.key, b.presence])).to.deep.equal([['a', 'both'], ['b', 'removed']]);
  });
});

describe('blocks as Umbraco 19 stores them', () => {
  const entry = (key: string, contentKey: string, isExternalContent = false) => ({ key, contentKey, settingsKey: null, isExternalContent });
  const list = (layout: unknown[], own: string[] = []) => ({
    layout: { 'Umbraco.BlockList': layout },
    contentData: own.map((key) => ({ key, contentTypeKey: 'type', values: [] })),
    settingsData: [],
    expose: [],
  });

  it('knows a block from before the upgrade, whose place had no key of its own', () => {
    const older = list([{ contentKey: 'a', settingsKey: null }], ['a']);
    expect(said(older, list([entry('a', 'a')], ['a']))).to.deep.equal({});
  });

  it('shows a block whose content is in the Library, which is not stored on the page', () => {
    const [block] = diff(list([entry('p', 'item', true)]), list([entry('p', 'item', true)]));
    expect([block.libraryKey, block.presence, block.same, block.fields]).to.deep.equal(['item', 'both', true, []]);
  });

  it('sees that another item of the Library is in the same place', () => {
    expect(said(list([entry('p', 'one', true)]), list([entry('p', 'two', true)]))).to.deep.equal({ 'p/one': 'removed', 'p/two': 'added' });
  });

  it('tells apart two blocks that show the same item', () => {
    const once = list([entry('p', 'item', true)]);
    expect(said(once, list([entry('p', 'item', true), entry('q', 'item', true)]))).to.deep.equal({ 'q/item': 'added' });
  });
});
