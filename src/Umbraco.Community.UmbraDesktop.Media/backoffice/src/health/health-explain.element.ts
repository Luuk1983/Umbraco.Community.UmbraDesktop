import { css, customElement, html } from '@umbraco-cms/backoffice/external/lit';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import { wordsOf } from '../shared/words.js';

/**
 * Where **What is checked?** opens Help: this package's own guide, the Media Cleanup page, at that
 * heading. The docs check reads every constant named like this one, so a page id or heading that
 * changes fails the build instead of sending people to the wrong place.
 */
export const UMBRADESKTOP_MEDIA_HEALTH_HELP_TARGET = 'media/media-health/what-is-checked';

/**
 * **What is checked?** (design 2026-12-28 §10): opens the explanation of what the check looks at and
 * what it cannot see, in the Help app. One element for every screen, since the question comes up
 * wherever the window says no use was found, and the answer should be one press away from each.
 *
 * The desktop opens Help for the `umbradesktop-open-help` event, beside this window, so the list stays
 * where it is while someone reads.
 */
@customElement('umbradesktop-health-explain')
export class UmbraDesktopHealthExplainElement extends UmbLitElement {
  /** This package's words. */
  #words = wordsOf(this.localize);

  /** Asks the desktop for Help at the explanation. */
  #open(): void {
    this.dispatchEvent(
      new CustomEvent('umbradesktop-open-help', { detail: { target: UMBRADESKTOP_MEDIA_HEALTH_HELP_TARGET }, bubbles: true, composed: true }),
    );
  }

  override render() {
    const label = this.#words('healthExplain');
    return html`<uui-button look="default" compact label=${label} @click=${this.#open}><uui-icon name="icon-help-alt"></uui-icon> ${label}</uui-button>`;
  }

  static override styles = css`
    :host {
      display: inline-block;
      flex: none;
    }

    uui-button {
      white-space: nowrap;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-health-explain': UmbraDesktopHealthExplainElement;
  }
}
