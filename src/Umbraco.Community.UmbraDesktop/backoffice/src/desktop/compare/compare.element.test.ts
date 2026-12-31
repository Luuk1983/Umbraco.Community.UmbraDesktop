import { expect } from '@open-wc/testing';
import en from '../localization/en.js';
import { publishRealm } from '../beside/realm';
import { UMBRADESKTOP_SETTINGS_CONTEXT } from '../settings/settings.context-token';
import { UMBRADESKTOP_WINDOW_MANAGER_CONTEXT } from '../window-manager.context-token';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import './compare.element.js';
import type { UmbraDesktopCompareElement } from './compare.element.js';
import { UmbraDesktopVersionGone } from './repository';
import { expectNameShownAsText, HOSTILE_NAME } from '../confirm-content.test-helper';
import { toComparable } from './field-diff';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UMB_CURRENT_USER_CONTEXT } from '@umbraco-cms/backoffice/current-user';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';
import { html, render } from '@umbraco-cms/backoffice/external/lit';
import { Subject } from '@umbraco-cms/backoffice/external/rxjs';
import { UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT } from '@umbraco-cms/backoffice/management-api';
import { UMB_MODAL_MANAGER_CONTEXT } from '@umbraco-cms/backoffice/modal';
import { UmbArrayState, UmbObjectState } from '@umbraco-cms/backoffice/observable-api';

umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  general_name: 'Name',
  general_yes: 'Yes',
  general_no: 'No',
  content_sharedAcrossCultures: 'Shared across cultures',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

type Page = { values: Array<Record<string, unknown>>; variants: Array<Record<string, unknown>>; documentType: unknown };
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const DOCUMENT = '80ed3b99-70f0-4e8c-8988-aa4090fb2c9f';
/** Every field of the captured page, and one that nobody filled in, which is the same in every version. */
const FIELDS = [...new Set([...CAPTURED_NOW.values.map((v) => v.alias), 'picker'])].map((alias) => ({
  key: `p-${alias}`,
  alias,
  label: alias[0].toUpperCase() + alias.slice(1),
  variesByCulture: ['title', 'intro', 'body'].includes(alias),
  variesBySegment: false,
  dataTypeKey: `d-${alias}`,
  group: ['title', 'intro', 'body'].includes(alias) ? 'Texts' : 'More',
  description: alias === 'title' ? 'Shown at the top.' : undefined,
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
  /** The languages that are live. */
  live?: string[];
  /** The older versions, when a test wants others than the two there are. */
  versions?: unknown[];
  /** The fields this person may not edit, by alias. */
  locked?: string[];
  /** Whether this person left the pane on Only changes. */
  onlyChanges?: boolean;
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
      mayEdit: (key: string) => !setup.locked?.includes(key.slice(2)),
      isReadOnly: () => !!setup.readOnly,
      host: editorHost,
    },
  };
  const windows = new UmbArrayState<Record<string, unknown>>(
    [{ id: 'w1', dirty: !!setup.dirty, saves: 0, location: setup.location ?? `/umbraco/section/content/workspace/document/edit/${DOCUMENT}/en-US` }],
    (w) => w.id,
  );
  const asked: string[] = [];
  const anna = { key: 'anna', name: 'Anna de Vries', avatars: [] };
  const server = { live: setup.live ?? ['en-US', 'nl-NL'], page: CAPTURED_NOW as unknown, publishedBy: anna };
  const repository = {
    published: async () => {
      asked.push('published');
      return server.live.length ? { page: toComparable(server.page), since: new Map(server.live.map((culture) => [culture, '2026-12-20T09:12:00Z'])) } : undefined;
    },
    version: async (id: string) => {
      asked.push(id);
      if (id === 'gone') throw new UmbraDesktopVersionGone();
      return toComparable(CAPTURED_OLD);
    },
    versions: async () => {
      asked.push('versions');
      return {
        items: setup.versions ?? [
          { id: 'v1', date: '2026-12-12T14:20:00Z', user: anna },
          { id: 'gone', date: '2026-12-03T09:05:00Z', user: { key: 'tom', name: 'Tom Bakker', avatars: [] } },
        ],
        publishedBy: server.publishedBy,
        more: false,
      };
    },
    languageNames: async () => new Map([['en-US', 'English'], ['nl-NL', 'Dutch']]),
    fileExists: async () => true,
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
    focus: () => undefined,
    getHostElement: () => wrapper,
  } as never);
  manager.hostConnected();
  const events = new Subject<unknown>();
  const serverEvents = new UmbContextProvider(wrapper, UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT, { events, getHostElement: () => wrapper } as never);
  serverEvents.hostConnected();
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
    currentUser: new UmbObjectState({ unique: 'me', fallbackPermissions: ['Umb.Document.PropertyValue.Read'], permissions: setup.fieldRights ?? [] }).asObservable(),
    getHostElement: () => wrapper,
  } as never);
  user.hostConnected();
  const only = new UmbObjectState<boolean>(!!setup.onlyChanges);
  const settings = new UmbContextProvider(wrapper, UMBRADESKTOP_SETTINGS_CONTEXT, {
    locale: new UmbObjectState({}).asObservable(),
    formatDateTime: setup.dates ?? ((date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleString('en-US', options)),
    compareOnlyChanges: only.asObservable(),
    setCompareOnlyChanges: (value: boolean) => only.setValue(value),
    getHostElement: () => wrapper,
  } as never);
  settings.hostConnected();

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
    serverEvents.hostDisconnected();
  });
  await until(() => !!pane.shadowRoot!.querySelector('.row, .full'));
  await settle(pane);
  return {
    pane,
    set,
    asked,
    questions,
    windows,
    data,
    saved,
    server,
    only,
    editorHost,
    /** Tell the desktop that a page was published, as the server does. */
    async publish(unique = DOCUMENT, eventType = 'Published') {
      events.next({ eventSource: 'Umbraco:CMS:Document', eventType, key: unique });
      await settle(pane);
    },
    /** Change what the editor holds, as typing does. */
    type(alias: string, value: unknown) {
      data.current = copy(data.current);
      data.current.values.find((v) => v.alias === alias)!.value = value;
      listeners.forEach((l) => l());
    },
    /** Choose from the list. */
    async choose(id: string) {
      pane.shadowRoot!.querySelector<HTMLElement>(`.option[data-version="${id}"]`)!.click();
      await settle(pane);
    },
    /** Press a button of one field, by its label. */
    async press(label: string, kind: 'restore' | 'show') {
      row(pane, label).querySelector<HTMLElement>(`.${kind}`)!.click();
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

type Row = HTMLElement & { label: string; description?: string };
const rows = (pane: UmbraDesktopCompareElement) => [...pane.shadowRoot!.querySelectorAll<Row>('.row')];
const labelOf = (row: Row) => row.label.replace('#general_name', 'Name');
const row = (pane: UmbraDesktopCompareElement, label: string) => rows(pane).find((r) => labelOf(r) === label)!;
/** The fields on screen, by label. */
const labels = (pane: UmbraDesktopCompareElement) => rows(pane).map(labelOf);
/** The yellow ones among them. */
const yellow = (pane: UmbraDesktopCompareElement) => rows(pane).filter((r) => r.classList.contains('differs')).map(labelOf);
const part = (pane: UmbraDesktopCompareElement, selector: string) => pane.shadowRoot!.querySelector<HTMLElement>(selector);
const says = (pane: UmbraDesktopCompareElement, selector: string) => (part(pane, selector) ? text(part(pane, selector)!) : undefined);
/** What a question that was asked says. */
const question = (asked: unknown) => {
  const { headline, content } = (asked as { data: { headline: string; content: unknown } }).data;
  const box = document.createElement('div');
  render(html`${content}`, box);
  return `${headline} ${text(box)}`;
};
const OLD_DIFFERS = ['Name', 'Title', 'Intro', 'Body', 'Image', 'Blocks', 'Grid', 'Tags', 'Toggle', 'Date', 'Number', 'Link'];

describe('the version on screen', () => {
  it('opens on the published version, and says since when it is live', async () => {
    const { pane } = await mount();
    expect(says(pane, '.pick')).to.contain('Published version').and.to.match(/Live since .*20/);
  });

  it('lists the published version, and under Version history the older ones by date and name', async () => {
    const { pane } = await mount();
    const options = [...pane.shadowRoot!.querySelectorAll('.option')].map(text);
    expect(options).to.have.length(3);
    expect(options[0]).to.contain('Published version');
    expect(options[1]).to.contain('December').and.to.contain('Anna de Vries');
    expect(says(pane, '.group')).to.contain('Version history').and.to.contain('Earlier published versions');
  });

  it('calls today by its name, with a capital where it starts the line', async () => {
    const { pane, choose } = await mount({ versions: [{ id: 'now', date: new Date().toISOString() }] });
    await choose('now');
    expect(says(pane, '.pick small')).to.match(/^Today, /);
    expect(says(pane, '.option[data-version="now"]')).to.match(/Today, /);
  });

  it('names the older version it shows', async () => {
    const { pane, choose } = await mount({ dates: (date) => `<${date.getMonth() + 1}-${date.getDate()}>` });
    await choose('v1');
    expect(says(pane, '.pick')).to.contain('Older version').and.to.contain('<12-12>, Anna de Vries');
  });

  it('opens on the newest older version in a language that is not live', async () => {
    const { pane } = await mount({ live: ['nl-NL'] });
    expect(says(pane, '.pick')).to.contain('Older version');
    expect(part(pane, '.option[data-version="published"]')).to.equal(null);
  });

  it('says there is nothing to compare with when this language was never published', async () => {
    const { pane } = await mount({ live: ['nl-NL'], versions: [] });
    expect(says(pane, '.full')).to.contain('Nothing to compare with yet').and.to.contain('in English');
    expect(part(pane, '.pick')).to.equal(null);
  });

  it('says so when a version no longer exists, reads the list again, and keeps the way to another', async () => {
    const { pane, asked, choose } = await mount();
    const lists = asked.filter((a) => a === 'versions').length;
    await choose('gone');
    expect(says(pane, '.full')).to.contain('This version no longer exists').and.to.contain('Choose another one');
    expect(asked.filter((a) => a === 'versions').length).to.equal(lists + 1);
    await choose('v1');
    expect(labels(pane)).to.include('Title');
  });
});

describe('what the pane shows', () => {
  it('opens on the whole version, in the order and the groups of the page, with what differs in yellow', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    expect(labels(pane)).to.have.length(FIELDS.length + 1);
    expect(yellow(pane)).to.deep.equal(OLD_DIFFERS);
    const boxes = [...pane.shadowRoot!.querySelectorAll<HTMLElement & { headline: string | null }>('uui-box')];
    expect(boxes.map((box) => box.headline || '')).to.deep.equal(['', 'Texts', 'More']);
    expect(text(pane), 'nothing of yours').to.contain('Different: sale').and.to.not.contain('deals');
  });

  it('hands the label and the description to the layout Umbraco draws its fields in', async () => {
    const { pane } = await mount();
    expect(row(pane, 'Title').localName).to.equal('umb-property-layout');
    expect(row(pane, 'Title').description).to.equal('Shown at the top.');
  });

  it('says which fields all languages share, in the words of Umbraco', async () => {
    const { pane } = await mount();
    expect(text(row(pane, 'Image'))).to.contain('Shared across cultures');
    expect(text(row(pane, 'Title'))).to.not.contain('Shared across cultures');
  });

  it('says in words too which fields differ', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    expect(text(row(pane, 'Tags'))).to.contain('Different in your editor');
  });

  it('never shows a key or stored data', async () => {
    const { pane, choose } = await mount();
    await choose('v1');
    expect(text(pane)).to.not.match(/[0-9a-f]{8}-[0-9a-f]{4}|[{}]|<p>|contentData/);
  });

  it('leaves the fields that differ with Only changes, and remembers that for this person', async () => {
    const { pane, choose, only } = await mount();
    await choose('v1');
    const toggle = part(pane, '.only') as HTMLInputElement;
    expect((toggle as unknown as { label: string }).label).to.equal('Only changes (12)');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await settle(pane);
    expect(labels(pane)).to.deep.equal(OLD_DIFFERS);
    expect(only.getValue()).to.equal(true);
    const next = await mount({ onlyChanges: true });
    await next.choose('v1');
    expect(labels(next.pane)).to.deep.equal(OLD_DIFFERS);
  });

  it('fills the pane with No differences when there are none to show, for the language it is about', async () => {
    const { pane } = await mount({ onlyChanges: true });
    expect(says(pane, '.full')).to.equal('No differences in English Your editor is exactly what visitors see now.');
  });

  it('says it above the fields when the whole version is shown', async () => {
    const { pane, type } = await mount();
    expect(says(pane, '.equal')).to.contain('No differences in English');
    expect(labels(pane)).to.include('Title');
    type('title', 'x');
    await settle(pane);
    expect(part(pane, '.equal')).to.equal(null);
  });

  it('puts a value whose field has left the page apart, without anything to press', async () => {
    const page = copy(CAPTURED_NOW as unknown as Page);
    page.values.push({ alias: 'old_field', editorAlias: 'Umbraco.TextBox', culture: null, segment: null, value: 'kept' });
    const { pane, server, publish } = await mount({ mayRollBack: true });
    server.page = page;
    await publish();
    const boxes = [...pane.shadowRoot!.querySelectorAll<HTMLElement & { headline: string }>('uui-box')];
    expect(boxes[boxes.length - 1].headline).to.equal('No longer on the page');
    expect(row(pane, 'old_field').querySelectorAll('button')).to.have.length(0);
  });
});

describe('what the pane follows', () => {
  it('follows what is typed, shortly after, without fetching anything', async () => {
    const { pane, type, asked } = await mount();
    const before = asked.length;
    type('title', 'Something else');
    await settle(pane);
    expect(yellow(pane)).to.deep.equal(['Title']);
    expect(asked.length).to.equal(before);
  });

  it('follows the editor to another language', async () => {
    const { pane, choose, windows } = await mount();
    await choose('v1');
    windows.updateOne('w1', { location: `/umbraco/section/content/workspace/document/edit/${DOCUMENT}/nl-NL` });
    await settle(pane);
    expect(text(row(pane, 'Title'))).to.contain('Zomer');
  });

  it('fetches again after a save in the window', async () => {
    const { pane, asked, windows } = await mount();
    const before = asked.length;
    windows.updateOne('w1', { saves: 1 });
    await settle(pane);
    expect(asked.slice(before)).to.include('published').and.to.include('versions');
  });

  it('moves to what somebody else published at once, unsaved changes or not, and says who it was', async () => {
    const { pane, server, publish } = await mount({ dirty: true });
    const page = copy(CAPTURED_NOW as unknown as Page);
    page.values.find((v) => v.alias === 'title' && v.culture === 'en-US')!.value = 'By Tom';
    server.page = page;
    server.publishedBy = { key: 'tom', name: 'Tom Bakker', avatars: [] };
    await publish();
    expect(text(row(pane, 'Title'))).to.contain('By Tom');
    expect(says(pane, '.notice')).to.contain('Tom Bakker just published this page.').and.to.contain('You now see that version.');
    // A second time, which the window's own "changed elsewhere" does not say again.
    page.values.find((v) => v.alias === 'title' && v.culture === 'en-US')!.value = 'By Tom again';
    await publish();
    expect(text(row(pane, 'Title'))).to.contain('By Tom again');
  });

  it('says nothing about a publish of your own, or of another page', async () => {
    const { pane, server, publish, asked } = await mount();
    server.publishedBy = { key: 'me', name: 'Me', avatars: [] };
    await publish();
    expect(part(pane, '.notice')).to.equal(null);
    const before = asked.length;
    await publish('another-page');
    expect(asked.length).to.equal(before);
  });

  it('keeps an older version on screen when somebody publishes, and lets the message be closed', async () => {
    const { pane, choose, server, publish } = await mount();
    await choose('v1');
    server.publishedBy = { key: 'tom', name: 'Tom Bakker', avatars: [] };
    await publish();
    expect(says(pane, '.pick')).to.contain('Older version');
    expect(says(pane, '.notice')).to.contain('Tom Bakker just published this page.').and.to.not.contain('You now see');
    part(pane, '.notice .close')!.click();
    await settle(pane);
    expect(part(pane, '.notice')).to.equal(null);
  });

  it('leaves the published version when the page is taken offline', async () => {
    const { pane, server, publish } = await mount();
    server.live = [];
    await publish(DOCUMENT, 'Unpublished');
    expect(says(pane, '.notice')).to.contain('This page was just taken offline.');
    expect(says(pane, '.pick')).to.contain('Older version');
  });
});

describe('restoring one field', () => {
  it('offers it only where the field differs, and only to somebody who may', async () => {
    const silent = await mount();
    await silent.choose('v1');
    expect(silent.pane.shadowRoot!.querySelectorAll('.restore')).to.have.length(0);
    const { pane, choose } = await mount({ mayRollBack: true, locked: ['image'] });
    await choose('v1');
    expect(row(pane, 'Title').querySelectorAll('.restore')).to.have.length(1);
    expect(row(pane, 'Image').querySelectorAll('.restore'), 'one this person may not edit').to.have.length(0);
    expect(row(pane, 'Picker').querySelectorAll('.restore'), 'one that is the same').to.have.length(0);
    const readOnly = await mount({ mayRollBack: true, readOnly: true });
    await readOnly.choose('v1');
    expect(readOnly.pane.shadowRoot!.querySelectorAll('.restore, .restore-all')).to.have.length(0);
  });

  it('puts the whole value in the editor at once when nothing of yours is lost, and says what to do next', async () => {
    const { pane, set, choose, press, questions, type } = await mount({ mayRollBack: true, dirty: true });
    await choose('v1');
    type('number', 99);
    await settle(pane);
    await press('Tags', 'restore');
    expect(set).to.deep.equal(['tags']);
    expect(questions).to.have.length(0);
    expect(says(pane, '.notice')).to.contain('Tags is restored in your editor.').and.to.contain('Save the page to keep it.');
    expect(yellow(pane)).to.not.include('Tags');
  });

  it('asks first when that field was changed and not saved', async () => {
    const no = await mount({ mayRollBack: true, dirty: true, answer: false });
    no.type('title', 'Mine');
    await settle(no.pane);
    await no.press('Title', 'restore');
    expect(question(no.questions[0])).to.contain('Replace your unsaved change?').and.to.contain('You changed Title and did not save it yet.');
    expect(no.set).to.deep.equal([]);
    const yes = await mount({ mayRollBack: true, dirty: true, answer: true });
    yes.type('title', 'Mine');
    await settle(yes.pane);
    await yes.press('Title', 'restore');
    expect(yes.set).to.deep.equal(['title']);
  });

  it('shows a name with markup in it as text in the question', async () => {
    const { pane, type, press, questions } = await mount({ mayRollBack: true, dirty: true });
    const field = FIELDS.find((f) => f.alias === 'title')!;
    const label = field.label;
    field.label = HOSTILE_NAME;
    undo.push(() => (field.label = label));
    type('title', 'Mine');
    await settle(pane);
    await press(HOSTILE_NAME, 'restore');
    expectNameShownAsText((questions[0] as { data: { content: unknown } }).data.content, HOSTILE_NAME);
  });
});

describe('restoring everything', () => {
  it('always asks, naming the fields, what is not saved and what changes in every language', async () => {
    const { pane, choose, questions, type, set } = await mount({ mayRollBack: true, dirty: true, answer: false, locked: ['date'] });
    await choose('v1');
    type('number', 99);
    await settle(pane);
    part(pane, '.restore-all')!.click();
    await settle(pane);
    const asked = question(questions[0]);
    expect(asked).to.contain('Restore 11 fields?').and.to.contain('Name, Title, Intro');
    expect(asked).to.contain('Your unsaved changes in Number are lost.');
    expect(asked).to.match(/These change in all languages: Image, .*Link/);
    expect(asked).to.contain('because you may not edit them: Date.');
    expect(set).to.deep.equal([]);
  });

  it('fills the editor, says how many, and has nothing left that differs', async () => {
    const { pane, set, choose } = await mount({ mayRollBack: true, answer: true });
    await choose('v1');
    part(pane, '.restore-all')!.click();
    await settle(pane);
    expect(set).to.deep.equal(['name', 'title', 'intro', 'body', 'image', 'blocks', 'grid', 'tags', 'toggle', 'date', 'number', 'link']);
    expect(says(pane, '.notice')).to.contain('12 fields are restored in your editor.');
    expect(yellow(pane)).to.deep.equal([]);
    expect(part(pane, '.restore-all')).to.equal(null);
  });

  it('stops saying it once the page is saved', async () => {
    const { pane, choose, press, windows } = await mount({ mayRollBack: true, dirty: true });
    await choose('v1');
    await press('Tags', 'restore');
    windows.updateOne('w1', { dirty: false, saves: 1 });
    await settle(pane);
    expect(part(pane, '.notice')).to.equal(null);
  });
});

describe('Show in editor', () => {
  it('lights the field up in the page, and says so when it is not there', async () => {
    const { pane, press, editorHost } = await mount();
    const field = document.createElement('umb-content-workspace-property');
    field.setAttribute('alias', 'number');
    let lit = 0;
    field.animate = (() => (lit += 1)) as never;
    editorHost.append(field);
    await press('Number', 'show');
    expect(lit).to.equal(1);
    expect(part(pane, '.notice')).to.equal(null);
  });
});
