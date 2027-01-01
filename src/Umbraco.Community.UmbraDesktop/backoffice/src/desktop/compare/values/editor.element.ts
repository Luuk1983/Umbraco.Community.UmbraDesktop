import type { UmbraDesktopCompareEditor } from '../editors';
import type { UmbraDesktopCompareVariant } from '../rows';
import type { UmbraDesktopTextPart } from '../text-diff';
import { highlightIn } from './highlight';
import { standIn } from './stand-in';
import type { PropertyValues } from '@umbraco-cms/backoffice/external/lit';
import { css, customElement, html, property, state } from '@umbraco-cms/backoffice/external/lit';
import { createExtensionElement } from '@umbraco-cms/backoffice/extension-api';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import { UmbPropertyContext, UmbPropertyDatasetContextBase } from '@umbraco-cms/backoffice/property';
import { UmbPropertyEditorConfigCollection } from '@umbraco-cms/backoffice/property-editor';
import type { ManifestPropertyEditorUi, UmbPropertyEditorUiElement } from '@umbraco-cms/backoffice/property-editor';
import { UmbVariantContext, UmbVariantId } from '@umbraco-cms/backoffice/variant';

/** Fired when the editor could not be built, so whoever placed it can show the value another way. */
export const UMBRADESKTOP_COMPARE_EDITOR_FAILED_EVENT = 'umbradesktop-compare-editor-failed';

/** Fired when the editor does not draw some of the blocks it was given stand-ins for, with their keys. */
export const UMBRADESKTOP_COMPARE_BLOCKS_MISSING_EVENT = 'umbradesktop-compare-blocks-missing';

/** The alias the one value goes by, which nothing shows. */
const PROPERTY_ALIAS = 'value';

/** The set of values an editor on a page finds itself in, here with one value and a language. */
class CompareDatasetContext extends UmbPropertyDatasetContextBase {
  /** The language and segment the value is shown in. */
  variant?: UmbVariantId;

  override getVariantId(): UmbVariantId {
    return this.variant ?? UmbVariantId.CreateInvariant();
  }
}

/**
 * One of Umbraco's own property editors, or a package's, holding an older value: readonly, and with
 * nothing in it that can be clicked. It makes an older version look the way it looked, as the remote
 * content viewer does for another site.
 *
 * **Not `umb-property`,** which would bring its label, its description and its actions, such as Copy and
 * Clear. What an editor needs from a page is around it all the same: the property and the set of values
 * it is in, and the language, without which a block that varies by language is drawn as hidden.
 *
 * **Nothing here reaches the page being edited.** The value is a copy and the contexts are this
 * element's own, so an editor that rewrites what it is given, as some do on sight, rewrites only that.
 *
 * **No click gets through.** A picked page is a link, and the desktop's router takes every link on the
 * page at its window, so one click would replace the whole desktop with that page.
 */
@customElement('umbradesktop-compare-editor')
export class UmbraDesktopCompareEditorElement extends UmbLitElement {
  /** Which editor, and how it is set up. */
  @property({ attribute: false })
  editor?: UmbraDesktopCompareEditor;

  /** The value to show. */
  @property({ attribute: false })
  value: unknown;

  /** The language and segment it is shown in. */
  @property({ attribute: false })
  variant?: UmbraDesktopCompareVariant;

  /** The value's text in parts, to mark the words in that differ. For an editor that shows it as text. */
  @property({ attribute: false })
  parts?: ReadonlyArray<UmbraDesktopTextPart>;

  /**
   * What stands in for blocks in a rich text, by the key of the block. The same map as long as it is about
   * the same blocks, since another one puts all of them in again.
   */
  @property({ attribute: false })
  standIns?: ReadonlyMap<string, HTMLElement>;

  /** The editor's element, once it has been built. */
  @state()
  private _element?: UmbPropertyEditorUiElement;

  /** Whether the editor knows readonly. One that does not is put out of reach as a whole. */
  @state()
  private _knowsReadOnly = true;

  // Before the set of values, which brings a language of its own: the first to answer is the one heard.
  // Inheriting, for the language to fall back to: a picked page is named in no language without one.
  #variantContext = new UmbVariantContext(this).inherit();
  #dataset = new CompareDatasetContext(this);
  #property = new UmbPropertyContext(this);

  /** Takes the marks in the text away. */
  #unmark?: () => void;

  /** Gives the blocks that something stands in for back to the editor. */
  #giveBack?: () => void;

  /** The editor that is built or being built, so the same one is not built twice. */
  #building?: string;

  constructor() {
    super();
    this.#property.readOnlyState.addState({ unique: 'umbraDesktopCompare', message: '' });
    this.addEventListener('click', this.#onClick, { capture: true });
  }

  /**
   * Stop a click before anything in the editor hears it. What stands in for a block is not the editor's, and
   * is there to be pressed; an editor inside that has a listener like this of its own.
   * @param event The click.
   */
  #onClick = (event: Event) => {
    const path = event.composedPath();
    if (this.standIns && [...this.standIns.values()].some((element) => path.includes(element))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('variant')) {
      const id = UmbVariantId.Create(this.variant ?? { culture: null, segment: null });
      this.#variantContext.setVariantId(id);
      this.#dataset.variant = id;
      this.#property.setVariantId(id);
    }
    if (changed.has('editor')) {
      this.#property.setConfig(this.editor?.config);
      void this.#build();
    }
    if (changed.has('value')) this.#setValue();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#unmark?.();
    this.#unmark = this._element && this.parts ? highlightIn(this, this.parts) : undefined;
    // A new value has the editor draw its blocks again.
    if (changed.has('standIns') || changed.has('value') || changed.has('_element')) this.#placeStandIns();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#unmark?.();
    this.#giveBack?.();
    this.#giveBack = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Moved rather than made: an open block takes the editors in it along when it is put in again.
    if (this.hasUpdated) this.#placeStandIns();
  }

  /** Put what stands in for a block where that block is, and say so of the ones the editor does not draw. */
  #placeStandIns(): void {
    this.#giveBack?.();
    this.#giveBack =
      this._element && this.standIns
        ? standIn(this, this.standIns, (detail) => this.dispatchEvent(new CustomEvent(UMBRADESKTOP_COMPARE_BLOCKS_MISSING_EVENT, { detail })))
        : undefined;
  }

  /**
   * Hand over a copy of the value, and then the settings, every time: the date editors work out what to
   * show when they are set up, from the value they have then.
   *
   * To the editor itself, and not by following the property as a page does. A block editor writes to its
   * property while it is set up, and following that set it up again, without end.
   */
  #setValue(): void {
    const copy = this.value === undefined ? undefined : structuredClone(this.value);
    this.#dataset.setPropertyValue(PROPERTY_ALIAS, copy);
    this.#property.setValue(copy);
    if (!this._element) return;
    this._element.value = copy;
    this._element.config = new UmbPropertyEditorConfigCollection(this.editor?.config ?? []);
  }

  /** Build the editor, the way a page builds it. */
  async #build(): Promise<void> {
    const uiAlias = this.editor?.uiAlias;
    if (!uiAlias || uiAlias === this.#building) return;
    this.#building = uiAlias;
    const [manifest] = umbExtensionsRegistry.getByTypeAndFilter<'propertyEditorUi', ManifestPropertyEditorUi>(
      'propertyEditorUi',
      (candidate) => candidate.alias === uiAlias,
    );
    const element = manifest && (await createExtensionElement(manifest).catch(() => undefined));
    if (uiAlias !== this.#building) return;
    if (!manifest || !element) {
      this.dispatchEvent(new CustomEvent(UMBRADESKTOP_COMPARE_EDITOR_FAILED_EVENT));
      return;
    }
    this.#property.setAlias(PROPERTY_ALIAS);
    this.#property.setEditorManifest(manifest);
    this.#property.setEditor(element);
    element.manifest = manifest;
    element.readonly = true;
    element.toggleAttribute('readonly', true);
    this._knowsReadOnly = manifest.meta.supportsReadOnly ?? false;
    this._element = element;
    this.#setValue();
  }

  override render() {
    return html`<div class="editor" ?inert=${!this._knowsReadOnly}>${this._element}</div>`;
  }

  static override styles = css`
    :host {
      display: block;
      min-width: 0;
    }
    /* An editor made for a page may be wider than the pane. It is then cut off at the side instead of
       widening the pane. Not scrolled: a box that scrolls sideways also cuts off what sticks out above
       it, which is where a slider writes its numbers. */
    .editor {
      overflow-x: clip;
    }
    .editor * {
      cursor: default;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'umbradesktop-compare-editor': UmbraDesktopCompareEditorElement;
  }
}
