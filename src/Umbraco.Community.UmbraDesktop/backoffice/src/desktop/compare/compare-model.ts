import type { UmbraDesktopApp } from '../types';

/**
 * Compare's app alias, which is also its kind as an attached window: one per document window, and
 * asking again focuses the one already open.
 */
export const UMBRADESKTOP_COMPARE_APP_ALIAS = 'umbradesktop.compare';

/**
 * The content width Compare opens at, the width it was drawn at: a sentence of changed text on a few
 * lines, and an editor that keeps most of its window.
 */
export const UMBRADESKTOP_COMPARE_OPEN_WIDTH = 440;

/** What the pane is told when it opens. */
export type UmbraDesktopCompareProps = {
  /** The document window it is attached to. */
  ownerId: string;
  /** The document's key. */
  unique: string;
};

/**
 * The app a comparison opens in: an element app, attached to one document window, and never in the
 * launcher because it means nothing without a document. Pure.
 * @param ownerId The document window it belongs to.
 * @param unique The document's key.
 * @param title The pane's title, already localized with the document's name in it.
 * @returns The app.
 */
export function createCompareApp(ownerId: string, unique: string, title: string): UmbraDesktopApp {
  const props: UmbraDesktopCompareProps = { ownerId, unique };
  return {
    alias: UMBRADESKTOP_COMPARE_APP_ALIAS,
    name: title,
    icon: 'icon-columns-2',
    content: { kind: 'element', element: () => import('./compare.element.js'), props },
    chromeProfile: 'bare',
    defaultSize: { w: UMBRADESKTOP_COMPARE_OPEN_WIDTH, h: 700 },
    minSize: { w: 320, h: 300 },
  };
}
