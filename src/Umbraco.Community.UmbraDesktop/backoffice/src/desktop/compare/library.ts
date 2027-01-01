import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbElementItemRepository } from '@umbraco-cms/backoffice/element';

/** The part of Umbraco's item model that is read. */
interface LibraryItem {
  unique: string;
  documentType: { icon?: string | null };
  variants: ReadonlyArray<{ culture: string | null; name: string }>;
}

/** Gets items of the Library from the server, leaving out the ones that are gone or out of reach. */
type FetchItems = (keys: string[]) => Promise<ReadonlyArray<LibraryItem>>;

/** An item of the Library, as a block that shows it is called. */
export interface UmbraDesktopCompareLibraryItem {
  /** Its name. */
  name: string;
  /** The icon of its type. */
  icon?: string;
}

/**
 * Finds the names of the Library items that blocks show. A page stores only which item it is, and the
 * editor calls such a block by the name of the item.
 *
 * Its content is not compared: it is not part of the page, and is the same in every version of it.
 */
export class UmbraDesktopCompareLibrary extends UmbControllerBase {
  #fetch: FetchItems;

  /** What was asked for: the item, or undefined for one that is gone or that this person may not see. */
  #items = new Map<string, LibraryItem | undefined>();

  /**
   * @param host The element the loading lives and dies with.
   * @param fetchItems Gets items. Umbraco's own repository, unless a test stands in for it.
   */
  constructor(host: UmbControllerHost, fetchItems?: FetchItems) {
    super(host);
    if (fetchItems) {
      this.#fetch = fetchItems;
      return;
    }
    const repository = new UmbElementItemRepository(this);
    this.#fetch = async (keys) => (await repository.requestItems(keys)).data ?? [];
  }

  /**
   * An item that has been loaded.
   * @param key Its key.
   * @param culture The language on screen.
   * @returns The item, or undefined when it has not arrived or there is none.
   */
  get(key: string, culture: string | null | undefined): UmbraDesktopCompareLibraryItem | undefined {
    const item = this.#items.get(key);
    const variant = item?.variants.find((one) => one.culture === (culture ?? null)) ?? item?.variants[0];
    return item && variant ? { name: variant.name, icon: item.documentType.icon ?? undefined } : undefined;
  }

  /**
   * Load every item of a list that was not asked for yet. Without an answer the block is only said to
   * come from the Library.
   * @param keys The keys.
   * @returns When the answer is in: true when there was something to load.
   */
  async load(keys: Iterable<string>): Promise<boolean> {
    const missing = [...new Set(keys)].filter((key) => key && !this.#items.has(key));
    if (!missing.length) return false;
    let found: ReadonlyArray<LibraryItem> = [];
    try {
      found = await this.#fetch(missing);
    } catch {
      // Said above: without an answer there is no name.
    }
    for (const key of missing) this.#items.set(key, found.find((item) => item.unique === key));
    return true;
  }
}
