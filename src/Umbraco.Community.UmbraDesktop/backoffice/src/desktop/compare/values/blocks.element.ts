import { isEmptyValue } from '../field-diff';
import type { UmbraDesktopCompareLookup } from '../lookup';
import type { UmbraDesktopCompareVariant } from '../rows';
import type { UmbraDesktopBlockDifference, UmbraDesktopFieldDifference } from '../types';
import { BLOCK_EDGE, BLOCK_TINT, fieldLine, markedStyles } from './marked';
import './value.element.js';
import { css, customElement, html, nothing, property, repeat, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import '@umbraco-cms/backoffice/property';
import '@umbraco-cms/backoffice/ufm';

/** Stands in a term for the block's name, which is an element and not a word. */
const NAME_PLACE = '\u0000';

/** A field of a block that is ready to draw. */
interface BlockField {
  field: UmbraDesktopFieldDifference;
  label: string;
  isSetting: boolean;
  dataTypeKey?: string;
}

/**
 * The blocks of a field in the other version, closed as they are in the editor, and each opening to its own
 * fields. One that differs is yellow, and one that is only in the editor is a dashed line, since it is not in this version. The fields are drawn
 * by the same element that draws a page's, so a block in a block works however deep.
 */
@customElement('umbradesktop-compare-blocks')
export class UmbraDesktopCompareBlocksElement extends UmbLitElement {
  /** The blocks, in the order of the other version. */
  @property({ attribute: false })
  blocks: ReadonlyArray<UmbraDesktopBlockDifference> = [];

  /** The key of the field's data type, which says what a block of each type is called. */
  @property({ attribute: false })
  dataTypeKey?: string;

  /** The language and segment on screen. */
  @property({ attribute: false })
  variant?: UmbraDesktopCompareVariant;

  /** What the pane knows about types, languages and rights. */
  @property({ attribute: false })
  lookup?: UmbraDesktopCompareLookup;

  /**
   * The blocks somebody opened, by key. The fields of a closed one are not drawn: with a page full of blocks,
   * that is hundreds of editors nobody looks at.
   */
  @state()
  private _open: ReadonlySet<string> = new Set();

  /**
   * What is not the same about a block besides its fields, which are marked where they are.
   * @param block The block.
   * @returns The words, one or two each.
   */
  #remarks(block: UmbraDesktopBlockDifference): string[] {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    if (block.presence === 'removed') return [term('compareBlockGone')];
    return [
      ...(block.moved ? [term('compareBlockElsewhere')] : []),
      ...(block.layoutChanged ? [term('compareBlockLayout')] : []),
      ...block.shown.map(({ culture, now }) =>
        culture
          ? term(now ? 'compareBlockShownIn' : 'compareBlockHiddenIn', this.lookup?.languageName(culture) ?? culture)
          : term(now ? 'compareBlockShown' : 'compareBlockHidden'),
      ),
    ];
  }

  /**
   * What a block is called: the way its data type says, as on the page, and otherwise by its type. One that
   * shows an item of the Library has the name of that item, as in the editor.
   * @param block The block.
   * @returns The template.
   */
  #name(block: UmbraDesktopBlockDifference) {
    if (block.libraryKey) return html`${this.#libraryItem(block)?.name || this.localize.term('umbraDesktop_compareBlockLibrary')}`;
    const settings = this.lookup?.editorOf(this.dataTypeKey)?.config.find((setting) => setting.alias === 'blocks')?.value;
    const label = Array.isArray(settings)
      ? (settings as Array<{ contentElementTypeKey?: string; label?: string }>).find((type) => type.contentElementTypeKey === block.typeKey)?.label
      : undefined;
    if (!label) return html`${this.localize.string(this.lookup?.typeOf(block.typeKey)?.name) || this.localize.term('umbraDesktop_compareBlock')}`;
    const side = block.presence === 'added' ? 'after' : 'before';
    const values = (fields: ReadonlyArray<UmbraDesktopFieldDifference>) =>
      Object.fromEntries(
        fields.filter((field) => field.culture === null || field.culture === this.variant?.culture).map((field) => [field.alias, field[side]]),
      );
    return html`<umb-ufm-render inline .markdown=${label} .value=${{ ...values(block.fields), $settings: values(block.settings) }}></umb-ufm-render>`;
  }

  /**
   * The item of the Library a block shows.
   * @param block The block.
   * @returns The item, or undefined when the block has content of its own or the item is not there.
   */
  #libraryItem(block: UmbraDesktopBlockDifference) {
    return block.libraryKey ? this.lookup?.libraryItem(block.libraryKey, this.variant?.culture) : undefined;
  }

  /**
   * The fields of a block to show: all that hold something, or only the ones that differ when that is what
   * the pane shows. A block without any that differ is always whole, since it has nothing else to say. In
   * the order of its type, and without the ones this person may not see.
   * @param block The block.
   * @returns The fields.
   */
  #fields(block: UmbraDesktopBlockDifference): BlockField[] {
    const only = !!this.lookup?.onlyChanges && this.#isRewritten(block);
    const pick = (list: ReadonlyArray<UmbraDesktopFieldDifference>, typeKey: string | undefined, isSetting: boolean): BlockField[] => {
      const known = (typeKey && this.lookup?.typeOf(typeKey)?.fields) || [];
      return list
        .filter((field) => !field.same || (!only && !isEmptyValue(field.editorAlias, field.before)))
        .map((field) => ({ field, at: known.findIndex((k) => k.alias === field.alias) }))
        .filter(({ at }) => at === -1 || (this.lookup?.mayView(known[at].key) ?? true))
        .sort((a, b) => (a.at === -1 ? known.length : a.at) - (b.at === -1 ? known.length : b.at))
        .map(({ field, at }) => ({ field, label: this.localize.string(known[at]?.label ?? field.alias), isSetting, dataTypeKey: known[at]?.dataTypeKey }));
    };
    return [...pick(block.fields, block.typeKey, false), ...pick(block.settings, block.settingsTypeKey, true)];
  }

  /**
   * Whether both versions have a block and something in it differs.
   * @param block The block.
   * @returns True when it does.
   */
  #isRewritten(block: UmbraDesktopBlockDifference): boolean {
    return block.presence === 'both' && [...block.fields, ...block.settings].some((field) => !field.same);
  }

  /**
   * The line for a block that is not in this version.
   * @param block The block.
   * @returns The template.
   */
  #ghost(block: UmbraDesktopBlockDifference) {
    const [before, after] = this.localize.term('umbraDesktop_compareBlockOnlyYours', NAME_PLACE).split(NAME_PLACE);
    return html`<div class="block ghost"><div class="head"><span class="name">${before}${this.#name(block)}${after}</span></div></div>`;
  }

  /**
   * One block of this version.
   * @param block The block.
   * @returns The template.
   */
  #block(block: UmbraDesktopBlockDifference) {
    const open = this._open.has(block.key);
    const onToggle = (event: Event) => {
      const now = (event.target as HTMLDetailsElement).open;
      if (now !== open) this._open = new Set(now ? [...this._open, block.key] : [...this._open].filter((key) => key !== block.key));
    };
    const remarks = this.#remarks(block);
    const icon = this.#libraryItem(block)?.icon ?? this.lookup?.typeOf(block.typeKey)?.icon;
    const head = html`${icon ? html`<umb-icon name=${icon} aria-hidden="true"></umb-icon>` : nothing}
      <span class="name">${this.#name(block)}</span>
      ${this.#isRewritten(block) ? html`<span class="spoken">${this.localize.term('umbraDesktop_compareDiffers')}</span>` : nothing}
      ${remarks.length ? html`<span class="remark">${this.localize.list(remarks)}</span>` : nothing}`;
    const kind = `block ${block.same ? '' : 'differs'}`;
    const fields = this.#fields(block);
    if (!fields.length) return html`<div class=${kind}><div class="head">${head}</div></div>`;
    return html`<details class=${kind} ?open=${open} @toggle=${onToggle}>
      <summary class="head">${head}<span class="chevron" aria-hidden="true"></span></summary>
      ${open
        ? html`<div class="inner">
            ${repeat(
              fields,
              ({ field, isSetting }) => `${isSetting}|${field.alias}|${field.culture}|${field.segment}`,
              (field) => this.#field(field, block),
            )}
          </div>`
        : nothing}
    </details>`;
  }

  /**
   * One field of a block, in the layout Umbraco draws the fields of a page in.
   * @param shown The field.
   * @param block The block it is in.
   * @returns The template.
   */
  #field({ field, label, isSetting, dataTypeKey }: BlockField, block: UmbraDesktopBlockDifference) {
    // A block that is only in this version is new as a whole, so there is nothing to mark in it.
    const same = field.same || block.presence !== 'both';
    const about = [
      ...(isSetting ? [this.localize.term('umbraDesktop_compareSettings')] : []),
      ...(field.culture ? [this.lookup?.languageName(field.culture) ?? field.culture] : []),
    ];
    return html`<umb-property-layout class="field ${same ? '' : 'differs'}" .label=${label}>
      ${about.length ? html`<span slot="description" class="about">${this.localize.list(about)}</span>` : nothing}
      <umbradesktop-compare-value
        slot="editor"
        .editorAlias=${field.editorAlias}
        .older=${field.before}
        .newer=${same ? field.before : field.after}
        .same=${same}
        .dataTypeKey=${dataTypeKey}
        .variant=${field.culture ? { culture: field.culture, segment: field.segment } : this.variant}
        .inBlock=${true}
        .lookup=${this.lookup}></umbradesktop-compare-value>
    </umb-property-layout>`;
  }

  override render() {
    return repeat(
      this.blocks,
      (block) => block.key,
      (block) => (block.presence === 'added' ? this.#ghost(block) : this.#block(block)),
    );
  }

  static override styles = [
    markedStyles,
    css`
      /* In a rich text this is in the middle of an element that selects as a whole and does not wrap. */
      :host {
        white-space: normal;
        user-select: text;
      }
      .block {
        overflow: clip;
        border: 1px solid var(--uui-color-border);
        border-radius: var(--uui-border-radius);
        background: var(--uui-color-surface);
      }
      .block + .block {
        margin-top: var(--uui-size-space-1);
      }
      .head {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-2) var(--uui-size-space-3);
        min-height: var(--uui-size-14);
        box-sizing: border-box;
        padding: var(--uui-size-space-2) var(--uui-size-space-3);
      }
      .block.differs {
        border-color: ${BLOCK_EDGE};
      }
      .differs > .head {
        background: ${BLOCK_TINT};
      }
      summary.head {
        cursor: pointer;
        list-style: none;
      }
      summary.head::-webkit-details-marker {
        display: none;
      }
      /* Drawn rather than the browser's triangle, which a flex row drops. */
      .chevron {
        flex: none;
        width: 6px;
        height: 6px;
        border: solid currentColor;
        border-width: 0 1.5px 1.5px 0;
        rotate: -45deg;
      }
      details[open] > summary > .chevron {
        rotate: 45deg;
      }
      summary.head:focus-visible {
        outline: 2px solid var(--uui-color-focus);
        outline-offset: -2px;
      }
      umb-icon {
        flex: none;
        font-size: var(--uui-size-6);
      }
      .name {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .remark,
      .about {
        color: var(--uui-color-text-alt);
        font-size: 13px;
      }
      .remark {
        max-width: 50%;
        text-align: right;
      }
      .ghost {
        border-style: dashed;
        background: none;
        color: var(--uui-color-text-alt);
      }
      .inner {
        padding: 0 var(--uui-size-space-5);
        border-top: 1px solid var(--uui-color-divider);
      }
      .field {
        position: relative;
        padding: var(--uui-size-space-4) 0;
      }
      .field.differs::before {
        ${fieldLine('var(--uui-size-space-5)')}
        top: var(--uui-size-space-4);
        bottom: var(--uui-size-space-4);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-blocks': UmbraDesktopCompareBlocksElement;
  }
}
