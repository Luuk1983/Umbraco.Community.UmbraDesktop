import { blockKeyOf } from './block-key';
import { diffArrays, diffWordsWithSpace } from 'diff';

/**
 * What changed in a text, and what a rich text says. Pure.
 *
 * Everything here that reads markup reads it with `DOMParser`, whose document is inert: no script
 * runs, no picture loads and no handler fires. That is what lets Compare read an old version
 * without giving whatever was stored in it a second chance to run in the viewer's session.
 */

/**
 * The length, in characters over both texts together, above which a text is compared per paragraph
 * instead of per word. Comparing words gets slow long before anybody reads that much marked text.
 */
export const UMBRADESKTOP_COMPARE_WORD_LIMIT = 20000;

/**
 * How long one comparison may take, in ms, before the two texts are shown as wholly replaced. Two
 * texts with little in common are the slow case, and marking their few shared words helps nobody.
 */
const TIME_LIMIT = 150;

/** A stretch of text, and whether it stayed, went or came. */
export interface UmbraDesktopTextPart {
  /** What happened to it, going from the other version to what is in the editor. */
  kind: 'same' | 'removed' | 'added';
  /** The text itself. */
  text: string;
}

/** What differs between two rich texts, apart from the blocks inside them. */
export interface UmbraDesktopRichTextDiff {
  /** The words, compared as plain text. */
  parts: UmbraDesktopTextPart[];
  /** Set when the words are the same and the markup is not: what kind of thing changed instead. */
  markupOnly?: 'formatting' | 'links' | 'blocks';
  /** Whether a link, a picture or another address in the markup changed. */
  linksChanged: boolean;
}

/** One change as the diff library reports it. */
interface Change<T> {
  /** The tokens it covers. */
  value: T;
  /** Whether they are only in the new text. */
  added?: boolean;
  /** Whether they are only in the old text. */
  removed?: boolean;
}

/**
 * What happened to one reported change.
 * @param change The change.
 * @returns The kind the pane draws.
 */
function kindOf(change: Change<unknown>): UmbraDesktopTextPart['kind'] {
  return change.added ? 'added' : change.removed ? 'removed' : 'same';
}

/**
 * Join the changes that belong together, so a rewritten sentence reads as one replacement.
 *
 * The spaces between words count as tokens, and two sentences share all of theirs, so a rewritten
 * one comes out as every word struck through and replaced on its own. A space between two changes
 * is therefore taken into both. All removed text then comes before all added text in a run.
 * @param parts The parts as compared.
 * @returns The parts to draw, holding the same two texts.
 */
function joinChanges(parts: ReadonlyArray<UmbraDesktopTextPart>): UmbraDesktopTextPart[] {
  const joined: UmbraDesktopTextPart[] = [];
  let removed = '';
  let added = '';
  const flush = () => {
    if (removed) joined.push({ kind: 'removed', text: removed });
    if (added) joined.push({ kind: 'added', text: added });
    removed = '';
    added = '';
  };
  parts.forEach((part, index) => {
    if (part.kind === 'removed') removed += part.text;
    else if (part.kind === 'added') added += part.text;
    else if (removed && added && index < parts.length - 1 && /^[^\S\n]+$/.test(part.text)) {
      removed += part.text;
      added += part.text;
    } else {
      flush();
      joined.push({ ...part });
    }
  });
  flush();
  return joined;
}

/**
 * What changed between two texts, word by word, or paragraph by paragraph when they are long.
 * @param before The other version's text.
 * @param after The text in the editor.
 * @returns The parts, which hold both texts whole.
 */
export function diffText(before: string, after: string): UmbraDesktopTextPart[] {
  if (before === after) return before ? [{ kind: 'same', text: before }] : [];
  const replaced: UmbraDesktopTextPart[] = [
    ...(before ? [{ kind: 'removed' as const, text: before }] : []),
    ...(after ? [{ kind: 'added' as const, text: after }] : []),
  ];
  if (!before || !after) return replaced;
  if (before.length + after.length > UMBRADESKTOP_COMPARE_WORD_LIMIT) {
    // Each paragraph keeps its own line break, so joining them gives the text back.
    const paragraphs = (text: string) => text.split(/(?<=\n)/);
    const changes = diffArrays(paragraphs(before), paragraphs(after), { timeout: TIME_LIMIT }) as
      | Array<Change<string[]>>
      | undefined;
    return changes?.map((c) => ({ kind: kindOf(c), text: c.value.join('') })) ?? replaced;
  }
  const changes = diffWordsWithSpace(before, after, { timeout: TIME_LIMIT }) as Array<Change<string>> | undefined;
  return changes ? joinChanges(changes.map((c) => ({ kind: kindOf(c), text: c.value }))) : replaced;
}

/** The elements that start a line of their own when a rich text is read as plain text. */
const LINE_ELEMENTS = new Set(
  'ADDRESS,ARTICLE,ASIDE,BLOCKQUOTE,DD,DIV,DL,DT,FIGCAPTION,FIGURE,FOOTER,H1,H2,H3,H4,H5,H6,HEADER,HR,LI,MAIN,NAV,OL,P,PRE,SECTION,TABLE,TBODY,TFOOT,THEAD,TR,UL'.split(
    ',',
  ),
);

/** The elements whose text is not something the page says. */
const SILENT_ELEMENTS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT']);

/** What stands in a rich text where one of its blocks goes, in a line of its own or inside a sentence. */
const BLOCK_ELEMENT = '[data-content-key]';

/** The attributes that point somewhere: at a page, a file or a picture. */
const ADDRESS_ATTRIBUTES = ['href', 'src', 'data-udi', 'data-anchor', 'type'] as const;

/**
 * Parse stored markup without running it.
 * @param markup The markup.
 * @returns The body of an inert document.
 */
function parse(markup: string): HTMLElement {
  return new DOMParser().parseFromString(markup, 'text/html').body;
}

/**
 * The text of a rich text, one line per paragraph, heading, list item or table row.
 * @param markup The stored markup.
 * @returns The text.
 */
export function plainText(markup: string): string {
  let text = '';
  const newLine = () => {
    if (text && !text.endsWith('\n')) text += '\n';
  };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const words = (node.textContent ?? '').replace(/[ \t\r\n]+/g, ' ');
      // White space at the start of a line is how the markup was laid out, not something it says.
      text += text === '' || text.endsWith('\n') ? words.replace(/^ /, '') : words;
      return;
    }
    if (node.nodeName === 'BR') {
      text += '\n';
      return;
    }
    if (SILENT_ELEMENTS.has(node.nodeName)) return;
    const line = LINE_ELEMENTS.has(node.nodeName);
    if (line) newLine();
    node.childNodes.forEach(walk);
    if (line) newLine();
    else if (node.nodeName === 'TD' || node.nodeName === 'TH') text += ' ';
  };
  walk(parse(markup));
  return text.replace(/[ \u00a0]+$/gm, '').trim();
}

/**
 * Whether an element is a paragraph with nothing in it.
 * @param node The node.
 * @returns True for `<p></p>`, also with only a line break or white space inside.
 */
function isEmptyParagraph(node: Node | null): boolean {
  if (node?.nodeName !== 'P' || node.textContent?.replace(/\u00a0/g, ' ').trim()) return false;
  return [...(node as Element).children].every((child) => child.nodeName === 'BR');
}

/**
 * Markup in one fixed form, so two versions compare equal when nobody changed anything.
 *
 * Four things differ without anybody having made them: the empty paragraph the editor adds by
 * itself after a block at the end (design §9), white space between two paragraphs, which an editor
 * that rewrites the markup drops, the order of an element's attributes, and the second key Umbraco 19
 * writes on a block from before (`block-key.ts`).
 * @param markup The stored markup.
 * @returns The markup to compare by.
 */
export function canonicalMarkup(markup: string): string {
  const body = parse(markup);
  const blank = (node: Node) => node.nodeType === Node.TEXT_NODE && !node.textContent?.trim();
  const tidy = (parent: Element) => {
    // Only where every element beside it starts a line of its own: between two words that are both
    // in bold, the space is part of the sentence.
    const holdsLines = [...parent.children].some((child) => LINE_ELEMENTS.has(child.nodeName) || child.nodeName.includes('-'));
    [...parent.childNodes].forEach((child) => {
      if (holdsLines && blank(child)) child.remove();
      else if (child.nodeType === Node.ELEMENT_NODE) tidy(child as Element);
    });
    const attributes = [...parent.attributes].sort((a, b) => a.name.localeCompare(b.name));
    attributes.forEach((a) => parent.removeAttribute(a.name));
    attributes.forEach((a) => parent.setAttribute(a.name, a.value));
  };
  body.querySelectorAll(BLOCK_ELEMENT).forEach((el) => {
    if (el.getAttribute('data-key') === el.getAttribute('data-content-key')) el.removeAttribute('data-key');
  });
  tidy(body);
  while (body.lastChild && (blank(body.lastChild) || isEmptyParagraph(body.lastChild))) body.lastChild.remove();
  return body.innerHTML;
}

/**
 * The keys of the blocks a rich text names, in the order it names them.
 * @param markup The stored markup.
 * @returns The keys.
 */
export function namedBlocks(markup: string): string[] {
  return [...parse(markup).querySelectorAll(BLOCK_ELEMENT)].map(blockKeyOf);
}

/**
 * The keys of the blocks that have a place of their own in a rich text. One in the middle of a sentence is
 * another element, and has no room to open.
 * @param markup The stored markup.
 * @returns The keys.
 */
export function placedBlockKeys(markup: string): string[] {
  return [...parse(markup).querySelectorAll(`umb-rte-block${BLOCK_ELEMENT}`)].map(blockKeyOf);
}

/**
 * Markup without the places of its blocks, whose own changes are listed apart from the text.
 * @param markup The stored markup.
 * @returns The rest of it.
 */
function withoutBlocks(markup: string): string {
  const body = parse(markup);
  body.querySelectorAll(BLOCK_ELEMENT).forEach((el) => el.remove());
  return canonicalMarkup(body.innerHTML);
}

/**
 * Everything in a rich text that points somewhere, in order.
 * @param markup The stored markup.
 * @returns The addresses as one comparable string.
 */
function addresses(markup: string): string {
  return [...parse(markup).querySelectorAll('[href], [src]')]
    .map((el) => ADDRESS_ATTRIBUTES.map((name) => el.getAttribute(name) ?? '').join('|'))
    .join('\n');
}

/**
 * What changed between two rich texts, apart from the blocks inside them.
 * @param before The other version's markup.
 * @param after The markup in the editor.
 * @returns The words, and whether something changed that the words do not show.
 */
export function diffRichText(before: string, after: string): UmbraDesktopRichTextDiff {
  const parts = diffText(plainText(before), plainText(after));
  const linksChanged = addresses(before) !== addresses(after);
  if (parts.some((part) => part.kind !== 'same')) return { parts, linksChanged };
  if (withoutBlocks(before) !== withoutBlocks(after)) return { parts, markupOnly: linksChanged ? 'links' : 'formatting', linksChanged };
  // The same words in the same markup, so what is left is where the blocks stand between them.
  const moved = namedBlocks(before).join() === namedBlocks(after).join() && canonicalMarkup(before) !== canonicalMarkup(after);
  return moved ? { parts, markupOnly: 'blocks', linksChanged } : { parts, linksChanged };
}
