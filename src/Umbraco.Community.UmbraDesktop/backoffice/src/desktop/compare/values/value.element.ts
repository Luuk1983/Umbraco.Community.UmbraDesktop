import { diffBlocksOf, isRichText, isEmptyValue } from '../field-diff';
import type { UmbraDesktopCompareLookup } from '../lookup';
import type { UmbraDesktopCompareVariant } from '../rows';
import { diffRichText, diffText } from '../text-diff';
import { beforeAfter, markedStyles, markedText } from './marked';
import { asWords, valueKind } from './value-kind';
import './blocks.element.js';
import './editor.element.js';
import './summary.element.js';
import type { PropertyValues } from '@umbraco-cms/backoffice/external/lit';
import { css, customElement, html, nothing, property, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';

/** The words for why two texts with the same words are not the same. */
const MARKUP_TERMS = {
  formatting: 'umbraDesktop_compareFormatting',
  links: 'umbraDesktop_compareLinks',
  blocks: 'umbraDesktop_compareBlockMoved',
} as const;

/**
 * One field's two values, in the way that fits what it holds (`value-kind.ts`). With `same` set it
 * shows the one value, so an older version can be read as a whole.
 *
 * A value in its own editor is the older one, with the new one left out: that is in the page beside the
 * pane, in the same editor. `showNewer` is for where it is not.
 */
@customElement('umbradesktop-compare-value')
export class UmbraDesktopCompareValueElement extends UmbLitElement {
  /** The editor both values are from. */
  @property({ attribute: false })
  editorAlias = '';

  /** The other version's value. Not `before`, which every element already has as a method. */
  @property({ attribute: false })
  older: unknown;

  /** The value in the editor. */
  @property({ attribute: false })
  newer: unknown;

  /** Whether the two are the same. */
  @property({ attribute: false })
  same = false;

  /** The key of the field's data type, which leads to its editor. */
  @property({ attribute: false })
  dataTypeKey?: string;

  /** The language and segment on screen, for an editor whose value depends on it. */
  @property({ attribute: false })
  variant?: UmbraDesktopCompareVariant;

  /** Whether an editor for the new value is needed as well, because it is not on screen in the page. */
  @property({ attribute: false })
  showNewer = false;

  /**
   * Whether the field is in a block. Blocks in a block are then always listed: an editor would show only
   * their names, and here they cannot be opened.
   */
  @property({ attribute: false })
  inBlock = false;

  /** What the pane knows about types, languages and rights. */
  @property({ attribute: false })
  lookup?: UmbraDesktopCompareLookup;

  /** The editor that could not be built, which leaves the words. */
  @state()
  private _failedEditor?: string;

  /** The name of the other version's file, once the server has said it is gone. */
  @state()
  private _missingFile?: string;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('older')) void this.#checkFile();
  }

  /** Find out whether the file the other version names still exists. */
  async #checkFile(): Promise<void> {
    this._missingFile = undefined;
    const src = (this.older as { src?: unknown } | null | undefined)?.src;
    if (typeof src !== 'string' || !src || !this.lookup) return;
    const exists = await this.lookup.fileExists(src);
    if (!exists && (this.older as { src?: unknown } | undefined)?.src === src) this._missingFile = src.split('/').pop();
  }

  /**
   * A term, for the helpers that draw marked text.
   * @param key The key.
   * @returns The words.
   */
  #term = (key: string) => this.localize.term(key);

  /**
   * Two short values in words, or "Changed" when the words do not show what changed.
   * @param before The one.
   * @param after The other.
   * @returns The template.
   */
  #words(before: string, after: string) {
    if (this.same) return html`<div class="text">${before}</div>`;
    if (before === after) return html`<span class="note">${this.#term('umbraDesktop_compareChanged')}</span>`;
    return beforeAfter(before, after, this.#term);
  }

  /**
   * A date as this person reads one. The time is left out when the page has none.
   * @param value The stored text.
   * @returns The date, or the stored text when it is not one.
   */
  #date(value: unknown): string {
    if (typeof value !== 'string' || !value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const hasTime = [this.older, this.newer].some((side) => typeof side === 'string' && /\d:\d/.test(side) && !/00:00:00/.test(side));
    const day = { day: 'numeric', month: 'long', year: 'numeric' } as const;
    const options: Intl.DateTimeFormatOptions = hasTime ? { ...day, hour: 'numeric', minute: '2-digit' } : day;
    return this.lookup?.formatDate(date, options) ?? this.localize.date(date, options);
  }

  /**
   * A colour as a swatch with its name.
   * @param value The stored colour, on its own or with a label.
   * @returns The template, or nothing when there is none.
   */
  #colour(value: unknown) {
    const held = (typeof value === 'string' ? { value } : value) as { value?: string; label?: string } | null | undefined;
    if (!held?.value) return nothing;
    const colour = /^[0-9a-f]{3,8}$/i.test(held.value) ? `#${held.value}` : held.value;
    const label = held.label && held.label !== held.value ? held.label : colour;
    return html`<span class="swatch" style="background:${colour}" aria-hidden="true"></span>${label}`;
  }

  /** The text of a rich text, what else changed in it, and the blocks inside. */
  #richText() {
    const markup = (value: unknown) => (isRichText(value) ? value.markup : '');
    const diff = diffRichText(markup(this.older), markup(this.newer));
    const blocks = diffBlocksOf(this.older, this.newer);
    const changedWords = diff.parts.some((part) => part.kind !== 'same');
    return html`
      ${this.same || changedWords ? markedText(diff.parts, this.#term) : nothing}
      ${diff.markupOnly && !this.same ? html`<span class="note">${this.#term(MARKUP_TERMS[diff.markupOnly])}</span>` : nothing}
      ${changedWords && diff.linksChanged ? html`<div class="note">${this.#term('umbraDesktop_compareLinks')}</div>` : nothing}
      ${blocks.length && (this.same || blocks.some((block) => !block.same))
        ? html`<umbradesktop-compare-blocks .blocks=${blocks} .same=${this.same} .variant=${this.variant} .lookup=${this.lookup}></umbradesktop-compare-blocks>`
        : nothing}
    `;
  }

  /**
   * The editor of this field, when the site has it and it could be built.
   * @returns The editor, or undefined when the value has to be put in words.
   */
  #editor() {
    const editor = this.lookup?.editorOf(this.dataTypeKey);
    return editor && editor.uiAlias !== this._failedEditor ? editor : undefined;
  }

  /**
   * A value in the field's own editor.
   * @param value The value.
   * @returns The template.
   */
  #inEditor(value: unknown) {
    const editor = this.#editor();
    if (isEmptyValue(this.editorAlias, value)) return html`<span class="empty">${this.#term('umbraDesktop_compareEmpty')}</span>`;
    return html`<umbradesktop-compare-editor
      .editor=${editor}
      .value=${value}
      .variant=${this.variant}
      @umbradesktop-compare-editor-failed=${() => (this._failedEditor = editor?.uiAlias)}></umbradesktop-compare-editor>`;
  }

  /** The older value in the field's own editor, and the new one when it is not in the page. */
  #editors() {
    return html`
      <div class="caption">${this.#term('umbraDesktop_compareBefore')}</div>
      ${this.#inEditor(this.older)}
      ${this.showNewer
        ? html`<div class="caption">${this.#term('umbraDesktop_compareNow')}</div>
            ${this.#inEditor(this.newer)}`
        : nothing}
    `;
  }

  /** The value, by its kind. */
  #body() {
    const { older: before, newer: after, editorAlias, same } = this;
    if (same && isEmptyValue(editorAlias, before)) return html`<span class="empty">${this.#term('umbraDesktop_compareEmpty')}</span>`;
    const editor = this.#editor();
    const kind = valueKind(editorAlias, before, after, (alias) => !!this.lookup?.hasSummary(alias), editor?.uiAlias);
    // Nothing to mark or to list when both are the same, so then everything can look the way it does.
    if (same && editor && !(kind === 'blocks' && this.inBlock)) return this.#inEditor(before);
    switch (kind) {
      case 'editor':
        return this.#editors();
      case 'rich':
        return this.#richText();
      case 'blocks':
        return html`<umbradesktop-compare-blocks
          .blocks=${diffBlocksOf(before, after)}
          .same=${same}
          .variant=${this.variant}
          .lookup=${this.lookup}></umbradesktop-compare-blocks>`;
      case 'text':
        return markedText(same ? diffText(asWords(before), asWords(before)) : diffText(asWords(before), asWords(after)), this.#term);
      case 'toggle': {
        const word = (value: unknown) => this.#term(value ? 'general_yes' : 'general_no');
        return this.#words(word(before), word(after));
      }
      case 'date':
        return this.#words(this.#date(before), this.#date(after));
      case 'colour':
        return same ? this.#colour(before) : beforeAfter(this.#colour(before), this.#colour(after), this.#term);
      case 'words':
        return this.#words(asWords(before), asWords(after));
      case 'summary':
        return html`<umbradesktop-compare-summary
          .editorAlias=${editorAlias}
          .older=${before}
          .newer=${after}
          .same=${same}></umbradesktop-compare-summary>`;
      default:
        return html`<span class="note">${this.#term(same ? 'umbraDesktop_compareUnknown' : 'umbraDesktop_compareChanged')}</span>`;
    }
  }

  override render() {
    return html`${this.#body()}${this._missingFile
      ? html`<div class="note">${this.localize.term('umbraDesktop_compareFileGone', this._missingFile)}</div>`
      : nothing}`;
  }

  static override styles = [
    markedStyles,
    css`
      .swatch {
        display: inline-block;
        width: 1em;
        height: 1em;
        margin-right: var(--uui-size-space-1);
        vertical-align: -0.12em;
        border: 1px solid var(--uui-color-border);
        border-radius: 2px;
      }
      .caption {
        color: var(--uui-color-text-alt);
        font-size: 12px;
      }
      umbradesktop-compare-editor + .caption,
      .empty + .caption {
        margin-top: var(--uui-size-space-2);
      }
      umbradesktop-compare-blocks {
        margin-top: var(--uui-size-space-1);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-value': UmbraDesktopCompareValueElement;
  }
}
