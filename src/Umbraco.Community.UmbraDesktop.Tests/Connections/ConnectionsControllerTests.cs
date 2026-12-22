using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Time.Testing;
using Umbraco.Community.UmbraDesktop.Api;
using Umbraco.Community.UmbraDesktop.Api.ViewModels;
using Umbraco.Community.UmbraDesktop.Connections;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Tests.Connections;

/// <summary>
/// Exercises <see cref="ConnectionsController"/>: the shape of what the browser is given back, and
/// above all that a client secret is never part of it.
/// </summary>
public class ConnectionsControllerTests
{
    /// <summary>Builds a controller over an empty in-memory store.</summary>
    /// <returns>The controller under test and the store behind it.</returns>
    private static (ConnectionsController Controller, DesktopConnectionStore Store) Create()
    {
        var (controller, store, _, _) = CreateWithTokens();

        return (controller, store);
    }

    /// <summary>
    /// Builds a controller over an empty in-memory store, with the token provider it has to keep in
    /// step and a remote that hands out a token to anyone who asks.
    /// </summary>
    /// <returns>The controller, the store, the token provider, and the remote's request log.</returns>
    private static (ConnectionsController Controller, DesktopConnectionStore Store, DesktopConnectionTokenProvider Tokens, StubHttpMessageHandler Remote) CreateWithTokens()
    {
        var store = new DesktopConnectionStore(new InMemoryKeyValueService(), new EphemeralDataProtectionProvider());
        var remote = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("""{"access_token":"t","token_type":"Bearer","expires_in":300}""", Encoding.UTF8, "application/json"),
        });
        var tokens = new DesktopConnectionTokenProvider(
            store,
            new StubHttpClientFactory(remote),
            new FakeTimeProvider(new DateTimeOffset(2026, 12, 22, 12, 0, 0, TimeSpan.Zero)));

        return (new ConnectionsController(store, tokens), store, tokens, remote);
    }

    /// <summary>Builds a request model with sensible values.</summary>
    /// <param name="name">The connection's display name.</param>
    /// <param name="clientSecret">The secret to send, or <c>null</c> to send none.</param>
    /// <param name="baseUrl">The instance's address.</param>
    /// <param name="clientId">The API user's client id.</param>
    /// <returns>The request model.</returns>
    private static DesktopConnectionRequestModel Request(
        string name = "Client A",
        string? clientSecret = "the-secret",
        string baseUrl = "https://client-a.example.com",
        string clientId = "umbraco-back-office-desktop") =>
        new(name, baseUrl, "#ff0000", clientId, clientSecret);

    /// <summary>Reads the value out of an action result that is expected to be a 200.</summary>
    /// <typeparam name="T">The value's type.</typeparam>
    /// <param name="result">The action result to unwrap.</param>
    /// <returns>The value.</returns>
    private static T Value<T>(IActionResult result) => Assert.IsType<T>(Assert.IsType<OkObjectResult>(result).Value);

    /// <summary>With nothing configured, the listing is empty rather than absent.</summary>
    [Fact]
    public void GetConnections_IsEmpty_WhenNothingIsConfigured()
    {
        var (controller, _) = Create();

        Assert.Empty(Value<DesktopConnectionResponseModel[]>(controller.GetConnections()));
    }

    /// <summary>A created connection comes back with an id and is then listed.</summary>
    [Fact]
    public void CreateConnection_StoresIt()
    {
        var (controller, _) = Create();

        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        Assert.NotEqual(Guid.Empty, created.Id);
        Assert.Equal("Client A", created.Name);
        Assert.True(created.HasClientSecret);
        Assert.Equal(created.Id, Assert.Single(Value<DesktopConnectionResponseModel[]>(controller.GetConnections())).Id);
    }

    /// <summary>
    /// The secret never leaves the server, in any response.
    /// </summary>
    /// <remarks>
    /// Asserted against the serialised JSON rather than against the model's properties, because the
    /// failure this guards against is somebody adding a field later, and a property-by-property
    /// assertion would keep passing while that happened.
    /// </remarks>
    [Fact]
    public void Responses_NeverContainTheSecret()
    {
        var (controller, _) = Create();

        var created = controller.CreateConnection(Request());
        var listed = controller.GetConnections();

        var json = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(created).Value)
            + JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(listed).Value);
        Assert.DoesNotContain("the-secret", json, StringComparison.Ordinal);
    }

    /// <summary>
    /// Updating without a secret keeps the stored one, which is how renaming a connection in the UI
    /// does not wipe its credentials: the browser was never given the secret to send back.
    /// </summary>
    [Fact]
    public void UpdateConnection_WithoutASecret_KeepsTheStoredOne()
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        var updated = Value<DesktopConnectionResponseModel>(
            controller.UpdateConnection(created.Id, Request(name: "Client A renamed", clientSecret: null)));

        Assert.Equal("Client A renamed", updated.Name);
        Assert.True(updated.HasClientSecret);
        Assert.Equal("the-secret", store.GetClientSecret(created.Id));
    }

    /// <summary>Updating a connection that does not exist is a 404, not a silent create.</summary>
    [Fact]
    public void UpdateConnection_IsNotFound_ForAnUnknownConnection()
    {
        var (controller, _) = Create();

        Assert.IsType<NotFoundResult>(controller.UpdateConnection(Guid.NewGuid(), Request()));
    }

    /// <summary>
    /// Deleting removes the connection from the listing, and answers 204 rather than an empty 200.
    /// </summary>
    /// <remarks>
    /// The status matters. The generated TypeScript client only skips parsing a body when the
    /// response is 204 or says <c>Content-Length: 0</c>, and Kestrel serves HTTP/2 over TLS, which
    /// has no content-length header. So an empty 200 had the client parse an empty body as JSON and
    /// fail, which is why Remove appeared to do nothing at all.
    /// </remarks>
    [Fact]
    public void DeleteConnection_RemovesIt()
    {
        var (controller, _) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        Assert.IsType<NoContentResult>(controller.DeleteConnection(created.Id));
        Assert.Empty(Value<DesktopConnectionResponseModel[]>(controller.GetConnections()));
    }

    /// <summary>
    /// A stored secret never follows a connection to somewhere else. Without this, anyone who may edit
    /// connections could point one at their own server and be sent the credentials for the real one.
    /// </summary>
    /// <param name="baseUrl">The address asked for.</param>
    /// <param name="clientId">The client id asked for.</param>
    /// <param name="clientSecret">The secret sent, which is none in every spelling of none.</param>
    [Theory]
    [InlineData("https://elsewhere.example.com", "umbraco-back-office-desktop", null)]
    [InlineData("http://client-a.example.com", "umbraco-back-office-desktop", null)]
    [InlineData("https://client-a.example.com:8443", "umbraco-back-office-desktop", null)]
    [InlineData("https://client-a.example.com/other", "umbraco-back-office-desktop", null)]
    [InlineData("https://client-a.example.com", "umbraco-back-office-other", null)]
    [InlineData("https://elsewhere.example.com", "umbraco-back-office-desktop", "")]
    [InlineData("https://elsewhere.example.com", "umbraco-back-office-desktop", "  ")]
    public void UpdateConnection_RefusesANewDestination_WithoutTheSecret(string baseUrl, string clientId, string? clientSecret)
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        var result = controller.UpdateConnection(created.Id, Request(clientSecret: clientSecret, baseUrl: baseUrl, clientId: clientId));

        var problem = Assert.IsType<ProblemDetails>(Assert.IsType<BadRequestObjectResult>(result).Value);
        Assert.Contains("secret", problem.Detail, StringComparison.OrdinalIgnoreCase);
        // Without a type, core's client takes the answer for a crash and shows its own message instead.
        Assert.False(string.IsNullOrEmpty(problem.Type));
        Assert.Equal("https://client-a.example.com", store.Get(created.Id)?.BaseUrl);
        Assert.Equal("umbraco-back-office-desktop", store.Get(created.Id)?.ClientId);
        Assert.Equal("the-secret", store.GetClientSecret(created.Id));
    }

    /// <summary>The same address spelled another way is not a new destination.</summary>
    [Fact]
    public void UpdateConnection_KeepsTheSecret_WhenTheAddressIsOnlySpelledDifferently()
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        var result = controller.UpdateConnection(created.Id, Request(clientSecret: null, baseUrl: " https://CLIENT-A.example.com:443/ "));

        Assert.IsType<OkObjectResult>(result);
        Assert.Equal("the-secret", store.GetClientSecret(created.Id));
    }

    /// <summary>An empty secret means none was sent, so it never overwrites the stored one.</summary>
    [Fact]
    public void UpdateConnection_WithAnEmptySecret_KeepsTheStoredOne()
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        Assert.IsType<OkObjectResult>(controller.UpdateConnection(created.Id, Request(name: "Renamed", clientSecret: "")));
        Assert.Equal("the-secret", store.GetClientSecret(created.Id));
    }

    /// <summary>Moving a connection is fine for someone who has the secret.</summary>
    [Fact]
    public void UpdateConnection_AcceptsANewDestination_WithASecret()
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        var result = controller.UpdateConnection(created.Id, Request(clientSecret: "new-secret", baseUrl: "https://elsewhere.example.com"));

        Assert.Equal("https://elsewhere.example.com", Value<DesktopConnectionResponseModel>(result).BaseUrl);
        Assert.Equal("new-secret", store.GetClientSecret(created.Id));
    }

    /// <summary>With no secret stored there is nothing to protect, so the address may change freely.</summary>
    [Fact]
    public void UpdateConnection_AcceptsANewDestination_WhenNoSecretIsStored()
    {
        var (controller, _) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request(clientSecret: null)));

        var result = controller.UpdateConnection(created.Id, Request(clientSecret: null, baseUrl: "https://elsewhere.example.com"));

        Assert.False(Value<DesktopConnectionResponseModel>(result).HasClientSecret);
    }

    /// <summary>
    /// An address the server could not call is refused here too. The editor already refuses it, but
    /// the API can be called without the editor.
    /// </summary>
    /// <param name="baseUrl">The address asked for.</param>
    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://localhost:123456")]
    [InlineData("not an address")]
    [InlineData("")]
    public void AnAddressThatIsNotAWebAddress_IsRefused(string baseUrl)
    {
        var (controller, store) = Create();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));

        Assert.IsType<BadRequestObjectResult>(controller.CreateConnection(Request(baseUrl: baseUrl)));
        Assert.IsType<BadRequestObjectResult>(controller.UpdateConnection(created.Id, Request(baseUrl: baseUrl)));
        Assert.Equal("https://client-a.example.com", Assert.Single(store.GetAll()).BaseUrl);
    }

    /// <summary>
    /// Saving drops the cached token, so new credentials are used at once and a token from replaced
    /// ones is not.
    /// </summary>
    [Fact]
    public async Task UpdateConnection_ClearsTheCachedToken()
    {
        var (controller, store, tokens, remote) = CreateWithTokens();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));
        await tokens.GetAsync(store.Get(created.Id)!, CancellationToken.None);

        controller.UpdateConnection(created.Id, Request(clientSecret: "rotated-secret"));
        await tokens.GetAsync(store.Get(created.Id)!, CancellationToken.None);

        Assert.Equal(2, remote.Requests.Count);
        Assert.Contains("client_secret=rotated-secret", remote.LastRequest?.Body);
    }

    /// <summary>Deleting a connection drops its cached token along with its secret.</summary>
    [Fact]
    public async Task DeleteConnection_ClearsTheCachedToken()
    {
        var (controller, store, tokens, _) = CreateWithTokens();
        var created = Value<DesktopConnectionResponseModel>(controller.CreateConnection(Request()));
        var connection = store.Get(created.Id)!;
        await tokens.GetAsync(connection, CancellationToken.None);

        controller.DeleteConnection(created.Id);

        var attempt = await tokens.GetAsync(connection, CancellationToken.None);
        Assert.Equal(DesktopConnectionStatus.NotConfigured, attempt.Status);
    }
}
