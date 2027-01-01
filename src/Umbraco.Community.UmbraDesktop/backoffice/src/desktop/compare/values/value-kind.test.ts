import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from '../captured-page.test-helper';
import { asWords, valueKind } from './value-kind';

const held = (page: typeof CAPTURED_NOW | typeof CAPTURED_OLD, alias: string) => page.values.find((v) => v.alias === alias)!;
/** The editors Umbraco has a summary for, as far as these tests need them. */
const core = (alias: string) =>
  ['Umbraco.MediaPicker3', 'Umbraco.MultiUrlPicker', 'Umbraco.TrueFalse', 'Umbraco.BlockList', 'Umbraco.RichText', 'Umbraco.Tags', 'Umbraco.MarkdownEditor', 'Umbraco.Plain.String', 'Umbraco.ContentPicker'].includes(alias);
const KEY = 'abe13eeb-3216-4420-8f75-a231e5ebdc3c';

describe('valueKind', () => {
  it('has a way to show every field of a real page', () => {
    const kinds = Object.fromEntries(
      ['title', 'intro', 'body', 'image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link'].map((alias) => [
        alias,
        valueKind(held(CAPTURED_NOW, alias).editorAlias, held(CAPTURED_OLD, alias).value, held(CAPTURED_NOW, alias).value, core),
      ]),
    );
    expect(kinds).to.deep.equal({
      title: 'text',
      intro: 'text',
      body: 'rich',
      image: 'summary',
      blocks: 'blocks',
      grid: 'blocks',
      tags: 'words',
      toggle: 'toggle',
      date: 'date',
      number: 'words',
      link: 'summary',
    });
  });

  it('compares Markdown and code as text, where Umbraco only has a tick', () => {
    expect(valueKind('Umbraco.MarkdownEditor', '# a', '# b', core)).to.equal('text');
    expect(valueKind('Umbraco.Plain.String', 'let a', undefined, core)).to.equal('text');
  });

  it('knows a value by the side that has one', () => {
    expect(valueKind('Umbraco.RichText', null, { markup: '<p>x</p>' }, core)).to.equal('rich');
    expect(valueKind('Umbraco.TextBox', undefined, 'x', core)).to.equal('text');
  });

  it('never shows stored data', () => {
    const stored = ['{"a":1}', '[{"a":1}]', KEY, `${KEY},${KEY}`, `umb://document/${KEY.replace(/-/g, '')}`, { some: 'thing' }, [{ some: 'thing' }], [KEY], ['{"a":1}']];
    for (const value of stored) {
      expect(valueKind('Some.Package', value, undefined, core), JSON.stringify(value)).to.equal('unknown');
      expect(valueKind('Some.Package', 'words', value, core), JSON.stringify(value)).to.equal('unknown');
    }
    expect(valueKind('Umbraco.TextBox', '{"a":1}', 'x', core)).to.equal('unknown');
    expect(valueKind('Some.Package', '<p>Text</p>', 'x', core)).to.equal('unknown');
  });

  it('shows plain values of an unknown editor as they are', () => {
    expect(valueKind('Some.Package', 'red', 'blue', core)).to.equal('words');
    expect(valueKind('Some.Package', 4, 5, core)).to.equal('words');
    expect(valueKind('Some.Package', ['a'], ['a', 'b'], core)).to.equal('words');
  });

  it('takes a package’s own summary before the plain value', () => {
    expect(valueKind('Some.Package', 'red', 'blue', (alias) => alias === 'Some.Package')).to.equal('summary');
  });

  it('shows a colour by its name', () => {
    expect(valueKind('Umbraco.ColorPicker', { value: 'ff0000', label: 'Red' }, null, () => true)).to.equal('colour');
    expect(valueKind('Umbraco.ColorPicker.EyeDropper', '#ff0000', '#00ff00', () => true)).to.equal('colour');
  });
});

describe('valueKind with the editor at hand', () => {
  const kind = (ui: string, before: unknown, after: unknown, alias = 'Umbraco.Any') => valueKind(alias, before, after, core, ui);

  it('shows a value in its own editor, whatever Umbraco has a summary for', () => {
    expect(kind('Umb.PropertyEditorUi.MediaPicker', [{ mediaKey: KEY }], undefined, 'Umbraco.MediaPicker3')).to.equal('editor');
    expect(kind('Umb.PropertyEditorUi.Toggle', false, true, 'Umbraco.TrueFalse')).to.equal('editor');
    expect(kind('Umb.PropertyEditorUi.DatePicker', '2026-12-01', '2026-12-02', 'Umbraco.DateTime')).to.equal('editor');
    expect(kind('My.Package.Ui', { stored: 1 }, { stored: 2 }, 'Umbraco.Plain.Json')).to.equal('editor');
  });

  it('keeps text and blocks to a way that shows what changed in them', () => {
    expect(kind('Umb.PropertyEditorUi.TextBox', 'a', 'b', 'Umbraco.TextBox')).to.equal('text');
    expect(kind('Umb.PropertyEditorUi.CodeEditor', 'a', 'b', 'Umbraco.Plain.String')).to.equal('text');
    expect(kind('Umb.PropertyEditorUi.Tiptap', { markup: '<p>a</p>' }, null, 'Umbraco.RichText')).to.equal('rich');
    expect(kind('Umb.PropertyEditorUi.BlockList', held(CAPTURED_OLD, 'blocks').value, null, 'Umbraco.BlockList')).to.equal('blocks');
  });

  it('goes by the editor on screen, not by how it stores: a package may keep a choice as text', () => {
    expect(kind('My.Package.IconPicker', 'icon-home', 'icon-user', 'Umbraco.TextBox')).to.equal('editor');
  });

  it('leaves text that looks like stored data to the editor it was typed in', () => {
    expect(kind('Umb.PropertyEditorUi.TextBox', '{"a":1}', 'x', 'Umbraco.TextBox')).to.equal('editor');
  });
});

describe('asWords', () => {
  it('writes a list with commas', () => {
    expect(asWords(['summer', 'beach'])).to.equal('summer, beach');
    expect(asWords(5)).to.equal('5');
    expect(asWords(undefined)).to.equal('');
  });
});
