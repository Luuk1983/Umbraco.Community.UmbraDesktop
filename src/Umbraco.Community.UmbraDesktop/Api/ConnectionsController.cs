using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Common.Attributes;
using Umbraco.Cms.Api.Management.Controllers;
using Umbraco.Cms.Api.Management.Routing;
using Umbraco.Cms.Web.Common.Authorization;
using Umbraco.Community.UmbraDesktop.Api.ViewModels;
using Umbraco.Community.UmbraDesktop.Composing;
using Umbraco.Community.UmbraDesktop.Connections;

namespace Umbraco.Community.UmbraDesktop.Api;

/// <summary>
/// Manages the Umbraco instances this desktop can read from.
/// </summary>
/// <remarks>
/// <para>
/// Settings access rather than a plain backoffice login: these are credentials for somebody else's
/// server, and everyone who can edit them can reach every connected client.
/// </para>
/// <para>
/// The route segment must stay <c>umbradesktop</c> without a hyphen:
/// <c>backoffice/scripts/generate-openapi.js</c> filters the spec on the path prefix
/// <c>/umbraco/management/api/v1/umbradesktop</c>, and a mismatch silently produces an empty client.
/// </para>
/// </remarks>
/// <param name="store">Reads and writes the stored connections.</param>
/// <param name="tokenProvider">Holds the cached tokens, which a save or a delete makes out of date.</param>
[ApiVersion("1.0")]
[VersionedApiBackOfficeRoute("umbradesktop/connections")]
[MapToApi(OpenApiComposer.DocumentName)]
[ApiExplorerSettings(GroupName = "UmbraDesktop")]
[Authorize(Policy = AuthorizationPolicies.SectionAccessSettings)]
public class ConnectionsController(DesktopConnectionStore store, DesktopConnectionTokenProvider tokenProvider) : ManagementApiControllerBase
{
    /// <summary>
    /// Gets every configured connection.
    /// </summary>
    /// <returns>The connections, without their secrets.</returns>
    [HttpGet]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(DesktopConnectionResponseModel[]), StatusCodes.Status200OK)]
    public IActionResult GetConnections() => Ok(store.GetAll().Select(ToResponseModel).ToArray());

    /// <summary>
    /// Adds a connection.
    /// </summary>
    /// <param name="request">The connection to add.</param>
    /// <returns>The connection as stored, with its new id, or a 400 when the address cannot be used.</returns>
    [HttpPost]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(DesktopConnectionResponseModel), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public IActionResult CreateConnection(DesktopConnectionRequestModel request)
    {
        if (DesktopConnectionUri.Normalise(request.BaseUrl) is null)
        {
            return UnusableAddress();
        }

        var connection = new DesktopConnection(
            Guid.NewGuid(),
            request.Name,
            request.BaseUrl,
            request.Colour,
            request.ClientId);

        store.Save(connection, SentSecret(request));

        return Ok(ToResponseModel(connection));
    }

    /// <summary>
    /// Replaces a connection.
    /// </summary>
    /// <remarks>
    /// A stored secret stays with the address and client id it was entered for. Changing either without
    /// sending the secret is refused, because keeping it would send one site's credentials to another
    /// address, chosen by someone who may never have known them.
    /// </remarks>
    /// <param name="id">The connection's id.</param>
    /// <param name="request">The new values. An absent or empty secret leaves the stored one alone.</param>
    /// <returns>
    /// The connection as stored; a 404 when no connection has that id; a 400 when the address cannot be
    /// used, or when the secret has to be entered again.
    /// </returns>
    [HttpPut("{id:guid}")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(typeof(DesktopConnectionResponseModel), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public IActionResult UpdateConnection(Guid id, DesktopConnectionRequestModel request)
    {
        if (store.Get(id) is not { } stored)
        {
            return NotFound();
        }

        if (DesktopConnectionUri.Normalise(request.BaseUrl) is null)
        {
            return UnusableAddress();
        }

        var connection = new DesktopConnection(id, request.Name, request.BaseUrl, request.Colour, request.ClientId);
        var clientSecret = SentSecret(request);
        if (clientSecret is null && store.HasClientSecret(id) && connection.HasSameDestinationAs(stored) is false)
        {
            return Refused(
                "The client secret is needed again.",
                "The address or the client ID has changed, and the stored secret belongs to the old one. Enter the client secret again to save this.");
        }

        store.Save(connection, clientSecret);
        tokenProvider.Invalidate(id);

        return Ok(ToResponseModel(connection));
    }

    /// <summary>
    /// Removes a connection and the secret stored against it.
    /// </summary>
    /// <remarks>
    /// 204 rather than an empty 200, and the difference is not cosmetic. The generated TypeScript
    /// client only skips parsing a body when the response is 204 or carries
    /// <c>Content-Length: 0</c>, and Kestrel serves HTTP/2 over TLS, which has no content-length
    /// header at all. An empty 200 therefore had the client parse an empty body as JSON and fail,
    /// so the delete succeeded on the server and the browser was told it had not: Remove appeared
    /// to do nothing.
    /// </remarks>
    /// <param name="id">The connection's id.</param>
    /// <returns>An empty 204.</returns>
    [HttpDelete("{id:guid}")]
    [MapToApiVersion("1.0")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public IActionResult DeleteConnection(Guid id)
    {
        store.Delete(id);
        tokenProvider.Invalidate(id);

        return NoContent();
    }

    /// <summary>The secret in a request, where an empty one counts as not sent.</summary>
    /// <param name="request">The request.</param>
    /// <returns>The secret, or <c>null</c> when there is none.</returns>
    private static string? SentSecret(DesktopConnectionRequestModel request) =>
        string.IsNullOrWhiteSpace(request.ClientSecret) ? null : request.ClientSecret;

    /// <summary>The answer for an address this server could never call.</summary>
    /// <returns>A 400 that says what an address has to be.</returns>
    private BadRequestObjectResult UnusableAddress() => Refused(
        "That address cannot be used.",
        "It has to be a web address that starts with https:// or http://, and a port cannot be higher than 65535.");

    /// <summary>A 400 that says what to do about it.</summary>
    /// <remarks>
    /// The type matters: without one, core's client takes the answer for a crash and shows its own
    /// "fatal server error" in place of the message.
    /// </remarks>
    /// <param name="title">What is wrong, in one sentence.</param>
    /// <param name="detail">Why, and what to do.</param>
    /// <returns>The answer.</returns>
    private BadRequestObjectResult Refused(string title, string detail) => BadRequest(
        new ProblemDetails
        {
            Type = "UmbraDesktopConnectionRefused",
            Title = title,
            Detail = detail,
            Status = StatusCodes.Status400BadRequest,
        });

    /// <summary>Maps a stored connection onto what the browser is allowed to see.</summary>
    /// <param name="connection">The stored connection.</param>
    /// <returns>The response model.</returns>
    private DesktopConnectionResponseModel ToResponseModel(DesktopConnection connection) =>
        new(
            connection.Id,
            connection.Name,
            connection.BaseUrl,
            connection.Colour,
            connection.ClientId,
            store.HasClientSecret(connection.Id));
}
