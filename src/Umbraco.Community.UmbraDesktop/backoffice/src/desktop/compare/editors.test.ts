import { expect } from '@open-wc/testing';
import { UmbraDesktopCompareEditors } from './editors';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';

/** The editor behind each field: which one it is, and how the data type set it up. */

function editors(known: Record<string, { editorUiAlias: string | null; values: unknown[] }>) {
  const asked: string[][] = [];
  const host = new UmbElementControllerHost(document.createElement('div'));
  const loader = new UmbraDesktopCompareEditors(host, async (keys) => {
    asked.push([...keys]);
    return keys.filter((key) => known[key]).map((key) => ({ unique: key, ...known[key] })) as never;
  });
  return { loader, asked };
}

it('gives the editor and its settings by data type, all asked for at once', async () => {
  const { loader, asked } = editors({ a: { editorUiAlias: 'Ui.A', values: [{ alias: 'max', value: 3 }] }, b: { editorUiAlias: 'Ui.B', values: [] } });
  expect(await loader.load(['a', 'b', 'a'])).to.equal(true);
  expect(asked).to.deep.equal([['a', 'b']]);
  expect(loader.get('a')).to.deep.equal({ uiAlias: 'Ui.A', config: [{ alias: 'max', value: 3 }] });
  expect(await loader.load(['a'])).to.equal(false);
});

it('asks once for what does not exist or has no editor', async () => {
  const { loader, asked } = editors({ a: { editorUiAlias: null, values: [] } });
  await loader.load(['a', 'gone']);
  await loader.load(['a', 'gone']);
  expect(asked).to.have.length(1);
  expect([loader.get('a'), loader.get('gone')]).to.deep.equal([undefined, undefined]);
});

it('does not hold up the comparison when the answer does not come', async () => {
  const host = new UmbElementControllerHost(document.createElement('div'));
  const loader = new UmbraDesktopCompareEditors(host, () => Promise.reject(new Error('offline')));
  await loader.load(['a']);
  expect(loader.get('a')).to.equal(undefined);
});
