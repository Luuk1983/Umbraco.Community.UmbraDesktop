import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { toComparable } from './field-diff';
import { compareRows } from './rows';
import type { UmbraDesktopCompareField } from './labels';
import type { UmbraDesktopComparable } from './types';

const field = (alias: string, more: Partial<UmbraDesktopCompareField> = {}): UmbraDesktopCompareField => ({
  key: `p-${alias}`,
  alias,
  label: alias,
  variesByCulture: false,
  variesBySegment: false,
  ...more,
});

const FIELDS = [
  ...['title', 'intro', 'body'].map((alias) => field(alias, { variesByCulture: true })),
  ...['image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link', 'picker'].map((alias) => field(alias)),
];

const old = toComparable(CAPTURED_OLD);
const now = toComparable(CAPTURED_NOW);
const english = { culture: 'en-US', segment: null };
const dutch = { culture: 'nl-NL', segment: null };

/** What a comparison shows, as aliases. */
const shown = (rows: ReturnType<typeof compareRows>) => rows.rows.filter((r) => !r.same).map((r) => r.alias);

describe('compareRows', () => {
  it('shows the language being edited and what all languages share, in the order of the page', () => {
    const result = compareRows(old, now, FIELDS, english);
    expect(shown(result)).to.deep.equal(['', 'title', 'intro', 'body', 'image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link']);
    expect(result.rows.filter((r) => r.shared).map((r) => r.alias)).to.include('image').and.to.not.include('title');
  });

  it('says which other language differs too', () => {
    expect(compareRows(old, now, FIELDS, english).otherVariants).to.deep.equal([dutch]);
    const sameDutch: UmbraDesktopComparable = { ...now, values: now.values.map((v) => (v.culture === 'nl-NL' ? (old.values.find((o) => o.alias === v.alias && o.culture === 'nl-NL') ?? v) : v)) };
    expect(compareRows(old, sameDutch, FIELDS, english).otherVariants).to.deep.equal([]);
  });

  it('counts another language by its name alone', () => {
    const renamed: UmbraDesktopComparable = { ...now, names: now.names.map((n) => (n.culture === 'nl-NL' ? { ...n, name: 'Anders' } : n)) };
    expect(compareRows(now, renamed, FIELDS, english).otherVariants).to.deep.equal([dutch]);
  });

  it('keeps every other field as the same, also one that was never filled in', () => {
    const same = compareRows(now, now, FIELDS, english).rows;
    expect(same.every((r) => r.same)).to.equal(true);
    expect(same.map((r) => r.alias)).to.include('picker');
    // The name, every field of the page, and the template.
    expect(same).to.have.length(FIELDS.length + 2);
  });

  it('compares the name of the page in that language', () => {
    const name = compareRows(old, now, FIELDS, english).rows[0];
    expect(name).to.include({ kind: 'name', before: 'Compare old', after: 'Compare new', same: false });
  });

  it('marks nothing as shared on a page without languages', () => {
    const plain = (text: string): UmbraDesktopComparable => ({
      values: [{ alias: 'a', editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value: text }],
      names: [{ culture: null, segment: null, name: 'Page' }],
      template: null,
    });
    const result = compareRows(plain('x'), plain('y'), [field('a')], { culture: null, segment: null });
    expect(result.rows.map((r) => r.shared)).to.deep.equal([false, false, false]);
    expect(shown(result)).to.deep.equal(['a']);
  });

  it('compares the template only when both versions name one', () => {
    const page = (template: string | null | undefined): UmbraDesktopComparable => ({ values: [], names: [], template });
    const kinds = (a: string | null | undefined, b: string | null | undefined) =>
      compareRows(page(a), page(b), [], { culture: null, segment: null }).rows.filter((r) => r.kind === 'template').map((r) => r.same);
    expect(kinds('a', 'b')).to.deep.equal([false]);
    expect(kinds('a', 'a')).to.deep.equal([true]);
    expect(kinds(undefined, 'b')).to.deep.equal([]);
  });

  it('shows the fields of the segment being edited, and those that have no segments', () => {
    const page = (vip: string, plain: string, both: string): UmbraDesktopComparable => {
      const value = (alias: string, segment: string | null, held: string) => ({ alias, editorAlias: 'Umbraco.TextBox', culture: null, segment, value: held });
      return { values: [value('a', null, plain), value('a', 'vip', vip), value('b', null, both)], names: [], template: undefined };
    };
    const fields = [field('a', { variesBySegment: true }), field('b')];
    const vip = compareRows(page('1', '1', '1'), page('2', '2', '2'), fields, { culture: null, segment: 'vip' });
    expect(vip.rows.filter((r) => r.kind === 'field').map((r) => [r.alias, r.segment])).to.deep.equal([['a', 'vip'], ['b', null]]);
    expect(vip.otherVariants).to.deep.equal([{ culture: null, segment: null }]);
  });

  it('leaves out a field this person may not see', () => {
    const result = compareRows(old, now, FIELDS, english, (f) => f.alias !== 'title');
    expect(result.rows.map((r) => r.alias)).to.not.include('title');
    const onlyTitle = compareRows(old, { ...old, values: old.values.map((v) => (v.alias === 'title' ? { ...v, value: 'x' } : v)) }, FIELDS, english, (f) => f.alias !== 'title');
    expect(onlyTitle.otherVariants).to.deep.equal([]);
  });

  it('keeps a value whose field is no longer on the page, by its alias, at the end', () => {
    const extra: UmbraDesktopComparable = { ...now, values: [...now.values, { alias: 'gone', editorAlias: 'X', culture: null, segment: null, value: 'x' }] };
    const rows = compareRows(extra, now, FIELDS, english).rows.filter((r) => r.kind === 'field');
    expect(rows[rows.length - 1]).to.include({ alias: 'gone', label: 'gone', same: false });
  });
});
