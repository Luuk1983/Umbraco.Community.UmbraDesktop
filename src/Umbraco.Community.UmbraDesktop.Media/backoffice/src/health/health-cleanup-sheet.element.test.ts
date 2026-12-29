import { expect, fixture, html } from '@open-wc/testing';
import './health-cleanup-sheet.element.js';
import type { UmbraDesktopHealthCleanupSheetElement } from './health-cleanup-sheet.element.js';
import { cleanupOf } from './health-model.js';
import type { HealthKind } from './health-model.js';
import { formatBytes } from '../transfers/transfers-model.js';
import { KEY_NAMES, result, textOf, tick } from './health.test-helper.js';

/** Clean up asks once (design §16.3, mock scene 4): per kind what happens, its count and size. */

/**
 * The sheet for some ticked rows.
 * @param kinds The rows ticked.
 * @param admin Whether the person is an administrator.
 */
async function sheet(kinds: HealthKind[], admin = true) {
  const cleanup = cleanupOf(result().lists, new Set(kinds), admin);
  const element = await fixture<UmbraDesktopHealthCleanupSheetElement>(html`<umbradesktop-health-cleanup-sheet .cleanup=${cleanup} .admin=${admin}></umbradesktop-health-cleanup-sheet>`);
  const events: string[] = [];
  element.addEventListener('health-cleanup-confirm', () => events.push('confirm'));
  element.addEventListener('health-cleanup-cancel', () => events.push('cancel'));
  const press = async (label: string) => {
    element.shadowRoot!.querySelector<HTMLElement>(`uui-button[label="${label}"]`)!.click();
    await tick();
  };
  return { element, cleanup, events, press, text: () => textOf(element) };
}

describe('the Clean up sheet', () => {
  it('lists only the ticked rows, each saying what happens to it', async () => {
    const { element, text, cleanup } = await sheet(['unused', 'oversized']);
    expect(element.shadowRoot!.querySelectorAll('.line').length).to.equal(2);
    expect(text()).to.contain('2 unused items go to the recycle bin');
    expect(text()).to.contain('1 images open in Optimize images');
    expect(text()).to.not.contain('deleted for good');
    expect(text()).to.contain(`Clean up about ${formatBytes(cleanup.bytes)}?`);
  });

  /**
   * The check cannot see what every package stores, so the last question before anything goes says so,
   * for the bin as well: a site can stop showing an item in the bin (design 2026-12-28 §9).
   */
  it('warns that a package may still use an item or a file', async () => {
    const { element } = await sheet(['unused', 'orphaned']);
    const note = (kind: string) => textOf(element.shadowRoot!.querySelector(`[data-kind=${kind}] .what small`)!);
    expect(note('unused')).to.contain('A package can use an item without the check knowing');
    expect(note('unused')).to.contain('the site may stop showing it');
    expect(note('orphaned')).to.contain('another package');
    expect(element.shadowRoot!.querySelector('umbradesktop-health-explain') !== null, 'and offers the explanation').to.equal(true);
  });

  it('says at least for unused items when some have no size, never a plain 0 B', async () => {
    const { element } = await sheet(['unused']);
    expect(textOf(element.shadowRoot!.querySelector('[data-kind=unused] b')!).trim()).to.equal(`at least ${formatBytes(500)}`);
    expect(textOf(element.shadowRoot!.querySelector('[data-kind=unused] .amount small')!).trim()).to.equal('1 of unknown size');
  });

  it('tells someone who is not an administrator why orphaned files stay', async () => {
    const { text } = await sheet(['unused', 'orphaned'], false);
    expect(text()).to.contain('Only an administrator can delete files, so orphaned files stay on disk.');
    expect(text()).to.not.contain('deleted for good');
  });

  it('confirms with Clean up, and Cancel starts nothing', async () => {
    const { events, press } = await sheet(['unused', 'orphaned']);
    await press('Cancel');
    expect(events).to.deep.equal(['cancel']);
    await press('Clean up');
    expect(events).to.deep.equal(['cancel', 'confirm']);
  });

  it('asks a Delete from the grid or the preview in the same words, under its own heading and button', async () => {
    const cleanup = cleanupOf(result().lists, new Set<HealthKind>(['orphaned']), true);
    const element = await fixture<UmbraDesktopHealthCleanupSheetElement>(
      html`<umbradesktop-health-cleanup-sheet .cleanup=${cleanup} admin heading="Delete 40 B for good?" confirm-label="Delete"></umbradesktop-health-cleanup-sheet>`,
    );
    const confirmed: string[] = [];
    element.addEventListener('health-cleanup-confirm', () => confirmed.push('confirm'));
    expect(textOf(element)).to.contain('Delete 40 B for good?');
    expect(textOf(element)).to.contain('2 orphaned files are deleted for good');
    element.shadowRoot!.querySelector<HTMLElement>('uui-button[label="Delete"]')!.click();
    await tick();
    expect(confirmed).to.deep.equal(['confirm']);
  });

  it('names no key', async () => {
    expect((await sheet(['unused', 'orphaned', 'oversized'])).text()).to.not.match(KEY_NAMES);
  });
});
