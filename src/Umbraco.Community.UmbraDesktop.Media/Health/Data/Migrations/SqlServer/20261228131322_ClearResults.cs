using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Umbraco.Community.UmbraDesktop.Media.Health.Data.Migrations.SqlServer
{
    /// <summary>
    /// Clears the stored result of the last check, and leaves the keeps. A check from before the
    /// 2026-12-28 patch lists files as orphaned that a page or a trashed item still needs, and a delete
    /// trusts that list, so Media Cleanup has to ask for a new check
    /// (docs/design/2026-12-28-media-cleanup-files-in-use-design.md §5).
    /// </summary>
    public partial class ClearResults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM umbraDesktopMediaHealthOrphan");
            migrationBuilder.Sql("DELETE FROM umbraDesktopMediaHealthItem");
            migrationBuilder.Sql("DELETE FROM umbraDesktopMediaHealthFolder");
            migrationBuilder.Sql("DELETE FROM umbraDesktopMediaHealthCheck");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Nothing to undo: a cleared result comes back with the next check.
        }
    }
}
