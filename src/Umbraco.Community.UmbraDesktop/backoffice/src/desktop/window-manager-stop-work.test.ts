import { expect } from '@open-wc/testing';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';
import { UMB_MODAL_MANAGER_CONTEXT } from '@umbraco-cms/backoffice/modal';
import { HOSTILE_NAME, expectNameShownAsText } from './confirm-content.test-helper.js';
import en from './localization/en.js';
import type { UmbraDesktopWindow } from './types.js';
import { UmbraDesktopWindowManagerContext } from './window-manager.context.js';

// The real English strings: a bare test page has no localization registered, and a term with an
// argument would come back as its key, without the caption this test is about.
umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

/** A manager whose real stop-work question a test can ask directly. */
class StopWorkProbeManager extends UmbraDesktopWindowManagerContext {
  /**
   * Ask the real question about a window.
   * @param w The window.
   * @returns What the question answered.
   */
  ask(w: UmbraDesktopWindow): Promise<boolean> {
    return this._askToStopWork(w);
  }
}

/**
 * The stop-work question names the work in flight by its caption, and an app's caption can carry
 * names somebody else chose: the Media add-on's transfers say which item moves into which folder.
 * Core's confirm renders string content as HTML, so the caption must reach it as text.
 */
it('names the work in flight as text when it asks whether to stop it', async () => {
  const wrapper = document.createElement('div');
  wrapper.lang = 'en';
  document.body.appendChild(wrapper);
  const asked: Array<{ content: unknown }> = [];
  const modals = new UmbContextProvider(wrapper, UMB_MODAL_MANAGER_CONTEXT, {
    open: (_host: unknown, _token: unknown, args: { data: { content: unknown } }) => {
      asked.push(args.data);
      return { onSubmit: () => Promise.reject(new Error('cancelled')) };
    },
    getHostElement: () => wrapper,
  } as never);
  modals.hostConnected();
  const host = new UmbElementControllerHost(wrapper);
  host.hostConnected();
  const manager = new StopWorkProbeManager(host);
  try {
    for (const dirty of [false, true]) {
      const busy = { dirty, progress: { state: 'indeterminate', completed: 0, failed: 0, label: HOSTILE_NAME } } as unknown as UmbraDesktopWindow;
      expect(await manager.ask(busy)).to.equal(false);
      expectNameShownAsText(asked[asked.length - 1].content, HOSTILE_NAME);
    }
  } finally {
    host.destroy();
    modals.destroy();
    wrapper.remove();
  }
});
