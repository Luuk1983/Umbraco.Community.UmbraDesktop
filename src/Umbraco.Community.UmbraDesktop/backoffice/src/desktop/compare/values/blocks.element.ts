import { isEmptyValue } from '../field-diff';
import type { UmbraDesktopCompareLookup } from '../lookup';
import type { UmbraDesktopCompareVariant } from '../rows';
import type { UmbraDesktopBlockDifference, UmbraDesktopFieldDifference } from '../types';
import { markedStyles } from './marked';
import './value.element.js';
import { css, customElement, html, nothing, property, repeat, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';

/** Up to this many changed blocks are open from the start; more than that and the list is easier folded. */
const OPEN_LIMIT = 10;

/** A field of a block that is ready to draw. */
interface BlockField {
  field: UmbraDesktopFieldDifference;
  label: string;
  isSetting: boolean;
  dataTypeKey?: string;
}

/**
 * The blocks of a field: what was added, removed, moved or changed, each opening to its own fields. The
 * fields are drawn by the same element that draws a page's, so a block in a block works however deep.
 */
@customElement('umbradesktop-compare-blocks')
export class UmbraDesktopCompareBlocksElement extends UmbLitElement {
  /** Every block of either version, the same ones included. */
  @property({ attribute: false })
  blocks: ReadonlyArray<UmbraDesktopBlockDifference> = [];

  /** Whether the whole field is the same, so its blocks are here to be read. */
  @property({ attribute: false })
  same = false;

  /** The language and segment on screen. */
  @property({ attribute: false })
  variant?: UmbraDesktopCompareVariant;

  /** What the pane knows about types, languages and rights. */
  @property({ attribute: false })
  lookup?: UmbraDesktopCompareLookup;

  /**
   * The blocks somebody opened or closed, by key. The fields of a closed one are not drawn: with a page
   * full of blocks, that is hundreds of editors nobody looks at.
   */
  @state()
  private _toggled: ReadonlyMap<string, boolean> = new Map();

  /**
   * What happened to a block, in a word or two each.
   * @param block The block.
   * @returns The words.
   */
  #marks(block: UmbraDesktopBlockDifference): string[] {
    const term = (key: string, ...args: string[]) => this.localize.term(`umbraDesktop_${key}`, ...args);
    if (block.presence === 'added') return [term('compareAdded')];
    if (block.presence === 'removed') return [term('compareRemoved')];
    return [
      ...(block.moved ? [term({ up: 'compareMovedUp', down: 'compareMovedDown', elsewhere: 'compareMoved' }[block.moved])] : []),
      ...(this.#isRewritten(block) ? [term('compareChanged')] : []),
      ...(block.layoutChanged ? [term('compareLayout')] : []),
      ...block.shown.map(({ culture, now }) =>
        culture
          ? term(now ? 'compareShownIn' : 'compareHiddenIn', this.lookup?.languageName(culture) ?? culture)
          : term(now ? 'compareShown' : 'compareHidden'),
      ),
    ];
  }

  /**
   * The fields of a block to show: the ones that differ, or all that hold something when none does. A
   * block that only moved has nothing else to tell it from the next one of its type. In the order of its type, and without the ones this person may not see.
   * @param block The block.
   * @returns The fields.
   */
  #fields(block: UmbraDesktopBlockDifference): BlockField[] {
    const whole = [...block.fields, ...block.settings].every((field) => field.same);
    const pick = (list: ReadonlyArray<UmbraDesktopFieldDifference>, typeKey: string | undefined, isSetting: boolean): BlockField[] => {
      const known = (typeKey && this.lookup?.typeOf(typeKey)?.fields) || [];
      return list
        .filter((field) => (whole || block.presence !== 'both' ? !isEmptyValue(field.editorAlias, block.presence === 'added' ? field.after : field.before) : !field.same))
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
   * One block.
   * @param block The block.
   * @param startsOpen Whether it is open until somebody closes it.
   * @returns The template.
   */
  #block(block: UmbraDesktopBlockDifference, startsOpen: boolean) {
    const open = this._toggled.get(block.key) ?? startsOpen;
    // A block that is only in one version has one value in each field, which is then simply shown.
    const only = block.presence === 'added' ? 'after' : block.presence === 'removed' ? 'before' : undefined;
    const onToggle = (event: Event) => {
      const now = (event.target as HTMLDetailsElement).open;
      if (now !== open) this._toggled = new Map(this._toggled).set(block.key, now);
    };
    const type = this.lookup?.typeOf(block.typeKey);
    const head = html`<span class="name">${this.localize.string(type?.name) || this.localize.term('umbraDesktop_compareBlock')}</span>
      <span class="marks">${this.#marks(block).map((mark) => html`<span class="mark">${mark}</span>`)}</span>`;
    const fields = this.#fields(block);
    if (!fields.length) return html`<div class="block"><div class="head">${head}</div></div>`;
    return html`<details class="block" ?open=${open} @toggle=${onToggle}>
      <summary class="head">${head}</summary>
      ${open
        ? html`<div class="inner">
        ${repeat(
          fields,
          ({ field, isSetting }) => `${isSetting}|${field.alias}|${field.culture}|${field.segment}`,
          ({ field, label, isSetting, dataTypeKey }) => html`<div class="field">
            <div class="label">
              ${label}${isSetting ? html` <span class="mark">${this.localize.term('umbraDesktop_compareSettings')}</span>` : nothing}${field.culture
                ? html` <span class="mark">${this.lookup?.languageName(field.culture) ?? field.culture}</span>`
                : nothing}
            </div>
            <umbradesktop-compare-value
              .editorAlias=${field.editorAlias}
              .older=${field[only ?? 'before']}
              .newer=${field[only ?? 'after']}
              .same=${field.same || !!only}
              .dataTypeKey=${dataTypeKey}
              .variant=${field.culture ? { culture: field.culture, segment: field.segment } : this.variant}
              .showNewer=${true}
              .inBlock=${true}
              .lookup=${this.lookup}></umbradesktop-compare-value>
          </div>`,
        )}
      </div>`
        : nothing}
    </details>`;
  }

  override render() {
    const shown = this.same ? this.blocks : this.blocks.filter((block) => !block.same);
    const rewritten = shown.filter((block) => this.#isRewritten(block)).length;
    const rest = this.blocks.length - shown.length;
    return html`${repeat(
      shown,
      (block) => block.key,
      // What was added, removed or only moved says enough in its head, and can be opened to read it.
      (block) => this.#block(block, this.#isRewritten(block) && rewritten <= OPEN_LIMIT),
    )}
    ${rest
      ? html`<div class="note rest">
          ${this.localize.term(rest === 1 ? 'umbraDesktop_compareBlocksSameOne' : 'umbraDesktop_compareBlocksSameMany', rest)}
        </div>`
      : nothing}`;
  }

  static override styles = [
    markedStyles,
    css`
      .block {
        border: 1px solid var(--uui-color-divider-standalone, var(--uui-color-border));
        border-radius: 3px;
        margin-top: var(--uui-size-space-1);
      }
      .head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--uui-size-space-1) var(--uui-size-space-2);
        padding: var(--uui-size-space-2) var(--uui-size-space-3);
        background: var(--uui-color-surface-alt);
        border-radius: 3px;
      }
      summary.head {
        cursor: pointer;
        list-style: none;
      }
      summary.head::-webkit-details-marker {
        display: none;
      }
      /* A drawn chevron rather than the browser's triangle, which a flex row drops. */
      summary.head::before {
        content: '';
        flex: none;
        width: 5px;
        height: 5px;
        border: solid currentColor;
        border-width: 0 1.5px 1.5px 0;
        rotate: -45deg;
      }
      details[open] > summary.head::before {
        rotate: 45deg;
      }
      summary.head:focus-visible {
        outline: 2px solid var(--uui-color-focus);
        outline-offset: -2px;
      }
      .name {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .marks {
        display: inline-flex;
        flex-wrap: wrap;
        gap: var(--uui-size-space-1);
      }
      .inner {
        padding: var(--uui-size-space-2) var(--uui-size-space-3) var(--uui-size-space-3);
      }
      .field + .field {
        margin-top: var(--uui-size-space-3);
      }
      .label {
        font-weight: 700;
      }
      .rest {
        margin-top: var(--uui-size-space-2);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-blocks': UmbraDesktopCompareBlocksElement;
  }
}
