namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// The files something still needs (design 2026-12-28 §4): those a media item owns, and those named
/// anywhere in content. The disk scan leaves both out, and a delete checks both again.
/// </summary>
/// <param name="owned">The files media items own, relative to the media folder.</param>
/// <param name="mentions">What content names, or null when none was read.</param>
public sealed class MediaFilesInUse(IEnumerable<string> owned, MediaMentions? mentions = null)
{
    /// <summary>The owned files, compared without case or slash style.</summary>
    private readonly HashSet<string> _owned = new(owned.Select(MediaDiskScanner.Normalize), StringComparer.OrdinalIgnoreCase);

    /// <summary>Whether something needs a file.</summary>
    /// <param name="relativePath">The file, relative to the media folder, in any slash style or case.</param>
    /// <returns>Whether it is in use.</returns>
    public bool Contains(string relativePath)
    {
        var path = MediaDiskScanner.Normalize(relativePath);
        return _owned.Contains(path) || (mentions?.Names(path) ?? false);
    }
}
