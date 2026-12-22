using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Api.Management.Controllers.Security;
using Umbraco.Cms.Core.Security;

namespace Umbraco.Community.UmbraDesktop.Connections;

/// <summary>
/// Sends a strict script policy with the one page the remote content viewer's frame loads.
/// </summary>
/// <remarks>
/// <para>
/// The frame is this instance's own backoffice showing another instance's data, in the session of
/// whoever is looking. That data comes from somebody else's server, so nothing in it may ever run as
/// script here. The policy makes the browser enforce that for the whole page: only script files from
/// this site run, plus the inline script core itself marks with its nonce. Text that turns out to be
/// script, in an attribute, a <c>javascript:</c> address or a string handed to the compiler, does not.
/// </para>
/// <para>
/// <c>'self'</c> is there for core's own start-up script file, which does not carry the nonce in the
/// page core sends. Leave <c>'unsafe-inline'</c> and <c>'unsafe-eval'</c> out: each reopens the door.
/// </para>
/// <para>
/// The page is recognised by <see cref="MarkerParameter"/> on its address, which the viewer adds. The
/// browser's own hint that a page is for a frame does not help, because every desktop window is a
/// frame of the backoffice and those must keep working as they are. Someone adding the marker by hand
/// only gets a stricter page. The viewer checks that the policy arrived and shows nothing otherwise
/// (<c>frame-loader.ts</c>), so a proxy that strips the header closes the viewer, not the protection.
/// </para>
/// <para>
/// A startup filter, so that this runs outside everything the site configures. Its header is then
/// added after the site's own policy has been written and after core has put its nonce in that one, and
/// is added beside it: the browser applies both.
/// </para>
/// </remarks>
public sealed class RemoteViewerFramePolicy : IStartupFilter
{
    /// <summary>
    /// The query parameter that marks the viewer's frame. The same name is in
    /// <c>remote-viewer.model.ts</c>.
    /// </summary>
    public const string MarkerParameter = "umbraDesktopRemote";

    /// <inheritdoc />
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use((context, proceed) =>
        {
            if (context.Request.Query.ContainsKey(MarkerParameter))
            {
                // As the response starts, because only then is it known which endpoint answered.
                context.Response.OnStarting(() =>
                {
                    AddPolicy(context);
                    return Task.CompletedTask;
                });
            }

            return proceed(context);
        });

        next(app);
    };

    /// <summary>Adds the policy when the answer is core's backoffice page.</summary>
    /// <param name="context">The request being answered.</param>
    private static void AddPolicy(HttpContext context)
    {
        var action = context.GetEndpoint()?.Metadata.GetMetadata<ControllerActionDescriptor>();
        if (action?.ControllerTypeInfo.AsType() != typeof(BackOfficeDefaultController))
        {
            return;
        }

        var nonce = context.RequestServices.GetRequiredService<ICspNonceService>().GetNonce();
        context.Response.Headers.Append(
            "Content-Security-Policy",
            $"script-src 'self' 'nonce-{nonce}'; object-src 'none'; base-uri 'self'");
    }
}
