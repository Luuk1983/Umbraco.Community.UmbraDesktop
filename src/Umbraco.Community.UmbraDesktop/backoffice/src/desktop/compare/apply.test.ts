import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { restoreInto } from './apply';
import { toComparable } from './field-diff';
import { compareRows } from './rows';
import type { UmbraDesktopWorkspaceEditor } from '../dirty-watcher';

const english = { culture: 'en-US', segment: null };
const FIELDS = [...new Set(CAPTURED_NOW.values.map((v) => v.alias))].map((alias) => ({
  key: `p-${alias}`,
  alias,
  label: alias,
  variesByCulture: ['title', 'intro', 'body'].includes(alias),
  variesBySegment: false,
}));

/** An editor that holds a page in memory, and writes down what is done to it. */
function editorWith(model: { values: unknown[]; variants: unknown[] }, options: { readOnly?: string[]; broken?: string[] } = {}) {
  const page = JSON.parse(JSON.stringify(model)) as { values: Array<Record<string, unknown>>; variants: Array<Record<string, unknown>>; template: unknown };
  const calls: string[] = [];
  const editor: UmbraDesktopWorkspaceEditor = {
    async setValue(alias, value, variant) {
      if (options.broken?.includes(alias)) throw new Error('no such field');
      calls.push(`${alias}:${variant.culture ?? ''}`);
      const at = page.values.findIndex((v) => v.alias === alias && v.culture === variant.culture && v.segment === variant.segment);
      page.values[at === -1 ? page.values.length : at] = { ...page.values[at], alias, ...variant, value };
    },
    setName(name, variant) {
      calls.push(`name:${variant.culture ?? ''}`);
      page.variants.find((v) => v.culture === variant.culture)!.name = name;
    },
    setTemplate(unique) {
      calls.push('template');
      page.template = unique ? { unique } : null;
    },
    onChange: () => () => undefined,
    mayView: () => true,
    mayEdit: (key) => !options.readOnly?.includes(key),
    isReadOnly: () => false,
    host: new EventTarget(),
  };
  return { editor, page, calls };
}

const rows = (before: unknown, after: unknown) => compareRows(toComparable(before), toComparable(after), FIELDS, english).rows;

describe('restoreInto', () => {
  it('leaves nothing that differs in the language shown and in the shared fields', async () => {
    const { editor, page } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(CAPTURED_OLD, CAPTURED_NOW), english);
    expect(rows(CAPTURED_OLD, page).filter((r) => !r.same)).to.deep.equal([]);
  });

  it('does not touch another language', async () => {
    const { editor, page, calls } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(CAPTURED_OLD, CAPTURED_NOW), english);
    expect(calls.filter((c) => c.endsWith('nl-NL'))).to.deep.equal([]);
    expect(page.values.find((v) => v.alias === 'title' && v.culture === 'nl-NL')!.value).to.equal('Zomerdeals');
  });

  it('does not touch what is the same', async () => {
    const { editor, calls } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(CAPTURED_NOW, CAPTURED_NOW), english);
    expect(calls).to.deep.equal([]);
  });

  it('empties a field the older version did not have, and turns a toggle off', async () => {
    const before = { ...CAPTURED_NOW, values: CAPTURED_NOW.values.filter((v) => v.alias !== 'tags' && v.alias !== 'toggle') };
    const { editor, page } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(before, CAPTURED_NOW), english);
    expect(page.values.find((v) => v.alias === 'tags')!.value).to.equal(undefined);
    expect(page.values.find((v) => v.alias === 'toggle')!.value).to.equal(false);
  });

  it('gives the editor its own copy, which it may freeze or change', async () => {
    const list = rows(CAPTURED_OLD, CAPTURED_NOW);
    const { editor, page } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, list, english);
    const image = list.find((r) => r.alias === 'image')!;
    const held = page.values.find((v) => v.alias === 'image')!.value;
    expect(held).to.deep.equal(image.before);
    expect(held === image.before).to.equal(false);
  });

  it('leaves a field this person may not edit, and says which', async () => {
    const { editor, calls } = editorWith(CAPTURED_NOW, { readOnly: ['p-image'] });
    const result = await restoreInto(editor, rows(CAPTURED_OLD, CAPTURED_NOW), english);
    expect(calls).to.not.include('image:');
    expect(result.readOnly.map((r) => r.alias)).to.deep.equal(['image']);
  });

  it('carries on when one field cannot be set, and says which', async () => {
    const { editor, calls } = editorWith(CAPTURED_NOW, { broken: ['intro'] });
    const result = await restoreInto(editor, rows(CAPTURED_OLD, CAPTURED_NOW), english);
    expect(result.failed.map((r) => r.alias)).to.deep.equal(['intro']);
    expect(calls).to.include('link:');
  });

  it('puts the name and the template back', async () => {
    const before = { ...CAPTURED_OLD, template: { unique: 'old-template' } };
    const { editor, page } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(before, CAPTURED_NOW), english);
    expect(page.variants.map((v) => v.name)).to.deep.equal(['Compare old', 'Vergelijk']);
    expect(page.template).to.deep.equal({ unique: 'old-template' });
  });

  it('keeps the name when the older version had none in this language', async () => {
    const before = { ...CAPTURED_OLD, variants: CAPTURED_OLD.variants.filter((v) => v.culture !== 'en-US') };
    const { editor, page } = editorWith(CAPTURED_NOW);
    await restoreInto(editor, rows(before, CAPTURED_NOW), english);
    expect(page.variants[0].name).to.equal('Compare new');
  });
});
