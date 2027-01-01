import { blockKey } from './block-key';
import { sameCanonical } from './canonical';
import type {
  UmbraDesktopBlockDifference,
  UmbraDesktopBlockShown,
  UmbraDesktopCompareValue,
  UmbraDesktopFieldDifference,
} from './types';

/**
 * What changed in a block editor's value: Block List, Block Grid, a single block, or the blocks in a
 * rich text. Pure.
 *
 * All four store the same thing: the layout says which blocks there are and in what order, the content
 * and the settings hold their fields, and `expose` says in which languages each is shown. A block has a
 * key that stays with it, so a block is recognised however far it moved or however much it changed.
 */

/** One place in a layout. Blocks migrated from an older Umbraco may still be named by their UDI. */
interface LayoutEntry {
  /** The key of the place itself, which Umbraco has since 19. */
  key?: string | null;
  contentKey?: string | null;
  contentUdi?: string | null;
  settingsKey?: string | null;
  settingsUdi?: string | null;
  /** Whether the content is an item of the Library, of which the page stores nothing but the key. */
  isExternalContent?: boolean | null;
  areas?: ReadonlyArray<{ key: string; items?: ReadonlyArray<LayoutEntry> }> | null;
}

/** The content or the settings of one block. */
interface BlockData {
  key?: string | null;
  udi?: string | null;
  contentTypeKey: string;
  values?: ReadonlyArray<Partial<UmbraDesktopCompareValue>> | null;
}

/** What every block editor stores. */
export interface UmbraDesktopBlockValue {
  layout?: Record<string, ReadonlyArray<LayoutEntry> | undefined> | null;
  contentData?: ReadonlyArray<BlockData> | null;
  settingsData?: ReadonlyArray<BlockData> | null;
  expose?: ReadonlyArray<{ contentKey: string; culture?: string | null; segment?: string | null }> | null;
}

/** One block as it sits in one version. */
interface PlacedBlock {
  /** What it is known by, see `blockKey`. */
  key: string;
  /** The key of its content, which is what `expose` names. */
  contentKey: string;
  /** Whether that content is an item of the Library. */
  inLibrary: boolean;
  /** What it sits in: the block and area above it, or nothing at the top. */
  container: string;
  /** The rest of its layout entry, its keys and its areas left out. */
  place: Record<string, unknown>;
  content: BlockData;
  settings?: BlockData;
}

/** Compares two sets of fields; `diffFields`, handed over so this file does not need that one. */
type DiffFields = (
  before: ReadonlyArray<Partial<UmbraDesktopCompareValue>>,
  after: ReadonlyArray<Partial<UmbraDesktopCompareValue>>,
) => UmbraDesktopFieldDifference[];

/**
 * Whether a value is one a block editor stored, told by its shape rather than by the editor's alias, so
 * the block editor of a package is read as well.
 * @param value The value.
 * @returns True when it is.
 */
export function isBlockValue(value: unknown): value is UmbraDesktopBlockValue {
  const candidate = value as UmbraDesktopBlockValue | null | undefined;
  return !!candidate && typeof candidate === 'object' && typeof candidate.layout === 'object' && Array.isArray(candidate.contentData);
}

/**
 * The blocks in a value, in reading order, each before the blocks in its areas.
 *
 * Only what the layout names. An editor can leave the content of a removed block behind, and what is
 * not in the layout is not on the page.
 * @param value The stored value.
 * @param order For a rich text, the keys in the order the text names them, which is where its blocks
 * really are.
 * @returns The blocks.
 */
function placedBlocks(value: UmbraDesktopBlockValue | null | undefined, order?: ReadonlyArray<string>): PlacedBlock[] {
  const byKey = (list: ReadonlyArray<BlockData> | null | undefined) => new Map((list ?? []).map((data) => [data.key ?? data.udi ?? '', data]));
  const contents = byKey(value?.contentData);
  const settings = byKey(value?.settingsData);
  const found: PlacedBlock[] = [];
  const walk = (entries: ReadonlyArray<LayoutEntry> | null | undefined, container: string) => {
    for (const entry of entries ?? []) {
      const { key: placeKey, contentKey: ownKey, contentUdi, settingsKey, settingsUdi, isExternalContent, areas, ...place } = entry;
      const contentKey = ownKey ?? contentUdi ?? '';
      const key = blockKey(placeKey, contentKey);
      const inLibrary = !!isExternalContent;
      const content = inLibrary ? { contentTypeKey: '' } : contents.get(contentKey);
      if (!content) continue;
      found.push({ key, contentKey, inLibrary, container, place, content, settings: settings.get(settingsKey ?? settingsUdi ?? '') });
      for (const area of areas ?? []) walk(area.items, `${key}/${area.key}`);
    }
  };
  for (const entries of Object.values(value?.layout ?? {})) walk(entries, '');
  if (!order) return found;
  return order.flatMap((key) => found.find((block) => block.key === key) ?? []);
}

/**
 * The blocks that kept their order, as the largest set that did, so that dragging one block past ten
 * others is one block moved and not ten.
 *
 * The longest increasing subsequence of the old positions, read in the new order.
 * @param positions Each block's old position, in the new order.
 * @returns The indexes, into `positions`, of the blocks that stayed.
 */
function stayedInOrder(positions: ReadonlyArray<number>): Set<number> {
  const best: number[] = [];
  const previous: number[] = [];
  const tails: number[] = [];
  positions.forEach((position, index) => {
    let at = tails.findIndex((tail) => positions[tail] >= position);
    if (at === -1) at = tails.length;
    previous[index] = at > 0 ? tails[at - 1] : -1;
    tails[at] = index;
  });
  for (let index = tails[tails.length - 1] ?? -1; index >= 0; index = previous[index]) best.push(index);
  return new Set(best);
}

/**
 * How each block that both versions have moved, if it did.
 * @param before The other version's blocks.
 * @param after The editor's blocks.
 * @returns The way each moved block went, by key.
 */
function movedBlocks(before: ReadonlyArray<PlacedBlock>, after: ReadonlyArray<PlacedBlock>): Map<string, 'up' | 'down' | 'elsewhere'> {
  const moved = new Map<string, 'up' | 'down' | 'elsewhere'>();
  const was = new Map(before.map((block) => [block.key, block]));
  for (const block of after) if (was.has(block.key) && was.get(block.key)!.container !== block.container) moved.set(block.key, 'elsewhere');
  // Order is compared among the blocks both versions have in the same place, so one added above the
  // others does not make all of them moved.
  for (const container of new Set(after.map((block) => block.container))) {
    const stayed = (list: ReadonlyArray<PlacedBlock>, other: ReadonlyMap<string, PlacedBlock>) =>
      list.filter((block) => block.container === container && other.get(block.key)?.container === container).map((block) => block.key);
    const now = stayed(after, was);
    const then = stayed(before, new Map(after.map((block) => [block.key, block])));
    const positions = now.map((key) => then.indexOf(key));
    const kept = stayedInOrder(positions);
    positions.forEach((position, index) => {
      if (!kept.has(index)) moved.set(now[index], index < position ? 'up' : 'down');
    });
  }
  return moved;
}

/**
 * The languages in which a block came into view or went out of it.
 * @param key The key of its content.
 * @param before The other version's value.
 * @param after The editor's value.
 * @returns One entry per language and segment that changed.
 */
function shownChanges(key: string, before: UmbraDesktopBlockValue, after: UmbraDesktopBlockValue): UmbraDesktopBlockShown[] {
  const variants = (value: UmbraDesktopBlockValue) =>
    new Map(
      (value.expose ?? [])
        .filter((entry) => entry.contentKey === key)
        .map((entry) => [`${entry.culture ?? ''}|${entry.segment ?? ''}`, { culture: entry.culture ?? null, segment: entry.segment ?? null }]),
    );
  const was = variants(before);
  const is = variants(after);
  return [
    ...[...is].filter(([id]) => !was.has(id)).map(([, variant]) => ({ ...variant, now: true })),
    ...[...was].filter(([id]) => !is.has(id)).map(([, variant]) => ({ ...variant, now: false })),
  ];
}

/**
 * What changed between two values of a block editor.
 * @param before The other version's value.
 * @param after The value in the editor.
 * @param diffFields Compares two sets of fields.
 * @param order For a rich text, the keys each text names, in order.
 * @returns Every block of either version, in the order of the other version, which is the one the pane
 * shows. One that is only in the editor comes after the block it follows there.
 */
export function diffBlocks(
  before: unknown,
  after: unknown,
  diffFields: DiffFields,
  order?: { before: ReadonlyArray<string>; after: ReadonlyArray<string> },
): UmbraDesktopBlockDifference[] {
  const valueBefore = isBlockValue(before) ? before : {};
  const valueAfter = isBlockValue(after) ? after : {};
  const was = placedBlocks(valueBefore, order?.before);
  const is = placedBlocks(valueAfter, order?.after);
  const wasByKey = new Map(was.map((block) => [block.key, block]));
  const isByKey = new Map(is.map((block) => [block.key, block]));
  const moved = movedBlocks(was, is);

  const compare = (old: PlacedBlock | undefined, now: PlacedBlock | undefined): UmbraDesktopBlockDifference => {
    const block = (now ?? old) as PlacedBlock;
    const both = !!old && !!now;
    const fields = diffFields(old?.content.values ?? [], now?.content.values ?? []);
    const settings = diffFields(old?.settings?.values ?? [], now?.settings?.values ?? []);
    const layoutChanged = both && !sameCanonical(old.place, now.place);
    const shown = both ? shownChanges(block.contentKey, valueBefore, valueAfter) : [];
    return {
      key: block.key,
      typeKey: block.content.contentTypeKey,
      libraryKey: block.inLibrary ? block.contentKey : undefined,
      settingsTypeKey: (now?.settings ?? old?.settings)?.contentTypeKey,
      presence: both ? 'both' : now ? 'added' : 'removed',
      moved: moved.get(block.key),
      layoutChanged,
      shown,
      fields,
      settings,
      same: both && !layoutChanged && !shown.length && !moved.has(block.key) && [...fields, ...settings].every((field) => field.same),
    };
  };

  const found = was.map((block) => compare(block, isByKey.get(block.key)));
  is.forEach((block, index) => {
    if (wasByKey.has(block.key)) return;
    const follows = index > 0 ? found.findIndex((other) => other.key === is[index - 1].key) : -1;
    found.splice(follows + 1, 0, compare(undefined, block));
  });
  return found;
}
