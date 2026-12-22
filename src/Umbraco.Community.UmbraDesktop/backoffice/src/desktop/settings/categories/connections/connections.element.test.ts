import { expect } from '@open-wc/testing';
import { UmbraDesktopService } from '../../../../api/sdk.gen';
import { markClientReady } from '../../../boot/client-ready.js';
import { HOSTILE_NAME, expectNameShownAsText } from '../../../confirm-content.test-helper.js';
import en from '../../../localization/en.js';
import './connections.element.js';
import type { UmbraDesktopSettingsConnectionsElement } from './connections.element.js';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';
import { UMB_MODAL_MANAGER_CONTEXT } from '@umbraco-cms/backoffice/modal';

umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

/** Core's confirm renders string content as HTML, so a connection's name must reach it as text. */
it('names the connection as text when it asks whether to remove it', async () => {
  const real = UmbraDesktopService.getConnections;
  UmbraDesktopService.getConnections = (() =>
    Promise.resolve({
      data: [{ id: '1', name: HOSTILE_NAME, baseUrl: 'https://a.example.com', colour: '#000000', clientId: 'a', hasClientSecret: true }],
    })) as never;
  // The list waits for the package's API client, which the entry point configures in a real backoffice.
  markClientReady();
  const wrapper = document.createElement('div');
  wrapper.lang = 'en';
  document.body.append(wrapper);
  const asked: Array<{ content: unknown }> = [];
  const modals = new UmbContextProvider(wrapper, UMB_MODAL_MANAGER_CONTEXT, {
    open: (_host: unknown, _token: unknown, args: { data: { content: unknown } }) => {
      asked.push(args.data);
      return { onSubmit: () => Promise.reject(new Error('cancelled')) };
    },
    getHostElement: () => wrapper,
  } as never);
  modals.hostConnected();
  const element = document.createElement('umbradesktop-settings-connections') as UmbraDesktopSettingsConnectionsElement;
  try {
    wrapper.append(element);
    const find = () => [...element.shadowRoot!.querySelectorAll('uui-button')].find((button) => button.getAttribute('label') === 'Remove');
    for (let tries = 0; tries < 40 && !find(); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
    find()!.dispatchEvent(new Event('click'));
    for (let tries = 0; tries < 40 && asked.length === 0; tries++) await new Promise((resolve) => setTimeout(resolve, 25));

    expect(asked.length, 'the question was asked').to.equal(1);
    expectNameShownAsText(asked[0].content, HOSTILE_NAME);
  } finally {
    wrapper.remove();
    modals.hostDisconnected();
    UmbraDesktopService.getConnections = real;
  }
});
