import { expect, fixture, html } from '@open-wc/testing';
import './health-explain.element.js';
import { UMBRADESKTOP_MEDIA_HEALTH_HELP_TARGET } from './health-explain.element.js';
import type { UmbraDesktopHealthExplainElement } from './health-explain.element.js';
import { KEY_NAMES, textOf, tick } from './health.test-helper.js';

/**
 * **What is checked?** (design 2026-12-28 §10): opens the Help app at the explanation, wherever the
 * window makes a claim that rests on what the check can see.
 */
describe('What is checked?', () => {
  it('opens Help at the explanation, through the desktop', async () => {
    const element = await fixture<UmbraDesktopHealthExplainElement>(html`<umbradesktop-health-explain></umbradesktop-health-explain>`);
    const asked: unknown[] = [];
    const listen = (event: Event) => asked.push((event as CustomEvent).detail);
    // Heard on the document, since the desktop is far above the window that asks.
    document.addEventListener('umbradesktop-open-help', listen);
    element.shadowRoot!.querySelector<HTMLElement>('uui-button[label="What is checked?"]')!.click();
    await tick();
    document.removeEventListener('umbradesktop-open-help', listen);
    expect(asked).to.deep.equal([{ target: UMBRADESKTOP_MEDIA_HEALTH_HELP_TARGET }]);
  });

  it('says so in words, not with an icon alone', async () => {
    const element = await fixture<UmbraDesktopHealthExplainElement>(html`<umbradesktop-health-explain></umbradesktop-health-explain>`);
    expect(textOf(element)).to.contain('What is checked?');
    expect(textOf(element)).to.not.match(KEY_NAMES);
  });
});
