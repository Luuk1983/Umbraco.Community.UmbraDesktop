import { expect } from '@open-wc/testing';
import { mayReadProperty } from './property-right';

/**
 * Whether a person may see one field, for the fields inside blocks: the open page only answers that for
 * its own. The rules are those of Umbraco's `UmbDocumentPropertyValueUserPermissionCondition`.
 */

const READ = 'Umb.Document.PropertyValue.Read';
const granular = (unique: string, verbs: string[]) => ({ userPermissionType: 'document-property-value', documentType: { unique: 't' }, propertyType: { unique }, verbs });

it('goes by the general right when nothing is said about the field', () => {
  expect(mayReadProperty({ fallbackPermissions: [READ], permissions: [] }, 'p')).to.equal(true);
  expect(mayReadProperty({ fallbackPermissions: [], permissions: [] }, 'p')).to.equal(false);
  expect(mayReadProperty({ fallbackPermissions: [READ], permissions: [granular('other', [])] }, 'p')).to.equal(true);
});

it('goes by what is said about the field itself when there is something', () => {
  expect(mayReadProperty({ fallbackPermissions: [READ], permissions: [granular('p', [])] }, 'p')).to.equal(false);
  expect(mayReadProperty({ fallbackPermissions: [], permissions: [granular('p', [READ])] }, 'p')).to.equal(true);
});

it('is not misled by a right on a page, which has no field in it', () => {
  expect(mayReadProperty({ fallbackPermissions: [READ], permissions: [{ userPermissionType: 'document', document: { id: 'x' }, verbs: [] }] }, 'p')).to.equal(true);
});

it('shows nothing before it knows who is asking', () => {
  expect(mayReadProperty(undefined, 'p')).to.equal(false);
});
