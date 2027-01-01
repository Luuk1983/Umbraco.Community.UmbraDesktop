import { toComparable } from './field-diff';
import { isLiveState } from './live';
import type { UmbraDesktopComparable } from './types';
import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import { DocumentService, DocumentVersionService } from '@umbraco-cms/backoffice/external/backend-api';
import { UmbLanguageItemRepository } from '@umbraco-cms/backoffice/language';
import { UmbApiError, tryExecute } from '@umbraco-cms/backoffice/resources';
import { UmbUserItemRepository } from '@umbraco-cms/backoffice/user';

/** How many versions are asked for at a time, which is what Umbraco gives when nobody says. */
const VERSIONS_PER_REQUEST = 100;

/** Somebody who made or published a version. */
export interface UmbraDesktopVersionUser {
  /** Their key. */
  key: string;
  /** Their name. */
  name: string;
  /** Their picture in the sizes Umbraco made of it, smallest first. Empty without one. */
  avatars: ReadonlyArray<string>;
}

/** What is live of a page. */
export interface UmbraDesktopLivePage {
  /** The page as it is live. */
  page: UmbraDesktopComparable;
  /** Since when, for each language that is live. A page without languages has the one entry `null`. */
  since: ReadonlyMap<string | null, string>;
}

/** A part of the list of versions. */
export interface UmbraDesktopVersionList {
  /** The older versions, newest first. */
  items: UmbraDesktopVersionItem[];
  /** Who published what is live now, when the list says. */
  publishedBy?: UmbraDesktopVersionUser;
  /** Whether there are more. */
  more: boolean;
  /** How many to skip to get those. */
  next: number;
}

/** One older version, as the list names it. */
export interface UmbraDesktopVersionItem {
  /** Its key. */
  id: string;
  /** When it was made. */
  date: string;
  /** Who made it, or undefined for a user that is gone. */
  user?: UmbraDesktopVersionUser;
}

/** A version that was in the list and is not there any more: Umbraco can clean up old ones. */
export class UmbraDesktopVersionGone extends Error {}

/**
 * Since when each language of a page is live, from the server's answer.
 * @param published The answer.
 * @returns The dates by language. A language that is not live is left out.
 */
function liveSince(published: unknown): Map<string | null, string> {
  const variants = (published as { variants?: ReadonlyArray<{ culture?: string | null; segment?: string | null; state?: string; publishDate?: string | null }> })
    .variants;
  return new Map(
    (variants ?? []).flatMap(({ culture, segment, state, publishDate }) =>
      !segment && isLiveState(state) ? [[culture ?? null, publishDate ?? ''] as const] : [],
    ),
  );
}

/** Everything Compare asks the server. */
export class UmbraDesktopCompareRepository extends UmbControllerBase {
  #users = new UmbUserItemRepository(this);
  #languages = new UmbLanguageItemRepository(this);

  /**
   * What is live.
   *
   * From the page's own `published` and not from the version that is marked as published: when one
   * language is published, that version also holds the drafts of the others, which would then show as
   * live (design §4).
   *
   * The answer also says which languages are live, and is asked rather than the open editor: that one
   * does not hear of a publish it did not do itself.
   * @param unique The document.
   * @returns What is live, or undefined when nothing is.
   */
  async published(unique: string): Promise<UmbraDesktopLivePage | undefined> {
    try {
      const data = await this.#page(DocumentService.getDocumentByIdPublished({ path: { id: unique } }));
      return { page: toComparable(data), since: liveSince(data) };
    } catch (error) {
      if (error instanceof UmbraDesktopVersionGone) return undefined;
      throw error;
    }
  }

  /**
   * One older version.
   * @param id Its key.
   * @returns The version.
   */
  async version(id: string): Promise<UmbraDesktopComparable> {
    return toComparable(await this.#page(DocumentVersionService.getDocumentVersionById({ path: { id } })));
  }

  /**
   * Wait for an answer that is a page. Without a notification of Umbraco's own: the pane says what happened.
   * @param request The request.
   * @returns The page. Rejects with {@link UmbraDesktopVersionGone} when it does not exist.
   */
  async #page(request: Promise<{ data: unknown }>): Promise<unknown> {
    const { data, error } = await tryExecute(this, request, { disableNotifications: true });
    // Only asked of an error: core's check reads a property of what it is given.
    if (error && UmbApiError.isUmbApiError(error) && error.status === 404) throw new UmbraDesktopVersionGone();
    if (error || !data) throw error ?? new Error('No answer');
    return data;
  }

  /**
   * The older versions of a document in one language, newest first.
   *
   * The current draft and the current published version are left out. The first is what is in the editor,
   * and the second is read from where it is right.
   * @param unique The document.
   * @param culture The language, or null for a document that has none.
   * @param skip How many were had already, the left out ones included.
   * @returns That part of the list.
   */
  async versions(unique: string, culture: string | null, skip = 0): Promise<UmbraDesktopVersionList> {
    const data = await this.#list(unique, culture, skip, VERSIONS_PER_REQUEST);
    const items = data?.items ?? [];
    const older = items.filter((item) => !item.isCurrentDraftVersion && !item.isCurrentPublishedVersion);
    const live = items.find((item) => item.isCurrentPublishedVersion);
    const users = await this.users([...new Set([...older, ...(live ? [live] : [])].map((item) => item.user.id))]);
    const next = skip + items.length;
    return {
      items: older.map((item) => ({ id: item.id, date: item.versionDate, user: users.get(item.user.id) })),
      publishedBy: live && users.get(live.user.id),
      more: items.length > 0 && next < (data?.total ?? 0),
      next,
    };
  }

  /**
   * Whether the server keeps anything of a page besides its draft. For a page with languages it has to be asked
   * per language: without one it answers that there is nothing (seen on 17.6.0).
   * @param unique The page.
   * @param cultures The languages of the page, or only null when it has none.
   * @returns True when there is something in any of them.
   */
  async hasOlderVersions(unique: string, cultures: ReadonlyArray<string | null>): Promise<boolean> {
    const lists = await Promise.all(cultures.map((culture) => this.#list(unique, culture, 0, 1)));
    return lists.some((list) => (list?.total ?? 0) > 1);
  }

  /**
   * Ask for a part of the list of versions.
   * @param unique The document.
   * @param culture The language, or null for all.
   * @param skip Where to start.
   * @param take How many.
   * @returns The answer, or undefined when there was none.
   */
  async #list(unique: string, culture: string | null, skip: number, take: number) {
    const query = { documentId: unique, culture: culture ?? undefined, skip, take };
    return (await tryExecute(this, DocumentVersionService.getDocumentVersion({ query }), { disableNotifications: true })).data;
  }

  /**
   * Look users up.
   * @param keys Their keys.
   * @returns The users by key. One that is gone is left out.
   */
  async users(keys: ReadonlyArray<string>): Promise<Map<string, UmbraDesktopVersionUser>> {
    if (!keys.length) return new Map();
    const { data } = await this.#users.requestItems([...keys]);
    return new Map((data ?? []).map((user) => [user.unique, { key: user.unique, name: user.name, avatars: user.avatarUrls ?? [] }]));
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
