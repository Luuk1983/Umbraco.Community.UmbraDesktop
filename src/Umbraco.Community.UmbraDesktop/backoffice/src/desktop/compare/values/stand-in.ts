import { blockKeyOf } from '../block-key';

/**
 * Puts something of ours where a block stands in a rich text that is shown in its own editor.
 *
 * Core draws such a block as an element of its own, `umb-rte-block`, in the middle of the text. What is put
 * in goes into that element's shadow root, next to what core drew there, which is then hidden. The text
 * itself is not touched: the editor watches that, and would put it back the way it was.
 */

/** How often to look whether the editor has drawn its blocks, in ms. */
const LOOK_INTERVAL_MS = 50;

/** How long to wait for that, in ms: its code may have to be fetched. */
const LOOK_LIMIT_MS = 5000;

/** On what stands in, so the style can leave it alone. */
const STAND_IN = 'data-umbradesktop-stand-in';

/** The style that hides what core drew, one sheet for all. */
let sheet: CSSStyleSheet | undefined;

/** What the editor around it listens to, to select and edit. None of it is meant for the editor. */
const OURS = ['pointerdown', 'mousedown', 'mouseup', 'keydown', 'keypress', 'keyup', 'dragstart', 'copy'];

/**
 * Every block in a rich text, through the shadow roots, by key.
 * @param root Where to look.
 * @param found The blocks found so far.
 * @returns The blocks that have been drawn.
 */
function blocksIn(root: ParentNode, found = new Map<string, Element>()): Map<string, Element> {
  for (const element of root.querySelectorAll('*')) {
    const key = element.localName === 'umb-rte-block' && blockKeyOf(element);
    if (key) {
      // Not into the block: a block can hold a rich text of its own, with blocks of its own.
      if (element.shadowRoot) found.set(key, element);
    } else if (element.shadowRoot) blocksIn(element.shadowRoot, found);
  }
  return found;
}

/**
 * Put elements where blocks stand, as soon as the editor has drawn those.
 * @param host The element the editor is in.
 * @param elements What to put there, by the key of the block.
 * @param onMissing Told which blocks the editor turned out not to draw.
 * @param limit How long to wait for them, in ms.
 * @returns Stops waiting, and gives the blocks back to core.
 */
export function standIn(
  host: Element,
  elements: ReadonlyMap<string, HTMLElement>,
  onMissing: (keys: string[]) => void,
  limit = LOOK_LIMIT_MS,
): () => void {
  if (!elements.size) return () => undefined;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`:host > :not([${STAND_IN}]) { display: none !important; }`);
  }
  const style = sheet;
  const placed = new Map<string, ShadowRoot>();
  const stop = (event: Event) => event.stopPropagation();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = (since: number) => {
    const blocks = blocksIn(host.shadowRoot ?? host);
    for (const [key, element] of elements) {
      const root = !placed.has(key) && blocks.get(key)?.shadowRoot;
      if (!root) continue;
      element.setAttribute(STAND_IN, '');
      OURS.forEach((type) => element.addEventListener(type, stop));
      root.append(element);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, style];
      placed.set(key, root);
    }
    if (placed.size === elements.size) return;
    if (Date.now() - since < limit) timer = setTimeout(() => look(since), LOOK_INTERVAL_MS);
    else onMissing([...elements.keys()].filter((key) => !placed.has(key)));
  };
  look(Date.now());
  return () => {
    clearTimeout(timer);
    for (const [key, root] of placed) {
      elements.get(key)!.remove();
      OURS.forEach((type) => elements.get(key)!.removeEventListener(type, stop));
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter((one) => one !== style);
    }
  };
}
