import { isBlockValue } from '../block-diff';
import { isRichText, TOGGLE_EDITOR } from '../field-diff';

/**
 * How a field is shown, by what it holds. Pure.
 *
 * The rule under all of it: what is on screen is something the editor of the page would recognise. So a
 * value is shown in the property editor it was made in. Two kinds are not, because an editor cannot show
 * what changed in them: text gets its words marked, and blocks are listed by what happened to each.
 *
 * Everything after that is for a field whose editor is not there, such as one of a package that was
 * removed. It is then put in words. Umbraco's own `valueSummary` extensions turn keys into names and are
 * used wherever they do that, but they are made for a cell in a table, and for some editors that is only
 * a tick or a count. Those have a way of their own here. What nobody can show says "Changed".
 */

/** The ways a row can show its two values. */
export type UmbraDesktopValueKind =
  | 'text'
  | 'rich'
  | 'blocks'
  | 'editor'
  | 'toggle'
  | 'date'
  | 'colour'
  | 'summary'
  | 'words'
  | 'unknown';

/** The editors on screen a person types text in, compared word by word. */
const TEXT_UIS: ReadonlyArray<string> = [
  'Umb.PropertyEditorUi.TextBox',
  'Umb.PropertyEditorUi.TextArea',
  'Umb.PropertyEditorUi.MarkdownEditor',
  'Umb.PropertyEditorUi.CodeEditor',
  'Umb.PropertyEditorUi.EmailAddress',
];

/**
 * How those store their text, for when the editor on screen is not known. That one is asked first: a
 * package can keep a choice, an icon for example, in the same way as a text.
 */
const TEXT_EDITORS: ReadonlyArray<string> = [
  'Umbraco.TextBox',
  'Umbraco.TextArea',
  'Umbraco.MarkdownEditor',
  // The code editor.
  'Umbraco.Plain.String',
  'Umbraco.EmailAddress',
];

/** The colour editors, whose summary is a swatch without a word beside it. */
const COLOUR_EDITORS: ReadonlyArray<string> = ['Umbraco.ColorPicker', 'Umbraco.ColorPicker.EyeDropper'];

/** The editor that stores a date as text. The newer date editors have a summary that reads well. */
const DATE_EDITOR = 'Umbraco.DateTime';

/** One key, or the way Umbraco writes a reference to something. */
const KEY = /^(umb:\/\/\S+|\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?)$/i;

/** A tag, which in a value nobody typed as text is markup some editor stored. */
const TAG = /<\/?[a-z][^>]*>/i;

/**
 * Whether a text is data somebody's code stored, and not something a person wrote.
 * @param text The text.
 * @param typed Whether it comes from an editor a person types text in.
 * @returns True when it must not be shown.
 */
function isStoredData(text: string, typed: boolean): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.split(',').every((part) => KEY.test(part.trim()))) return true;
  if (/^[[{]/.test(trimmed)) {
    try {
      JSON.parse(trimmed);
      return true;
    } catch {
      // Text that only starts with a bracket.
    }
  }
  return !typed && TAG.test(trimmed);
}

/**
 * Whether a value can be written out as it is: a text, a number, yes or no, or a list of those.
 * @param value The value.
 * @param typed Whether it comes from an editor a person types text in.
 * @returns True when it can. Nothing at all can, as "Empty".
 */
function isPlain(value: unknown, typed: boolean): boolean {
  if (value === undefined || value === null || typeof value === 'number') return true;
  if (typeof value === 'string') return !isStoredData(value, typed);
  return Array.isArray(value) && value.every((item) => ['string', 'number'].includes(typeof item) && isPlain(item, typed));
}

/**
 * The way to show a field.
 * @param editorAlias The editor that wrote it.
 * @param before The other version's value.
 * @param after The value in the editor.
 * @param hasSummary Whether a `valueSummary` is registered for an editor.
 * @param uiAlias The editor on screen, when the site has it.
 * @returns The way.
 */
export function valueKind(
  editorAlias: string,
  before: unknown,
  after: unknown,
  hasSummary: (editorAlias: string) => boolean,
  uiAlias?: string,
): UmbraDesktopValueKind {
  const either = (test: (value: unknown) => boolean) => test(before) || test(after);
  if (either(isRichText)) return 'rich';
  if (either(isBlockValue)) return 'blocks';
  const typed = uiAlias ? TEXT_UIS.includes(uiAlias) : TEXT_EDITORS.includes(editorAlias);
  const plain = isPlain(before, typed) && isPlain(after, typed);
  if (uiAlias) return typed && plain ? 'text' : 'editor';
  if (editorAlias === TOGGLE_EDITOR) return 'toggle';
  if (COLOUR_EDITORS.includes(editorAlias)) return 'colour';
  if (typed) return plain ? 'text' : 'unknown';
  if (editorAlias === DATE_EDITOR && plain) return 'date';
  // A list of words needs nobody to look anything up. A single word may be a key to something, so there
  // a package's own summary goes first.
  if (plain && either(Array.isArray)) return 'words';
  if (hasSummary(editorAlias)) return 'summary';
  return plain ? 'words' : 'unknown';
}

/**
 * A plain value written out.
 * @param value The value.
 * @returns The words, empty when there is nothing.
 */
export function asWords(value: unknown): string {
  if (value === undefined || value === null) return '';
  return Array.isArray(value) ? value.map(String).join(', ') : String(value);
}

/**
 * Whether words somebody else's code came up with are stored data after all, as a summary that only
 * repeats its value gives for a key.
 * @param words The words.
 * @returns True when they must not be shown.
 */
export function showsStoredData(words: string): boolean {
  return isStoredData(words, false);
}
