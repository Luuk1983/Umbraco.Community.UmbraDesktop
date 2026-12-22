namespace Umbraco.Community.UmbraDesktop.Connections;

/// <summary>
/// One Umbraco instance the desktop can read from.
/// </summary>
/// <remarks>
/// Deliberately does not carry the client secret. The secret is stored separately and encrypted, and
/// nothing that hands a connection to the browser should have to remember to strip a field first.
/// </remarks>
/// <param name="Id">Stable identifier, generated when the connection is first added.</param>
/// <param name="Name">What the user calls this instance, for example the client's name.</param>
/// <param name="BaseUrl">Origin of the remote instance, without a trailing path.</param>
/// <param name="Colour">Colour used to tell this connection's rows apart from another's.</param>
/// <param name="ClientId">Client id of the API user created on the remote instance.</param>
public sealed record DesktopConnection(
    Guid Id,
    string Name,
    string BaseUrl,
    string Colour,
    string ClientId)
{
    /// <summary>
    /// Whether credentials for this connection go to the same place as for another: the same address
    /// and the same API user.
    /// </summary>
    /// <remarks>
    /// This is what a stored secret and a cached token belong to. The id alone is not enough, because
    /// editing a connection keeps its id while sending its credentials somewhere else.
    /// </remarks>
    /// <param name="other">The connection to compare with, often the same one as it was stored.</param>
    /// <returns><c>true</c> when a secret for one may be used for the other. An address that cannot be used matches nothing.</returns>
    public bool HasSameDestinationAs(DesktopConnection other) =>
        DesktopConnectionUri.Normalise(BaseUrl) is { } address
        && string.Equals(address, DesktopConnectionUri.Normalise(other.BaseUrl), StringComparison.Ordinal)
        && string.Equals(ClientId, other.ClientId, StringComparison.Ordinal);
}
