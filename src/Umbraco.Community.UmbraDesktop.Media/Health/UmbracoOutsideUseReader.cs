using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Umbraco.Cms.Core.Services;
using Umbraco.Community.UmbraDesktop.Configuration;
using Umbraco.Community.UmbraDesktop.Media.Health.Data;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>What uses media without being content.</summary>
/// <param name="Texts">Stored values that may name an item or a file, searched as content is.</param>
/// <param name="MediaIds">Media named by id; an id that is no media item's costs nothing.</param>
/// <param name="Folders">Folders a package fills for itself, whose items are all wanted.</param>
internal sealed record OutsideUse(IReadOnlyList<string> Texts, IReadOnlyList<int> MediaIds, IReadOnlyList<Guid> Folders);

/// <summary>
/// Media used by settings and packages (design 2026-12-28 §9). It can never be complete: a package can
/// keep a reference anywhere. So the window calls what is left "no use found", not "unused".
/// </summary>
internal interface IOutsideUseReader
{
    /// <summary>Read all of it; it is little, and carries no date to read only what changed by.</summary>
    /// <param name="cancellationToken">Stops the read.</param>
    /// <returns>The use.</returns>
    OutsideUse Read(CancellationToken cancellationToken);
}

/// <summary>
/// The two stores Umbraco gives any package, and a short list of packages known to keep media elsewhere.
/// </summary>
/// <remarks>
/// <para>
/// Umbraco's key-value and user data stores are read whole, whoever wrote in them. UmbraDesktop's own app
/// icon and wallpapers are found there like anyone's.
/// </para>
/// <para>
/// To support another package that keeps media in a table of its own, add its column to
/// <see cref="Columns"/>. A table or column that is not there is skipped, and a source that fails is
/// logged and left out: it can only make an item look unused, which a restore undoes, and one package's
/// change should not stop every check.
/// </para>
/// </remarks>
/// <param name="keyValueService">Umbraco's key-value store.</param>
/// <param name="userDataService">Umbraco's user data store.</param>
/// <param name="dataTypeService">Umbraco's data types.</param>
/// <param name="database">The site's database, which the known packages' tables are in too.</param>
/// <param name="options">What the site configured for the desktop.</param>
/// <param name="logger">Records a source that failed.</param>
internal sealed class UmbracoOutsideUseReader(
    IKeyValueService keyValueService,
    IUserDataService userDataService,
    IDataTypeService dataTypeService,
    IMediaHealthDatabase database,
    IOptions<UmbraDesktopOptions> options,
    ILogger<UmbracoOutsideUseReader> logger) : IOutsideUseReader
{
    /// <summary>
    /// Umbraco Engage's picker for a persona's icon. The key is fixed in Engage's own install step, so it
    /// is the same on every site, where the folder it starts in is not.
    /// </summary>
    public static readonly Guid EngagePersonaIconPicker = new("49addd1b-4e3c-4e2d-b3dc-d24d6ab90756");

    /// <summary>Umbraco Engage's picker for a customer journey step's icon, fixed the same way.</summary>
    public static readonly Guid EngageJourneyIconPicker = new("29aedd2b-4e4c-4e1d-b3dc-d34d6ab90754");

    /// <summary>How many users' values one read takes.</summary>
    private const int UserDataPage = 500;

    /// <summary>Where known packages keep a media item in a table of their own.</summary>
    private static readonly KnownColumn[] Columns =
    [
        new("umbracoCommercePaymentMethod", "imageId", HoldsIds: false),
        new("umbracoCommerceShippingMethod", "imageId", HoldsIds: false),
        new("umbracoCommerceStore", "logoImageUrl", HoldsIds: false),
        new("WorkflowInstance", "AttachmentId", HoldsIds: true),
    ];

    /// <summary>A column that holds media.</summary>
    /// <param name="Table">The table.</param>
    /// <param name="Name">The column.</param>
    /// <param name="HoldsIds">Whether it holds media ids; if not, a key or an address as text.</param>
    private sealed record KnownColumn(string Table, string Name, bool HoldsIds);

    /// <inheritdoc />
    public OutsideUse Read(CancellationToken cancellationToken)
    {
        var texts = new List<string>();
        var ids = new List<int>();
        var folders = new List<Guid>();
        if (options.Value.AppIcon?.MediaKey is { } icon)
        {
            texts.Add(icon.ToString("D"));
        }

        Try("key-value store", () => texts.AddRange((keyValueService.FindByKeyPrefix(string.Empty)?.Values ?? []).OfType<string>()));
        Try("user data", () => ReadUserData(texts, cancellationToken));
        foreach (var picker in new[] { EngagePersonaIconPicker, EngageJourneyIconPicker })
        {
            Try("Umbraco Engage's icons", () =>
            {
                if (StartFolderOf(picker) is { } folder)
                {
                    folders.Add(folder);
                }
            });
        }

        foreach (var column in Columns)
        {
            cancellationToken.ThrowIfCancellationRequested();
            Try($"{column.Table}.{column.Name}", () =>
            {
                var values = ValuesOf(column);
                if (column.HoldsIds)
                {
                    ids.AddRange(values.Select(value => int.TryParse(value, out var id) ? id : 0).Where(id => id > 0));
                }
                else
                {
                    texts.AddRange(values);
                }
            });
        }

        return new OutsideUse(texts, ids, folders);
    }

    /// <summary>Read one source, and go on without it when it fails.</summary>
    /// <param name="source">What it is, for the log.</param>
    /// <param name="read">Reads it.</param>
    private void Try(string source, Action read)
    {
        try
        {
            read();
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Media Health could not read which media {Source} uses, so items used only there may be listed as unused.", source);
        }
    }

    /// <summary>Every user's stored values.</summary>
    /// <param name="texts">Where they go.</param>
    /// <param name="cancellationToken">Stops the read between pages.</param>
    private void ReadUserData(List<string> texts, CancellationToken cancellationToken)
    {
        for (var skip = 0; ; skip += UserDataPage)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var page = userDataService.GetAsync(skip, UserDataPage).GetAwaiter().GetResult();
            texts.AddRange(page.Items.Select(row => row.Value));
            if (skip + UserDataPage >= page.Total)
            {
                return;
            }
        }
    }

    /// <summary>The folder a media picker starts in, stored as a key or as a UDI.</summary>
    /// <param name="picker">The data type's key.</param>
    /// <returns>The folder's key, or null without the picker or a start.</returns>
    private Guid? StartFolderOf(Guid picker)
    {
        var configuration = dataTypeService.GetAsync(picker).GetAwaiter().GetResult()?.ConfigurationData;
        return configuration is not null
            && configuration.TryGetValue("startNodeId", out var start)
            && Guid.TryParse(start?.ToString()?.Split('/')[^1], out var folder)
                ? folder
                : null;
    }

    /// <summary>A known column's values, or none on a site without it.</summary>
    /// <param name="column">The column.</param>
    /// <returns>The values as text, without the empty ones.</returns>
    private List<string> ValuesOf(KnownColumn column) => database.RunAsync(async context =>
    {
        var lookup = context.Database.IsSqlite()
            ? "SELECT COUNT(*) AS Value FROM pragma_table_info({0}) WHERE name = {1} COLLATE NOCASE"
            : "SELECT COUNT(*) AS Value FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = {0} AND COLUMN_NAME = {1}";
        if ((await context.Database.SqlQueryRaw<int>(lookup, column.Table, column.Name).ToListAsync())[0] == 0)
        {
            return [];
        }

        // A name cannot be a parameter. Both are constants of this class, never anything a person sent.
#pragma warning disable EF1002
        var values = await context.Database
            .SqlQueryRaw<string>($"SELECT DISTINCT CAST([{column.Name}] AS nvarchar(2000)) AS Value FROM [{column.Table}] WHERE [{column.Name}] IS NOT NULL")
            .ToListAsync();
#pragma warning restore EF1002
        return values.Where(value => value.Length > 0).ToList();
    }).GetAwaiter().GetResult();
}
