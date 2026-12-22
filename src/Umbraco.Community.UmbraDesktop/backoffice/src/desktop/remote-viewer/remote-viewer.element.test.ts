import { expect } from '@open-wc/testing';
import { UmbraDesktopService } from '../../api/sdk.gen';
import type { DesktopConnectionStatusResponseModel } from '../../api/types.gen';
import en from '../localization/en.js';
import './remote-viewer.element.js';
import type { UmbraDesktopRemoteViewerElement } from './remote-viewer.element.js';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';

// The real English strings, so a test can tell one message from another by what it says.
umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

/** One usable connection, as the status endpoint reports it. */
const CLIENT = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Client A',
  colour: '#3544b1',
  baseUrl: 'https://client-a.example.com',
  status: 'Ok',
  isLocal: false,
} as DesktopConnectionStatusResponseModel;

/**
 * The parts of the viewer that stand between a remote's content and the person looking. The frame is
 * the fixture page, which the test server serves under the backoffice's own address (see
 * `remoteFramePolicy` in web-test-runner.config.mjs), so nothing here ever settles into `ready`:
 * these tests are about what covers the frame when it is not safe to look at.
 */
describe('the remote content viewer', () => {
  const realStatuses = UmbraDesktopService.getConnectionStatuses;
  const realStatus = UmbraDesktopService.getConnectionStatus;
  let viewer: UmbraDesktopRemoteViewerElement;

  beforeEach(() => {
    UmbraDesktopService.getConnectionStatuses = (() => Promise.resolve({ data: [CLIENT] })) as never;
    UmbraDesktopService.getConnectionStatus = (() => Promise.resolve({ data: CLIENT })) as never;
    document.documentElement.lang = 'en';
  });

  afterEach(() => {
    viewer.remove();
    UmbraDesktopService.getConnectionStatuses = realStatuses;
    UmbraDesktopService.getConnectionStatus = realStatus;
    document.cookie = 'remote-frame-policy=; path=/; max-age=0';
  });

  /** Put the viewer on the page, where it opens the one connection by itself. */
  const open = () => {
    viewer = document.createElement('umbradesktop-remote-viewer');
    document.body.append(viewer);
  };

  /**
   * What covers the frame now.
   * @returns The cover's text, or an empty string when nothing covers it.
   */
  const cover = () => viewer.shadowRoot?.querySelector('.cover')?.textContent ?? '';

  /**
   * The frame's window, with the mark the shim leaves on it.
   * @returns The window, or undefined while there is no frame yet.
   */
  const frameWindow = () =>
    (viewer.shadowRoot?.querySelector('iframe')?.contentWindow ?? undefined) as unknown as
      | { fetch: Record<string, unknown>; location: Location }
      | undefined;

  /**
   * Wait for something to become true, and say what was on screen when it did not.
   * @param check What to wait for.
   * @param what What it is, for the failure.
   */
  const until = async (check: () => boolean, what: string) => {
    for (let tries = 0; tries < 60; tries++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Never saw ${what}. The cover says: ${cover()}`);
  };

  it('shows nothing of the remote when the policy did not arrive, and says why', async () => {
    document.cookie = 'remote-frame-policy=stripped; path=/';
    open();

    await until(() => cover().includes('Content-Security-Policy'), 'the missing policy named');

    expect(frameWindow()?.fetch.__remoteViewerShim === true).to.equal(false);
  });

  it('covers the frame when it leaves its page, rather than showing this site under the other one’s name', async () => {
    open();
    await until(() => frameWindow()?.fetch?.__remoteViewerShim === true, 'the redirect in place');

    frameWindow()!.location.href = '/src/desktop/remote-viewer/frame-fixture.html?elsewhere';

    await until(() => cover().includes('no longer shows Client A'), 'the frame covered');
  });
});
