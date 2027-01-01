import { expect } from '@open-wc/testing';
import en from '../../localization/en.js';
import type { UmbraDesktopCompareLookup } from '../lookup';
import './value.element.js';
import type { UmbraDesktopCompareValueElement } from './value.element.js';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';

/** One value of the other version: that one only, looking the way it looked, with what differs marked in it. */

umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  general_yes: 'Yes',
  general_no: 'No',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

before(() => {
  customElements.define(
    'umbradesktop-test-value-editor',
    class extends HTMLElement {
      set value(value: unknown) {
        const markup = (value as { markup?: string } | undefined)?.markup;
        this.innerHTML = markup === undefined ? '' : `<div contenteditable="false">${markup}</div>`;
        if (markup === undefined) this.textContent = `editor(${JSON.stringify(value)})`;
      }
    },
  );
  umbExtensionsRegistry.register({ type: 'propertyEditorUi', alias: 'Test.Value', name: 'x', elementName: 'umbradesktop-test-value-editor', meta: { label: 'x', icon: 'x', group: 'x', supportsReadOnly: true } } as never);
});

const TYPES: Record<string, { name: string; icon?: string; fields: Array<{ alias: string; key: string; label: string; dataTypeKey?: string; variesByCulture: boolean; variesBySegment: boolean }> }> = {
  quote: { name: 'Quote', icon: 'icon-quote', fields: ['text', 'by'].map((alias) => ({ alias, key: `q-${alias}`, label: `The ${alias}`, variesByCulture: false, variesBySegment: false })) },
};

/** An element with a value in it. */
async function mount(props: Partial<UmbraDesktopCompareValueElement>, lookup: Partial<UmbraDesktopCompareLookup> = {}) {
  const wrapper = document.createElement('div');
  wrapper.lang = 'en';
  document.body.append(wrapper);
  const element = document.createElement('umbradesktop-compare-value') as UmbraDesktopCompareValueElement;
  const all: UmbraDesktopCompareLookup = {
    typeOf: (key) => TYPES[key],
    editorOf: () => undefined,
    languageName: (culture) => culture,
    formatDate: (date) => `<${date.getDate()}-${date.getMonth() + 1}>`,
    hasSummary: () => false,
    mayView: () => true,
    fileExists: async () => true,
    onlyChanges: false,
    libraryItem: () => undefined,
    ...lookup,
  };
  Object.assign(element, { lookup: all, editorAlias: 'Umbraco.TextBox' }, props);
  wrapper.append(element);
  await new Promise((resolve) => setTimeout(resolve, 150));
  return element;
}
afterEach(() => document.body.replaceChildren());

/** All text on screen, through the shadow roots, without what is only read out. */
function text(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeName === 'STYLE' || (node as Element).className === 'spoken') return '';
  const root = (node as Element).shadowRoot;
  return [...(root ? [root] : []), ...node.childNodes].map(text).join(' ').replace(/\s+/g, ' ').trim();
}
/** Everything that matches, through the shadow roots. */
function all(root: ParentNode, selector: string): Element[] {
  return [...root.querySelectorAll('*')].flatMap((e) => [...(e.matches(selector) ? [e] : []), ...(e.shadowRoot ? all(e.shadowRoot, selector) : [])]);
}
const marks = (element: Element) => all(element.shadowRoot!, 'mark').map(text);

describe('a value of the other version', () => {
  it('shows the older text only, with the words that differ marked', async () => {
    const element = await mount({ older: 'We start on Friday', newer: 'We start on Monday morning' });
    expect(text(element)).to.equal('We start on Friday');
    expect(marks(element)).to.deep.equal(['Friday']);
    expect(all(element.shadowRoot!, 'mark .spoken'), 'said in words as well').to.have.length(1);
  });

  it('marks words and not the space beside them', async () => {
    const element = await mount({ older: 'I love this shop very much', newer: 'I love this shop' });
    const mark = all(element.shadowRoot!, 'mark')[0];
    expect(mark.lastChild!.textContent).to.equal('very much');
    expect(text(element)).to.equal('I love this shop very much');
  });

  it('marks nothing in a text that only got longer: those words are not in this version', async () => {
    const element = await mount({ older: 'Summer', newer: 'Summer deals' });
    expect(text(element)).to.equal('Summer');
    expect(marks(element)).to.deep.equal([]);
  });

  it('shows anything else in its own editor, the older one only', async () => {
    const element = await mount({ editorAlias: 'X', dataTypeKey: 'd', older: 5, newer: 7 }, { editorOf: () => ({ uiAlias: 'Test.Value', config: [] }) });
    expect(text(element)).to.equal('editor(5)');
  });

  it('says empty rather than drawing an empty editor', async () => {
    const element = await mount({ editorAlias: 'X', dataTypeKey: 'd', older: undefined, newer: 7 }, { editorOf: () => ({ uiAlias: 'Test.Value', config: [] }) });
    expect(text(element)).to.equal('Empty');
  });

  it('puts a value in words when its editor is not there, and never shows stored data', async () => {
    expect(text(await mount({ editorAlias: 'Umbraco.TrueFalse', older: true, newer: false }))).to.equal('Yes');
    expect(text(await mount({ editorAlias: 'Umbraco.DateTime', older: '2026-12-12 00:00:00', newer: undefined }))).to.equal('<12-12>');
    expect(text(await mount({ editorAlias: 'X', older: ['a', 'b'], newer: [] }))).to.equal('a, b');
    expect(text(await mount({ editorAlias: 'X', older: { secret: 1 }, newer: undefined }))).to.equal('Unknown');
  });

  it('says so when an uploaded file of the other version is gone', async () => {
    const element = await mount({ editorAlias: 'X', older: { src: '/media/x/gone.pdf' }, newer: undefined }, { fileExists: async () => false });
    expect(text(element)).to.contain('The file "gone.pdf" no longer exists.');
  });

  it('shows a rich text in its own editor, and marks the words in there', async () => {
    const rich = (markup: string) => ({ markup, blocks: undefined });
    const element = await mount(
      { editorAlias: 'Umbraco.RichText', dataTypeKey: 'd', older: rich('<p>We start on <b>Friday</b></p>'), newer: rich('<p>We start on <b>Monday</b></p>') },
      { editorOf: () => ({ uiAlias: 'Test.Value', config: [] }) },
    );
    expect(all(element.shadowRoot!, 'b')).to.have.length(1);
    const lit = [...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('umbradesktop-compare')!].map(String);
    expect(lit).to.include('Friday');
    element.remove();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('umbradesktop-compare')!]).to.have.length(0);
  });

  it('says what changed in a rich text when the words are the same', async () => {
    const element = await mount({ editorAlias: 'Umbraco.RichText', older: { markup: '<p>Same</p>' }, newer: { markup: '<p><b>Same</b></p>' } });
    expect(text(element)).to.equal('Same Formatting changed');
  });
});

describe('blocks of the other version', () => {
  const block = (key: string, words: string, by = 'Anna') => ({ key, contentTypeKey: 'quote', values: [{ alias: 'text', editorAlias: 'Umbraco.TextBox', value: words }, { alias: 'by', editorAlias: 'Umbraco.TextBox', value: by }] });
  const list = (...held: ReturnType<typeof block>[]) => ({ layout: { 'Umbraco.BlockList': held.map(({ key }) => ({ contentKey: key })) }, contentData: held, settingsData: [], expose: [] });
  const labelled = { editorOf: () => ({ uiAlias: 'Test.Value', config: [{ alias: 'blocks', value: [{ contentElementTypeKey: 'quote', label: 'A quote' }] }] }) };
  const older = list(block('a', 'First'), block('b', 'We love it'), block('gone', 'Last'));
  const newer = list(block('a', 'First'), block('b', 'I love it'), block('new', 'Brand new'));

  /** Press the block that differs in both versions. */
  async function open(element: Element, words: string) {
    (all(element.shadowRoot!, '.block.differs summary')[0] as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(text(element)).to.contain(words);
  }

  it('lists every block, and marks the ones that differ', async () => {
    const element = await mount({ editorAlias: 'Umbraco.BlockList', older, newer });
    const blocks = all(element.shadowRoot!, '.block');
    expect(blocks.map((b) => b.classList.contains('differs'))).to.deep.equal([false, true, false, true]);
    expect(blocks.map((b) => b.classList.contains('ghost'))).to.deep.equal([false, false, true, false]);
    expect(text(blocks[3])).to.contain('Not in your editor');
    expect(text(blocks[2])).to.equal('“ Quote ” is only in your editor');
    expect(text(element), 'nothing of yours').to.not.contain('Brand new');
  });

  it('opens one when it is pressed, with the words marked', async () => {
    const element = await mount({ editorAlias: 'Umbraco.BlockList', older, newer });
    expect(all(element.shadowRoot!, 'details[open]')).to.have.length(0);
    await open(element, 'We love it');
    expect(marks(element)).to.deep.equal(['We']);
    expect(text(element)).to.contain('The by Anna');
  });

  it('leaves out the fields of a block that are the same when only the changes are shown', async () => {
    const element = await mount({ editorAlias: 'Umbraco.BlockList', older, newer }, { onlyChanges: true });
    await open(element, 'We love it');
    expect(text(element)).to.contain('The text').and.to.not.contain('The by');
  });

  it('calls a block what the page calls it', async () => {
    const element = await mount({ editorAlias: 'Umbraco.BlockList', dataTypeKey: 'd', older, newer }, labelled);
    const [name] = all(element.shadowRoot!, '.block umb-ufm-render') as Array<Element & { markdown: string; value: unknown }>;
    expect(name.markdown).to.equal('A quote');
    expect(name.value).to.deep.include({ text: 'First', by: 'Anna' });
  });

  it('calls a block from the Library by the name of its item, and has nothing in it to open', async () => {
    const shared = (...items: string[]) => ({ ...list(), layout: { 'Umbraco.BlockList': items.map((key) => ({ key: `p-${key}`, contentKey: key, isExternalContent: true })) } });
    const libraryItem = (key: string) => (key === 'gone' ? undefined : { name: `Item ${key}`, icon: 'icon-quote' });
    const element = await mount({ editorAlias: 'Umbraco.BlockList', older: shared('one', 'gone'), newer: shared('two', 'gone') }, { libraryItem });
    const blocks = all(element.shadowRoot!, '.block');
    expect(blocks.map(text)).to.deep.equal(['“ Item two ” is only in your editor', 'Item one Not in your editor', 'Library item']);
    expect(all(element.shadowRoot!, 'details')).to.have.length(0);
  });

  it('leaves out a field this person may not see', async () => {
    const element = await mount({ editorAlias: 'Umbraco.BlockList', older, newer }, { mayView: (key) => key !== 'q-text' });
    for (const summary of all(element.shadowRoot!, 'summary') as HTMLElement[]) summary.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(text(element)).to.not.contain('love it');
  });
});

describe('blocks in a rich text of the other version', () => {
  const block = (key: string, words: string) => ({ key, contentTypeKey: 'quote', values: [{ alias: 'text', editorAlias: 'Umbraco.TextBox', value: words }] });
  /** A rich text with blocks in it. One that stands in a line of text is another element in core. */
  const rich = (...held: Array<ReturnType<typeof block> & { inline?: boolean }>) => ({
    markup: `<p>Text</p>${held.map(({ key, inline }) => `<umb-rte-block${inline ? '-inline' : ''} data-content-key="${key}"></umb-rte-block${inline ? '-inline' : ''}>`).join('')}`,
    blocks: { layout: { 'Umbraco.RichText': held.map(({ key }) => ({ contentKey: key })) }, contentData: held.map(({ key, contentTypeKey, values }) => ({ key, contentTypeKey, values })), settingsData: [], expose: [] },
  });
  const inEditor = { editorOf: (key: string | undefined) => (key === 'd' ? { uiAlias: 'Test.Value', config: [] } : undefined) };
  const show = (older: unknown, newer: unknown, lookup: Partial<UmbraDesktopCompareLookup> = inEditor) =>
    mount({ editorAlias: 'Umbraco.RichText', dataTypeKey: 'd', older, newer }, lookup);
  /** The comparison of a block where the block itself stands. */
  const inPlace = (element: Element, key: string) => all(element.shadowRoot!, `umb-rte-block[data-content-key="${key}"]`)[0]?.shadowRoot?.querySelector<HTMLElement>('umbradesktop-compare-blocks');
  /** What is listed under the text. */
  const listed = (element: Element) => element.shadowRoot!.querySelector('umbradesktop-compare-blocks');

  before(() => {
    if (customElements.get('umb-rte-block')) return;
    customElements.define(
      'umb-rte-block',
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<div>core</div>';
        }
      },
    );
  });

  it('opens a block that differs where it stands, and lists it nowhere else', async () => {
    const element = await show(rich(block('a', 'First'), block('b', 'We love it')), rich(block('a', 'First'), block('b', 'I love it')));
    const place = inPlace(element, 'b')!;
    expect(all(place.shadowRoot!, '.block.differs')).to.have.length(1);
    expect(getComputedStyle(place.parentNode!.querySelector('div')!).display, 'instead of what core draws').to.equal('none');
    expect(inPlace(element, 'a'), 'one that is the same is left to core').to.equal(null);
    expect(listed(element)).to.equal(null);
    (all(place.shadowRoot!, 'summary')[0] as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(all(place.shadowRoot!, 'mark').map(text)).to.deep.equal(['We']);
  });

  it('keeps a block open while something else is typed', async () => {
    const older = rich(block('b', 'We love it'));
    const element = await show(older, rich(block('b', 'I love it')));
    (all(inPlace(element, 'b')!.shadowRoot!, 'summary')[0] as HTMLElement).click();
    element.newer = rich(block('b', 'You love it'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(all(inPlace(element, 'b')!.shadowRoot!, 'details[open]')).to.have.length(1);
  });

  it('gives the block back to core once it is the same', async () => {
    const older = rich(block('b', 'We love it'));
    const element = await show(older, rich(block('b', 'I love it')));
    element.newer = older;
    element.same = true;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(inPlace(element, 'b')).to.equal(null);
  });

  it('marks a block from the Library where it stands', async () => {
    const shared = (key: string) => ({
      markup: `<p>Text</p><umb-rte-block data-key="p" data-content-key="${key}"></umb-rte-block>`,
      blocks: { layout: { 'Umbraco.RichText': [{ key: 'p', contentKey: key, isExternalContent: true }] }, contentData: [], settingsData: [], expose: [] },
    });
    const element = await show(shared('one'), shared('two'), { ...inEditor, libraryItem: (key) => ({ name: `Item ${key}` }) });
    expect(text(inPlace(element, 'one')!)).to.equal('Item one Not in your editor');
    expect(text(listed(element)!)).to.equal('“ Item two ” is only in your editor');
  });

  it('lists under the text what has no place of its own in it', async () => {
    const added = await show(rich(block('a', 'First')), rich(block('a', 'First'), block('new', 'Brand new')));
    expect(text(listed(added)!)).to.equal('“ Quote ” is only in your editor');
    const inLine = await show(rich({ ...block('a', 'First'), inline: true }), rich({ ...block('a', 'Other'), inline: true }));
    expect(all(listed(inLine)!.shadowRoot!, '.block.differs')).to.have.length(1);
    const words = await show(rich(block('a', 'First')), rich(block('a', 'Other')), {});
    expect(all(listed(words)!.shadowRoot!, '.block.differs'), 'without an editor').to.have.length(1);
  });
});
