import { expect } from '@open-wc/testing';
import { loadRemoteFrame, RemoteFrameUnprotectedError } from './frame-loader';

/** The fixture without the viewer's marker, which arrives without the policy. */
const UNPROTECTED = '/src/desktop/remote-viewer/frame-fixture.html';

/** The fixture as the viewer asks for it. The test server sends the policy with it. */
const FIXTURE = `${UNPROTECTED}?umbraDesktopRemote=1`;

/** Where the shim sends things, in every test here. */
const OPTIONS = { proxyBase: `${location.origin}/proxy`, remoteOrigin: 'https://client.example.com' };

/** Markup that says so on the parent window if any of it runs, the way a hostile answer would. */
const HOSTILE = '<img src="x" onerror="top.remoteMarkupRan = true">';

describe('loading a remote viewer frame', () => {
  let frame: HTMLIFrameElement;

  beforeEach(() => {
    frame = document.createElement('iframe');
    document.body.append(frame);
  });

  afterEach(() => frame.remove());

  it('installs the shim on the document the frame navigates to', async () => {
    const handle = await loadRemoteFrame(frame, FIXTURE, {
      proxyBase: `${location.origin}/proxy`,
      remoteOrigin: 'https://client.example.com',
    });
    expect((handle.window.fetch as unknown as Record<string, unknown>).__remoteViewerShim).to.equal(true);
  });

  it('records every request the frame makes, well past the browser default of 250', async () => {
    // The backoffice loads hundreds of script files before its first data call. With the default
    // buffer the resource timing is full before the proxy is ever used, and the checks that read it
    // (settled, escaped, failed) see nothing: the real app reported a working frame as failed.
    const handle = await loadRemoteFrame(frame, FIXTURE, {
      proxyBase: `${location.origin}/proxy`,
      remoteOrigin: 'https://client.example.com',
    });
    const inner = frame.contentWindow!;
    // Read each body: a fetch's timing entry is recorded when its body has arrived, not when fetch()
    // resolves on the headers. Then yield once so the last entries are queued.
    await Promise.all(Array.from({ length: 300 }, (_, i) => inner.fetch(`${UNPROTECTED}?n=${i}`).then((r) => r.text())));
    await new Promise((resolve) => setTimeout(resolve, 100));
    const recorded = inner.performance.getEntriesByType('resource').filter((entry) => entry.name.includes('?n='));
    expect(recorded.length).to.equal(300);
    expect(handle.escapedRequests()).to.deep.equal([]);
  });

  it('refuses a page that came without the script policy, and never points it at the remote', async () => {
    let refusal: unknown;
    try {
      await loadRemoteFrame(frame, UNPROTECTED, OPTIONS);
    } catch (error) {
      refusal = error;
    }

    expect(refusal instanceof RemoteFrameUnprotectedError).to.equal(true);
    const inner = frame.contentWindow as unknown as { fetch: Record<string, unknown> };
    expect(inner.fetch.__remoteViewerShim === true).to.equal(false);
  });

  // The two halves of one claim: the page the loader accepts is one where markup cannot run, and the
  // page it refuses is one where it can. Without the second, the first could pass because the markup
  // was harmless.
  for (const { page, url, runs } of [
    { page: 'the page the loader accepts', url: FIXTURE, runs: false },
    { page: 'the page the loader refuses', url: UNPROTECTED, runs: true },
  ]) {
    it(`${runs ? 'runs' : 'does not run'} hostile markup in ${page}`, async () => {
      const parent = window as unknown as { remoteMarkupRan?: boolean };
      delete parent.remoteMarkupRan;
      frame.src = url;
      await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));

      frame.contentDocument!.createElement('div').innerHTML = HOSTILE;
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(parent.remoteMarkupRan === true).to.equal(runs);
    });
  }

  it('says when the frame has left the page it was given, since the next one has neither shim nor policy', async () => {
    const handle = await loadRemoteFrame(frame, FIXTURE, OPTIONS);
    let left = false;
    void handle.whenLeft().then(() => (left = true));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(left, 'before anything happened').to.equal(false);

    frame.contentWindow!.location.href = `${UNPROTECTED}?elsewhere`;
    await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));

    expect(left).to.equal(true);
  });
});
