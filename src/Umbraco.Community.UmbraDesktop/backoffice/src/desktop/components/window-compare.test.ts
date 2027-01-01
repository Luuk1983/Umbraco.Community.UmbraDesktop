import { expect } from '@open-wc/testing';
import './window.element.js';
import type { UmbraDesktopWindowElement } from './window.element.js';
import type { UmbraDesktopWindowPathElement } from './window-path.element.js';
import type { UmbraDesktopApp } from '../types.js';
import { UMBRADESKTOP_COMPARE_APP_ALIAS } from '../compare/compare-model.js';
import { UMBRADESKTOP_PREVIEW_APP_ALIAS } from '../preview/preview-model.js';
import { UmbraDesktopWindowManagerContext } from '../window-manager.context.js';
import { UMBRADESKTOP_WINDOW_MANAGER_CONTEXT } from '../window-manager.context-token.js';
import { attachedKind } from '../window-group.js';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { DocumentVersionService } from '@umbraco-cms/backoffice/external/backend-api';

/**
 * The window's side of Compare (#246): it offers the button for a document that has been saved, and
 * opens, closes and names the pane. The frame loads a real same-origin route, so its address is a
 * document's; a plain element with core's context stands in for the workspace inside it.
 */

const TIMEOUT_MS = 20_000;
const GUID = 'ca4249ed-2b23-4337-b522-63cabe5587d1';
const EDIT = `/umbraco/section/content/workspace/document/edit/${GUID}/en-US`;
const CREATE = `/umbraco/section/content/workspace/document/create/parent/document-root/null/${GUID}`;

/** A page as last saved, of which something is live. */
const LIVE = { variants: [{ culture: 'en-US', state: 'Published' }] };

let cleanup: Array<() => void> = [];
afterEach(() => {
  cleanup.forEach((dispose) => dispose());
  cleanup = [];
});

/** A desk with one Content window on a route, whose frame has a document workspace in it. */
async function desk(url: string, saved: unknown = LIVE) {
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'position:fixed; left:0; top:0; width:1600px; height:900px;';
  document.body.append(wrapper);
  const host = new UmbElementControllerHost(wrapper);
  const manager = new UmbraDesktopWindowManagerContext(host);
  new UmbContextProvider(wrapper, UMBRADESKTOP_WINDOW_MANAGER_CONTEXT, manager).hostConnected();
  manager.clampToBounds({ w: 1600, h: 900 });
  const app: UmbraDesktopApp = {
    alias: 'content',
    name: 'Content',
    icon: 'icon-document',
    content: { kind: 'iframe', url },
    chromeProfile: 'full-section',
    defaultSize: { w: 700, h: 500 },
    minSize: { w: 600, h: 300 },
  };
  manager.open(app);
  const { id } = manager.getWindows()[0];
  manager.move(id, 20, 20);
  const element = document.createElement('umbradesktop-window') as UmbraDesktopWindowElement;
  const read = () => manager.getWindows().find((w) => w.id === id)!;
  element.window = read();
  wrapper.append(element);
  cleanup.push(() => {
    host.destroy();
    wrapper.remove();
  });
  const iframe = () => element.renderRoot.querySelector('iframe.body') as HTMLIFrameElement;
  await until(() => iframe()?.contentWindow?.location.pathname === url && iframe().contentDocument?.readyState === 'complete');
  await new Promise((resolve) => setTimeout(resolve, 50));
  provideWorkspace(iframe(), saved);
  await until(() => manager.subjectsOf(id).length > 0);
  const path = () => element.renderRoot.querySelector('umbradesktop-window-path') as UmbraDesktopWindowPathElement;
  const update = async () => {
    element.window = read();
    await element.updateComplete;
  };
  await update();
  return { manager, id, path, update, press: (kind: string, floating = false) => path().dispatchEvent(new CustomEvent(`umbradesktop-path-${kind}`, { detail: { floating } })) };
}

/** Put a document workspace in the frame, the way core announces one. */
function provideWorkspace(iframe: HTMLIFrameElement, saved: unknown) {
  const doc = iframe.contentDocument!;
  const state = (value: unknown) => ({ subscribe: (next: (v: unknown) => void) => (next(value), { unsubscribe: () => undefined }) });
  const workspace = {
    requestSubmit: () => Promise.resolve(),
    reload: () => Promise.resolve(),
    data: state({}),
    persistedData: state(saved),
    unique: state(GUID),
    entityType: state('document'),
  };
  const provider = doc.createElement('div');
  provider.addEventListener('umb:context-request', (e) => {
    const request = e as Event & { contextAlias: string; callback: (instance: unknown) => boolean };
    if (request.contextAlias === 'UmbWorkspaceContext') request.callback(workspace);
  });
  doc.body.append(provider);
  provider.dispatchEvent(Object.assign(new Event('umb:context-provide', { bubbles: true, composed: true }), { contextAlias: 'UmbWorkspaceContext' }));
}

async function until(test: () => boolean) {
  for (let tries = 0; tries < 200; tries++) {
    try {
      if (test()) return;
    } catch {
      // A frame that is still navigating.
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

it('offers Compare for a saved document', async function () {
  this.timeout(TIMEOUT_MS);
  const { path } = await desk(EDIT);
  expect(path().comparable).to.equal(true);
});

it('says there is nothing to compare with for a page that was never published', async function () {
  this.timeout(TIMEOUT_MS);
  const real = DocumentVersionService.getDocumentVersion;
  DocumentVersionService.getDocumentVersion = (async () => ({ data: { total: 1, items: [] } })) as never;
  cleanup.push(() => (DocumentVersionService.getDocumentVersion = real));
  const { path, update } = await desk(EDIT, { variants: [{ culture: 'en-US', state: 'Draft' }] });
  await until(() => path().compareNothing);
  await update();
  expect([path().comparable, path().compareNothing]).to.deep.equal([true, true]);
  const live = await desk(EDIT);
  expect(live.path().compareNothing).to.equal(false);
});

it('does not offer it for a document that has never been saved', async function () {
  this.timeout(TIMEOUT_MS);
  const { path } = await desk(CREATE);
  expect(path().comparable).to.equal(false);
});

it('opens the pane for the document in the frame, and says so to the strip', async function () {
  this.timeout(TIMEOUT_MS);
  const { manager, id, path, update, press } = await desk(EDIT);
  press('compare');
  const open = attachedKind(manager.getWindows(), id, UMBRADESKTOP_COMPARE_APP_ALIAS);
  expect(open?.kind).to.equal('pane');
  const { content } = (open as { pane: { app: UmbraDesktopApp } }).pane.app;
  expect((content as { props: unknown }).props).to.deep.equal({ ownerId: id, unique: GUID });
  await update();
  expect([path().compareActive, path().compareDocked]).to.deep.equal([true, true]);
});

it('opens a window on Shift-click, and closes it when pressed again', async function () {
  this.timeout(TIMEOUT_MS);
  const { manager, id, path, update, press } = await desk(EDIT);
  press('compare', true);
  expect(attachedKind(manager.getWindows(), id, UMBRADESKTOP_COMPARE_APP_ALIAS)?.kind).to.equal('window');
  await update();
  expect([path().compareActive, path().compareDocked]).to.deep.equal([true, false]);
  press('compare');
  expect(attachedKind(manager.getWindows(), id, UMBRADESKTOP_COMPARE_APP_ALIAS)).to.equal(undefined);
});

it('sits beside an open preview', async function () {
  this.timeout(TIMEOUT_MS);
  const { manager, id, press } = await desk(EDIT);
  press('preview');
  press('compare');
  expect(attachedKind(manager.getWindows(), id, UMBRADESKTOP_PREVIEW_APP_ALIAS)).to.not.equal(undefined);
  expect(attachedKind(manager.getWindows(), id, UMBRADESKTOP_COMPARE_APP_ALIAS)).to.not.equal(undefined);
});
