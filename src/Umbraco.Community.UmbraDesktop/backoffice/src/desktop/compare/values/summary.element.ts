import { markedStyles } from './marked';
import { showsStoredData } from './value-kind';
import type { PropertyValues } from '@umbraco-cms/backoffice/external/lit';
import { css, customElement, html, property, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';

/** How often to look whether the summaries have been drawn, in ms. */
const READ_INTERVAL_MS = 60;

/** How long to wait for them, in ms: a name may have to come from the server. */
const READ_LIMIT_MS = 4000;

/**
 * Everything a summary says, through the shadow roots it is made of. Icons, pictures and swatches count
 * as something said.
 * @param node Where to read.
 * @returns The text.
 */
function readSummary(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof Element || node instanceof ShadowRoot)) return '';
  if (node instanceof Element) {
    if (['STYLE', 'SCRIPT'].includes(node.nodeName)) return '';
    if (/ICON$|SWATCH$|^IMG$/.test(node.nodeName)) {
      return ` <${node.getAttribute('name') ?? node.getAttribute('src') ?? node.getAttribute('value') ?? ''}> `;
    }
  }
  const root = node instanceof Element ? node.shadowRoot : null;
  return [...(root ? [root] : []), ...node.childNodes].map(readSummary).join('');
}

/**
 * A value in the words of Umbraco's own `valueSummary` for its editor, which turns keys into names and
 * which a package can add for its own.
 *
 * It is drawn by somebody else and arrives when it arrives, so this reads what it says before it believes
 * it. One that says nothing, and one that shows stored data after all, come out as "Unknown". Needs an
 * `UmbValueSummaryCoordinatorContext` above it, which the pane provides: without one a picker shows
 * nothing (design §9).
 */
@customElement('umbradesktop-compare-summary')
export class UmbraDesktopCompareSummaryElement extends UmbLitElement {
  /** The editor the value is from. */
  @property({ attribute: false })
  editorAlias = '';

  /** The value. */
  @property({ attribute: false })
  value: unknown;

  /** Whether the summary turned out to say something: undefined until it has been read. */
  @state()
  private _known?: boolean;

  /** The next look. */
  #timer?: ReturnType<typeof setTimeout>;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!changed.has('editorAlias') && !changed.has('value')) return;
    this._known = undefined;
    clearTimeout(this.#timer);
    this.#look(Date.now(), undefined);
  }

  /**
   * Read the summary once it has settled: twice the same and with something in it, or when it has taken
   * too long.
   * @param since When the first look was.
   * @param last What the look before this one read.
   */
  #look(since: number, last: string | undefined): void {
    const element = this.renderRoot.querySelector('umb-value-summary-extension');
    const words = element ? readSummary(element).replace(/\s+/g, ' ').trim() : '';
    if ((!words || words !== last) && Date.now() - since < READ_LIMIT_MS) {
      this.#timer = setTimeout(() => this.#look(since, words), READ_INTERVAL_MS);
      return;
    }
    this._known = !!words && !showsStoredData(words) && !words.includes('[object Object]');
  }

  override render() {
    if (this._known === false) return html`<span class="note">${this.localize.term('umbraDesktop_compareUnknown')}</span>`;
    return html`<umb-value-summary-extension
      class=${this._known ? '' : 'waiting'}
      .valueType=${this.editorAlias}
      .value=${this.value}></umb-value-summary-extension>`;
  }

  static override styles = [
    markedStyles,
    css`
      /* Kept in place but not seen until it is known to say something, so a tick or a key never flashes by. */
      .waiting {
        visibility: hidden;
      }
      umb-value-summary-extension {
        display: inline;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-summary': UmbraDesktopCompareSummaryElement;
  }
}
