import type { UmbraDesktopCompareRepository } from '../repository';
import type { UmbraDesktopCompareSource } from './source';

/** The published version's place in the list. */
export const PUBLISHED_SOURCE_ID = 'published';

/** The states of a language in which something of it is live. */
const LIVE_STATES: ReadonlyArray<unknown> = ['Published', 'PublishedPendingChanges'];

/**
 * Whether one language of a page is live. Pure.
 *
 * Asked per language, because a page can be published in one and not in another, and "what goes live if
 * I publish" is a question about the one being edited. A segment has no state of its own.
 * @param saved The page as last saved, from its workspace.
 * @param culture The language, or null on a page that has none.
 * @returns True when it is.
 */
export function isPublished(saved: unknown, culture: string | null): boolean {
  const variants = (saved as { variants?: ReadonlyArray<{ culture?: string | null; segment?: string | null; state?: unknown }> } | undefined)?.variants;
  return !!variants?.some((variant) => (variant.culture ?? null) === culture && !variant.segment && LIVE_STATES.includes(variant.state));
}

/**
 * The page as it is live.
 * @param repository Asks the server.
 * @param unique The document.
 * @param label Its name in the list.
 * @param from What the comparison goes from.
 * @returns The source.
 */
export function publishedSource(repository: UmbraDesktopCompareRepository, unique: string, label: string, from: string): UmbraDesktopCompareSource {
  return { kind: 'published', id: PUBLISHED_SOURCE_ID, label, from, load: () => repository.published(unique) };
}
