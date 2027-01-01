import { diffBlocks, isBlockValue } from './block-diff';
import { canonical, sameCanonical } from './canonical';
import { canonicalMarkup, namedBlocks } from './text-diff';
import type {
  UmbraDesktopBlockDifference,
  UmbraDesktopComparable,
  UmbraDesktopCompareName,
  UmbraDesktopCompareValue,
  UmbraDesktopFieldDifference,
} from './types';

/**
 * Two versions of a page in, a list of fields out. Pure.
 *
 * What counts as a difference is what an editor would call one. `conflict/value-compare.ts` answers a
 * narrower question, whether two saves carry the same data, and may err towards "different". Here an
 * error either way is what the design calls a failure, so each kind of value has its own rule for what
 * means the same.
 */

/** The editor whose missing value means "off" rather than "nothing". */
export const TOGGLE_EDITOR = 'Umbraco.TrueFalse';
const MEDIA_PICKER = 'Umbraco.MediaPicker3';
const LINK_PICKER = 'Umbraco.MultiUrlPicker';
const EYE_DROPPER = 'Umbraco.ColorPicker.EyeDropper';

/**
 * How far, of 255, one part of a colour may be off before it is another colour. Umbraco's eye dropper
 * goes through hue, saturation and lightness on the way, and hands `#112233` back as `#112131`.
 */
const COLOUR_ROUNDING = 2;

/** A rich text as Umbraco stores it. */
export interface UmbraDesktopRichText {
  /** The markup. */
  markup: string;
  /** The blocks in it. */
  blocks?: unknown;
}

/**
 * Whether a value is a rich text.
 * @param value The value.
 * @returns True when it is.
 */
export function isRichText(value: unknown): value is UmbraDesktopRichText {
  return !!value && typeof value === 'object' && typeof (value as UmbraDesktopRichText).markup === 'string';
}

/**
 * Read a page out of a workspace's data or a server's answer, which name the same things alike.
 *
 * Without its template. An older version does not say which one it had, and the published page always
 * answers that it has none, so there is nothing to compare it with (design §14).
 * @param model The data.
 * @returns The page.
 */
export function toComparable(model: unknown): UmbraDesktopComparable {
  const page = (model ?? {}) as {
    values?: ReadonlyArray<Partial<UmbraDesktopCompareValue>>;
    variants?: ReadonlyArray<Partial<UmbraDesktopCompareName>>;
  };
  return {
    values: (page.values ?? []).map(completeValue),
    names: (page.variants ?? []).map((v) => ({ culture: v.culture ?? null, segment: v.segment ?? null, name: v.name ?? '' })),
  };
}

/**
 * A value with every part named, for the ones that leave the empty parts out.
 * @param value The value as stored.
 * @returns The value.
 */
function completeValue(value: Partial<UmbraDesktopCompareValue>): UmbraDesktopCompareValue {
  return {
    alias: value.alias ?? '',
    editorAlias: value.editorAlias ?? '',
    culture: value.culture ?? null,
    segment: value.segment ?? null,
    value: value.value,
  };
}

/**
 * The blocks of a block editor or of a rich text, compared.
 * @param before The other version's value.
 * @param after The value in the editor.
 * @returns The blocks of either version.
 */
export function diffBlocksOf(before: unknown, after: unknown): UmbraDesktopBlockDifference[] {
  if (!isRichText(before) && !isRichText(after)) return diffBlocks(before, after, diffFields);
  const blocks = (value: unknown) => (isRichText(value) ? value.blocks : undefined);
  const named = (value: unknown) => (isRichText(value) ? namedBlocks(value.markup) : []);
  return diffBlocks(blocks(before), blocks(after), diffFields, { before: named(before), after: named(after) });
}

/**
 * A value with everything taken out that no editor chose.
 * @param editorAlias The editor.
 * @param value The stored value.
 * @returns What is left to compare.
 */
function meaning(editorAlias: string, value: unknown): unknown {
  if (editorAlias === TOGGLE_EDITOR) return value ?? false;
  if (editorAlias === MEDIA_PICKER && Array.isArray(value)) {
    // The key names the pick, not the picture, and a crop nobody drew is the picture as it is.
    return value.map((pick: { mediaKey?: string; focalPoint?: unknown; crops?: Array<{ coordinates?: unknown }> }) => ({
      mediaKey: pick?.mediaKey,
      focalPoint: pick?.focalPoint,
      crops: (pick?.crops ?? []).filter((crop) => crop.coordinates),
    }));
  }
  if (editorAlias === LINK_PICKER && Array.isArray(value)) {
    // For a link inside the site, Umbraco looks up the address, the icon and whether the page is
    // published each time it answers. Those say something about the other page, not about this link.
    return value.map((link: Record<string, unknown>) => {
      const { icon: _icon, published: _published, trashed: _trashed, url, ...chosen } = link ?? {};
      return chosen.unique ? chosen : { ...chosen, url };
    });
  }
  // A cropper or an upload field without a file still holds its list of crops.
  if (value && typeof value === 'object' && 'src' in value && !(value as { src?: unknown }).src) return undefined;
  return value;
}

/**
 * Whether two hexadecimal colours are the same but for rounding.
 * @param a One colour.
 * @param b The other.
 * @returns True when they are. False for anything that is not two colours written the same way.
 */
function sameColour(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  const parts = (colour: string) => (/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(colour) ? colour.slice(1).match(/../g)! : []).map((part) => parseInt(part, 16));
  const other = parts(b);
  return other.length > 0 && parts(a).every((part, index) => Math.abs(part - other[index]) <= COLOUR_ROUNDING);
}

/**
 * Whether an editor would call two stored values the same.
 * @param editorAlias The editor that wrote them.
 * @param before One value.
 * @param after The other.
 * @returns True when they are the same.
 */
export function sameValue(editorAlias: string, before: unknown, after: unknown): boolean {
  if (before === after) return true;
  if (isRichText(before) || isRichText(after)) {
    const markup = (value: unknown) => (isRichText(value) ? canonicalMarkup(value.markup) : '');
    return markup(before) === markup(after) && diffBlocksOf(before, after).every((block) => block.same);
  }
  if (isBlockValue(before) || isBlockValue(after)) return diffBlocksOf(before, after).every((block) => block.same);
  if (editorAlias === EYE_DROPPER && sameColour(before, after)) return true;
  const a = meaning(editorAlias, before);
  const b = meaning(editorAlias, after);
  // One editor stores a number as a number and the server gives it back as text, or the other way around.
  if (typeof a !== typeof b && [a, b].every((v) => typeof v === 'number' || typeof v === 'string')) return String(a) === String(b);
  return sameCanonical(a, b);
}

/**
 * Whether a value holds nothing an editor would see.
 * @param editorAlias The editor.
 * @param value The stored value.
 * @returns True when it is empty.
 */
export function isEmptyValue(editorAlias: string, value: unknown): boolean {
  if (isRichText(value) || isBlockValue(value)) return sameValue(editorAlias, undefined, value);
  return canonical(meaning(editorAlias, value)) === undefined;
}

/**
 * Compare two sets of values: a page's, or a block's.
 * @param before The other version's values.
 * @param after The values in the editor.
 * @returns Every field either has, the ones that are the same included.
 */
export function diffFields(
  before: ReadonlyArray<Partial<UmbraDesktopCompareValue>>,
  after: ReadonlyArray<Partial<UmbraDesktopCompareValue>>,
): UmbraDesktopFieldDifference[] {
  const keyed = (values: ReadonlyArray<Partial<UmbraDesktopCompareValue>>) =>
    new Map(values.map(completeValue).map((value) => [`${value.alias}|${value.culture ?? ''}|${value.segment ?? ''}`, value]));
  const was = keyed(before);
  const is = keyed(after);
  return [...new Set([...is.keys(), ...was.keys()])].map((key) => {
    const old = was.get(key);
    const now = is.get(key);
    const known = (now ?? old) as UmbraDesktopCompareValue;
    const editorAlias = now?.editorAlias || old?.editorAlias || '';
    return {
      alias: known.alias,
      editorAlias,
      culture: known.culture,
      segment: known.segment,
      before: old?.value,
      after: now?.value,
      same: sameValue(editorAlias, old?.value, now?.value),
    };
  });
}
