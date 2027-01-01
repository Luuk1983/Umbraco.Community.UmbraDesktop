import { expect } from '@open-wc/testing';
import { UmbraDesktopCompareLibrary } from './library';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';

/** The names of the Library items that stand in blocks. */

function library(known: Record<string, Array<{ culture: string | null; name: string }>>) {
  const asked: string[][] = [];
  const loader = new UmbraDesktopCompareLibrary(new UmbElementControllerHost(document.createElement('div')), async (keys) => {
    asked.push([...keys]);
    return keys.filter((key) => known[key]).map((unique) => ({ unique, documentType: { icon: 'icon-x' }, variants: known[unique] }));
  });
  return { loader, asked };
}

it('gives the name in the language on screen, and another one when it has none there', async () => {
  const { loader } = library({ a: [{ culture: 'en-US', name: 'Shop' }, { culture: 'nl-NL', name: 'Winkel' }], b: [{ culture: null, name: 'Same' }] });
  await loader.load(['a', 'b']);
  expect(loader.get('a', 'nl-NL')).to.deep.equal({ name: 'Winkel', icon: 'icon-x' });
  expect(loader.get('a', 'da-DK')?.name).to.equal('Shop');
  expect(loader.get('b', 'nl-NL')?.name).to.equal('Same');
});

it('asks for all at once, and once for one that is gone', async () => {
  const { loader, asked } = library({ a: [{ culture: null, name: 'A' }] });
  expect(await loader.load(['a', 'gone', 'a'])).to.equal(true);
  expect(await loader.load(['a', 'gone'])).to.equal(false);
  expect(asked).to.deep.equal([['a', 'gone']]);
  expect(loader.get('gone', null)).to.equal(undefined);
});

it('does not hold up the comparison when the answer does not come', async () => {
  const loader = new UmbraDesktopCompareLibrary(new UmbElementControllerHost(document.createElement('div')), () => Promise.reject(new Error('offline')));
  await loader.load(['a']);
  expect(loader.get('a', null)).to.equal(undefined);
});
