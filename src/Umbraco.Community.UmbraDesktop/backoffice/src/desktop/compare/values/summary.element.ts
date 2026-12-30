import { beforeAfter, markedStyles } from './marked';
import { showsStoredData } from './value-kind';
import type { PropertyValues } from '@umbraco-cms/backoffice/external/lit';
import { css, customElement, html, nothing, property, state } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';

/** How often to look whether the summaries have been drawn, in ms. */
const READ_INTERVAL_MS = 60;

/** How long to wait for them, in ms: a name may have to come from the server. */
const READ_LIMIT_MS = 4000;

/**
 * Everything a summary says, through the shadow roots it is made of. Icons, pictures and swatches
 * count by what they stand for, or two different ones would read as the same.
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
 * Two values in the words of Umbraco's own `valueSummary` for their editor, which turns keys into names
 * and which a package can add for its own.
 *
 * Those are drawn by somebody else and arrive when they arrive, so this reads what they say before it
 * believes them. Two that say the same although the values differ, one that says nothing, and one that
 * shows stored data after all come out as "Changed". Needs an `UmbValueSummaryCoordinatorContext`
 * above it, which the pane provides: without one a picker shows nothing (design §9).
 */
@customElement('umbradesktop-compare-summary')
export class UmbraDesktopCompareSummaryElement extends UmbLitElement {
  /** The editor both values are from. */
  @property({ attribute: false })
  editorAlias = '';

  /** The other version's value. Not `before`, which every element already has as a method. */
  @property({ attribute: false })
  older: unknown;

  /** The value in the editor. */
  @property({ attribute: false })
  newer: unknown;

  /** Whether the two are the same, so one is enough. */
  @property({ attribute: false })
  same = false;

  /** What the summaries turned out to say: undefined until they have been read. */
  @state()
  private _outcome?: { before: 'words' | 'nothing' | 'unknown'; after: 'words' | 'nothing' | 'unknown'; distinct: boolean };

  /** The next look. */
  #timer?: ReturnType<typeof setTimeout>;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (['editorAlias', 'older', 'newer', 'same'].some((name) => changed.has(name))) {
      this._outcome = undefined;
      clearTimeout(this.#timer);
      this.#look(Date.now(), undefined);
    }
  }

  /**
   * Read the summaries once they have settled: twice the same, and with something in each that has a
   * value, or when it has taken too long.
   * @param since When the first look was.
   * @param last What the look before this one read.
   */
  #look(since: number, last: string | undefined): void {
    const says = (side: 'before' | 'after') => {
      const element = this.renderRoot.querySelector(`.summary-${side}`);
      return element ? readSummary(element).replace(/\s+/g, ' ').trim() : '';
    };
    const isEmpty = (value: unknown) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
    const now = { before: says('before'), after: says('after') };
    const reading = JSON.stringify(now);
    const complete = (this.same || isEmpty(this.newer) || !!now.after) && (isEmpty(this.older) || !!now.before);
    if ((!complete || reading !== last) && Date.now() - since < READ_LIMIT_MS) {
      this.#timer = setTimeout(() => this.#look(since, reading), READ_INTERVAL_MS);
      return;
    }
    const outcome = (value: unknown, words: string) =>
      isEmpty(value) ? 'nothing' : !words || showsStoredData(words) || words.includes('[object Object]') ? 'unknown' : 'words';
    this._outcome = { before: outcome(this.older, now.before), after: outcome(this.newer, now.after), distinct: now.before !== now.after };
  }

  /**
   * One summary.
   * @param side Which value.
   * @param value The value.
   * @returns The template.
   */
  #summary(side: 'before' | 'after', value: unknown) {
    return html`<umb-value-summary-extension
      class="summary-${side}"
      .valueType=${this.editorAlias}
      .value=${value}></umb-value-summary-extension>`;
  }

  override render() {
    const term = (key: string) => this.localize.term(key);
    const outcome = this._outcome;
    if (this.same) {
      if (outcome && outcome.before !== 'words') {
        return html`<span class="empty">${term(outcome.before === 'nothing' ? 'umbraDesktop_compareEmpty' : 'umbraDesktop_compareUnknown')}</span>`;
      }
      return html`<span class=${outcome ? '' : 'waiting'}>${this.#summary('before', this.older)}</span>`;
    }
    const known = outcome && [outcome.before, outcome.after].includes('words') && outcome.distinct;
    if (outcome && !known) return html`<span class="note">${term('umbraDesktop_compareChanged')}</span>`;
    const side = (name: 'before' | 'after', value: unknown) =>
      outcome?.[name] === 'nothing' ? nothing : outcome?.[name] === 'unknown' ? term('umbraDesktop_compareUnknown') : this.#summary(name, value);
    return html`<div class=${outcome ? '' : 'waiting'}>${beforeAfter(side('before', this.older), side('after', this.newer), term)}</div>`;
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
