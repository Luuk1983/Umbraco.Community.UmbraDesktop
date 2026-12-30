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
  expect(page.template).to.equal(undefined);
});

it('tells a version that is gone from one that could not be fetched', async () => {
  DocumentVersionService.getDocumentVersionById = (() => Promise.reject(new UmbApiError('x', 404, null, { status: 404, title: 'x', type: 'Error' }))) as never;
  expect(await ending(repository.version('v1'))).to.be.instanceOf(UmbraDesktopVersionGone);
  DocumentVersionService.getDocumentVersionById = (() => Promise.reject(new UmbApiError('x', 500, null, { status: 500, title: 'x', type: 'Error' }))) as never;
  const failed = await ending(repository.version('v1'));
  expect(failed).to.be.instanceOf(Error).and.to.not.be.instanceOf(UmbraDesktopVersionGone);
});

it('does not believe that a published page has no template, which Umbraco says of every page', async () => {
  DocumentService.getDocumentByIdPublished = (async () => ({ data: { ...CAPTURED_NOW, template: null } })) as never;
  expect((await repository.published('d')).template).to.equal(undefined);
  DocumentService.getDocumentByIdPublished = (async () => ({ data: { ...CAPTURED_NOW, template: { id: 't' } } })) as never;
  expect((await repository.published('d')).template).to.equal('t');
});

it('lists the older versions without the current draft and the current published one, and says where the next part starts', async () => {
  const item = (id: string, more = {}) => ({ id, user: { id: 'u' }, versionDate: '2026-12-01', isCurrentDraftVersion: false, isCurrentPublishedVersion: false, ...more });
  let asked: unknown;
  DocumentVersionService.getDocumentVersion = (async (options: { query: unknown }) => {
    asked = options.query;
    return { data: { total: 5, items: [item('draft', { isCurrentDraftVersion: true }), item('live', { isCurrentPublishedVersion: true }), item('old')] } };
  }) as never;
  repository.userNames = async () => new Map([['u', 'Anna']]);
  const list = await repository.versions('d', 'en-US');
  expect(asked).to.include({ documentId: 'd', culture: 'en-US', skip: 0 });
  expect(list.items).to.deep.equal([{ id: 'old', date: '2026-12-01', user: 'Anna' }]);
  expect([list.more, list.next]).to.deep.equal([true, 3]);
});
