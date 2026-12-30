import type { UmbraDesktopTextPart } from '../text-diff';
import { css, html, nothing } from '@umbraco-cms/backoffice/external/lit';

/**
 * How removed and added look, wherever they appear: a line through, a line under, and a word for a
 * screen reader, since few of them say anything about `<del>` and `<ins>`. The tint behind them is only
 * extra. Neither may depend on colour (design §5).
 */

/** Looks a word up in the viewer's language. */
type Term = (key: string) => string;

/**
 * Something that is gone.
 * @param content What it was.
 * @param term Looks up the word for it.
 * @returns The template.
 */
export function removed(content: unknown, term: Term) {
  return html`<del><span class="spoken">${term('umbraDesktop_compareWordRemoved')} </span>${content}</del>`;
}

/**
 * Something that is new.
 * @param content What it is.
 * @param term Looks up the word for it.
 * @returns The template.
 */
export function added(content: unknown, term: Term) {
  return html`<ins><span class="spoken">${term('umbraDesktop_compareWordAdded')} </span>${content}</ins>`;
}

/**
 * A text with what went and what came marked in it.
 * @param parts The text in parts.
 * @param term Looks up words.
 * @returns The template.
 */
export function markedText(parts: ReadonlyArray<UmbraDesktopTextPart>, term: Term) {
  return html`<div class="text">${parts.map((part) =>
    part.kind === 'same' ? part.text : part.kind === 'removed' ? removed(part.text, term) : added(part.text, term),
  )}</div>`;
}

/**
 * A value before and after, side by side.
 * @param before What it was, or nothing when it was empty.
 * @param after What it is, or nothing when it is empty.
 * @param term Looks up words.
 * @returns The template.
 */
export function beforeAfter(before: unknown, after: unknown, term: Term) {
  const empty = html`<span class="empty">${term('umbraDesktop_compareEmpty')}</span>`;
  const has = (content: unknown) => content !== undefined && content !== nothing && content !== '';
  return html`<div class="pair">
    <span>${has(before) ? removed(before, term) : empty}</span>
    <span class="arrow" aria-hidden="true">→</span>
    <span>${has(after) ? added(after, term) : empty}</span>
  </div>`;
}

/** The styles of all of the above, for every element that draws any of it. */
export const markedStyles = css`
  :host {
    display: block;
  }
  /* The line breaks somebody typed are part of the text. An address without a space must not push the
     pane wider than it is. */
  .text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .pair {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--uui-size-space-1) var(--uui-size-space-2);
    overflow-wrap: anywhere;
  }
  .pair > span {
    min-width: 0;
  }
  /* The tints are mixed into whatever is behind them, so they hold in the light and the dark backoffice
     theme alike, and the text keeps its own colour and with it its contrast. */
  del,
  ins {
    border-radius: 2px;
    padding: 0 1px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }
  /* One word replaced by another, which would otherwise read as one long word. */
  del + ins {
    margin-left: 0.2em;
  }
  del {
    background: color-mix(in srgb, var(--uui-color-danger-standalone, #d42054) 16%, transparent);
    text-decoration: line-through;
  }
  ins {
    background: color-mix(in srgb, var(--uui-color-positive-standalone, #0b8152) 18%, transparent);
    text-decoration: underline;
  }
  /* A word or two about a row or a block. Mixed from the text's own colour, since the surface colours of
     the light backoffice theme are too close to the surface itself to see. */
  .mark {
    font-weight: 400;
    font-size: 12px;
    line-height: 1.5;
    padding: 0 6px;
    border-radius: 3px;
    background: color-mix(in srgb, currentColor 9%, transparent);
    white-space: nowrap;
  }
  .empty,
  .note {
    color: var(--uui-color-text-alt);
  }
  /* For a screen reader only, and left out of what is copied. */
  .spoken {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    user-select: none;
  }
`;
