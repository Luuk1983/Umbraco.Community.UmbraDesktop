import { expect } from '@open-wc/testing';
import { UmbraDesktopCompareAvailability } from './availability.controller';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { Subject } from '@umbraco-cms/backoffice/external/rxjs';
import { UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT } from '@umbraco-cms/backoffice/management-api';

/** Whether there is anything to compare a page with, which decides whether its Compare button does something. */

const live = { variants: [{ culture: 'en-US', state: 'Draft' }, { culture: 'nl-NL', state: 'PublishedPendingChanges' }] };
const draft = { variants: [{ culture: 'en-US', state: 'Draft' }] };
let clean: () => void = () => undefined;
afterEach(() => clean());

/** The controller, with a server that answers what a test says. */
async function mount(answer: { older: boolean }) {
  const wrapper = document.createElement('div');
  const inner = document.createElement('div');
  wrapper.append(inner);
  document.body.append(wrapper);
  const events = new Subject<unknown>();
  const provider = new UmbContextProvider(wrapper, UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT, { events, getHostElement: () => wrapper } as never);
  provider.hostConnected();
  const host = new UmbElementControllerHost(inner);
  host.hostConnected();
  const asked: string[] = [];
  const cultures: unknown[] = [];
  let changes = 0;
  const controller = new UmbraDesktopCompareAvailability(host, () => (changes += 1), async (unique, languages) => (asked.push(unique), cultures.push(languages), answer.older));
  clean = () => {
    host.destroy();
    provider.hostDisconnected();
    wrapper.remove();
  };
  const wait = () => new Promise((resolve) => setTimeout(resolve, 20));
  await wait();
  return { controller, asked, cultures, wait, changes: () => changes, publish: (key: string) => events.next({ eventSource: 'Umbraco:CMS:Document', eventType: 'Published', key }) };
}

it('has something for a page of which any language is live, without asking', async () => {
  const { controller, asked } = await mount({ older: false });
  expect(controller.hasNothing('a', live)).to.equal(false);
  expect(asked).to.deep.equal([]);
});

it('has nothing for a page that was never published, once the server has said so, and asks once', async () => {
  const { controller, asked, wait, changes } = await mount({ older: false });
  expect(controller.hasNothing('a', draft), 'not claimed before it is known').to.equal(false);
  await wait();
  expect(changes()).to.equal(1);
  expect(controller.hasNothing('a', draft)).to.equal(true);
  expect(asked).to.deep.equal(['a']);
});

it('asks in every language of the page, and in none for a page without languages', async () => {
  const { controller, cultures, wait } = await mount({ older: false });
  controller.hasNothing('a', { variants: [{ culture: 'en-US', segment: null }, { culture: 'en-US', segment: 's' }, { culture: 'nl-NL', segment: null }] });
  controller.hasNothing('b', { variants: [{ culture: null }] });
  await wait();
  expect(cultures).to.deep.equal([['en-US', 'nl-NL'], [null]]);
});

it('has the older versions of a page that was taken offline', async () => {
  const { controller, wait } = await mount({ older: true });
  controller.hasNothing('a', draft);
  await wait();
  expect(controller.hasNothing('a', draft)).to.equal(false);
});

it('asks again once the page is published, also by somebody else', async () => {
  const answer = { older: false };
  const { controller, wait, publish, changes } = await mount(answer);
  controller.hasNothing('a', draft);
  await wait();
  answer.older = true;
  publish('another');
  publish('a');
  expect(changes()).to.equal(2);
  controller.hasNothing('a', draft);
  await wait();
  expect(controller.hasNothing('a', draft)).to.equal(false);
});

it('looks again when the saved page arrives, which is after the window knows which page it is, and not on every keystroke', async () => {
  const { controller, changes } = await mount({ older: false });
  let saved: unknown;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  const page = { getPersistedData: () => saved, editor: { onChange: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)) } };
  controller.follow(page as never);
  tell();
  expect(changes(), 'nothing has arrived yet').to.equal(0);
  saved = draft;
  tell();
  tell();
  expect(changes()).to.equal(1);
  controller.follow(undefined);
  expect(listeners.size).to.equal(0);
});
