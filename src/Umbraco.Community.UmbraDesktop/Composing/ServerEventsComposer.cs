using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Community.UmbraDesktop.ServerEvents;
using Umbraco.Extensions;

namespace Umbraco.Community.UmbraDesktop.Composing;

/// <summary>
/// Wires up the live events Umbraco does not send itself: that a document was published or taken offline.
/// See <see cref="DocumentPublishEventSender"/>.
/// </summary>
public sealed class ServerEventsComposer : IComposer
{
    /// <inheritdoc />
    public void Compose(IUmbracoBuilder builder) =>
        builder
            .AddNotificationAsyncHandler<ContentPublishedNotification, DocumentPublishEventSender>()
            .AddNotificationAsyncHandler<ContentUnpublishedNotification, DocumentPublishEventSender>();
}
