import { expect } from '@open-wc/testing';
import { showInEditor } from './show-in-editor';

/**
 * A stand-in for a document's workspace, with the marks and the tags core draws: a name, the workspace's
 * views, the tabs of the page, and only the fields of the tab that is open.
 */
function workspace(options: { view?: 'content' | 'info'; tabs?: string[] } = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = host.attachShadow({ mode: 'open' });
  const make = (tag: string, attributes: Record<string, string>, into: ParentNode, onClick?: () => void) => {
    const element = document.createElement(tag);
    // What core's own elements ask for in the console.
    element.setAttribute('label', tag);
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    // Core's tab has its link inside, and the link is what its router hears.
    if (onClick) {
      const link = document.createElement('a');
      link.addEventListener('click', onClick);
      element.attachShadow({ mode: 'open' }).append(link);
    }
    into.append(element);
    return element;
  };
  const fields: Record<string, string[]> = { root: ['title'], 'tab/search-%26-sharing': ['metaTitle'] };
  const lit: string[] = [];
  const body = document.createElement('div');
  const open = (tab: string) =>
    // Later, as a router that still has to load the view does.
    setTimeout(() => {
      body.querySelectorAll('umb-content-workspace-property').forEach((field) => field.remove());
      for (const alias of fields[tab] ?? []) {
        const field = make('umb-content-workspace-property', { alias }, body);
        field.animate = (() => lit.push(alias)) as never;
      }
    }, 20);
  const openContent = () => {
    body.replaceChildren();
    for (const tab of options.tabs ?? Object.keys(fields)) make('uui-tab', { 'data-mark': `content-tab:${tab}` }, body, () => open(tab));
    open('root');
  };
  const name = make('uui-input', { 'data-mark': 'input:entity-name' }, root);
  name.animate = (() => lit.push('name')) as never;
  make('uui-tab', { 'data-mark': 'workspace:view-link:Umb.WorkspaceView.Document.Info' }, root, () => body.replaceChildren());
  make('uui-tab', { 'data-mark': 'workspace:view-link:Umb.WorkspaceView.Document.Edit' }, root, openContent);
  root.append(body);
  if (options.view !== 'info') openContent();
  return { host, lit, ready: () => new Promise((resolve) => setTimeout(resolve, 40)) };
}

afterEach(() => document.body.replaceChildren());

describe('showInEditor', () => {
  it('lights up a field that is on screen', async () => {
    const { host, lit, ready } = workspace();
    await ready();
    expect(await showInEditor(host, { alias: 'title' })).to.equal(true);
    expect(lit).to.deep.equal(['title']);
  });

  it('lights up the part of a field that has a box on screen, which its own element has not', async () => {
    const { host, lit, ready } = workspace();
    await ready();
    const field = host.shadowRoot!.querySelector('umb-content-workspace-property')!;
    const property = document.createElement('umb-property');
    const layout = document.createElement('umb-property-layout');
    layout.animate = (() => lit.push('layout')) as never;
    property.attachShadow({ mode: 'open' }).append(layout);
    field.attachShadow({ mode: 'open' }).append(property);
    await showInEditor(host, { alias: 'title' });
    expect(lit).to.deep.equal(['layout']);
  });

  it('scrolls the editor and nothing around it, which would push the window out of its frame', async () => {
    const { host, ready } = workspace();
    await ready();
    // A window's frame hides what does not fit, and the browser scrolls that too when it is asked to bring something into view.
    const frame = document.createElement('div');
    frame.style.cssText = 'height: 200px; overflow: hidden;';
    const scroller = document.createElement('div');
    scroller.style.cssText = 'height: 150px; overflow-y: auto; margin-top: 180px;';
    document.body.append(frame);
    frame.append(scroller);
    scroller.append(host);
    const field = host.shadowRoot!.querySelector<HTMLElement>('umb-content-workspace-property')!;
    field.style.cssText = 'display: block; margin: 900px 0; height: 40px;';
    await showInEditor(host, { alias: 'title' });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const [box, view] = [field.getBoundingClientRect(), scroller.getBoundingClientRect()];
    expect(Math.abs(box.top + box.height / 2 - (view.top + view.height / 2)), 'in the middle of the editor').to.be.lessThan(3);
    expect(frame.scrollTop).to.equal(0);
  });

  it('opens the tab the field is on first', async () => {
    const { host, lit, ready } = workspace();
    await ready();
    expect(await showInEditor(host, { alias: 'metaTitle', tab: 'Search & Sharing' })).to.equal(true);
    expect(lit).to.deep.equal(['metaTitle']);
  });

  it('leaves Info for the content first', async () => {
    const { host, lit } = workspace({ view: 'info' });
    expect(await showInEditor(host, { alias: 'metaTitle', tab: 'Search & Sharing' })).to.equal(true);
    expect(lit).to.deep.equal(['metaTitle']);
  });

  it('finds the name, which is above the tabs', async () => {
    const { host, lit } = workspace();
    expect(await showInEditor(host, { alias: undefined })).to.equal(true);
    expect(lit).to.deep.equal(['name']);
  });

  it('gives up on a field that does not come', async () => {
    const { host, lit } = workspace({ tabs: [] });
    expect(await showInEditor(host, { alias: 'gone' }, 80)).to.equal(false);
    expect(lit).to.deep.equal([]);
  });
});
