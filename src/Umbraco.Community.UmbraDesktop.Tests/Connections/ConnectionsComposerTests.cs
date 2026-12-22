using System.Net;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Community.UmbraDesktop.Composing;
using Umbraco.Community.UmbraDesktop.Connections;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Tests.Connections;

/// <summary>
/// Exercises the HTTP client <see cref="ConnectionsComposer"/> registers, against a real listener,
/// because following redirects is a property of the handler and a stub handler would hide it.
/// </summary>
public class ConnectionsComposerTests
{
    /// <summary>
    /// A connected instance cannot send this server somewhere else. It would otherwise choose which
    /// address this server calls, including ones only this server can reach, and get the answer shown.
    /// </summary>
    [Fact]
    public async Task TheConnectionClient_DoesNotFollowRedirects()
    {
        var services = new ServiceCollection();
        var builder = Substitute.For<IUmbracoBuilder>();
        builder.Services.Returns(services);
        new ConnectionsComposer().Compose(builder);
        await using var provider = services.BuildServiceProvider();
        using var client = provider.GetRequiredService<IHttpClientFactory>().CreateClient(DesktopConnectionHttpClient.Name);
        var (listener, address) = Listen();
        using var _ = listener;
        var paths = new List<string>();
        var serving = Serve(listener, paths);

        using var response = await client.GetAsync($"{address}first");
        listener.Stop();
        await serving;

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(["/first"], paths);
    }

    /// <summary>Starts a listener on a free local port.</summary>
    /// <returns>The listener and its address, with a trailing slash.</returns>
    private static (HttpListener Listener, string Address) Listen()
    {
        using var probe = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        probe.Start();
        var address = $"http://localhost:{((IPEndPoint)probe.LocalEndpoint).Port}/";
        probe.Stop();
        var listener = new HttpListener();
        listener.Prefixes.Add(address);
        listener.Start();

        return (listener, address);
    }

    /// <summary>Redirects <c>/first</c> to <c>/second</c> and answers anything else, until stopped.</summary>
    /// <param name="listener">The listener to answer for.</param>
    /// <param name="paths">Every path asked for, in order.</param>
    /// <returns>A task that ends when the listener stops.</returns>
    private static async Task Serve(HttpListener listener, List<string> paths)
    {
        while (listener.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await listener.GetContextAsync();
            }
            catch (Exception exception) when (exception is HttpListenerException or ObjectDisposedException)
            {
                return;
            }

            var path = context.Request.Url!.AbsolutePath;
            paths.Add(path);
            if (path == "/first")
            {
                context.Response.Redirect("/second");
            }

            context.Response.Close();
        }
    }
}
