import { expect } from '@open-wc/testing';
import { rangesOf } from './highlight';
import type { UmbraDesktopTextPart } from '../text-diff';

/** What an editor drew, as markup. */
function drawn(markup: string): HTMLElement {
  const element = document.createElement('div');
  element.innerHTML = markup;
  return element;
}

const parts = (...list: Array<[UmbraDesktopTextPart['kind'], string]>): UmbraDesktopTextPart[] => list.map(([kind, text]) => ({ kind, text }));
const said = (element: HTMLElement, list: UmbraDesktopTextPart[]) => rangesOf(element, list).map((range) => range.toString());

describe('rangesOf', () => {
  it('finds the words that differ in what the editor drew', () => {
    const element = drawn('<p>We start on <b>Friday</b>, at noon.</p>');
    expect(said(element, parts(['same', 'We start on '], ['removed', 'Friday'], ['added', 'Monday'], ['same', ', at noon.']))).to.deep.equal(['Friday']);
  });

  it('is not thrown off by white space, which an editor draws its own way', () => {
    const element = drawn('<ul>\n  <li><p>One</p></li>\n  <li><p>Two&nbsp;three</p></li>\n</ul>');
    expect(said(element, parts(['same', 'One\nTwo '], ['removed', 'three']))).to.deep.equal(['three']);
  });

  it('marks a stretch over two paragraphs as one range from the first letter to the last', () => {
    const element = drawn('<p>One two</p><p>three four</p>');
    const [range] = rangesOf(element, parts(['same', 'One '], ['removed', 'two\nthree'], ['same', ' four']));
    expect([range.startContainer.textContent, range.startOffset, range.endContainer.textContent, range.endOffset]).to.deep.equal(['One two', 4, 'three four', 5]);
  });

  it('marks nothing when the editor drew another text than was compared', () => {
    expect(said(drawn('<p>Something else</p>'), parts(['removed', 'One']))).to.deep.equal([]);
  });
});
