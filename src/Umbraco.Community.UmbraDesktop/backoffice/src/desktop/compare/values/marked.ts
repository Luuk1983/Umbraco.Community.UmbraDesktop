import type { UmbraDesktopTextPart } from '../text-diff';
import { css, html, unsafeCSS } from '@umbraco-cms/backoffice/external/lit';

/**
 * How something that differs looks, wherever it appears: yellow (design §14 and §15). A field has a line
 * beside it and is otherwise drawn as in the editor, so only what is really not the same is coloured: the
 * words in a text, or the block in a list. A block's colour is mixed into what is behind it, so it holds in
 * the light and the dark backoffice theme alike. The words' is too strong for that: light text on it cannot
 * be read, so it brings a text colour of its own.
 */

/** The yellow, which is Umbraco's own for "look at this". */
const YELLOW = '#ffd621';

/**
 * That yellow at one strength.
 * @param strength How much of it, in percent.
 * @returns The colour, for use in a stylesheet.
 */
const tint = (strength: number) => unsafeCSS(`color-mix(in srgb, ${YELLOW} ${strength}%, transparent)`);

/** Behind words that differ, and the colour of those words. Text, since a highlight cannot read a variable. */
export const WORD_COLOURS = 'background-color: #ffe885; color: #060606;';

/** Behind the name of a block that differs. */
export const BLOCK_TINT = tint(30);

/** Around a block that differs. */
export const BLOCK_EDGE = tint(85);

/** How wide the line beside a field is, in pixels. */
const LINE_WIDTH = 5;

/**
 * The line beside a field that differs.
 * @param out How far outside the field it stands: what there is between the field and the box it is in.
 * @returns The declarations, for a `::before` of the field.
 */
export const fieldLine = (out: string) =>
  unsafeCSS(`content: ''; position: absolute; left: calc(-1 * ${out}); width: ${LINE_WIDTH}px; background: ${YELLOW};`);

/** The yellow dot on a tab with something that differs on it. */
export const DOT_COLOUR = unsafeCSS(YELLOW);

/**
 * The older text, with the words marked that are not in the editor. Words that are only in the editor are
 * not in this version, so they are not here either.
 * @param parts The text in parts.
 * @param term Looks up a word in the viewer's language. Few screen readers say anything about `<mark>`.
 * @returns The template.
 */
export function markedText(parts: ReadonlyArray<UmbraDesktopTextPart>, term: (key: string) => string) {
  return parts
    .filter((part) => part.kind !== 'added')
    .map((part) => {
      // The space beside a word is compared along with it, and is nothing to look at.
      const [, before, words, after] = /^(\s*)([^]*?)(\s*)$/.exec(part.text)!;
      if (part.kind === 'same' || !words) return part.text;
      return html`${before}<mark><span class="spoken">${term('umbraDesktop_compareWordDiffers')} </span>${words}</mark>${after}`;
    });
}

/** The styles of all of the above, for every element that draws any of it. */
export const markedStyles = css`
  :host {
    display: block;
  }
  mark {
    border-radius: 2px;
    padding: 0 1px;
    ${unsafeCSS(WORD_COLOURS)}
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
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
