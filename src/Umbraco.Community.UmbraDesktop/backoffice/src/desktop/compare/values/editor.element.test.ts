import { expect } from '@open-wc/testing';
import './editor.element.js';
import type { UmbraDesktopCompareEditorElement } from './editor.element.js';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UMB_PROPERTY_CONTEXT, UMB_PROPERTY_DATASET_CONTEXT } from '@umbraco-cms/backoffice/property';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';
import { UMB_VARIANT_CONTEXT, UmbVariantContext, UmbVariantId } from '@umbraco-cms/backoffice/variant';

/** One of Umbraco's own editors holding an older value: readonly, set up as on the page, and going nowhere. */

/** An editor that writes down what it is given and what it finds around it. */
class ProbeEditor extends UmbLitElement {
  #value: unknown;
  #config?: { getValueByAlias(alias: string): unknown };
  /** What it knew of its value each time it was set up. */
  setUpWith: unknown[] = [];
  get value() {
    return this.#value;
  }
  set value(value: unknown) {
    this.#value = value;
  }
  get config() {
    return this.#config;
  }
  set config(config) {
    this.#config = config;
    this.setUpWith.push(this.#value);
  }
  readonly = false;
  found: Record<string, unknown> = {};
  constructor() {
    super();
    this.consumeContext(UMB_PROPERTY_CONTEXT, (context) => {
      this.observe(context?.isReadOnly, (value) => (this.found.readOnly = value));
      this.observe(context?.value, (value) => (this.found.value = value));
    });
    this.consumeContext(UMB_PROPERTY_DATASET_CONTEXT, (context) => (this.found.dataset = context?.getVariantId().toString()));
    this.consumeContext(UMB_VARIANT_CONTEXT, (context) => this.observe(context?.displayVariantId, (id) => (this.found.variant = id?.toString())));
  }
}
customElements.define('umbradesktop-test-probe-editor', ProbeEditor);
/** One that answers being set up by writing something new, and gives up in time for the test to say so. */
class WritingEditor extends ProbeEditor {
  constructor() {
    super();
    this.consumeContext(UMB_PROPERTY_CONTEXT, (context) => {
      this.write = () => this.setUpWith.length < 50 && context?.setValue(`rewritten ${this.setUpWith.length}`);
    });
  }
  write?: () => void;
  override get config() {
    return super.config;
  }
  override set config(config) {
    super.config = config;
    this.write?.();
  }
}
customElements.define('umbradesktop-test-writing-editor', WritingEditor);
customElements.define('umbradesktop-test-outer', class extends UmbLitElement {});

before(() => {
  const manifest = (alias: string, more: object, meta = {}) => ({ type: 'propertyEditorUi', alias, name: alias, meta: { label: 'x', icon: 'x', group: 'x', supportsReadOnly: true, ...meta }, ...more });
  umbExtensionsRegistry.registerMany([
    manifest('Test.Probe', { element: ProbeEditor }),
    manifest('Test.Writer', { element: WritingEditor }),
    manifest('Test.NoReadOnly', { element: ProbeEditor }, { supportsReadOnly: false }),
    manifest('Test.Broken', { element: () => Promise.reject(new Error('404')) }),
  ] as never);
});

const mounted: Element[] = [];
afterEach(() => mounted.splice(0).forEach((el) => el.remove()));

async function mount(uiAlias: string, value: unknown) {
  const element = document.createElement('umbradesktop-compare-editor') as UmbraDesktopCompareEditorElement;
  element.editor = { uiAlias, config: [{ alias: 'max', value: 3 }] };
  element.value = value;
  element.variant = { culture: 'nl-NL', segment: null };
  let failed = 0;
  element.addEventListener('umbradesktop-compare-editor-failed', () => failed++);
  document.body.append(element);
  mounted.push(element);
  const probe = () => element.shadowRoot!.querySelector('umbradesktop-test-probe-editor, umbradesktop-test-writing-editor') as ProbeEditor | null;
  for (let tries = 0; tries < 60 && !probe() && !failed; tries++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 30));
  return { element, probe, failed: () => failed };
}

it('gives the editor the value, its settings, and readonly', async () => {
  const { probe } = await mount('Test.Probe', ['a']);
  expect(probe()!.value).to.deep.equal(['a']);
  expect(probe()!.config?.getValueByAlias('max')).to.equal(3);
  expect([probe()!.readonly, probe()!.hasAttribute('readonly')]).to.deep.equal([true, true]);
});

it('surrounds it with what an editor looks for on a page, in the language on screen', async () => {
  const { probe } = await mount('Test.Probe', 'x');
  // A block that varies by language is drawn as hidden when it does not know which language it is in.
  expect(probe()!.found).to.deep.equal({ readOnly: true, value: 'x', dataset: 'nl-NL', variant: 'nl-NL' });
});

it('sets it up after it has its value, and again for each new one: the date editors only look then', async () => {
  const { element, probe } = await mount('Test.Probe', 'x');
  expect(probe()!.setUpWith.pop()).to.equal('x');
  element.value = 'y';
  await new Promise((r) => setTimeout(r, 40));
  expect(probe()!.setUpWith.pop()).to.equal('y');
});

it('leaves an editor alone that writes to its value while it is set up, as block editors do', async () => {
  const { element, probe } = await mount('Test.Writer', 'x');
  await new Promise((r) => setTimeout(r, 60));
  const times = probe()!.setUpWith.length;
  expect(times).to.be.lessThan(4);
  await new Promise((r) => setTimeout(r, 60));
  expect(probe()!.setUpWith.length).to.equal(times);
  expect(element.value).to.equal('x');
});

it('passes on the language to fall back to, without which a picked page has no name', async () => {
  const outer = document.createElement('umbradesktop-test-outer');
  const variants = new UmbVariantContext(outer as never);
  void variants.setVariantId(UmbVariantId.Create({ culture: 'en-US', segment: null }));
  void variants.setFallbackCulture('en-US');
  document.body.append(outer);
  mounted.push(outer);
  const element = document.createElement('umbradesktop-compare-editor') as UmbraDesktopCompareEditorElement;
  element.editor = { uiAlias: 'Test.Probe', config: [] };
  element.variant = { culture: 'nl-NL', segment: null };
  outer.append(element);
  const probe = () => element.shadowRoot!.querySelector('umbradesktop-test-probe-editor') as ProbeEditor | null;
  for (let tries = 0; tries < 60 && !probe(); tries++) await new Promise((r) => setTimeout(r, 20));
  const context = await probe()!.getContext(UMB_VARIANT_CONTEXT);
  await new Promise((r) => setTimeout(r, 30));
  expect(await context!.getFallbackCulture()).to.equal('en-US');
  expect(probe()!.found.variant).to.equal('nl-NL');
});

it('gives it a copy, so an editor that changes what it is given changes nothing else', async () => {
  const held = { list: [1] };
  const { probe } = await mount('Test.Probe', held);
  expect(probe()!.value).to.deep.equal(held);
  expect(probe()!.value === held).to.equal(false);
});

it('follows another value', async () => {
  const { element, probe } = await mount('Test.Probe', 'x');
  const first = probe();
  element.value = 'y';
  await new Promise((r) => setTimeout(r, 40));
  expect(probe()!.value).to.equal('y');
  expect(probe() === first, 'without building the editor again').to.equal(true);
});

it('lets no click through, since a link in an old value would take the whole desktop with it', async () => {
  const { probe } = await mount('Test.Probe', 'x');
  const link = document.createElement('a');
  link.href = '#compare-should-not-go-here';
  probe()!.shadowRoot!.append(link);
  let heard = 0;
  const listen = () => heard++;
  window.addEventListener('click', listen);
  link.click();
  window.removeEventListener('click', listen);
  expect(heard).to.equal(0);
  expect(location.hash).to.not.contain('compare-should-not-go-here');
});

it('takes an editor that knows no readonly out of reach altogether', async () => {
  const { element } = await mount('Test.NoReadOnly', 'x');
  expect(element.shadowRoot!.querySelector('[inert]')).to.not.equal(null);
  const { element: plain } = await mount('Test.Probe', 'x');
  expect(plain.shadowRoot!.querySelector('[inert]')).to.equal(null);
});

it('says so when an editor cannot be loaded, so its field can be shown another way', async () => {
  const { failed } = await mount('Test.Broken', 'x');
  expect(failed()).to.equal(1);
});
