using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Umbraco.Cms.Api.Management.Controllers.Security;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Web.Common.Security;
using Umbraco.Community.UmbraDesktop.Connections;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Tests.Connections;

/// <summary>
/// Exercises <see cref="RemoteViewerFramePolicy"/> in a real, small web server: which responses get
/// the policy, and that it stands beside whatever policy the site already sends.
/// </summary>
/// <remarks>
/// A server rather than a hand-made context, because the header is added as the response starts, and
/// a context made by hand never starts one.
/// </remarks>
public class RemoteViewerFramePolicyTests
{
    /// <summary>The query string the viewer puts on the frame's address.</summary>
    private const string Marker = "?umbraDesktopRemote=1";

    /// <summary>
    /// Asks a server that has the policy installed for one path.
    /// </summary>
    /// <param name="pathAndQuery">
    /// The path: <c>/backoffice</c> is core's backoffice page and answers with its nonce, <c>/other</c>
    /// is any other page.
    /// </param>
    /// <param name="sitePolicy">A policy the site sends itself, or <c>null</c> for none.</param>
    /// <returns>Every Content-Security-Policy header on the answer, and its body.</returns>
    private static async Task<(string[] Policies, string Body)> Get(string pathAndQuery, string? sitePolicy = null)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddSingleton<ICspNonceService, AspNetCoreCspNonceService>();
        builder.Services.AddTransient<IStartupFilter, RemoteViewerFramePolicy>();
        await using var app = builder.Build();
        app.Use((context, next) =>
        {
            if (sitePolicy is not null)
            {
                context.Response.Headers.ContentSecurityPolicy = sitePolicy;
            }

            return next(context);
        });
        app.MapGet("/backoffice", (ICspNonceService nonces) => nonces.GetNonce())
            .WithMetadata(new ControllerActionDescriptor { ControllerTypeInfo = typeof(BackOfficeDefaultController).GetTypeInfo() });
        app.MapGet("/other", () => "other")
            .WithMetadata(new ControllerActionDescriptor { ControllerTypeInfo = typeof(RemoteViewerFramePolicyTests).GetTypeInfo() });
        app.MapGet("/plain", () => "plain");
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();

        using var client = new HttpClient();
        using var response = await client.GetAsync(address + pathAndQuery);

        return (
            response.Headers.TryGetValues("Content-Security-Policy", out var values) ? values.ToArray() : [],
            await response.Content.ReadAsStringAsync());
    }

    /// <summary>
    /// The viewer's page allows this site's script files and core's own inline script, by the nonce
    /// core wrote into the page, and no other script.
    /// </summary>
    [Fact]
    public async Task TheMarkedBackofficePage_GetsThePolicy_WithCoresNonce()
    {
        var (policies, nonce) = await Get($"/backoffice{Marker}");

        Assert.NotEmpty(nonce);
        Assert.Equal($"script-src 'self' 'nonce-{nonce}'; object-src 'none'; base-uri 'self'", Assert.Single(policies));
    }

    /// <summary>
    /// Nothing else changes: not the ordinary backoffice, which the desktop's other windows run in,
    /// and not another page that happens to carry the marker.
    /// </summary>
    /// <param name="pathAndQuery">The page asked for.</param>
    [Theory]
    [InlineData("/backoffice")]
    [InlineData("/other" + Marker)]
    [InlineData("/plain" + Marker)]
    [InlineData("/missing" + Marker)]
    public async Task AnyOtherPage_IsLeftAlone(string pathAndQuery)
    {
        var (policies, _) = await Get(pathAndQuery);

        Assert.Empty(policies);
    }

    /// <summary>
    /// A site's own policy stays, whole and separate. A browser applies both, so ours can only make
    /// the page stricter; writing over it, or merging the two, could loosen what the site chose.
    /// </summary>
    [Fact]
    public async Task ASitesOwnPolicy_IsKeptBesideOurs()
    {
        var (policies, _) = await Get($"/backoffice{Marker}", sitePolicy: "frame-ancestors 'self'");

        Assert.Equal(2, policies.Length);
        Assert.Equal("frame-ancestors 'self'", policies[0]);
        Assert.StartsWith("script-src 'self' 'nonce-", policies[1], StringComparison.Ordinal);
    }
}
