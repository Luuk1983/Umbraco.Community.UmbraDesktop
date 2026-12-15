import { expect } from '@open-wc/testing';
import { html, render, unsafeHTML } from '@umbraco-cms/backoffice/external/lit';

/**
 * A name that is markup, with a handler that would run the moment it was parsed as HTML. Any name
 * another person chose (a player's display name, a media item's name, a folder's) can be this.
 */
export const HOSTILE_NAME = '<img src=x onerror="window.umbraDesktopConfirmXss=true">';

/**
 * Show a confirm modal's `content` the way core's `umb-confirm-modal` does, and check the name in it
 * reads as text. Core renders string content through `localize.htmlString`, which is `unsafeHTML`:
 * only the arguments `htmlString` is handed separately are escaped, so a name already filled into the
 * string is parsed as markup. A template renders as it is. The element itself is not exported by
 * `@umbraco-cms/backoffice/modal`, so this repeats its one branch rather than mounting it.
 *
 * Counts elements rather than expecting `querySelector` to be null: a failing equality on an element
 * hangs the runner while chai serialises it, and the file then dies without a message.
 * @param content The `content` a confirm was opened with.
 * @param name The name it should show as text.
 */
export function expectNameShownAsText(content: unknown, name: string): void {
  const box = document.createElement('div');
  render(typeof content === 'string' ? html`${unsafeHTML(content)}` : html`${content}`, box);
  expect(box.querySelectorAll('img').length, 'the name became an element').to.equal(0);
  expect(box.textContent, 'the name is shown').to.contain(name);
}
