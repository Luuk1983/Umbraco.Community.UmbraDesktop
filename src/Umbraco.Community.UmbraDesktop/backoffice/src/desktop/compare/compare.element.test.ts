import { expect } from '@open-wc/testing';
import en from '../localization/en.js';
import { publishRealm } from '../beside/realm';
import { UMBRADESKTOP_SETTINGS_CONTEXT } from '../settings/settings.context-token';
import { UMBRADESKTOP_WINDOW_MANAGER_CONTEXT } from '../window-manager.context-token';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import './compare.element.js';
import type { UmbraDesktopCompareElement } from './compare.element.js';
import { UmbraDesktopVersionGone } from './repository';
import { toComparable } from './field-diff';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UMB_CURRENT_USER_CONTEXT } from '@umbraco-cms/backoffice/current-user';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UMB_MODAL_MANAGER_CONTEXT } from '@umbraco-cms/backoffice/modal';
import { UmbArrayState, UmbObjectState } from '@umbraco-cms/backoffice/observable-api';

umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  general_name: 'Name',
  general_yes: 'Yes',
  general_no: 'No',
  template_template: 'Template',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

type Page = { values: Array<Record<string, unknown>>; variants: Array<Record<string, unknown>>; template: unknown; documentType: unknown };
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const DOCUMENT = '80ed3b99-70f0-4e8c-8988-aa4090fb2c9f';
const FIELDS = [...new Set(CAPTURED_NOW.values.map((v) => v.alias))].map((alias) => ({
  key: `p-${alias}`,
  alias,
  label: alias[0].toUpperCase() + alias.slice(1),
  variesByCulture: ['title', 'intro', 'body'].includes(alias),
  variesBySegment: false,
  dataTypeKey: `d-${alias}`,
}));
const QUOTE = { name: 'Quote', fields: ['quote', 'by'].map((alias) => ({ key: `q-${alias}`, alias, label: `Quote ${alias}`, variesByCulture: false, variesBySegment: false, dataTypeKey: `d-q-${alias}` })) };

let undo: Array<() => void> = [];
afterEach(() => {
  undo.reverse().forEach((step) => step());
  undo = [];
});

/** What a test may set differently. */
interface Setup {
  /** What the editor holds. */
  data?: Page;
  /** What was saved. */
  saved?: Page;
  dirty?: boolean;
  /** The state of the English version. */
  state?: string;
  /** What asking for the rollback right answers, or undefined for no answer at all. */
  mayRollBack?: boolean;
  readOnly?: boolean;
  /** What the question about unsaved changes is answered with. */
  answer?: boolean;
  location?: string;
  /** The editor of each field, by alias; without it every field falls back to words. */
  editors?: Record<string, string>;
  /** How the desktop writes dates, when a test sets that. */
  dates?: (date: Date) => string;
  /** The rights of the signed-in person on single fields. */
  fieldRights?: unknown[];
}

/** A captured answer as an open workspace holds it, which names keys `unique` where the server says `id`. */
const asOpen = (page: unknown): Page => ({ ...copy(page as Page), documentType: { unique: CAPTURED_NOW.documentType.id } });

/** A pane beside a page that is open in a window, with the window and the server stood in for. */
async function mount(setup: Setup = {}) {
  const data = { current: asOpen(setup.data ?? CAPTURED_NOW) };
  const saved = { current: asOpen(setup.saved ?? CAPTURED_NOW) };
  saved.current.variants.forEach((v) => (v.state = setup.state ?? 'Published'));
  const listeners = new Set<() => void>();
  const set: string[] = [];
  const editorHost = document.createElement('div');
  const subject = {
    entityType: 'document',
    unique: DOCUMENT,
    getData: () => data.current,
    getPersistedData: () => saved.current,
    editor: {
      setValue: async (alias: string, value: unknown, variant: { culture: string | null }) => {
        set.push(alias);
        data.current = copy(data.current);
        const at = data.current.values.findIndex((v) => v.alias === alias && v.culture === variant.culture);
        data.current.values[at] = { ...data.current.values[at], value };
        listeners.forEach((l) => l());
      },
      setName: (name: string, variant: { culture: string | null }) => {
        set.push('name');
        data.current = copy(data.current);
        data.current.variants.find((v) => v.culture === variant.culture)!.name = name;
      },
      onChange: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
      mayView: () => true,
      mayEdit: () => true,
      isReadOnly: () => !!setup.readOnly,
      host: editorHost,
    },
  };
  const windows = new UmbArrayState<Record<string, unknown>>(
    [{ id: 'w1', dirty: !!setup.dirty, saves: 0, location: setup.location ?? `/umbraco/section/content/workspace/document/edit/${DOCUMENT}/en-US` }],
    (w) => w.id,
  );
  const asked: string[] = [];
  const repository = {
    published: async () => (asked.push('published'), toComparable(CAPTURED_NOW)),
    version: async (id: string) => {
      asked.push(id);
      if (id === 'gone') throw new UmbraDesktopVersionGone();
      return toComparable(CAPTURED_OLD);
    },
    versions: async () => {
      asked.push('versions');
      return {
        items: [
          { id: 'v1', date: '2026-12-12T14:20:00Z', user: 'Anna de Vries' },
          { id: 'gone', date: '2026-12-03T09:05:00Z', user: 'Tom Bakker' },
        ],
        more: false,
      };
    },
    languageNames: async () => new Map([['en-US', 'English'], ['nl-NL', 'Dutch']]),
    templateName: async () => 'Home page',
    fileExists: async (src: string) => !src.includes('gone'),
  };
  publishRealm(window, {
    UmbModalToken: {},
    watchRollbackRight: (_host, report) => {
      if (setup.mayRollBack !== undefined) report(setup.mayRollBack);
      return () => undefined;
    },
  });

  const wrapper = document.createElement('div');
  wrapper.lang = 'en';
  document.body.append(wrapper, editorHost);
  const manager = new UmbContextProvider(wrapper, UMBRADESKTOP_WINDOW_MANAGER_CONTEXT, {
    windows: windows.asObservable(),
    getWindows: () => windows.getValue(),
    subjectsOf: () => [subject],
    onSubjectsChanged: () => () => undefined,
    getHostElement: () => wrapper,
  } as never);
  manager.hostConnected();
  const questions: unknown[] = [];
  const modals = new UmbContextProvider(wrapper, UMB_MODAL_MANAGER_CONTEXT, {
    open: (_host: unknown, _token: unknown, args: unknown) => {
      questions.push(args);
      return { onSubmit: () => (setup.answer ? Promise.resolve() : Promise.reject(new Error('cancelled'))) };
    },
    getHostElement: () => wrapper,
  } as never);
  modals.hostConnected();

  const user = new UmbContextProvider(wrapper, UMB_CURRENT_USER_CONTEXT, {
    currentUser: new UmbObjectState({ fallbackPermissions: ['Umb.Document.PropertyValue.Read'], permissions: setup.fieldRights ?? [] }).asObservable(),
    getHostElement: () => wrapper,
  } as never);
  user.hostConnected();
  const settings = new UmbContextProvider(wrapper, UMBRADESKTOP_SETTINGS_CONTEXT, {
    locale: new UmbObjectState({}).asObservable(),
    formatDateTime: setup.dates,
    getHostElement: () => wrapper,
  } as never);
  if (setup.dates) settings.hostConnected();

  const pane = document.createElement('umbradesktop-compare') as UmbraDesktopCompareElement;
  pane.ownerId = 'w1';
  pane.unique = DOCUMENT;
  pane.typingPause = 30;
  pane.repository = repository as never;
  pane.types = { get: (key: string) => (key === CAPTURED_NOW.documentType.id || key === 'type' ? { name: 'Page', fields: FIELDS } : QUOTE), load: async () => false } as never;
  pane.editors = {
    get: (key: string) => {
      const uiAlias = setup.editors?.[key.slice(2)];
      return uiAlias ? { uiAlias, config: [] } : undefined;
    },
    load: async () => false,
  } as never;
  wrapper.append(pane);
  undo.push(() => {
    wrapper.remove();
    editorHost.remove();
    manager.hostDisconnected();
    modals.hostDisconnected();
    user.hostDisconnected();
    settings.hostDisconnected();
  });
  await until(() => !!pane.shadowRoot!.querySelector('.row, .none, .message'));
  return {
    pane,
    set,
    asked,
    questions,
    windows,
    data,
    saved,
    /** Change what the editor holds, as typing does. */
    type(alias: string, value: unknown) {
      data.current = copy(data.current);
      data.current.values.find((v) => v.alias === alias)!.value = value;
      listeners.forEach((l) => l());
    },
    /** Choose from the list. */
    async choose(value: string) {
      const select = pane.shadowRoot!.querySelector('uui-select') as HTMLElement & { value: string };
      select.value = value;
      select.dispatchEvent(new Event('change'));
      await settle(pane);
    },
  };
}

/** Wait for something to become true, or give up and let the assertion say what is wrong. */
async function until(test: () => boolean) {
  for (let tries = 0; tries < 80 && !test(); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
}

/** Wait until the pane has answered what just happened to it. */
async function settle(pane: UmbraDesktopCompareElement) {
  await new Promise((resolve) => setTimeout(resolve, 150));
  await pane.updateComplete;
}

/** All text on screen, through the shadow roots. */
function text(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeName === 'STYLE') return '';
  const root = (node as Element).shadowRoot;
  return [...(root ? [root] : []), ...node.childNodes].map(text).join(' ').replace(/\s+/g, ' ').trim();
}

const labels = (pane: UmbraDesktopCompareElement) => [...pane.shadowRoot!.querySelectorAll('.row:not(.same-row) .label')].map((l) => l.textContent!.trim());
const options = (pane: UmbraDesktopCompareElement) =>
  (pane.shadowRoot!.querySelector('uui-select') as unknown as { options: Array<{ name: string; value: string; selected?: boolean; group?: string; disabled?: boolean }> }).options;
const button = (pane: UmbraDesktopCompareElement) => pane.shadowRoot!.querySelector<HTMLElement>('.restore');

describe('the Compare pane', () => {
  it('opens on the published version', async () => {
    const { pane } = await mount();
    expect(options(pane).find((o) => o.selected)?.value).to.equal('published');
    expect(text(pane)).to.contain('From what is live to what you have now').and.to.contain('No differences.');
  });

  it('opens on the last saved version when the page was never published, and offers no published one', async () => {
    const { pane } = await mount({ state: 'Draft' });
    expect(options(pane).find((o) => o.selected)?.value).to.equal('last-save');
    expect(options(pane).map((o) => o.value)).to.not.include('published');
  });

  it('lists the older versions by date and name, and says when Umbraco keeps one', async () => {
    const { pane } = await mount();
    const older = options(pane).filter((o) => o.group === 'Older versions');
    expect(older[0].name).to.contain('December').and.to.contain('Anna de Vries');
    expect(older.some((o) => o.name === 'Umbraco keeps a version each time the page is published.' && o.disabled)).to.equal(true);
  });

  it('shows a row for each field that differs, by its own label, and marks the shared ones', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    expect(labels(pane)).to.deep.equal(['Name', 'Title', 'Intro', 'Body', 'Image', 'Blocks', 'Grid', 'Tags', 'Toggle', 'Date', 'Number', 'Link']);
    const row = (label: string) => [...pane.shadowRoot!.querySelectorAll('.row')].find((r) => r.querySelector('.label')?.textContent?.trim() === label)!;
    expect(text(row('Image'))).to.contain('All languages');
    expect(text(row('Title'))).to.not.contain('All languages');
    expect(text(row('Toggle'))).to.contain('No').and.to.contain('Yes');
    expect(text(row('Blocks'))).to.contain('Quote').and.to.contain('Added').and.to.contain('Quote quote');
  });

  it('never shows a key or stored data', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    expect(text(pane)).to.not.match(/[0-9a-f]{8}-[0-9a-f]{4}|[{}]|<p>|contentData/);
  });

  it('writes dates the way this person set on the desktop, in the list and in the rows', async () => {
    const { pane, choose } = await mount({ dates: (date) => `<${date.getMonth() + 1}-${date.getDate()}>` });
    await choose('v1');
    expect(options(pane).find((o) => o.value === 'v1')!.name).to.equal('<12-12>, Anna de Vries');
    expect(text(pane)).to.contain('Added: <12-29>');
  });

  it('leaves out a field in a block that this person may not see', async () => {
    const { pane, choose } = await mount({ fieldRights: [{ propertyType: { unique: 'q-quote' }, verbs: [] }] });
    await choose('v1');
    expect(text(pane)).to.contain('Quote').and.to.contain('Changed').and.to.not.contain('love this shop');
  });

  it('follows what is typed, shortly after', async () => {
    const { pane, type } = await mount();
    type('title', 'Something else');
    await settle(pane);
    expect(labels(pane)).to.deep.equal(['Title']);
    expect(text(pane)).to.contain('Something else');
  });

  it('compares with the last save, unsaved changes included', async () => {
    const { pane, choose, type } = await mount({ dirty: true });
    type('number', 99);
    await choose('last-save');
    expect(labels(pane)).to.deep.equal(['Number']);
  });

  it('counts the fields that are the same, and opens them', async () => {
    const { pane, type } = await mount();
    type('title', 'x');
    await settle(pane);
    const same = pane.shadowRoot!.querySelector<HTMLElement>('.same')!;
    // Ten other fields, the name and the template.
    expect(text(same)).to.contain('12 fields are the same');
    expect(pane.shadowRoot!.querySelectorAll('.same-row')).to.have.length(0);
    same.click();
    await pane.updateComplete;
    expect(pane.shadowRoot!.querySelectorAll('.same-row')).to.have.length(12);
    expect(text(pane)).to.contain('Starts on Monday, until July.');
  });

  it('says which other language differs, shows it, and leads back', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    const other = pane.shadowRoot!.querySelector<HTMLElement>('.other-variant')!;
    expect(text(other)).to.equal('Dutch also differs');
    other.click();
    await settle(pane);
    expect(text(pane)).to.contain('Zomerdeals').and.to.not.contain('Summer');
    pane.shadowRoot!.querySelector<HTMLElement>('.back')!.click();
    await settle(pane);
    expect(text(pane)).to.contain('Summer');
  });

  it('follows the editor to another language', async () => {
    const { pane, choose, windows } = await mount();
    await choose('v1');
    windows.updateOne('w1', { location: `/umbraco/section/content/workspace/document/edit/${DOCUMENT}/nl-NL` });
    await settle(pane);
    expect(text(pane)).to.contain('Zomerdeals');
  });

  it('fetches the other version again after a save, and not while typing', async () => {
    const { pane, asked, type, windows } = await mount();
    const before = asked.length;
    type('title', 'x');
    await settle(pane);
    expect(asked.length).to.equal(before);
    windows.updateOne('w1', { saves: 1 });
    await settle(pane);
    expect(asked.slice(before)).to.include('published').and.to.include('versions');
  });

  it('says so when a version no longer exists, and reads the list again', async () => {
    const { pane, asked, choose } = await mount();
    const lists = asked.filter((a) => a === 'versions').length;
    await choose('gone');
    expect(text(pane)).to.contain('This version no longer exists.');
    expect(asked.filter((a) => a === 'versions').length).to.equal(lists + 1);
  });
});

describe('values in their own editors', () => {
  before(() => {
    customElements.define(
      'umbradesktop-test-shown-editor',
      class extends HTMLElement {
        set value(value: unknown) {
          this.textContent = `editor(${JSON.stringify(value)})`;
        }
      },
    );
    umbExtensionsRegistry.register({
      type: 'propertyEditorUi',
      alias: 'Test.Shown',
      name: 'Shown',
      elementName: 'umbradesktop-test-shown-editor',
      meta: { label: 'x', icon: 'x', group: 'x', supportsReadOnly: true },
    } as never);
  });
  const row = (pane: UmbraDesktopCompareElement, label: string) =>
    text([...pane.shadowRoot!.querySelectorAll('.row')].find((r) => r.querySelector('.label')?.textContent?.trim() === label)!);

  it('shows the older value in its editor, and leaves the new one to the page beside it', async () => {
    const { pane, choose } = await mount({ editors: { number: 'Test.Shown', tags: 'Test.Shown' } });
    await choose('v1');
    expect(row(pane, 'Number')).to.contain('Before').and.to.contain('editor(5)').and.to.not.contain('editor(7)');
    expect(row(pane, 'Tags')).to.contain('editor(["summer","beach"])');
  });

  it('shows both in a language that is not the one in the page', async () => {
    const { pane, choose } = await mount({ editors: { number: 'Test.Shown' } });
    await choose('v1');
    pane.shadowRoot!.querySelector<HTMLElement>('.other-variant')!.click();
    await settle(pane);
    expect(row(pane, 'Number')).to.contain('Before').and.to.contain('editor(5)').and.to.contain('Now').and.to.contain('editor(7)');
  });

  it('shows both for a field in a block, which the page only shows when that block is opened', async () => {
    const { pane, choose } = await mount({ editors: { 'q-quote': 'Test.Shown' } });
    await choose('v1');
    expect(row(pane, 'Blocks')).to.contain('editor("We love this shop")').and.to.contain('editor("I love this shop")');
  });

  it('says so when an uploaded file of the other version is gone', async () => {
    const upload = (src: string) => {
      const page = copy(CAPTURED_NOW as unknown as Page);
      page.values.find((v) => v.alias === 'number')!.value = { src };
      return page;
    };
    const { pane, choose } = await mount({ saved: upload('/media/x/gone-file.pdf'), data: upload('/media/y/new.pdf') });
    await choose('last-save');
    await settle(pane);
    expect(row(pane, 'Number')).to.contain('The file "gone-file.pdf" no longer exists.');
  });

  it('says empty rather than drawing an empty editor', async () => {
    const { pane, choose, type } = await mount({ editors: { number: 'Test.Shown' }, saved: { ...copy(CAPTURED_NOW as unknown as Page), values: copy(CAPTURED_NOW.values).filter((v) => v.alias !== 'number') as never } });
    type('number', 8);
    await choose('last-save');
    expect(row(pane, 'Number')).to.equal('Number All languages Before Empty');
  });

  it('shows the fields that are the same in their editors too, text included', async () => {
    const { pane, type } = await mount({ editors: { intro: 'Test.Shown' } });
    type('title', 'x');
    await settle(pane);
    pane.shadowRoot!.querySelector<HTMLElement>('.same')!.click();
    await settle(pane);
    expect(row(pane, 'Intro')).to.equal('Intro editor("Starts on Monday, until July.")');
  });
});

describe('restoring from the pane', () => {
  it('has no button until the page says yes', async () => {
    const silent = await mount();
    await silent.choose('v1');
    expect(button(silent.pane)).to.equal(null);
    const yes = await mount({ mayRollBack: true });
    await yes.choose('v1');
    expect(text(button(yes.pane)!)).to.contain('Restore this version');
  });

  it('has no button for the last save, or where this person may not edit', async () => {
    const lastSave = await mount({ mayRollBack: true });
    await lastSave.choose('last-save');
    expect(button(lastSave.pane)).to.equal(null);
    const readOnly = await mount({ mayRollBack: true, readOnly: true });
    await readOnly.choose('v1');
    expect(button(readOnly.pane)).to.equal(null);
  });

  it('calls it going back when it is the published version', async () => {
    const { pane, type } = await mount({ mayRollBack: true });
    type('title', 'x');
    await settle(pane);
    expect(text(button(pane)!)).to.contain('Go back to the published version');
  });

  it('fills the editor, says so, and has nothing left to show', async () => {
    const { pane, set, choose, questions } = await mount({ mayRollBack: true });
    await choose('v1');
    button(pane)!.click();
    await settle(pane);
    expect(set).to.deep.equal(['name', 'title', 'intro', 'body', 'image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link']);
    expect(questions).to.have.length(0);
    expect(text(pane)).to.contain('Restored in your editor. Save to keep it.').and.to.contain('No differences.');
  });

  it('asks first when there are unsaved changes, and does nothing on a no', async () => {
    const no = await mount({ mayRollBack: true, dirty: true, answer: false });
    await no.choose('v1');
    button(no.pane)!.click();
    await settle(no.pane);
    expect(no.questions).to.have.length(1);
    expect(no.set).to.deep.equal([]);
    const yes = await mount({ mayRollBack: true, dirty: true, answer: true });
    await yes.choose('v1');
    button(yes.pane)!.click();
    await settle(yes.pane);
    expect(yes.set).to.include('title');
  });
});
