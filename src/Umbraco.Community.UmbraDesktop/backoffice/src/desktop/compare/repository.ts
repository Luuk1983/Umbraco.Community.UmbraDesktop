import { toComparable } from './field-diff';
import type { UmbraDesktopComparable } from './types';
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import { DocumentService, DocumentVersionService } from '@umbraco-cms/backoffice/external/backend-api';
import { UmbLanguageItemRepository } from '@umbraco-cms/backoffice/language';
import { UmbApiError, tryExecute } from '@umbraco-cms/backoffice/resources';
import { UmbTemplateItemRepository } from '@umbraco-cms/backoffice/template';
import { UmbUserItemRepository } from '@umbraco-cms/backoffice/user';

/** How many versions are asked for at a time, which is what Umbraco gives when nobody says. */
const VERSIONS_PER_REQUEST = 100;

/** One older version, as the list names it. */
export interface UmbraDesktopVersionItem {
  /** Its key. */
  id: string;
  /** When it was made. */
  date: string;
  /** Who made it, or undefined for a user that is gone. */
  user?: string;
}

/** A version that was in the list and is not there any more: Umbraco can clean up old ones. */
export class UmbraDesktopVersionGone extends Error {}

/** Everything Compare asks the server. */
export class UmbraDesktopCompareRepository extends UmbControllerBase {
  #users = new UmbUserItemRepository(this);
  #languages = new UmbLanguageItemRepository(this);
  #templates = new UmbTemplateItemRepository(this);

  /**
   * What is live.
   *
   * From the page's own `published` and not from the version that is marked as published: when one
   * language is published, that version also holds the drafts of the others, which would then show as
   * live (design §4).
   *
   * Its template is only believed when it names one. Umbraco leaves it out for every page it reads on
   * its own (`DocumentRepository.MapDtoToContent` never sets `PublishTemplateId`, at 17.6.0), and "no
   * template" would then be a difference nobody made.
   * @param unique The document.
   * @returns The published version.
   */
  async published(unique: string): Promise<UmbraDesktopComparable> {
    const page = await this.#page(DocumentService.getDocumentByIdPublished({ path: { id: unique } }));
    return { ...page, template: page.template ?? undefined };
  }

  /**
   * One older version.
   * @param id Its key.
   * @returns The version. Its template is not in the answer.
   */
  async version(id: string): Promise<UmbraDesktopComparable> {
    return this.#page(DocumentVersionService.getDocumentVersionById({ path: { id } }));
  }

  /**
   * Read a page out of an answer. Without a notification of Umbraco's own: the pane says what happened.
   * @param request The request.
   * @returns The page. Rejects with {@link UmbraDesktopVersionGone} when it does not exist.
   */
  async #page(request: Promise<{ data: unknown }>): Promise<UmbraDesktopComparable> {
    const { data, error } = await tryExecute(this, request, { disableNotifications: true });
    // Only asked of an error: core's check reads a property of what it is given.
    if (error && UmbApiError.isUmbApiError(error) && error.status === 404) throw new UmbraDesktopVersionGone();
    if (error || !data) throw error ?? new Error('No answer');
    return toComparable(data);
  }

  /**
   * The older versions of a document in one language, newest first.
   *
   * The current draft and the current published version are left out: they are in the list as the last
   * saved and the published version, read from where they are right.
   * @param unique The document.
   * @param culture The language, or null for a document that has none.
   * @param skip How many were had already, the left out ones included.
   * @returns The versions, whether there are more, and how many to skip for those.
   */
  async versions(
    unique: string,
    culture: string | null,
    skip = 0,
  ): Promise<{ items: UmbraDesktopVersionItem[]; more: boolean; next: number }> {
    const { data } = await tryExecute(
      this,
      DocumentVersionService.getDocumentVersion({
        query: { documentId: unique, culture: culture ?? undefined, skip, take: VERSIONS_PER_REQUEST },
      }),
      { disableNotifications: true },
    );
    const items = data?.items ?? [];
    const older = items.filter((item) => !item.isCurrentDraftVersion && !item.isCurrentPublishedVersion);
    const userKeys = [...new Set(older.map((item) => item.user.id))];
    const users = await this.userNames(userKeys);
    const next = skip + items.length;
    return {
      items: older.map((item) => ({
        id: item.id,
        date: item.versionDate,
        user: users.get(item.user.id),
      })),
      more: items.length > 0 && next < (data?.total ?? 0),
      next,
    };
  }

  /**
   * The names of users.
   * @param keys Their keys.
   * @returns The names by key. A user that is gone is left out.
   */
  async userNames(keys: ReadonlyArray<string>): Promise<Map<string, string>> {
    if (!keys.length) return new Map();
    const { data } = await this.#users.requestItems([...keys]);
    return new Map((data ?? []).map((user) => [user.unique, user.name]));
  }

  /**
   * The names of languages.
   * @param cultures Their codes.
   * @returns The names by code. A code without a name is left out.
   */
  async languageNames(cultures: ReadonlyArray<string>): Promise<Map<string, string>> {
    if (!cultures.length) return new Map();
    const { data } = await this.#languages.requestItems([...cultures]);
    return new Map((data ?? []).map((language) => [language.unique, language.name]));
  }

  /**
   * The name of a template.
   * @param unique Its key.
   * @returns The name, or undefined when it is gone.
   */
  async templateName(unique: string): Promise<string | undefined> {
    const { data } = await this.#templates.requestItems([unique]);
    return data?.[0]?.name;
  }

  /**
   * Whether an uploaded file is still there. Umbraco deletes a file that is replaced in an upload
   * field, so an older version can name one that is gone.
   * @param src The file's address.
   * @returns False only when the server says it does not exist. A file on another host that will not
   * answer is taken to be there, since a warning that is wrong is worse than none.
   */
  async fileExists(src: string): Promise<boolean> {
    try {
      return (await fetch(src, { method: 'HEAD' })).status !== 404;
    } catch {
      return true;
    }
  }
}
