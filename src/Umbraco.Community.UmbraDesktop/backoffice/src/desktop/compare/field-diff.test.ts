import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { diffFields, sameValue, toComparable } from './field-diff';
import type { UmbraDesktopCompareValue } from './types';

/** One value, with only what a test names set. */
const value = (alias: string, held: unknown, more: Partial<UmbraDesktopCompareValue> = {}): UmbraDesktopCompareValue => ({
  alias,
  editorAlias: 'Umbraco.TextBox',
  culture: null,
  segment: null,
  value: held,
  ...more,
});

/** The fields that differ, as `alias:culture:segment`. */
const differing = (before: UmbraDesktopCompareValue[], after: UmbraDesktopCompareValue[]) =>
  diffFields(before, after)
    .filter((f) => !f.same)
    .map((f) => [f.alias, f.culture, f.segment].filter(Boolean).join(':'));

describe('toComparable', () => {
  it('reads the values, the names and the template of a page', () => {
    const page = toComparable({ values: [value('a', 1)], variants: [{ culture: 'en-US', name: 'Home', state: 'Draft' }], template: { unique: 't' } });
    expect(page.values).to.have.length(1);
    expect(page.names).to.deep.equal([{ culture: 'en-US', segment: null, name: 'Home' }]);
    expect(page.template).to.equal('t');
  });

  it('knows a page without a template from an answer that does not name one', () => {
    expect(toComparable({ values: [], variants: [], template: null }).template).to.equal(null);
    expect(toComparable(CAPTURED_OLD).template).to.equal(undefined);
    expect(toComparable({ values: [], variants: [], template: { id: 't' } }).template).to.equal('t');
  });
});

describe('diffFields', () => {
  it('finds what differs between two versions of a real page, per language', () => {
    expect(differing(toComparable(CAPTURED_OLD).values, toComparable(CAPTURED_NOW).values)).to.deep.equal([
      'title:en-US',
      'title:nl-NL',
      'intro:en-US',
      'body:en-US',
      'image',
      'blocks',
      'grid',
      'tags',
      'toggle',
      'date',
      'number',
      'link',
    ]);
  });

  it('finds nothing between a page and itself, in whatever order it lists its values', () => {
    const page = toComparable(CAPTURED_NOW).values;
    expect(differing(page, [...page].reverse())).to.deep.equal([]);
  });

  it('keeps the fields that are the same, marked as such', () => {
    const fields = diffFields([value('a', 'x'), value('b', 'x')], [value('a', 'x'), value('b', 'y')]);
    expect(fields.map((f) => f.same)).to.deep.equal([true, false]);
  });

  it('finds a field that is only on one side', () => {
    expect(differing([value('gone', 'x')], [value('came', 'y')])).to.deep.equal(['came', 'gone']);
  });

  it('keeps a segment apart from the field without one', () => {
    const base = value('a', 'x');
    expect(differing([base, value('a', 'x', { segment: 'vip' })], [base, value('a', 'y', { segment: 'vip' })])).to.deep.equal(['a:vip']);
  });

  it('holds both values, and the editor even when only one side names it', () => {
    const [field] = diffFields([], [value('a', 'y', { editorAlias: 'Umbraco.TextArea' })]);
    expect(field).to.include({ editorAlias: 'Umbraco.TextArea', before: undefined, after: 'y' });
  });
});

describe('sameValue', () => {
  it('takes a missing value, null, an empty text and an empty list as the same', () => {
    const empty = [undefined, null, '', []];
    for (const a of empty) for (const b of empty) expect(sameValue('Umbraco.Tags', a, b)).to.equal(true);
    expect(sameValue('Umbraco.Tags', undefined, ['a'])).to.equal(false);
  });

  it('takes a toggle that was never set as off', () => {
    expect(sameValue('Umbraco.TrueFalse', undefined, false)).to.equal(true);
    expect(sameValue('Umbraco.TrueFalse', undefined, true)).to.equal(false);
    expect(sameValue('Some.Other', undefined, false)).to.equal(false);
  });

  it('sees no difference in the order of keys or in what the server left empty', () => {
    expect(sameValue('Umbraco.Slider', { from: 1, to: 2 }, { to: 2, from: 1, $type: 'x', extra: null })).to.equal(true);
    expect(sameValue('Umbraco.Slider', { from: 1, to: 2 }, { from: 2, to: 1 })).to.equal(false);
  });

  it('keeps the order of a list, which an editor can see', () => {
    expect(sameValue('Umbraco.Tags', ['a', 'b'], ['b', 'a'])).to.equal(false);
  });

  it('takes a number and its text as the same', () => {
    expect(sameValue('Umbraco.Decimal', '5', 5)).to.equal(true);
  });

  it('takes the same picture picked again as the same', () => {
    const pick = (key: string, more = {}) => [{ key, mediaKey: 'm', mediaTypeAlias: 'Image', crops: [], focalPoint: null, ...more }];
    expect(sameValue('Umbraco.MediaPicker3', pick('1'), pick('2', { mediaTypeAlias: '' }))).to.equal(true);
    expect(sameValue('Umbraco.MediaPicker3', pick('1'), pick('1', { crops: [{ alias: 'wide', width: 2, height: 1, coordinates: null }] }))).to.equal(true);
    expect(sameValue('Umbraco.MediaPicker3', pick('1'), pick('1', { focalPoint: { left: 0.1, top: 0.2 } }))).to.equal(false);
    expect(sameValue('Umbraco.MediaPicker3', pick('1'), pick('1', { mediaKey: 'n' }))).to.equal(false);
  });

  it('looks at where a link goes, not at what Umbraco looked up about the page there', () => {
    const link = { name: 'Home', type: 'document', unique: 'u', url: '/home', published: true, trashed: false, icon: 'icon-home', target: null };
    expect(sameValue('Umbraco.MultiUrlPicker', [link], [{ ...link, url: '/new', published: false, icon: null }])).to.equal(true);
    expect(sameValue('Umbraco.MultiUrlPicker', [link], [{ ...link, unique: 'v' }])).to.equal(false);
    const outside = { name: 'x', type: 'external', unique: null, url: 'https://a.example' };
    expect(sameValue('Umbraco.MultiUrlPicker', [outside], [{ ...outside, url: 'https://b.example' }])).to.equal(false);
  });

  it('takes a cropper without a picture as empty', () => {
    expect(sameValue('Umbraco.ImageCropper', null, { src: '', crops: [{ alias: 'a' }], focalPoint: { left: 0.5, top: 0.5 } })).to.equal(true);
  });

  it('takes a colour the eye dropper rounded as the same, and any other step as a difference', () => {
    // Measured: set to the first, Umbraco's own editor hands back the second.
    expect(sameValue('Umbraco.ColorPicker.EyeDropper', '#112233', '#112131')).to.equal(true);
    expect(sameValue('Umbraco.ColorPicker.EyeDropper', '#112233', '#112633')).to.equal(false);
    expect(sameValue('Umbraco.ColorPicker.EyeDropper', '#112233', undefined)).to.equal(false);
    expect(sameValue('Umbraco.ColorPicker.EyeDropper', '#112233ff', '#11223300')).to.equal(false);
    expect(sameValue('Umbraco.TextBox', '#112233', '#112131')).to.equal(false);
  });

  it('does not count the paragraph the editor adds after a block', () => {
    const body = CAPTURED_NOW.values.find((v) => v.alias === 'body')!.value as { markup: string };
    expect(sameValue('Umbraco.RichText', body, { ...body, markup: `${body.markup}<p></p>` })).to.equal(true);
    expect(sameValue('Umbraco.RichText', null, { markup: '<p></p>', blocks: null })).to.equal(true);
  });

  it('does not count what a block editor keeps but does not show', () => {
    const blocks = CAPTURED_NOW.values.find((v) => v.alias === 'blocks')!.value as { contentData: unknown[] };
    const leftover = { ...blocks, contentData: [...blocks.contentData, { key: 'unused', contentTypeKey: 't', values: [] }] };
    expect(sameValue('Umbraco.BlockList', blocks, leftover)).to.equal(true);
    expect(sameValue('Umbraco.BlockList', undefined, { layout: {}, contentData: [], settingsData: [], expose: [] })).to.equal(true);
  });
});
