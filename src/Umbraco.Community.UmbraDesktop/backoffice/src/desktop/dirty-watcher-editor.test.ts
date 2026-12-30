import { expect } from '@open-wc/testing';
import { watchWorkspaceDirtyState } from './dirty-watcher';
import type { UmbraDesktopWorkspaceSubject } from './dirty-watcher';
import { UMB_SUBMITTABLE_WORKSPACE_CONTEXT } from '@umbraco-cms/backoffice/workspace';

/**
 * The editing half of a subject (#246): what lets Compare fill in the page that is open in a window.
 * The context API is stood in for, as in `dirty-watcher.test.ts`, which explains why.
 */

const [CONTEXT_ALIAS] = UMB_SUBMITTABLE_WORKSPACE_CONTEXT.toString().split('#');

/** An observable state that can be set from the test. */
function state<T>(value: T) {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe(next: (value: T) => void) {
      listeners.add(next);
      next(value);
      return { unsubscribe: () => void listeners.delete(next) };
    },
    set(next: T) {
      value = next;
      listeners.forEach((listener) => listener(value));
    },
  };
}

let stop: () => void;
let provider: HTMLElement;
let subject: () => UmbraDesktopWorkspaceSubject;

/** Track one workspace, provided from an element in the page. */
function track(over: Record<string, unknown> = {}) {
  const data = state<unknown>({ values: [] });
  const rules = state<unknown>([]);
  const calls: unknown[] = [];
  const workspace = {
    requestSubmit: () => Promise.resolve(),
    reload: () => Promise.resolve(),
    data,
    persistedData: state<unknown>({ values: [] }),
    unique: state('doc'),
    entityType: state('document'),
    setPropertyValue: async (alias: string, value: unknown, id: { toString(): string }) => void calls.push([alias, value, id.toString()]),
    setName: (name: string, id: { toString(): string }) => void calls.push([name, id.toString()]),
    setTemplate: (unique: string | null) => void calls.push([unique]),
    readOnlyGuard: { rules, getIsPermittedForVariant: (id: { culture: string | null }) => id.culture === 'nl-NL' },
    propertyViewGuard: { rules: state([]), getIsPermittedForVariantAndProperty: (_: unknown, type: { unique: string }) => type.unique !== 'secret' },
    propertyWriteGuard: {
      rules: state([]),
      getIsPermittedForVariantAndProperty: (id: { culture: string | null }, _: unknown, editing: { culture: string | null }) => !(id.culture === null && editing.culture === 'nl-NL'),
    },
    ...over,
  };
  provider = document.createElement('div');
  document.body.append(provider);
  provider.addEventListener('umb:context-request', (e) => {
    const request = e as Event & { contextAlias: string; callback: (instance: unknown) => boolean };
    if (request.contextAlias === CONTEXT_ALIAS) request.callback(workspace);
  });
  let subjects: ReadonlyArray<UmbraDesktopWorkspaceSubject> = [];
  stop = watchWorkspaceDirtyState(document, (frame) => (subjects = frame.subjects));
  provider.dispatchEvent(Object.assign(new Event('umb:context-provide', { bubbles: true, composed: true }), { contextAlias: CONTEXT_ALIAS }));
  subject = () => subjects[0];
  return { data, rules, calls };
}

afterEach(() => {
  stop();
  provider.remove();
});

const all = { culture: null, segment: null };
const dutch = { culture: 'nl-NL', segment: null };
const english = { culture: 'en-US', segment: null };

it('sets a field, the name and the template of the open page', async () => {
  const { calls } = track();
  await subject().editor!.setValue('title', 'x', english);
  await subject().editor!.setValue('image', 'y', all);
  subject().editor!.setName('Home', english);
  subject().editor!.setTemplate!('t');
  expect(calls).to.deep.equal([['title', 'x', 'en-US'], ['image', 'y', 'invariant'], ['Home', 'en-US'], ['t']]);
});

it('has no editor on a workspace without fields', () => {
  track({ setPropertyValue: undefined });
  expect(subject()).to.not.equal(undefined);
  expect(subject().editor).to.equal(undefined);
});

it('tells when what is in the editor changes, with the new state already readable', () => {
  const { data } = track();
  const seen: unknown[] = [];
  const unlisten = subject().editor!.onChange(() => seen.push(subject().getData()));
  data.set({ values: [1] });
  data.set({ values: [2] });
  unlisten();
  data.set({ values: [3] });
  expect(seen).to.deep.equal([{ values: [1] }, { values: [2] }]);
});

it('tells when what this person may do changes, which the page works out after its data', () => {
  const { rules } = track();
  let told = 0;
  subject().editor!.onChange(() => told++);
  rules.set(['read only']);
  expect(told).to.equal(1);
});

it('says what may be seen and edited, in the page’s own answer', () => {
  track();
  const editor = subject().editor!;
  expect([editor.mayView('open', all, english), editor.mayView('secret', all, english)]).to.deep.equal([true, false]);
  expect([editor.mayEdit('open', all, english), editor.mayEdit('open', all, dutch)]).to.deep.equal([true, false]);
  expect([editor.isReadOnly(english), editor.isReadOnly(dutch)]).to.deep.equal([false, true]);
});

it('keeps the same way to listen while the page is the same one', () => {
  const { data } = track();
  const before = subject().editor!.onChange;
  data.set({ values: [1] });
  expect(subject().editor!.onChange).to.equal(before);
});

it('names the element in the page to ask further questions from', () => {
  track();
  expect(subject().editor!.host).to.equal(provider);
});
