using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Composing;
using Umbraco.Cms.Core.DependencyInjection;
using Umbraco.Community.UmbraDesktop.Connections;

namespace Umbraco.Community.UmbraDesktop.Composing;

/// <summary>
/// Wires up connections to other Umbraco instances: the store, the token provider, the read client,
/// the status service and the proxy the remote content viewer reads through.
/// </summary>
public sealed class ConnectionsComposer : IComposer
{
    /// <inheritdoc />
    public void Compose(IUmbracoBuilder builder)
    {
        // Named, for the timeout. HttpClient defaults to 100 seconds, and with two calls per
        // connection a single unreachable host could hold the status screen for over three minutes
        // before saying so - see DesktopConnectionHttpClient.
        //
        // And no redirects. A connected instance would otherwise choose which address this server
        // calls next, including ones only this server can reach, and the proxy would show the answer.
        // Nothing that worked depends on them: .NET drops the token when it follows one.
        builder.Services
            .AddHttpClient(
                DesktopConnectionHttpClient.Name,
                client => client.Timeout = DesktopConnectionHttpClient.Timeout)
            .UseSocketsHttpHandler((handler, _) => handler.AllowAutoRedirect = false);

        // All singletons, and the token provider is the reason. Its cache is the only thing keeping
        // a status screen over eight connections from re-authenticating on every request, and a
        // per-request lifetime would throw the cache away each time. A singleton may only depend on
        // singletons, so the store is one too, which is safe because Umbraco registers
        // IKeyValueService as a singleton itself and it opens its own scope per call.
        builder.Services.AddSingleton<DesktopConnectionStore>();
        builder.Services.AddSingleton<DesktopConnectionTokenProvider>();
        builder.Services.AddSingleton<DesktopConnectionApiClient>();
        builder.Services.AddSingleton<DesktopConnectionStatusService>();
        builder.Services.AddSingleton<DesktopConnectionProxy>();

        // The script policy on the page the remote content viewer's frame loads.
        builder.Services.AddTransient<IStartupFilter, RemoteViewerFramePolicy>();
    }
}
