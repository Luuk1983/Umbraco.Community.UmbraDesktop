import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbDocumentTypeDetailRepository } from '@umbraco-cms/backoffice/document-type';

/** A tab or group of a content type, with only what the order reads. */
interface Container {
  id: string;
  name: string;
  type: string;
  parent: { id: string } | null;
  sortOrder: number;
}

/** The part of Umbraco's content type model a comparison reads. */
export interface UmbraDesktopCompareContentType {
  unique: string;
  name: string;
  icon?: string | null;
  variesByCulture?: boolean;
  containers: ReadonlyArray<Container>;
  properties: ReadonlyArray<{
    unique: string;
    alias: string;
    name: string;
    description?: string | null;
    container?: { id: string } | null;
    sortOrder: number;
    variesByCulture: boolean;
    variesBySegment: boolean;
    dataType?: { unique: string };
  }>;
  /** The types whose fields it has as well. */
  compositions?: ReadonlyArray<{ contentType: { unique: string } }>;
}

/** Gets one type from the server. Rejects when it cannot be read. */
type FetchType = (key: string) => Promise<UmbraDesktopCompareContentType>;

/** A field of a page or a block: what to call it, and where it varies. */
export interface UmbraDesktopCompareField {
  /** The key of the property type, which is what a permission on one field names. */
  key: string;
  /** Its alias. */
  alias: string;
  /** Its label, as the editor shows it. May hold a localization token. */
  label: string;
  /** What it says under its label, which is markdown. */
  description?: string;
  /** The tab it is on, by name, which is what makes two tabs one. Undefined for a field outside the tabs. */
  tab?: string;
  /** The group it is in, by name. Undefined for a field outside the groups. */
  group?: string;
  /** Whether each language has its own value. */
  variesByCulture: boolean;
  /** Whether each segment has its own value. */
  variesBySegment: boolean;
  /** The key of its data type, which says which editor it has. */
  dataTypeKey?: string;
}

/** A page type or an element type, ready to label rows with. */
export interface UmbraDesktopCompareType {
  /** Its name. May hold a localization token. */
  name: string;
  /** Its icon. */
  icon?: string;
  /** Its fields, in the order the editor shows them. */
  fields: UmbraDesktopCompareField[];
}

/** One step from the top of the page to a field: groups before tabs, then by sort order. */
type Step = [rank: number, sortOrder: number, name: string];

/**
 * The fields of a type in the order the editor shows them: what sits outside a tab first, then tab by
 * tab, and in each the loose fields before the groups.
 *
 * A type is its own definition plus its compositions, and Umbraco shows tabs and groups with the same
 * name as one. The type's own then says where that one goes, so it does here too. Pure.
 * @param types The type itself first, then its compositions.
 * @returns The fields.
 */
export function orderedFields(types: ReadonlyArray<UmbraDesktopCompareContentType>): UmbraDesktopCompareField[] {
  const containers = new Map(types.flatMap((type) => type.containers.map((container) => [container.id, container] as const)));
  /** The names from the top down, which is what makes two containers the same one. */
  const pathOf = (container: Container): string => {
    const parent = container.parent && containers.get(container.parent.id);
    return `${parent ? pathOf(parent) : ''}/${container.type}:${container.name}`;
  };
  // Filled from the type itself first, so a composition never moves a group the type has as well.
  const sortOrders = new Map<string, number>();
  for (const container of containers.values()) {
    const path = pathOf(container);
    if (!sortOrders.has(path)) sortOrders.set(path, container.sortOrder);
  }
  const stepsTo = (container: Container): Step[] => {
    const parent = container.parent && containers.get(container.parent.id);
    const own: Step = [container.type === 'Tab' ? 2 : 1, sortOrders.get(pathOf(container)) ?? 0, container.name];
    return [...(parent ? stepsTo(parent) : []), own];
  };
  /** The name of the tab or the group a field is in, looking upwards from its container. */
  const nameOf = (kind: string, container: Container | null | undefined): string | undefined => {
    if (!container) return undefined;
    return container.type === kind ? container.name : nameOf(kind, container.parent && containers.get(container.parent.id));
  };
  const placed = types.flatMap((type) =>
    type.properties.map((property) => {
      const container = property.container && containers.get(property.container.id);
      const own: Step = [0, property.sortOrder, ''];
      return { property, tab: nameOf('Tab', container || null), group: nameOf('Group', container || null), steps: [...(container ? stepsTo(container) : []), own] };
    }),
  );
  placed.sort((a, b) => {
    for (let i = 0; i < Math.min(a.steps.length, b.steps.length); i++) {
      const [rankA, sortA, nameA] = a.steps[i];
      const [rankB, sortB, nameB] = b.steps[i];
      const order = rankA - rankB || sortA - sortB || nameA.localeCompare(nameB);
      if (order) return order;
    }
    return a.steps.length - b.steps.length;
  });
  return placed.map(({ property, tab, group }) => ({
    key: property.unique,
    alias: property.alias,
    label: property.name,
    description: property.description || undefined,
    tab,
    group,
    variesByCulture: property.variesByCulture,
    variesBySegment: property.variesBySegment,
    dataTypeKey: property.dataType?.unique,
  }));
}

/**
 * Loads page types and element types by key, each once, with its compositions.
 *
 * Through the repository the editor uses, so whoever may edit a page may read its labels. The page's own
 * type goes the same way as its blocks' rather than being read off the open editor, which makes one path
 * to test. Not through core's `UmbContentTypeStructureManager`, which the first build used: it also loads
 * every data type, and throws from its own observers when it is let go before those have arrived.
 */
export class UmbraDesktopCompareTypes extends UmbControllerBase {
  #fetch: FetchType;

  /** Every single type that was asked for, a composition included. */
  #parts = new Map<string, Promise<UmbraDesktopCompareContentType>>();

  /** The whole types that are on their way. */
  #loading = new Map<string, Promise<void>>();

  /** The whole types that arrived. One that could not be read is there without fields, so nothing waits for it. */
  #types = new Map<string, UmbraDesktopCompareType>();

  /**
   * @param host The element the loading lives and dies with.
   * @param fetchType Gets one type. Umbraco's own repository, unless a test stands in for it.
   */
  constructor(host: UmbControllerHost, fetchType?: FetchType) {
    super(host);
    if (fetchType) {
      this.#fetch = fetchType;
      return;
    }
    const repository = new UmbDocumentTypeDetailRepository(this);
    this.#fetch = async (key) => {
      const { data, error } = await repository.requestByUnique(key);
      if (!data) throw error ?? new Error('No answer');
      return data;
    };
  }

  /**
   * A type that has been loaded.
   * @param key Its key.
   * @returns The type, or undefined when it has not arrived.
   */
  get(key: string): UmbraDesktopCompareType | undefined {
    return this.#types.get(key);
  }

  /**
   * Load every type of a list that is not there yet.
   * @param keys The keys.
   * @returns When all have arrived or failed: true when there was something to load.
   */
  async load(keys: Iterable<string>): Promise<boolean> {
    const missing = [...new Set(keys)].filter((key) => key && !this.#types.has(key));
    await Promise.all(
      missing.map((key) => {
        if (!this.#loading.has(key)) this.#loading.set(key, this.#load(key));
        return this.#loading.get(key);
      }),
    );
    return missing.length > 0;
  }

  /**
   * Load one type with everything it is composed of.
   * @param key The type's key.
   */
  async #load(key: string): Promise<void> {
    try {
      const all = new Map<string, UmbraDesktopCompareContentType>();
      const collect = async (part: string): Promise<void> => {
        if (all.has(part)) return;
        if (!this.#parts.has(part)) this.#parts.set(part, this.#fetch(part));
        const found = await this.#parts.get(part)!;
        all.set(part, found);
        for (const { contentType } of found.compositions ?? []) await collect(contentType.unique);
      };
      await collect(key);
      this.#types.set(key, { name: all.get(key)!.name, icon: all.get(key)!.icon ?? undefined, fields: orderedFields([...all.values()]) });
    } catch {
      this.#types.set(key, { name: '', icon: undefined, fields: [] });
    } finally {
      this.#loading.delete(key);
    }
  }
}
