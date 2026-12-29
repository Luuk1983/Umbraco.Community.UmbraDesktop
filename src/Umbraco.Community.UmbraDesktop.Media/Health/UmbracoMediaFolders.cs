using System.Text.RegularExpressions;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// Which folders of the media folder Umbraco makes for a media item's or an upload's file (design
/// 2026-12-28 §9).
/// </summary>
/// <remarks>
/// <para>
/// The media folder is shared. Umbraco keeps the pictures of backoffice users in it, Umbraco Forms its
/// attachments, and any package can add a folder of its own, with nothing in content to say a file is
/// wanted. Deleting is permanent, so the check does not list what it cannot place: it looks only in
/// folders named as Umbraco names them, and a package nobody here has heard of is safe without a rule.
/// </para>
/// <para>
/// The names are from core's media path schemes: eight characters of its base 32, which has no digit
/// above 5; a guid's 32 hexadecimals, with the two schemes a site can choose instead; and the item's
/// number, on sites that began before Umbraco 8. A site with a path scheme of its own gets no orphaned
/// files, which is the safe side.
/// </para>
/// </remarks>
internal static partial class UmbracoMediaFolders
{
    /// <summary>Whether Umbraco makes folders like this one.</summary>
    /// <param name="name">The folder's name, directly in the media folder.</param>
    /// <param name="files">How many files are directly in it.</param>
    /// <param name="folders">How many folders are directly in it.</param>
    /// <returns>Whether to look in it.</returns>
    public static bool Includes(string name, int files, int folders)
    {
        if (GuidName().IsMatch(name))
        {
            return true;
        }

        // "invoices" is eight letters and "2024" a number too. Umbraco's own hold one file, so with
        // anything more in it such a folder is taken for somebody else's.
        var ambiguous = name.All(char.IsAsciiLetter) || name.All(char.IsAsciiDigit);
        return (ShortName().IsMatch(name) || NumberName().IsMatch(name)) && (!ambiguous || (files == 1 && folders == 0));
    }

    /// <summary>The default scheme: eight characters of core's base 32.</summary>
    [GeneratedRegex("^[a-z0-5]{8}$")]
    private static partial Regex ShortName();

    /// <summary>A guid without dashes, which both guid schemes start with.</summary>
    [GeneratedRegex("^[0-9a-f]{32}$")]
    private static partial Regex GuidName();

    /// <summary>An item's number.</summary>
    [GeneratedRegex("^[0-9]+$")]
    private static partial Regex NumberName();
}
