using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Umbraco.Community.UmbraDesktop.Media.Health.Data;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>The SQLite migrations build the schema the runtime model expects.</summary>
public class MigrationsTests
{
    /// <summary>
    /// Migrating an empty database leaves nothing pending and no model drift, which is what EF 9+
    /// would otherwise report at startup as <c>PendingModelChangesWarning</c>.
    /// </summary>
    [Fact]
    public async Task Sqlite_migrations_create_the_schema_with_nothing_pending()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<SqliteMediaHealthDbContext>()
            .UseSqlite(connection, x => x.MigrationsHistoryTable(MediaHealthDbContext.MigrationsHistoryTable))
            .Options;
        await using var context = new SqliteMediaHealthDbContext(options);

        await context.Database.MigrateAsync();

        Assert.Empty(await context.Database.GetPendingMigrationsAsync());
        Assert.False(context.Database.HasPendingModelChanges());
        Assert.Equal(0, await context.Checks.CountAsync());
    }

    /// <summary>
    /// A result from before the 2026-12-28 patch can list files that are in use, and a delete trusts the
    /// list. So updating clears the stored result, and Media Cleanup asks for a new check; what people
    /// keep stays (design 2026-12-28 §5).
    /// </summary>
    [Fact]
    public async Task Updating_clears_the_stored_result_and_leaves_the_keeps()
    {
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<SqliteMediaHealthDbContext>()
            .UseSqlite(connection, x => x.MigrationsHistoryTable(MediaHealthDbContext.MigrationsHistoryTable))
            .Options;
        await using (var before = new SqliteMediaHealthDbContext(options))
        {
            await before.GetService<IMigrator>().MigrateAsync("Keeps");
            var check = new MediaHealthCheckEntity { StartedUtc = DateTime.UnixEpoch, TouchedUtc = DateTime.UnixEpoch, Phase = "Done" };
            before.Checks.Add(check);
            await before.SaveChangesAsync();
            before.Items.Add(new MediaHealthItemEntity { CheckId = check.Id, Key = Guid.NewGuid(), Name = "Hero", MediaTypeAlias = "Image", Path = "/" });
            before.Folders.Add(new MediaHealthFolderEntity { CheckId = check.Id, Key = Guid.NewGuid(), Name = "Products", Path = "/Products" });
            before.Orphans.Add(new MediaHealthOrphanEntity { CheckId = check.Id, RelativePath = "a/in-use.jpg", Url = "/media/a/in-use.jpg" });
            before.Keeps.Add(new MediaHealthKeepEntity { Kind = "Orphaned", Target = "b/wanted.pdf", KeptBy = Guid.NewGuid(), KeptByName = "Edith" });
            await before.SaveChangesAsync();
        }

        await using var after = new SqliteMediaHealthDbContext(options);
        await after.Database.MigrateAsync();

        Assert.Equal((0, 0, 0, 0), (await after.Checks.CountAsync(), await after.Items.CountAsync(), await after.Folders.CountAsync(), await after.Orphans.CountAsync()));
        Assert.Equal("b/wanted.pdf", (await after.Keeps.SingleAsync()).Target);
    }

    /// <summary>
    /// The SQL Server set is in step with the model too: a migration added for one provider only
    /// would leave SQL Server sites without the column (plan Review Focus 4). Reading the model needs
    /// no connection, so the design-time factory's context is enough.
    /// </summary>
    [Fact]
    public void SqlServer_model_has_nothing_pending()
    {
        using var context = new SqlServerMediaHealthDbContextFactory().CreateDbContext([]);

        Assert.False(context.Database.HasPendingModelChanges());
    }
}
