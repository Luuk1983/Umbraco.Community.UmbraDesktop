import { UMB_USER_PERMISSION_DOCUMENT_PROPERTY_VALUE_READ } from '@umbraco-cms/backoffice/document';

/** What of the signed-in person's rights this reads. */
export interface UmbraDesktopCompareUser {
  /** The rights that hold where nothing more precise is said. */
  fallbackPermissions?: ReadonlyArray<string>;
  /** The precise ones, of every kind. */
  permissions?: ReadonlyArray<unknown>;
}

/**
 * Whether a person may see one field.
 *
 * Umbraco can hide a single field from a group of people, in a block as well as on a page. For the
 * page's own fields the open workspace has the answer, but for a block it only works one out once that
 * block is opened. So for those it is worked out here, by the rule of Umbraco's own
 * `UmbDocumentPropertyValueUserPermissionCondition`: what is said about the field itself, and else the
 * general right. Pure.
 * @param user The signed-in person, or undefined while that is not known, which shows nothing.
 * @param propertyKey The key of the property type.
 * @returns True when they may.
 */
export function mayReadProperty(user: UmbraDesktopCompareUser | undefined, propertyKey: string): boolean {
  if (!user) return false;
  // Only a right on a field names a property type, so its presence tells the kind.
  const own = user.permissions?.find((permission) => (permission as { propertyType?: { unique?: string } })?.propertyType?.unique === propertyKey) as
    | { verbs?: ReadonlyArray<string> }
    | undefined;
  return (own ? own.verbs : user.fallbackPermissions)?.includes(UMB_USER_PERMISSION_DOCUMENT_PROPERTY_VALUE_READ) ?? false;
}
