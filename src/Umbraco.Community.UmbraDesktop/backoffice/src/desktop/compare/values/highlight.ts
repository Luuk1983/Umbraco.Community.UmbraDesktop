import type { UmbraDesktopTextPart } from '../text-diff';
import { WORD_COLOURS } from './marked';

/**
 * Marks words in what a property editor has drawn, without touching it: through the browser's own
 * highlights, which colour a range of text from the outside. That is how the words that differ are marked
 * in a rich text that is shown in its own editor, headings, lists and all.
 *
 * Where a browser has no highlights the words are simply not marked. The field is still yellow.
 */

/** The name the ranges go by, in the browser's list and in the style for them. */
const HIGHLIGHT_NAME = 'umbradesktop-compare';

/** How often to look whether the editor has drawn its text, in ms. */
const LOOK_INTERVAL_MS = 50;

/** How long to wait for that, in ms: its code may have to be fetched. */
const LOOK_LIMIT_MS = 5000;

/** The style, one sheet for all. */
let sheet: CSSStyleSheet | undefined;

/**
 * Where the words that differ are in what was drawn.
 *
 * An editor draws white space its own way, so the two are laid beside each other letter by letter with
 * all of it left out. When they are not the same text, nothing is marked: a mark on the wrong word is
 * worse than none.
 * @param drawn The element with the text.
 * @param parts The older text in parts, as it was compared.
 * @returns One range for each stretch that differs.
 */
export function rangesOf(drawn: Element, parts: ReadonlyArray<UmbraDesktopTextPart>): Range[] {
  const letters: Array<{ node: Text; at: number }> = [];
  let text = '';
  const walker = document.createTreeWalker(drawn, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (let at = 0; at < node.data.length; at++) {
      if (/\s/.test(node.data[at])) continue;
      letters.push({ node, at });
      text += node.data[at];
    }
  }
  const older = parts.filter((part) => part.kind !== 'added').map((part) => ({ ...part, text: part.text.replace(/\s+/g, '') }));
  if (older.map((part) => part.text).join('') !== text) return [];
  const ranges: Range[] = [];
  let from = 0;
  for (const part of older) {
    const to = from + part.text.length;
    if (part.kind === 'removed' && to > from) {
      const range = document.createRange();
      range.setStart(letters[from].node, letters[from].at);
      range.setEnd(letters[to - 1].node, letters[to - 1].at + 1);
      ranges.push(range);
    }
    from = to;
  }
  return ranges;
}

/**
 * The element an editor holds its text in, through every shadow root.
 * @param root Where to look.
 * @returns The element, or undefined while it has not been drawn.
 */
function editable(root: ParentNode): Element | undefined {
  for (const element of root.querySelectorAll('*')) {
    if (element.hasAttribute('contenteditable')) return element;
    const found = element.shadowRoot && editable(element.shadowRoot);
    if (found) return found;
  }
  return undefined;
}

/**
 * Mark the words that differ in an editor, as soon as it has drawn them.
 * @param host The element the editor is in.
 * @param parts The older text in parts, as it was compared.
 * @returns Stops waiting, and takes the marks away.
 */
export function highlightIn(host: Element, parts: ReadonlyArray<UmbraDesktopTextPart>): () => void {
  const registry = globalThis.CSS?.highlights;
  if (!registry || !parts.some((part) => part.kind === 'removed')) return () => undefined;
  if (!registry.has(HIGHLIGHT_NAME)) registry.set(HIGHLIGHT_NAME, new Highlight());
  const highlight = registry.get(HIGHLIGHT_NAME)!;
  let ranges: Range[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = (since: number) => {
    const drawn = editable(host.shadowRoot ?? host);
    ranges = drawn ? rangesOf(drawn, parts) : [];
    if (!ranges.length) {
      if (Date.now() - since < LOOK_LIMIT_MS) timer = setTimeout(() => look(since), LOOK_INTERVAL_MS);
      return;
    }
    // A highlight is styled where its text is, which is inside the editor's own shadow root.
    const root = drawn!.getRootNode() as Document | ShadowRoot;
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(`::highlight(${HIGHLIGHT_NAME}) { ${WORD_COLOURS} }`);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    ranges.forEach((range) => highlight.add(range));
  };
  look(Date.now());
  return () => {
    clearTimeout(timer);
    ranges.forEach((range) => highlight.delete(range));
  };
}
