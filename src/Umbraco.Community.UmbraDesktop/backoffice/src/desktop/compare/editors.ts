import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbDataTypeDetailRepository } from '@umbraco-cms/backoffice/data-type';

/** The editor a field has on the page: which one, and how its data type set it up. */
export interface UmbraDesktopCompareEditor {
  /** The alias of the property editor UI. */
  uiAlias: string;
  /** Its settings. */
  config: Array<{ alias: string; value: unknown }>;
}

/** The part of a data type this reads. */
interface DataType {
  unique: string;
  editorUiAlias: string | null;
  values: UmbraDesktopCompareEditor['config'];
}

/** Gets data types from the server, leaving out the ones that do not exist. */
type FetchDataTypes = (keys: string[]) => Promise<ReadonlyArray<DataType>>;

/**
 * Finds the editor of a field by its data type, so an older value can be shown in the editor it was
 * made in. Every data type is asked for once, and all that are missing in one request.
 */
export class UmbraDesktopCompareEditors extends UmbControllerBase {
  #fetch: FetchDataTypes;

  /** What was asked for: the editor, or undefined for a data type that is gone or has none. */
  #editors = new Map<string, UmbraDesktopCompareEditor | undefined>();

  /**
   * @param host The element the loading lives and dies with.
   * @param fetchDataTypes Gets data types. Umbraco's own repository, unless a test stands in for it.
   */
  constructor(host: UmbControllerHost, fetchDataTypes?: FetchDataTypes) {
    super(host);
    if (fetchDataTypes) {
      this.#fetch = fetchDataTypes;
      return;
    }
    const repository = new UmbDataTypeDetailRepository(this);
    this.#fetch = async (keys) => (await repository.requestByUniques(keys)).data ?? [];
  }

  /**
   * The editor of a data type that has been loaded.
   * @param key The data type's key.
   * @returns The editor, or undefined when it has not arrived or there is none.
   */
  get(key: string): UmbraDesktopCompareEditor | undefined {
    return this.#editors.get(key);
  }

  /**
   * Load every data type of a list that was not asked for yet. A failure counts as "no editor": the
   * field is then shown in words.
   * @param keys The keys.
   * @returns When the answer is in: true when there was something to load.
   */
  async load(keys: Iterable<string>): Promise<boolean> {
    const missing = [...new Set(keys)].filter((key) => key && !this.#editors.has(key));
    if (!missing.length) return false;
    let found: ReadonlyArray<DataType> = [];
    try {
      found = await this.#fetch(missing);
    } catch {
      // Said above: without an answer the words are what is left.
    }
    for (const key of missing) {
      const dataType = found.find((candidate) => candidate.unique === key);
      this.#editors.set(key, dataType?.editorUiAlias ? { uiAlias: dataType.editorUiAlias, config: dataType.values } : undefined);
    }
    return true;
  }
}
