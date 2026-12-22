using System.Collections.Concurrent;
using System.Text.Json;

namespace Umbraco.Community.UmbraDesktop.Connections;

/// <summary>
/// The outcome of asking a connection for an access token.
/// </summary>
/// <param name="Status">How the exchange turned out.</param>
/// <param name="AccessToken">The token, present only when <paramref name="Status"/> is Ok.</param>
public sealed record DesktopConnectionTokenAttempt(DesktopConnectionStatus Status, string? AccessToken);

/// <summary>
/// Exchanges a connection's stored credentials for an access token on the remote instance, and holds
/// onto that token until it is nearly expired.
/// </summary>
/// <remarks>
/// <para>
/// This is the OAuth2 client credentials grant, which is what Umbraco API users authenticate with. It
/// has nothing to do with the backoffice session cookie, which is why it works across origins at all
/// and why it is not built on the part of Umbraco's auth that is scheduled for replacement.
/// </para>
/// <para>
/// Caching matters more than it looks: the remote issues tokens lasting a quarter of its login
/// timeout, five minutes by default, and a status screen over eight connections would otherwise spend
/// half its requests re-authenticating.
/// </para>
/// </remarks>
/// <param name="store">Supplies the stored client secret for a connection.</param>
/// <param name="httpClientFactory">Creates the client used to reach the remote instance.</param>
/// <param name="timeProvider">Clock used to decide whether a cached token is still good.</param>
public sealed class DesktopConnectionTokenProvider(
    DesktopConnectionStore store,
    IHttpClientFactory httpClientFactory,
    TimeProvider timeProvider)
{
    /// <summary>Path of Umbraco's back office token endpoint, relative to an instance's origin.</summary>
    /// <remarks>
    /// Matches <c>Umbraco.Cms.Api.Common.Security.Paths.BackOfficeApi.TokenEndpoint</c>. It is
    /// written out rather than referenced because it is a path on someone else's server, which this
    /// package's own version of Umbraco does not get to decide.
    /// </remarks>
    private const string TokenEndpointPath = "/umbraco/management/api/v1/security/back-office/token";

    /// <summary>
    /// How long before its real expiry a token is treated as expired.
    /// </summary>
    /// <remarks>
    /// Without a margin a token that passes the check can still expire while the request it was
    /// attached to is in flight, which surfaces as an intermittent 401 rather than as anything
    /// diagnosable.
    /// </remarks>
    private static readonly TimeSpan ExpiryMargin = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Cached tokens by what they were issued for, with the instant each stops being usable.
    /// </summary>
    /// <remarks>
    /// The address and client id are part of the key, not only the connection's id, so a token cannot
    /// be sent anywhere but where it came from. <see cref="Invalidate"/> alone does not guarantee that:
    /// a token request in flight while the connection is saved stores its token afterwards, and on a
    /// load-balanced site the other servers are never told of the save.
    /// </remarks>
    private readonly ConcurrentDictionary<TokenKey, (string AccessToken, DateTimeOffset UsableUntil)> _tokens = new();

    /// <summary>What a token was issued for.</summary>
    /// <param name="ConnectionId">The connection's id.</param>
    /// <param name="Address">The address that issued it, in its normal form.</param>
    /// <param name="ClientId">The API user's client id.</param>
    private readonly record struct TokenKey(Guid ConnectionId, string Address, string ClientId);

    /// <summary>
    /// Gets a usable access token for a connection, reusing the cached one when it is still good.
    /// </summary>
    /// <param name="connection">The connection to authenticate against.</param>
    /// <param name="cancellationToken">Cancels the exchange.</param>
    /// <returns>The token, or the reason there is not one.</returns>
    public async Task<DesktopConnectionTokenAttempt> GetAsync(
        DesktopConnection connection,
        CancellationToken cancellationToken)
    {
        // The token exchange reaches a connection's address before any read does, so an address
        // that will not parse is refused here first. Same reasoning as the read client.
        if (DesktopConnectionUri.TryResolve(connection.BaseUrl, TokenEndpointPath, out var tokenEndpoint) is false
            || DesktopConnectionUri.Normalise(connection.BaseUrl) is not { } address)
        {
            return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.Unreachable, null);
        }

        var key = new TokenKey(connection.Id, address, connection.ClientId);
        if (_tokens.TryGetValue(key, out var cached) && cached.UsableUntil > timeProvider.GetUtcNow())
        {
            return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.Ok, cached.AccessToken);
        }

        var clientSecret = store.GetClientSecretFor(connection);
        if (clientSecret is null)
        {
            return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.NotConfigured, null);
        }

        return await RequestTokenAsync(key, tokenEndpoint, clientSecret, cancellationToken);
    }

    /// <summary>
    /// Drops a connection's cached tokens, whatever address they were issued by.
    /// </summary>
    /// <remarks>
    /// Called when a request comes back 401, so the retry authenticates afresh rather than resending
    /// the token that was just refused, and whenever a connection is saved or deleted.
    /// </remarks>
    /// <param name="connectionId">The connection whose token should be discarded.</param>
    public void Invalidate(Guid connectionId)
    {
        foreach (var key in _tokens.Keys.Where(key => key.ConnectionId == connectionId))
        {
            _tokens.TryRemove(key, out _);
        }
    }

    /// <summary>Performs the client credentials exchange and caches whatever comes back.</summary>
    /// <param name="key">What the token is for, and what it is cached under.</param>
    /// <param name="tokenEndpoint">The remote's token endpoint.</param>
    /// <param name="clientSecret">The stored secret, already decrypted.</param>
    /// <param name="cancellationToken">Cancels the exchange.</param>
    /// <returns>The token, or the reason there is not one.</returns>
    private async Task<DesktopConnectionTokenAttempt> RequestTokenAsync(
        TokenKey key,
        Uri tokenEndpoint,
        string clientSecret,
        CancellationToken cancellationToken)
    {
        using var client = httpClientFactory.CreateClient(DesktopConnectionHttpClient.Name);
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = key.ClientId,
            ["client_secret"] = clientSecret,
        });

        HttpResponseMessage response;
        try
        {
            response = await client.PostAsync(tokenEndpoint, content, cancellationToken);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.Unreachable, null);
        }

        using (response)
        {
            if (response.IsSuccessStatusCode is false)
            {
                // A rejected grant is a 400 carrying an OAuth error, and a 401 means the client is
                // unknown. Anything else is the remote failing rather than the credentials being
                // wrong, and saying "check your credentials" about a 502 sends people nowhere.
                var status = response.StatusCode is System.Net.HttpStatusCode.BadRequest
                    or System.Net.HttpStatusCode.Unauthorized
                    ? DesktopConnectionStatus.InvalidCredentials
                    : DesktopConnectionStatus.Unreachable;

                return new DesktopConnectionTokenAttempt(status, null);
            }

            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            using var document = JsonDocument.Parse(body);

            if (document.RootElement.TryGetProperty("access_token", out var tokenElement) is false
                || tokenElement.GetString() is not { Length: > 0 } accessToken)
            {
                return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.Unreachable, null);
            }

            var lifetime = document.RootElement.TryGetProperty("expires_in", out var expiresElement)
                && expiresElement.TryGetInt32(out var expiresInSeconds)
                ? TimeSpan.FromSeconds(expiresInSeconds)
                : TimeSpan.FromMinutes(1);

            _tokens[key] = (accessToken, timeProvider.GetUtcNow() + lifetime - ExpiryMargin);

            return new DesktopConnectionTokenAttempt(DesktopConnectionStatus.Ok, accessToken);
        }
    }
}
