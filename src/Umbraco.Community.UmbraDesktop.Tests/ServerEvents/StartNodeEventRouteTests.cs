using NSubstitute;
using Umbraco.Cms.Core.Models.ServerEvents;
using Umbraco.Cms.Core.ServerEvents;
using Umbraco.Community.UmbraDesktop.ServerEvents;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Tests.ServerEvents;

/// <summary>
/// Tests for <see cref="StartNodeEventRoute"/>. The Umbraco these compile against does not have the call it
/// looks for, so a router of the newer shape stands in for the one that does.
/// </summary>
public class StartNodeEventRouteTests
{
    /// <summary>What a newer Umbraco takes beside the event.</summary>
    public sealed class NewerContext
    {
        /// <summary>The path of the node the event is about.</summary>
        public string? EntityPath { get; init; }
    }

    /// <summary>A router as a newer Umbraco has it.</summary>
    public interface INewerRouter : IServerEventRouter
    {
        /// <summary>Sends an event to the people whose start nodes include the node.</summary>
        /// <param name="serverEvent">The event.</param>
        /// <param name="context">Where the node is.</param>
        /// <returns>When it was sent.</returns>
        Task RouteEventAsync(ServerEvent serverEvent, NewerContext context);
    }

    private readonly ServerEvent _event = new() { EventType = "Published", EventSource = "Umbraco:CMS:Document", Key = Guid.NewGuid() };

    /// <summary>Where Umbraco can hold back an event by start node, it is told where the node is.</summary>
    [Fact]
    public async Task SendAsync_HandsOverThePath_WhereUmbracoChecksStartNodes()
    {
        var router = Substitute.For<INewerRouter>();

        await new StartNodeEventRoute(typeof(INewerRouter)).SendAsync(router, _event, "-1,1054,1060");

        await router.Received(1).RouteEventAsync(_event, Arg.Is<NewerContext>(context => context.EntityPath == "-1,1054,1060"));
        await router.DidNotReceive().RouteEventAsync(_event);
    }

    /// <summary>Where it cannot, the event goes the way Umbraco's own does there.</summary>
    [Fact]
    public async Task SendAsync_UsesTheOnlyCallThereIs_WhereUmbracoDoesNotCheckStartNodes()
    {
        var router = Substitute.For<IServerEventRouter>();

        await new StartNodeEventRoute(typeof(IOlderRouter)).SendAsync(router, _event, "-1,1054");

        await router.Received(1).RouteEventAsync(_event);
    }

    /// <summary>A router without the second call, whatever Umbraco these tests run against.</summary>
    public interface IOlderRouter
    {
        /// <summary>Sends an event.</summary>
        /// <param name="serverEvent">The event.</param>
        /// <returns>When it was sent.</returns>
        Task RouteEventAsync(ServerEvent serverEvent);
    }
}
