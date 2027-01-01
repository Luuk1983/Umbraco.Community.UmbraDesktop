import { UmbControllerBase } from '@umbraco-cms/backoffice/class-api';
import type { UmbControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT } from '@umbraco-cms/backoffice/management-api';

/** The source of the events about documents. */
const DOCUMENT_SOURCE = 'Umbraco:CMS:Document';

/**
 * The events that say what is live has changed. This package's server code sends them
 * (`ServerEvents/DocumentPublishEventSender.cs`, whose tests pin the words): Umbraco sends one for a save,
 * and none for a publish.
 */
const PUBLISH_TYPES = ['Published', 'Unpublished'];

/** Hears of every document that is published or taken offline, whoever did it and however. */
export class UmbraDesktopPublishedController extends UmbControllerBase {
  /**
   * @param host The element that listens, for as long as it is on the page.
   * @param onPublished Told the key of the document each time.
   */
  constructor(host: UmbControllerHost, onPublished: (unique: string) => void) {
    super(host);
    this.consumeContext(UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT, (context) => {
      this.observe(
        context?.events,
        (event) => {
          if (event?.eventSource === DOCUMENT_SOURCE && PUBLISH_TYPES.includes(event.eventType)) onPublished(event.key);
        },
        '_umbraDesktopPublished',
      );
    });
  }
}
