import { encodeFolderName } from '@umbraco-cms/backoffice/router';

/** Where in the editor something is. */
export interface UmbraDesktopFieldPlace {
  /** The field's alias, or undefined for the page's name. */
  alias?: string;
  /** The tab it is on, by name. Undefined for a field outside the tabs. */
  tab?: string;
}

/** The mark core gives the input with the page's name. */
const NAME_MARK = 'input:entity-name';

/** The mark core gives the link to the view that holds the fields, which is not there while Info is on screen. */
const CONTENT_VIEW_MARK = 'workspace:view-link:Umb.WorkspaceView.Document.Edit';

/** How long to wait for a tab to be drawn, in ms: the first time, its code has to be fetched. */
const WAIT_MS = 5000;

/** How often to look, in ms. */
const LOOK_INTERVAL_MS = 30;

/** How long a field stays lit, in ms. */
const LIT_MS = 2400;

/**
 * The first element that passes a test, through every shadow root. In a split view that is the left
 * one, which is the one the pane follows.
 * @param root Where to look.
 * @param test The test.
 * @returns The element, or undefined.
 */
function find(root: ParentNode, test: (element: Element) => boolean): Element | undefined {
  for (const element of root.children) {
    if (test(element)) return element;
    const found = (element.shadowRoot && find(element.shadowRoot, test)) ?? find(element, test);
    if (found) return found;
  }
  return undefined;
}

/**
 * Show a field in the editor beside the pane: open the tab it is on, scroll to it, and light it up for a
 * moment. The page itself is left as it was.
 *
 * It presses the tabs somebody would press, by the marks core puts on them for its own tests. A route
 * would need the address of the tab as well, and going to one asks about unsaved changes.
 * @param host The element the document's workspace lives on, in its own frame.
 * @param place What to show.
 * @param wait How long to wait for it, in ms.
 * @returns Whether it was found.
 */
export async function showInEditor(host: Element, place: UmbraDesktopFieldPlace, wait = WAIT_MS): Promise<boolean> {
  const look = (test: (element: Element) => boolean) => find(host.shadowRoot ?? host, test) ?? find(host, test);
  const marked = (mark: string) => look((element) => element.getAttribute('data-mark') === mark);
  const field = () =>
    place.alias === undefined
      ? marked(NAME_MARK)
      : look((element) => element.localName === 'umb-content-workspace-property' && element.getAttribute('alias') === place.alias);
  const until = async (test: () => unknown) => {
    for (const end = Date.now() + wait; !test() && Date.now() < end; ) await new Promise((resolve) => setTimeout(resolve, LOOK_INTERVAL_MS));
  };
  // The link inside core's tab is what its router hears.
  const press = (tab: Element | undefined) => (tab?.shadowRoot?.querySelector<HTMLElement>('a') ?? (tab as HTMLElement | undefined))?.click();

  if (!field()) {
    const tabMark = `content-tab:${place.tab ? `tab/${encodeFolderName(place.tab)}` : 'root'}`;
    if (!marked(tabMark)) {
      press(marked(CONTENT_VIEW_MARK));
      // A page with one tab draws no tabs, and then the field comes by itself.
      await until(() => field() || marked(tabMark));
    }
    if (!field()) press(marked(tabMark));
    await until(field);
  }
  const found = field();
  if (!found) return false;
  // The field's own element is drawn as part of the line it is in, and so has no box to put a light around.
  const layout = found.shadowRoot && find(found.shadowRoot, (element) => element.localName === 'umb-property-layout');
  light((layout ?? found) as HTMLElement);
  return true;
}

/**
 * The part of the editor that scrolls, from something in it outwards through the shadow roots.
 * @param element Something in it.
 * @returns The element that scrolls, or undefined when everything fits.
 */
function scrollerOf(element: Element): Element | undefined {
  const outwards = (node: Element): Element | null => node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as Partial<ShadowRoot>).host ?? null;
  for (let at = outwards(element); at; at = outwards(at)) {
    if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return undefined;
}

/**
 * Scroll to an element and light it up for a moment. Drawn by an animation, so nothing of the page's own
 * styling is touched and nothing is left behind.
 *
 * Not `scrollIntoView`: that one scrolls everything around the element as well, out of the frame and into
 * the desktop, and a window's frame then shows its content halfway up.
 * @param element The element, in the document's frame.
 */
function light(element: HTMLElement): void {
  const scroller = scrollerOf(element);
  if (scroller) {
    const [box, view] = [element.getBoundingClientRect(), scroller.getBoundingClientRect()];
    const calm = element.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // In the middle, but never so far that the start of a long field is out of sight.
    const top = box.top - view.top - Math.max((view.height - box.height) / 2, 0);
    scroller.scrollBy({ top, behavior: calm ? 'auto' : 'smooth' });
  }
  const lit = { outline: '3px solid var(--uui-color-focus, #3879ff)', outlineOffset: '6px', borderRadius: '2px' };
  const out = { ...lit, outlineColor: 'transparent' };
  element.animate([lit, { ...lit, offset: 0.75 }, out], { duration: LIT_MS, easing: 'ease-out' });
}
