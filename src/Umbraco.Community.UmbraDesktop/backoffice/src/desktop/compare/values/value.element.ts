import { diffBlocksOf, isEmptyValue, isRichText } from '../field-diff';
import type { UmbraDesktopCompareLookup } from '../lookup';
import type { UmbraDesktopCompareVariant } from '../rows';
import { diffRichText, diffText } from '../text-diff';
import { markedStyles, markedText } from './marked';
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
 * A field's value in the other version, looking the way it looked, with what is not the same in the editor
 * marked in it. The editor's own value is only read to find that: it is in the page beside the pane.
 */
@customElement('umbradesktop-compare-value')
export class UmbraDesktopCompareValueElement extends UmbLitElement {
  /** The editor both values are from. */
  @property({ attribute: false })
  editorAlias = '';

  /** The other version's value, which is the one shown. Not `before`, which every element already has as a method. */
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
   * A term, for the helper that marks text.
   * @param key The key.
   * @returns The words.
   */
  #term = (key: string) => this.localize.term(key);

  /**
   * A remark about the value, under it.
   * @param key The term.
   * @returns The template.
   */
  #note(key: string) {
    return html`<div class="note">${this.#term(key)}</div>`;
  }

  /**
   * A date as this person reads one. The time is left out when the page has none.
   * @returns The date, or the stored text when it is not one.
   */
  #date(): string {
    const stored = String(this.older);
    const date = new Date(stored);
    if (Number.isNaN(date.getTime())) return stored;
    const day = { day: 'numeric', month: 'long', year: 'numeric' } as const;
    const options: Intl.DateTimeFormatOptions = /\d:\d/.test(stored) && !/00:00:00/.test(stored) ? { ...day, hour: 'numeric', minute: '2-digit' } : day;
    return this.lookup?.formatDate(date, options) ?? this.localize.date(date, options);
  }

  /** A colour as a swatch with its name. */
  #colour() {
    const held = (typeof this.older === 'string' ? { value: this.older } : this.older) as { value?: string; label?: string } | null | undefined;
    if (!held?.value) return nothing;
    const colour = /^[0-9a-f]{3,8}$/i.test(held.value) ? `#${held.value}` : held.value;
    const label = held.label && held.label !== held.value ? held.label : colour;
    return html`<span class="swatch" style="background:${colour}" aria-hidden="true"></span>${label}`;
  }

  /** A rich text, what else changed in it, and the blocks inside that differ. */
  #richText() {
    const markup = (value: unknown) => (isRichText(value) ? value.markup : '');
    const diff = diffRichText(markup(this.older), markup(this.newer));
    const blocks = diffBlocksOf(this.older, this.newer).filter((block) => !block.same);
    const editor = this.#editor();
    return html`
      ${editor
        ? this.#inEditor(diff.parts)
        : html`<div class="text">${markedText(diff.parts, this.#term)}</div>`}
      ${this.same
        ? nothing
        : html`${diff.markupOnly ? this.#note(MARKUP_TERMS[diff.markupOnly]) : diff.linksChanged ? this.#note('umbraDesktop_compareLinks') : nothing}
          ${blocks.length ? this.#blocks(blocks) : nothing}`}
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
   * The value in the field's own editor.
   * @param parts Its text in parts, for an editor that shows it as text.
   * @returns The template.
   */
  #inEditor(parts?: ReturnType<typeof diffText>) {
    const editor = this.#editor();
    return html`<umbradesktop-compare-editor
      .editor=${editor}
      .value=${this.older}
      .variant=${this.variant}
      .parts=${this.same ? undefined : parts}
      @umbradesktop-compare-editor-failed=${() => (this._failedEditor = editor?.uiAlias)}></umbradesktop-compare-editor>`;
  }

  /**
   * Blocks, each opening to its own fields.
   * @param blocks The blocks.
   * @returns The template.
   */
  #blocks(blocks: ReturnType<typeof diffBlocksOf>) {
    return html`<umbradesktop-compare-blocks
      .blocks=${blocks}
      .dataTypeKey=${this.dataTypeKey}
      .variant=${this.variant}
      .lookup=${this.lookup}></umbradesktop-compare-blocks>`;
  }

  /** The value, by its kind. */
  #body() {
    const { older, newer, editorAlias, same } = this;
    const editor = this.#editor();
    const kind = valueKind(editorAlias, older, newer, (alias) => !!this.lookup?.hasSummary(alias), editor?.uiAlias);
    // Before anything is said to be empty: a list that was empty still says which blocks came after it.
    if (kind === 'blocks' && (!same || this.inBlock || !editor)) {
      const blocks = diffBlocksOf(older, newer);
      if (blocks.length) return this.#blocks(blocks);
    }
    if (isEmptyValue(editorAlias, older)) return html`<span class="empty">${this.#term('umbraDesktop_compareEmpty')}</span>`;
    if (kind === 'rich') return this.#richText();
    // Text is only drawn here to mark words in it, in a box that looks like the field it is typed in.
    if (kind === 'text' && !(same && editor)) return html`<div class="text">${markedText(diffText(asWords(older), asWords(newer)), this.#term)}</div>`;
    if (editor) return this.#inEditor();
    switch (kind) {
      case 'toggle':
        return this.#term(older ? 'general_yes' : 'general_no');
      case 'date':
        return this.#date();
      case 'colour':
        return this.#colour();
      case 'words':
        return asWords(older);
      case 'summary':
        return html`<umbradesktop-compare-summary .editorAlias=${editorAlias} .value=${older}></umbradesktop-compare-summary>`;
      default:
        return html`<span class="note">${this.#term('umbraDesktop_compareUnknown')}</span>`;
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
      /* The look of Umbraco's own text field when it is readonly. The line breaks somebody typed are part of
         the text. An address without a space must not push the pane wider than it is. */
      .text {
        box-sizing: border-box;
        min-height: var(--uui-size-11);
        padding: 5px var(--uui-size-space-3);
        border: 1px solid var(--uui-color-disabled-standalone, var(--uui-color-border));
        border-radius: var(--uui-border-radius);
        background: var(--uui-color-disabled);
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .swatch {
        display: inline-block;
        width: 1em;
        height: 1em;
        margin-right: var(--uui-size-space-1);
        vertical-align: -0.12em;
        border: 1px solid var(--uui-color-border);
        border-radius: 2px;
      }
      .note,
      umbradesktop-compare-editor + umbradesktop-compare-blocks,
      .note + umbradesktop-compare-blocks {
        margin-top: var(--uui-size-space-2);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-value': UmbraDesktopCompareValueElement;
  }
}
