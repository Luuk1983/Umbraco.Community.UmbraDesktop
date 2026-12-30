import type { UmbraDesktopCompareRepository } from '../repository';
import type { UmbraDesktopCompareSource } from './source';

/**
 * One older version Umbraco kept when the page was published.
 * @param repository Asks the server.
 * @param id The version's key.
 * @param label Its name in the list: when, and by whom.
 * @param from What the comparison goes from.
 * @returns The source.
 */
export function versionSource(repository: UmbraDesktopCompareRepository, id: string, label: string, from: string): UmbraDesktopCompareSource {
  return { kind: 'version', id, label, from, load: () => repository.version(id) };
}
