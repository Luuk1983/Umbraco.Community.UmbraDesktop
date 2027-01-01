import type { UmbraDesktopWorkspaceSubject } from '../dirty-watcher';
import { isLivePage } from './live';
import { UmbraDesktopPublishedController } from './published.controller';
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';

/** Asks the server whether it keeps anything of a page besides its draft, in any of its languages. */
type HasOlderVersions = (unique: string, cultures: ReadonlyArray<string | null>) => Promise<boolean>;

/**
 * Knows whether there is another version of a page to compare it with, for the button that opens Compare.
 *
 * A page that is live has one. A page that is not may have been taken offline, and then its older versions
 * are still there, which only the server knows. That is asked once for such a page.
 */
export class UmbraDesktopCompareAvailability extends UmbControllerBase {
  #onChange: () => void;
  #hasOlderVersions: HasOlderVersions;

  /** The pages that are not live: whether the server has older versions, or undefined while it is being asked. */
  #answers = new Map<string, boolean | undefined>();

  /**
   * @param host The window.
   * @param onChange Called when the answer for a page may be another one.
   * @param hasOlderVersions Asks the server, unless a test stands in for it.
   */
  constructor(host: UmbControllerHost, onChange: () => void, hasOlderVersions?: HasOlderVersions) {
    super(host);
    this.#onChange = onChange;
    // Fetched when it is first needed, since most pages somebody opens are live.
    this.#hasOlderVersions =
      hasOlderVersions ?? (async (...page) => new (await import('./repository')).UmbraDesktopCompareRepository(this).hasOlderVersions(...page));
    new UmbraDesktopPublishedController(this, (unique) => {
      if (this.#answers.delete(unique)) this.#onChange();
    });
  }

  /** Stops listening to the page last followed. */
  #stopFollowing?: () => void;

  /**
   * Look again whenever another saved version of a page arrives. The window hears which page it shows before
   * that page has been loaded, and nothing after.
   * @param subject The page, or undefined when the window shows none.
   */
  follow(subject: UmbraDesktopWorkspaceSubject | undefined): void {
    this.#stopFollowing?.();
    let last = subject?.getPersistedData();
    this.#stopFollowing = subject?.editor?.onChange(() => {
      const saved = subject.getPersistedData();
      if (saved === last) return;
      last = saved;
      this.#onChange();
    });
  }

  override destroy(): void {
    this.#stopFollowing?.();
    super.destroy();
  }

  /**
   * Whether there is nothing to compare a page with.
   * @param unique The page.
   * @param saved The page as last saved, from its workspace.
   * @returns True only once that is known. Until then it is not said.
   */
  hasNothing(unique: string, saved: unknown): boolean {
    if (!saved || isLivePage(saved)) return false;
    if (!this.#answers.has(unique)) void this.#ask(unique, saved);
    return this.#answers.get(unique) === false;
  }

  /**
   * Ask the server about one page.
   * @param unique The page.
   * @param saved The page as last saved, which says which languages it has.
   */
  async #ask(unique: string, saved: unknown): Promise<void> {
    this.#answers.set(unique, undefined);
    // Without an answer the button stays usable, and the pane says what is wrong.
    const variants = (saved as { variants?: ReadonlyArray<{ culture?: string | null }> }).variants ?? [];
    const cultures = [...new Set(variants.map(({ culture }) => culture ?? null))];
    const has = await this.#hasOlderVersions(unique, cultures.length ? cultures : [null]).catch(() => true);
    if (!this.#answers.has(unique)) return;
    this.#answers.set(unique, has);
    this.#onChange();
  }
}
