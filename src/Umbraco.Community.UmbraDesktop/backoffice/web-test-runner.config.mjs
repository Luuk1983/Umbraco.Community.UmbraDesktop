import { esbuildPlugin } from '@web/dev-server-esbuild';

/**
 * Real touch input for the tests that need it, as `touch-drag` and `touch-tap` server commands.
 *
 * A test can dispatch a synthetic `PointerEvent` with `pointerType: 'touch'`, but that goes
 * straight to the listener and never through the browser's gesture handling, which is the part
 * that decides whether a finger drags the element or pans the page. That decision is where touch
 * dragging broke: an element without `touch-action: none` hands the gesture to panning, gets a
 * `pointercancel`, and never sees another move. Only input the browser believes came from a
 * touchscreen reaches that code, so these go through puppeteer's `Touchscreen`, which sends CDP
 * `Input.dispatchTouchEvent`.
 *
 * Coordinates are CSS pixels in the test page's viewport, the same numbers as `clientX`/`clientY`.
 * @returns The test-runner plugin.
 */
function touchPlugin() {
  return {
    name: 'umbradesktop-touch',
    async executeCommand({ command, payload, session }) {
      if (command !== 'touch-drag' && command !== 'touch-tap') return undefined;
      if (session.browser.type !== 'puppeteer') {
        throw new Error(`${command} needs the Chrome launcher, which is the only one configured.`);
      }
      const page = session.browser.getPage(session.id);
      // A full run keeps several test pages open with only one in front. Without this, one full
      // run in two failed all three touch cases with "Input.dispatchTouchEvent: Target closed":
      // the touch was never acknowledged, the test timed out, and the runner closed the page
      // under it. Single-file runs, where the one page is always in front, never failed.
      await page.bringToFront();
      const touch = page.touchscreen;
      if (command === 'touch-tap') {
        await touch.tap(payload.position[0], payload.position[1]);
        return true;
      }
      const [first, ...rest] = payload.points;
      await touch.touchStart(first[0], first[1]);
      for (const [x, y] of rest) await touch.touchMove(x, y);
      // Hold still before lifting, the way a finger does once the window is where it wants it.
      // CDP sends the moves back to back, so a drag lifted straight away leaves at thousands of
      // px/s and Chrome starts a fling. The next touch then cancels that fling, and Chrome
      // swallows the tap that cancels a fling, so whichever test tapped next lost its click.
      // Measured: a tap about 50ms after an unheld drag never clicked, and one 150ms after did.
      await new Promise((resolve) => setTimeout(resolve, 150));
      await touch.touchEnd();
      return true;
    },
  };
}

/**
 * Stands in for the server's half of the remote viewer's protection, for `src/desktop/remote-viewer`.
 *
 * The real page is core's backoffice page, sent with a Content-Security-Policy when its address
 * carries the viewer's marker (`RemoteViewerFramePolicy.cs`). Here the frame fixture plays that page,
 * under its own address and under the backoffice's. The cookie plays something between the server and
 * the browser that strips the header.
 * @param {import('koa').Context} ctx The request.
 * @param {() => Promise<void>} next Serves it.
 */
async function remoteFramePolicy(ctx, next) {
  const marked = ctx.query.umbraDesktopRemote !== undefined;
  const stripped = ctx.cookies.get('remote-frame-policy') === 'stripped';
  if (ctx.path === '/umbraco/section/content') ctx.url = '/src/desktop/remote-viewer/frame-fixture.html';
  await next();
  // The runner marks everything it serves as cacheable, which would hand one test the page another
  // test fetched under the other cookie.
  if (marked) ctx.vary('Cookie');
  if (marked && !stripped) {
    ctx.set('Content-Security-Policy', "script-src 'self' 'nonce-fixture'; object-src 'none'; base-uri 'self'");
  }
}

export default {
  middleware: [remoteFramePolicy],
  files: ['src/**/*.test.ts'],
  nodeResolve: true,
  // `tsconfig` is what carries `experimentalDecorators` through to esbuild. Without it Lit's
  // @state()/@customElement compile as standard decorators and every element fails to load
  // with "Unsupported decorator location: field".
  plugins: [esbuildPlugin({ ts: true, target: 'es2020', tsconfig: 'tsconfig.json' }), touchPlugin()],
  testFramework: { config: { timeout: '5000' } },
  // One test file at a time, so every file is the foreground tab. Run concurrently, the runner puts
  // files in background tabs, where Chrome gives no animation frames, throttles timers and does not
  // let a page take keyboard focus, and the keyboard-focus tests (window-app-focus.test.ts), which
  // click and type for real, failed there while passing alone. The touch commands above bring their
  // page to the front instead, which holds for one command; a focus test clicks, waits and types
  // across several, and only one file at a time keeps its page in front for all of them. A
  // --concurrency flag on the command line overrides this. The suite did pass at --concurrency 2 on
  // 2026-09-30, 107s against 134s here, but nothing then keeps a focus test's page in front, so a
  // focus test failing only in a concurrent run is that page having been in the back.
  concurrency: 1,
};
