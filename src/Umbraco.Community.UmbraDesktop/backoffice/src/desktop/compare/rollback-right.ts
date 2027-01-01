import { UmbExtensionsManifestInitializer } from '@umbraco-cms/backoffice/extension-api';
import { umbExtensionsRegistry } from '@umbraco-cms/backoffice/extension-registry';
import { UmbLitElement } from '@umbraco-cms/backoffice/lit-element';

/** Umbraco's own Rollback, whose conditions are the answer. */
const ROLLBACK_ACTION = 'Umb.EntityAction.Document.Rollback';

/** The tag of the element the question is asked from. */
const ASKING_ELEMENT = 'umbradesktop-rollback-right';

/** An element with nothing in it, for the conditions to consume the page's contexts through. */
class UmbraDesktopRollbackRightElement extends UmbLitElement {}

/**
 * Ask whether this person may use Umbraco's Rollback on the document a workspace has open, and keep
 * listening to the answer.
 *
 * It asks for the menu item itself, so everything that decides about it counts: Umbraco's own rights,
 * the recycle bin, and a package such as Advanced Permissions that puts its own condition in place.
 *
 * **A no never comes.** A condition that is not met stays silent, so whoever asks starts from no and
 * waits for a yes (design §9).
 *
 * Runs in the page the document is open in, never on the desktop: see `beside/realm.ts`.
 * @param host The element the workspace is provided from.
 * @param report Told each answer.
 * @returns Stops asking.
 */
export function watchRollbackRight(host: Element, report: (allowed: boolean) => void): () => void {
  if (!customElements.get(ASKING_ELEMENT)) customElements.define(ASKING_ELEMENT, UmbraDesktopRollbackRightElement);
  const asking = document.createElement(ASKING_ELEMENT) as UmbraDesktopRollbackRightElement;
  asking.hidden = true;
  // Below the workspace's own element, since a context is looked for upwards.
  host.append(asking);
  new UmbExtensionsManifestInitializer(
    asking,
    umbExtensionsRegistry,
    'entityAction',
    (manifest: { alias: string }) => manifest.alias === ROLLBACK_ACTION,
    (permitted) => report(permitted.length > 0),
    'umbraDesktopRollbackRight',
  );
  return () => {
    asking.destroy();
    asking.remove();
  };
}
