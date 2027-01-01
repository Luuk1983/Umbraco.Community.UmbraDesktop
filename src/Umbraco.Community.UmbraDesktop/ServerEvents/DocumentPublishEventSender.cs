using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Cache;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.ServerEvents;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.ServerEvents;

namespace Umbraco.Community.UmbraDesktop.ServerEvents;

/// <summary>
/// Announces every publish and unpublish of a document over Umbraco's own live connection to the backoffice.
/// </summary>
/// <remarks>
/// <para>
/// Umbraco announces that a document was saved and says nothing when it is published. Its "Save and
/// publish" is a save that is announced and then a publish that is not, and publishing a page that was
/// already saved, or on a schedule, is not announced at all. Compare shows what is live and has to follow
/// all of those (<c>docs/design/2026-12-29-compare-design.md</c> §14).
/// </para>
/// <para>
/// The events go out as document events, with the path of the document, so they reach exactly the people
/// who already hear that a document was saved: Umbraco holds them back from anybody whose start nodes do
/// not include it. Their types are this package's own: Umbraco's backoffice listens for
/// <c>Created</c>, <c>Updated</c>, <c>Trashed</c> and <c>Deleted</c>, and leaves these alone. They name the
/// document and nothing else, so whoever hears one still has to be allowed to read it.
/// </para>
/// </remarks>
/// <param name="router">Umbraco's sender of live events.</param>
public sealed class DocumentPublishEventSender(IServerEventRouter router) :
    IDistributedCacheAsyncNotificationHandler<ContentPublishedNotification>,
    IDistributedCacheAsyncNotificationHandler<ContentUnpublishedNotification>
{
    /// <summary>
    /// The type of the event for a document that went live. Also in
    /// <c>backoffice/src/desktop/compare/published.controller.ts</c>, which listens for it.
    /// </summary>
    public const string PublishedEventType = "Published";

    /// <summary>The type of the event for a document, or one of its languages, that was taken offline.</summary>
    public const string UnpublishedEventType = "Unpublished";

    /// <inheritdoc />
    public Task HandleAsync(ContentPublishedNotification notification, CancellationToken cancellationToken)
        => HandleAsync([notification], cancellationToken);

    /// <inheritdoc />
    public Task HandleAsync(IEnumerable<ContentPublishedNotification> notifications, CancellationToken cancellationToken)
        => AnnounceAsync(PublishedEventType, notifications.SelectMany(notification => notification.PublishedEntities));

    /// <inheritdoc />
    public Task HandleAsync(ContentUnpublishedNotification notification, CancellationToken cancellationToken)
        => HandleAsync([notification], cancellationToken);

    /// <inheritdoc />
    public Task HandleAsync(IEnumerable<ContentUnpublishedNotification> notifications, CancellationToken cancellationToken)
        => AnnounceAsync(UnpublishedEventType, notifications.SelectMany(notification => notification.UnpublishedEntities));

    private async Task AnnounceAsync(string eventType, IEnumerable<IContent> documents)
    {
        foreach (var document in documents.DistinctBy(document => document.Key))
        {
            var serverEvent = new ServerEvent
            {
                EventType = eventType,
                EventSource = Constants.ServerEvents.EventSource.Document,
                Key = document.Key,
            };
            await router.RouteEventAsync(serverEvent, new ServerEventRoutingContext { EntityPath = document.Path });
        }
    }
}
