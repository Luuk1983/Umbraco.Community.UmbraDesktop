/**
 * What tells one block from another. Pure.
 *
 * Umbraco 19 gives the place of a block a key of its own beside the key of its content, since blocks can
 * show an item of the Library and two of them can show the same one. A block from before that has the
 * key of its content for both, or no key for its place at all in the markup of a rich text.
 */

/**
 * The key a comparison knows a block by.
 * @param placeKey The key of its place.
 * @param contentKey The key of its content.
 * @returns The key of the content, with that of the place before it when that is another one.
 */
export function blockKey(placeKey: string | null | undefined, contentKey: string): string {
  return !placeKey || placeKey === contentKey ? contentKey : `${placeKey}/${contentKey}`;
}

/**
 * The same for the element that stands for a block in a rich text.
 * @param element The element.
 * @returns The key, or an empty text when it names no content.
 */
export function blockKeyOf(element: Element): string {
  return blockKey(element.getAttribute('data-key'), element.getAttribute('data-content-key') ?? '');
}
