import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { toComparable } from './field-diff';
import { compareRows, isUnsaved } from './rows';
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

/** What a comparison shows, as aliases. */
const shown = (rows: ReturnType<typeof compareRows>) => rows.filter((r) => !r.same).map((r) => r.alias);

describe('compareRows', () => {
  it('shows the language being edited and what all languages share, in the order of the page', () => {
    const result = compareRows(old, now, FIELDS, english);
    expect(shown(result)).to.deep.equal(['', 'title', 'intro', 'body', 'image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link']);
    expect(result.filter((r) => r.shared).map((r) => r.alias)).to.include('image').and.to.not.include('title');
  });

  it('keeps every other field as the same, also one that was never filled in', () => {
    const same = compareRows(now, now, FIELDS, english);
    expect(same.every((r) => r.same)).to.equal(true);
    expect(same.map((r) => r.alias)).to.include('picker');
    // The name and every field of the page.
    expect(same).to.have.length(FIELDS.length + 1);
  });

  it('compares the name of the page in that language', () => {
    const name = compareRows(old, now, FIELDS, english)[0];
    expect(name).to.include({ kind: 'name', before: 'Compare old', after: 'Compare new', same: false });
  });

  it('marks nothing as shared on a page without languages', () => {
    const plain = (text: string): UmbraDesktopComparable => ({
      values: [{ alias: 'a', editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value: text }],
      names: [{ culture: null, segment: null, name: 'Page' }],
    });
    const result = compareRows(plain('x'), plain('y'), [field('a')], { culture: null, segment: null });
    expect(result.map((r) => r.shared)).to.deep.equal([false, false]);
    expect(shown(result)).to.deep.equal(['a']);
  });

  it('shows the fields of the segment being edited, and those that have no segments', () => {
    const page = (vip: string, plain: string, both: string): UmbraDesktopComparable => {
      const value = (alias: string, segment: string | null, held: string) => ({ alias, editorAlias: 'Umbraco.TextBox', culture: null, segment, value: held });
      return { values: [value('a', null, plain), value('a', 'vip', vip), value('b', null, both)], names: [] };
    };
    const fields = [field('a', { variesBySegment: true }), field('b')];
    const vip = compareRows(page('1', '1', '1'), page('2', '2', '2'), fields, { culture: null, segment: 'vip' });
    expect(vip.filter((r) => r.kind === 'field').map((r) => [r.alias, r.segment])).to.deep.equal([['a', 'vip'], ['b', null]]);
  });

  it('leaves out a field this person may not see', () => {
    const result = compareRows(old, now, FIELDS, english, (f) => f.alias !== 'title');
    expect(result.map((r) => r.alias)).to.not.include('title');
  });

  it('keeps a value whose field is no longer on the page, by its alias, at the end', () => {
    const extra: UmbraDesktopComparable = { ...now, values: [...now.values, { alias: 'gone', editorAlias: 'X', culture: null, segment: null, value: 'x' }] };
    const rows = compareRows(extra, now, FIELDS, english).filter((r) => r.kind === 'field');
    expect(rows[rows.length - 1]).to.include({ alias: 'gone', label: 'gone', same: false });
  });

  it('carries where the field sits, for the pane to group it and to find it in the editor', () => {
    const fields = [field('title', { variesByCulture: true, tab: 'Main', group: 'Texts', description: 'At the top.' })];
    expect(compareRows(old, now, fields, english)[1]).to.include({ tab: 'Main', group: 'Texts', description: 'At the top.' });
  });
});

describe('isUnsaved', () => {
  const rowOf = (alias: string, saved: UmbraDesktopComparable = now) => compareRows(saved, now, FIELDS, english).find((r) => r.alias === alias)!;

  it('is about the one field, in the language shown', () => {
    const saved: UmbraDesktopComparable = { ...now, values: now.values.map((v) => (v.alias === 'title' ? { ...v, value: v.culture === 'en-US' ? 'Saved' : v.value } : v)) };
    expect(isUnsaved(rowOf('title'), saved, now)).to.equal(true);
    expect(isUnsaved(rowOf('intro'), saved, now)).to.equal(false);
    const dutchOnly: UmbraDesktopComparable = { ...now, values: now.values.map((v) => (v.alias === 'title' && v.culture === 'nl-NL' ? { ...v, value: 'x' } : v)) };
    expect(isUnsaved(rowOf('title'), dutchOnly, now)).to.equal(false);
  });

  it('knows a name, and a field that was filled in for the first time', () => {
    const renamed: UmbraDesktopComparable = { ...now, names: now.names.map((n) => ({ ...n, name: 'x' })) };
    expect(isUnsaved(rowOf(''), renamed, now)).to.equal(true);
    expect(isUnsaved(rowOf(''), now, now)).to.equal(false);
    const without: UmbraDesktopComparable = { ...now, values: now.values.filter((v) => v.alias !== 'tags') };
    expect(isUnsaved(rowOf('tags'), without, now)).to.equal(true);
  });
});
