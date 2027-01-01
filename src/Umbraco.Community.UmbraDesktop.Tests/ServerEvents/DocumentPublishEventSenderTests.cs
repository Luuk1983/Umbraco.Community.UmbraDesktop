using NSubstitute;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.ServerEvents;
using Umbraco.Cms.Core.Notifications;
using Umbraco.Cms.Core.ServerEvents;
using Umbraco.Community.UmbraDesktop.ServerEvents;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Tests.ServerEvents;

/// <summary>Tests for <see cref="DocumentPublishEventSender"/>.</summary>
public class DocumentPublishEventSenderTests
{
    private readonly List<ServerEvent> _sent = [];
    private readonly List<string?> _paths = [];

    /// <summary>A publish is announced as a document event of the package's own type.</summary>
    [Fact]
    public async Task HandleAsync_AnnouncesEachPublishedDocument()
    {
        var first = Document();
        var second = Document();

        await Sender().HandleAsync(new ContentPublishedNotification([first, second], new EventMessages()), CancellationToken.None);

        Assert.Equal([first.Key, second.Key], _sent.Select(e => e.Key));
        Assert.All(_sent, e => Assert.Equal(("Umbraco:CMS:Document", "Published"), (e.EventSource, e.EventType)));
    }

    /// <summary>
    /// Umbraco is told where the document is, so it can hold the event back from people whose start nodes
    /// do not include it.
    /// </summary>
    [Fact]
    public async Task HandleAsync_SaysWhereTheDocumentIs()
    {
        var document = Document();
        document.Path.Returns("-1,1054,1060");

        await Sender().HandleAsync(new ContentPublishedNotification(document, new EventMessages()), CancellationToken.None);

        Assert.Equal("-1,1054,1060", Assert.Single(_paths));
    }

    /// <summary>Taking a page offline is announced too, since what is live changed.</summary>
    [Fact]
    public async Task HandleAsync_AnnouncesAnUnpublish()
    {
        var document = Document();

        await Sender().HandleAsync(new ContentUnpublishedNotification(document, new EventMessages()), CancellationToken.None);

        Assert.Equal((document.Key, "Unpublished"), (_sent.Single().Key, _sent.Single().EventType));
    }

    /// <summary>
    /// A document published twice in one go is announced once.
    /// </summary>
    /// <remarks>
    /// Umbraco hands over everything a scope published together, and publishing with descendants can
    /// name a page more than once. Everybody with the page open would fetch it again for each.
    /// </remarks>
    [Fact]
    public async Task HandleAsync_AnnouncesADocumentOnce_WhenAScopePublishedItTwice()
    {
        var document = Document();

        await Sender().HandleAsync(
            [new ContentPublishedNotification(document, new EventMessages()), new ContentPublishedNotification(document, new EventMessages())],
            CancellationToken.None);

        Assert.Single(_sent);
    }

    private static IContent Document()
    {
        var document = Substitute.For<IContent>();
        document.Key.Returns(Guid.NewGuid());
        return document;
    }

    private DocumentPublishEventSender Sender()
    {
        var router = Substitute.For<IServerEventRouter>();
        router.RouteEventAsync(Arg.Do<ServerEvent>(_sent.Add), Arg.Do<ServerEventRoutingContext>(context => _paths.Add(context.EntityPath)))
            .Returns(Task.CompletedTask);
        return new DocumentPublishEventSender(router);
    }
}
