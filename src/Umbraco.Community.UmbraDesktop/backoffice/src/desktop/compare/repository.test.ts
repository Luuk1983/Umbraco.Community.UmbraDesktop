import { expect } from '@open-wc/testing';
import { CAPTURED_NOW, CAPTURED_OLD } from './captured-page.test-helper';
import { UmbraDesktopCompareRepository, UmbraDesktopVersionGone } from './repository';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { DocumentService, DocumentVersionService } from '@umbraco-cms/backoffice/external/backend-api';
import { UmbApiError } from '@umbraco-cms/backoffice/resources';

/**
 * What Compare asks the server, with the calls themselves answered here. In the shape the generated
 * client answers in, since that shape is what the first version of this tripped over: it asked
 * whether a missing error was an error, and every version that loaded well came out as failed.
 */

const real = {
  published: DocumentService.getDocumentByIdPublished,
  version: DocumentVersionService.getDocumentVersionById,
  versions: DocumentVersionService.getDocumentVersion,
};
let host: UmbElementControllerHost;
let repository: UmbraDesktopCompareRepository;

beforeEach(() => {
  host = new UmbElementControllerHost(document.createElement('div'));
  repository = new UmbraDesktopCompareRepository(host);
});
afterEach(() => {
  host.destroy();
  DocumentService.getDocumentByIdPublished = real.published;
  DocumentVersionService.getDocumentVersionById = real.version;
  DocumentVersionService.getDocumentVersion = real.versions;
});

/** What the call ended in: a page, or the error it rejected with. */
async function ending(request: Promise<unknown>) {
  try {
    return await request;
  } catch (error) {
    return error;
  }
}

it('gives an older version', async () => {
  DocumentVersionService.getDocumentVersionById = (async () => ({ data: CAPTURED_OLD })) as never;
  const page = await repository.version('v1');
  expect(page.values).to.have.length(CAPTURED_OLD.values.length);
});

it('tells a version that is gone from one that could not be fetched', async () => {
  DocumentVersionService.getDocumentVersionById = (() => Promise.reject(new UmbApiError('x', 404, null, { status: 404, title: 'x', type: 'Error' }))) as never;
  expect(await ending(repository.version('v1'))).to.be.instanceOf(UmbraDesktopVersionGone);
  DocumentVersionService.getDocumentVersionById = (() => Promise.reject(new UmbApiError('x', 500, null, { status: 500, title: 'x', type: 'Error' }))) as never;
  const failed = await ending(repository.version('v1'));
  expect(failed).to.be.instanceOf(Error).and.to.not.be.instanceOf(UmbraDesktopVersionGone);
});

it('gives what is live, with since when for each language that is', async () => {
  const variants = [
    { culture: 'en-US', segment: null, name: 'Page', state: 'PublishedPendingChanges', publishDate: '2026-12-12T10:00:00Z' },
    { culture: 'nl-NL', segment: null, name: 'Pagina', state: 'Draft', publishDate: null },
  ];
  DocumentService.getDocumentByIdPublished = (async () => ({ data: { ...CAPTURED_NOW, variants } })) as never;
  const live = await repository.published('d');
  expect(live?.page.values).to.have.length(CAPTURED_NOW.values.length);
  expect([...live!.since]).to.deep.equal([['en-US', '2026-12-12T10:00:00Z']]);
});

it('gives nothing for a page that is not published', async () => {
  DocumentService.getDocumentByIdPublished = (() => Promise.reject(new UmbApiError('x', 404, null, { status: 404, title: 'x', type: 'Error' }))) as never;
  expect(await repository.published('d')).to.equal(undefined);
});


it('lists the older versions without the current draft and the current published one, and says where the next part starts', async () => {
  const item = (id: string, more = {}) => ({ id, user: { id: 'u' }, versionDate: '2026-12-01', isCurrentDraftVersion: false, isCurrentPublishedVersion: false, ...more });
  let asked: unknown;
  DocumentVersionService.getDocumentVersion = (async (options: { query: unknown }) => {
    asked = options.query;
    return { data: { total: 5, items: [item('draft', { isCurrentDraftVersion: true }), item('live', { isCurrentPublishedVersion: true }), item('old')] } };
  }) as never;
  repository.users = async () => new Map([['u', { key: 'u', name: 'Anna', avatars: ['a.png'] }]]);
  const list = await repository.versions('d', 'en-US');
  expect(asked).to.include({ documentId: 'd', culture: 'en-US', skip: 0 });
  expect(list.items).to.deep.equal([{ id: 'old', date: '2026-12-01', user: { key: 'u', name: 'Anna', avatars: ['a.png'] } }]);
  expect(list.publishedBy).to.include({ key: 'u', name: 'Anna' });
  expect([list.more, list.next]).to.deep.equal([true, 3]);
});

it('knows whether a page that is not live has anything older', async () => {
  const answer = (total: number) => (DocumentVersionService.getDocumentVersion = (async () => ({ data: { total, items: [] } })) as never);
  answer(1);
  expect(await repository.hasOlderVersions('d', [null]), 'only the draft itself').to.equal(false);
  answer(2);
  expect(await repository.hasOlderVersions('d', [null])).to.equal(true);
});

it('asks for the older versions in every language of the page, since the server knows of none without one', async () => {
  const totals: Record<string, number> = { 'en-US': 1, 'nl-NL': 3 };
  DocumentVersionService.getDocumentVersion = (async ({ query }: { query: { culture?: string } }) => ({ data: { total: totals[query.culture ?? ''] ?? 0, items: [] } })) as never;
  expect(await repository.hasOlderVersions('d', ['en-US'])).to.equal(false);
  expect(await repository.hasOlderVersions('d', ['en-US', 'nl-NL'])).to.equal(true);
});
