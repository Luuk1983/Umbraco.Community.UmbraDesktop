using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NSubstitute;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Infrastructure.Persistence.Querying;
using Umbraco.Cms.Core.Services;
using Umbraco.Community.UmbraDesktop.Configuration;
using Umbraco.Community.UmbraDesktop.Manifest;
using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// Media used by something that is not content (design 2026-12-28 §9): what is kept in Umbraco's
/// key-value and user data stores, Engage's icons, and the columns Commerce and Workflow keep media in.
/// </summary>
public class UmbracoOutsideUseReaderTests : IAsyncLifetime
{
    /// <summary>The site's database, with none of the packages' tables until a test adds one.</summary>
    private SqliteTestDatabase _database = null!;

    /// <summary>Umbraco's key-value store.</summary>
    private readonly IKeyValueService _keyValues = Substitute.For<IKeyValueService>();

    /// <summary>Umbraco's user data store.</summary>
    private readonly IUserDataService _userData = Substitute.For<IUserDataService>();

    /// <summary>Umbraco's data types.</summary>
    private readonly IDataTypeService _dataTypes = Substitute.For<IDataTypeService>();

    /// <summary>What the site configured for the desktop.</summary>
    private readonly UmbraDesktopOptions _options = new();

    /// <inheritdoc />
    public async Task InitializeAsync()
    {
        _database = await SqliteTestDatabase.CreateAsync();
        UserData();
    }

    /// <inheritdoc />
    public async Task DisposeAsync() => await _database.DisposeAsync();

    /// <summary>What the reader finds.</summary>
    private OutsideUse Read() =>
        new UmbracoOutsideUseReader(_keyValues, _userData, _dataTypes, _database, Options.Create(_options), NullLogger<UmbracoOutsideUseReader>.Instance).Read(CancellationToken.None);

    /// <summary>Give the users some stored values.</summary>
    /// <param name="values">The values.</param>
    private void UserData(params string[] values)
    {
        var rows = values.Select(value =>
        {
            var row = Substitute.For<IUserData>();
            row.Value.Returns(value);
            return row;
        }).ToList();
        _userData.GetAsync(Arg.Any<int>(), Arg.Any<int>(), Arg.Any<IUserDataFilter?>())
            .Returns(call => new PagedModel<IUserData>(rows.Count, rows.Skip(call.ArgAt<int>(0)).Take(call.ArgAt<int>(1)).ToList()));
    }

    /// <summary>Run some SQL on the site's database, to give it a package's table.</summary>
    /// <param name="sql">The SQL.</param>
    /// <returns>A task.</returns>
    private Task Sql(string sql) => _database.RunAsync(context => context.Database.ExecuteSqlRawAsync(sql));

    /// <summary>A site with nothing of the kind gives nothing, and no missing table stops the check.</summary>
    [Fact]
    public void Finds_nothing_on_a_plain_site()
    {
        var use = Read();

        Assert.Empty(use.Texts);
        Assert.Empty(use.MediaIds);
        Assert.Empty(use.Folders);
    }

    /// <summary>
    /// Every key-value and every user's stored value is read, whichever package wrote it: the desktop's own
    /// app icon and wallpapers are among them.
    /// </summary>
    [Fact]
    public void Reads_the_stores_any_package_can_use()
    {
        _keyValues.FindByKeyPrefix(string.Empty).Returns(new Dictionary<string, string?> { ["Desktop.AppIdentity"] = """{"MediaKey":"a"}""", ["Empty"] = null });
        UserData("""{"wallpaper":"b"}""", """{"wallpaper":"c"}""");

        Assert.Equal(["""{"MediaKey":"a"}""", """{"wallpaper":"b"}""", """{"wallpaper":"c"}"""], Read().Texts);
    }

    /// <summary>All pages of user data are read, not the first alone.</summary>
    [Fact]
    public void Reads_every_users_values()
    {
        UserData(Enumerable.Range(0, 1203).Select(i => $"value {i}").ToArray());

        Assert.Equal(1203, Read().Texts.Count);
    }

    /// <summary>An app icon set in configuration is in no store, so it is read from the options.</summary>
    [Fact]
    public void Reads_a_configured_app_icon()
    {
        var icon = Guid.NewGuid();
        _options.AppIcon = new AppIconOptions { Mode = AppIconMode.Custom, MediaKey = icon };

        Assert.Equal([icon.ToString("D")], Read().Texts);
    }

    /// <summary>
    /// Engage installs its persona and journey icons in two folders of its own, with a key that differs per
    /// site. Its two icon pickers have fixed keys and start in those folders, so they say which they are.
    /// </summary>
    [Fact]
    public void Finds_engages_icon_folders_through_its_pickers()
    {
        var personas = Guid.NewGuid();
        var journeys = Guid.NewGuid();
        var persona = Picker(personas.ToString("D"));
        var journey = Picker($"umb://media/{journeys:N}");
        _dataTypes.GetAsync(UmbracoOutsideUseReader.EngagePersonaIconPicker).Returns(persona);
        _dataTypes.GetAsync(UmbracoOutsideUseReader.EngageJourneyIconPicker).Returns(journey);

        Assert.Equal([personas, journeys], Read().Folders);
    }

    /// <summary>A media picker with a start folder.</summary>
    /// <param name="start">The folder, as the data type stores it.</param>
    /// <returns>The data type.</returns>
    private static IDataType Picker(string start)
    {
        var type = Substitute.For<IDataType>();
        type.ConfigurationData.Returns(new Dictionary<string, object> { ["startNodeId"] = start });
        return type;
    }

    /// <summary>Commerce's images come as text, Workflow's attachments as media ids; empty ones are left out.</summary>
    [Fact]
    public async Task Reads_the_columns_of_known_packages()
    {
        await Sql("CREATE TABLE umbracoCommercePaymentMethod (id TEXT, imageId TEXT); INSERT INTO umbracoCommercePaymentMethod VALUES ('1','pay'),('2',NULL),('3','')");
        await Sql("CREATE TABLE umbracoCommerceShippingMethod (id TEXT, imageId TEXT); INSERT INTO umbracoCommerceShippingMethod VALUES ('1','ship')");
        await Sql("CREATE TABLE umbracoCommerceStore (id TEXT, logoImageUrl TEXT); INSERT INTO umbracoCommerceStore VALUES ('1','/media/abc/logo.png')");
        await Sql("CREATE TABLE WorkflowInstance (Id INTEGER, AttachmentId INTEGER); INSERT INTO WorkflowInstance VALUES (1, 1234),(2, NULL)");

        var use = Read();

        Assert.Equal(["/media/abc/logo.png", "pay", "ship"], use.Texts.Order());
        Assert.Equal([1234], use.MediaIds);
    }

    /// <summary>A package that dropped or renamed a column costs its own images, never the whole check.</summary>
    [Fact]
    public async Task Goes_on_when_a_known_table_has_no_such_column()
    {
        await Sql("CREATE TABLE umbracoCommercePaymentMethod (id TEXT, picture TEXT)");
        await Sql("CREATE TABLE WorkflowInstance (Id INTEGER, AttachmentId INTEGER); INSERT INTO WorkflowInstance VALUES (1, 77)");

        Assert.Equal([77], Read().MediaIds);
    }

    /// <summary>A source that fails is left out and logged; the others still count.</summary>
    [Fact]
    public void Goes_on_when_a_source_fails()
    {
        _keyValues.FindByKeyPrefix(Arg.Any<string>()).Returns(_ => throw new InvalidOperationException("Boom"));
        UserData("still read");

        Assert.Equal(["still read"], Read().Texts);
    }
}
