import { expect } from '@open-wc/testing';
import { standIn } from './stand-in';

/** Something of ours where a block stands in a rich text. */

/** A block as core draws it: an element with a shadow root of its own. */
function block(key: string, tag = 'umb-rte-block') {
  const element = document.createElement(tag);
  element.setAttribute('data-content-key', key);
  if (!element.shadowRoot) element.attachShadow({ mode: 'open' }).innerHTML = '<div>core</div>';
  return element;
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let host: HTMLElement;
beforeEach(() => document.body.append((host = document.createElement('div'))));
afterEach(() => host.remove());

describe('standing in for a block', () => {
  it('waits for the block to be drawn, and keeps what happens in it from the editor', async () => {
    const ours = document.createElement('button');
    const giveBack = standIn(host, new Map([['a', ours]]), () => undefined);
    await pause(80);
    const drawn = block('a');
    host.append(drawn);
    await pause(120);
    expect(ours.getRootNode()).to.equal(drawn.shadowRoot);
    let heard = 0;
    host.addEventListener('mousedown', () => heard++);
    ours.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
    expect(heard).to.equal(0);
    giveBack();
    expect(drawn.shadowRoot!.contains(ours)).to.equal(false);
    expect(drawn.shadowRoot!.adoptedStyleSheets).to.have.length(0);
  });

  it('finds the right one of two blocks that show the same item of the Library', async () => {
    const [first, second] = ['p', 'q'].map((key) => {
      const element = block('item');
      element.setAttribute('data-key', key);
      host.append(element);
      return element;
    });
    const ours = document.createElement('div');
    standIn(host, new Map([['q/item', ours]]), () => undefined);
    expect(second.shadowRoot!.contains(ours)).to.equal(true);
    expect(first.shadowRoot!.childElementCount).to.equal(1);
  });

  it('says which blocks the editor does not draw, so they can be shown another way', async () => {
    host.append(block('a'));
    const missing: string[][] = [];
    const elements = new Map(['a', 'b'].map((key) => [key, document.createElement('div')]));
    standIn(host, elements, (keys) => missing.push(keys), 100);
    await pause(250);
    expect(missing).to.deep.equal([['b']]);
  });
});
