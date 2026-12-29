using Umbraco.Cms.Core;
using Umbraco.Cms.Core.IO;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Services;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>Reads the whole media library for a check.</summary>
public interface IMediaLibraryReader
{
    /// <summary>Every folder, every item with its usage, and every file an item owns.</summary>
    /// <param name="progress">Told how many items have been read, of how many, as the pages go by.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    /// <returns>The library.</returns>
    Task<MediaLibrarySnapshot> ReadAsync(IProgress<MediaHealthProgress> progress, CancellationToken cancellationToken);

    /// <summary>
    /// The files something has come to need since a time: what a delete checks again. Only what changed
    /// since is read, so a delete does not read the whole site over.
    /// </summary>
    /// <param name="sinceUtc">The time.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    /// <returns>The files.</returns>
    Task<MediaFilesInUse> ReadInUseSinceAsync(DateTime sinceUtc, CancellationToken cancellationToken);

    /// <summary>
    /// Some items as Umbraco has them now, for the stored result after a Clean up (design §16.12): one
    /// read for all of them, never one per item.
    /// </summary>
    /// <param name="keys">The items.</param>
    /// <returns>One state per key; a key Umbraco no longer has comes back as not existing.</returns>
    Task<IReadOnlyList<MediaHealthItemState>> ReadStatesAsync(IReadOnlyList<Guid> keys);
}

/// <summary>
/// The library from Umbraco's media service, in one pass of pages, and its usage from one relations
/// query (design §15) and one pass over the text of all content (design 2026-12-28 §4).
/// </summary>
/// <remarks>
/// <para>
/// One pass over every descendant of the root, the recycle bin included: folders go into a map by
/// id, so each item's folder key and names path come from the map and never from a lookup per item;
/// trashed items give only the files they own, since they keep their files until the bin is emptied.
/// Then one query for every <c>umbMedia</c> relation on the site, and <see cref="MediaUsageClassifier"/>
/// counts. A library of ten thousand items is twenty pages and one query, where a lookup per item
/// would be ten thousand of each.
/// </para>
/// <para>
/// Relations know only what an editor reports and a save has passed through, so the content's own text
/// is searched as well: a page naming an item's key or file becomes a relation beside Umbraco's, and any
/// file named is in use. Relations from the recycle bin are dropped, since Umbraco keeps them until a
/// page is deleted for good (#221).
/// </para>
/// <para>
/// Synchronous underneath, as Umbraco's media service is; the async shape is for the runner, which
/// calls it from a background thread.
/// </para>
/// </remarks>
/// <param name="mediaService">Umbraco's media.</param>
/// <param name="relationService">Umbraco's relations.</param>
/// <param name="mediaFileSystem">The media file system, which turns a stored path into a relative one.</param>
/// <param name="contentReader">Umbraco's documents, blueprints and members.</param>
/// <param name="outsideReader">What uses media without being content.</param>
/// <param name="siteFileReader">The site's own templates, stylesheets and scripts.</param>
/// <param name="pageSize">How many items a page reads; 500, as Umbraco's own bulk reads page.</param>
internal sealed class UmbracoMediaLibraryReader(
    IMediaService mediaService,
    IRelationService relationService,
    IFileSystem mediaFileSystem,
    IContentReader contentReader,
    IOutsideUseReader outsideReader,
    ISiteFileReader siteFileReader,
    int pageSize = 500) : IMediaLibraryReader
{
    /// <summary>
    /// Stands for a page in the count when something other than content uses an item. No node has this id,
    /// and it is one use however many settings name the item.
    /// </summary>
    private const int OutsideContent = int.MinValue;

    /// <summary>
    /// Stands for a page in the same way when the site's own files use an item. Apart from
    /// <see cref="OutsideContent"/>, because a template that names a folder shows what is in it, where a
    /// stored setting may only remember it.
    /// </summary>
    private const int SiteFiles = int.MinValue + 1;

    /// <summary>What one pass gathers before the usage is counted.</summary>
    /// <param name="Id">The item's integer id.</param>
    /// <param name="Key">Its key.</param>
    /// <param name="Name">Its name.</param>
    /// <param name="ParentId">Its parent's id, the root's for a top-level item.</param>
    /// <param name="MediaTypeAlias">Its type's alias.</param>
    /// <param name="Extension">Its extension, when the item carries one.</param>
    /// <param name="SizeBytes">Its size, when the item carries one.</param>
    /// <param name="AncestorIds">The ids above it, root excluded.</param>
    /// <param name="Files">The files it owns, relative to the media folder.</param>
    /// <param name="Url">Its first owned file, as stored, or null.</param>
    /// <param name="Width">Its width in pixels, when it carries one.</param>
    /// <param name="Height">Its height in pixels, when it carries one.</param>
    /// <param name="UpdatedUtc">When it was last changed.</param>
    private sealed record Entry(
        int Id,
        Guid Key,
        string Name,
        int ParentId,
        string MediaTypeAlias,
        string? Extension,
        long? SizeBytes,
        IReadOnlyList<int> AncestorIds,
        IReadOnlyList<string> Files,
        string? Url,
        int? Width,
        int? Height,
        DateTime UpdatedUtc);

    /// <inheritdoc />
    public Task<MediaLibrarySnapshot> ReadAsync(IProgress<MediaHealthProgress> progress, CancellationToken cancellationToken)
    {
        var entries = new Dictionary<int, Entry>();
        var folders = new List<int>();
        var items = new List<int>();
        var owned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var trashed = new HashSet<int>();
        UmbracoPages.ReadAll(Library("id", Direction.Ascending), pageSize, media =>
        {
            var paths = MediaFilePaths.Of(media);
            var files = paths.Select(RelativeOf).ToList();
            owned.UnionWith(FilesOnDisk(media, files));
            if (media.Trashed)
            {
                trashed.Add(media.Id);
                return;
            }

            // One that moved between pages comes twice (UmbracoPages.ReadAll).
            if (entries.ContainsKey(media.Id))
            {
                return;
            }

            var entry = new Entry(
                media.Id,
                media.Key,
                media.Name ?? string.Empty,
                media.ParentId,
                media.ContentType.Alias,
                TextOf(media, Constants.Conventions.Media.Extension),
                long.TryParse(TextOf(media, Constants.Conventions.Media.Bytes), out var bytes) ? bytes : null,
                AncestorIdsOf(media),
                files,
                paths.Count > 0 ? paths[0] : null,
                int.TryParse(TextOf(media, Constants.Conventions.Media.Width), out var width) ? width : null,
                int.TryParse(TextOf(media, Constants.Conventions.Media.Height), out var height) ? height : null,
                AsUtc(media.UpdateDate));
            entries[media.Id] = entry;
            (IsFolder(media) ? folders : items).Add(media.Id);
        }, (done, total) => progress.Report(new MediaHealthProgress(done, total)), cancellationToken);

        var mentions = new MediaMentions(mediaFileSystem.GetUrl(string.Empty), entries.Values.Select(entry => entry.Key).ToHashSet());
        contentReader.ReadAll(content =>
        {
            if (content.Trashed)
            {
                trashed.Add(content.Id);
            }

            Search(content, mentions);
        }, (done, total) => progress.Report(new MediaHealthProgress(done, total, MediaHealthPhase.Content)), cancellationToken);

        var outside = outsideReader.Read(cancellationToken);
        AddTexts(outside, mentions);
        siteFileReader.Read(text => mentions.Add(SiteFiles, true, text), cancellationToken);
        var wantedFolders = outside.Folders.ToHashSet();
        var relations = relationService.GetByRelationTypeAlias(Constants.Conventions.RelationTypes.RelatedMediaAlias)
            .Where(relation => !trashed.Contains(relation.ParentId))
            .Select(relation => new MediaRelation(relation.ParentId, relation.ChildId))
            .Concat(entries.Values.SelectMany(entry => mentions.PagesNaming(entry.Key).Concat(entry.Files.SelectMany(mentions.PagesNaming)).Select(page => new MediaRelation(page, entry.Id))))
            // A folder a stored value merely names, such as the one someone last had open, puts nothing in it to use.
            .Where(relation => relation.ContentId != OutsideContent || (entries.TryGetValue(relation.MediaId, out var entry) && entry.MediaTypeAlias != Constants.Conventions.MediaTypes.Folder))
            .Concat(outside.MediaIds.Select(id => new MediaRelation(OutsideContent, id)))
            .Concat(entries.Values.Where(entry => wantedFolders.Contains(entry.Key)).Select(entry => new MediaRelation(OutsideContent, entry.Id)));
        var usage = MediaUsageClassifier.Classify(items.Select(id => new MediaUsageSubject(id, entries[id].AncestorIds)).ToList(), relations);

        return Task.FromResult(new MediaLibrarySnapshot(
            folders.Select(id => entries[id]).Select(entry => new MediaHealthFolder(entry.Key, entry.Name, ParentKeyOf(entry, entries), PathOf(entry, entries, includeSelf: true))).ToList(),
            items.Select(id => entries[id]).Select(entry => new MediaHealthItem(
                entry.Key, entry.Name, entry.MediaTypeAlias, entry.Extension, entry.SizeBytes, ParentKeyOf(entry, entries), PathOf(entry, entries, includeSelf: false), usage[entry.Id],
                entry.Url, entry.Width, entry.Height, entry.UpdatedUtc)).ToList(),
            new MediaFilesInUse(owned, mentions)));
    }

    /// <inheritdoc />
    public Task<MediaFilesInUse> ReadInUseSinceAsync(DateTime sinceUtc, CancellationToken cancellationToken)
    {
        var owned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        UmbracoPages.ReadWhile(
            Library("updateDate", Direction.Descending),
            pageSize,
            media => AsUtc(media.UpdateDate) >= sinceUtc,
            media => owned.UnionWith(FilesOnDisk(media, MediaFilePaths.Of(media).Select(RelativeOf).ToList())),
            cancellationToken);
        var mentions = new MediaMentions(mediaFileSystem.GetUrl(string.Empty), new HashSet<Guid>());
        contentReader.ReadSince(sinceUtc, content => Search(content, mentions), cancellationToken);
        AddTexts(outsideReader.Read(cancellationToken), mentions);
        siteFileReader.Read(text => mentions.Add(SiteFiles, true, text), cancellationToken);
        return Task.FromResult(new MediaFilesInUse(owned, mentions));
    }

    /// <inheritdoc />
    public Task<IReadOnlyList<MediaHealthItemState>> ReadStatesAsync(IReadOnlyList<Guid> keys)
    {
        var found = keys.Count == 0 ? [] : mediaService.GetByIds(keys).ToDictionary(media => media.Key);
        return Task.FromResult<IReadOnlyList<MediaHealthItemState>>(keys.Distinct().Select(key =>
        {
            if (!found.TryGetValue(key, out var media))
            {
                return new MediaHealthItemState(key, false, false, null, null, null, null, default);
            }

            var paths = MediaFilePaths.Of(media);
            return new MediaHealthItemState(
                key,
                true,
                media.Trashed,
                long.TryParse(TextOf(media, Constants.Conventions.Media.Bytes), out var bytes) ? bytes : null,
                paths.Count > 0 ? paths[0] : null,
                int.TryParse(TextOf(media, Constants.Conventions.Media.Width), out var width) ? width : null,
                int.TryParse(TextOf(media, Constants.Conventions.Media.Height), out var height) ? height : null,
                AsUtc(media.UpdateDate));
        }).ToList());
    }

    /// <summary>Every descendant of the root, trashed or not.</summary>
    /// <param name="orderBy">What to order by.</param>
    /// <param name="direction">Which way.</param>
    /// <returns>The pages.</returns>
    private UmbracoPages.Source<IMedia> Library(string orderBy, Direction direction) =>
        (long page, int size, out long total) => mediaService.GetPagedDescendants(Constants.System.Root, page, size, out total, null, Ordering.By(orderBy, direction));

    /// <summary>A stored path as the disk scan compares it.</summary>
    /// <param name="path">The path, as stored.</param>
    /// <returns>The path, relative to the media folder.</returns>
    private string RelativeOf(string path) => MediaDiskScanner.Normalize(mediaFileSystem.GetRelativePath(path));

    /// <summary>
    /// An item's files by the names they can have on disk. With recycle bin protection on, Umbraco renames
    /// a trashed item's file to <c>photo.deleted.jpg</c> and leaves the item saying <c>photo.jpg</c>. The
    /// setting may have changed since, so a trashed item needs both.
    /// </summary>
    /// <param name="media">The item.</param>
    /// <param name="files">The files it names.</param>
    /// <returns>The names.</returns>
    private static IEnumerable<string> FilesOnDisk(IMedia media, IReadOnlyList<string> files) =>
        media.Trashed
            ? files.Concat(files.Select(file => Path.ChangeExtension(file, Constants.Conventions.Media.TrashedMediaSuffix + Path.GetExtension(file))))
            : files;

    /// <summary>Search what settings and packages store.</summary>
    /// <param name="outside">What they store.</param>
    /// <param name="mentions">Where to keep what it names.</param>
    private static void AddTexts(OutsideUse outside, MediaMentions mentions)
    {
        foreach (var text in outside.Texts)
        {
            mentions.Add(OutsideContent, true, text);
        }
    }

    /// <summary>Search every value of a piece of content, the draft's and the published one's.</summary>
    /// <param name="content">The content.</param>
    /// <param name="mentions">Where to keep what it names.</param>
    private static void Search(IContentBase content, MediaMentions mentions)
    {
        foreach (var value in content.Properties.SelectMany(property => property.Values))
        {
            if (value.EditedValue is string edited)
            {
                mentions.Add(content.Id, !content.Trashed, edited);
            }

            if (value.PublishedValue is string published && !published.Equals(value.EditedValue as string, StringComparison.Ordinal))
            {
                mentions.Add(content.Id, !content.Trashed, published);
            }
        }
    }

    /// <summary>
    /// A property's value as text, from the item's properties rather than through <c>GetValue</c>,
    /// which is where the real item reads it from too; null when the property is missing or empty,
    /// as it is on an item a package installed without Umbraco's upload conventions.
    /// </summary>
    /// <param name="media">The item.</param>
    /// <param name="alias">The property.</param>
    /// <returns>The text, or null.</returns>
    private static string? TextOf(IMedia media, string alias)
    {
        var text = media.Properties.TryGetValue(alias, out var property) ? property?.GetValue()?.ToString() : null;
        return string.IsNullOrWhiteSpace(text) ? null : text;
    }

    /// <summary>
    /// A time marked UTC, as every time the add-on stores is (§15). Umbraco 17 keeps its dates in
    /// UTC but hands them out without a kind; a local one, from older code, is converted.
    /// </summary>
    /// <param name="time">The time as Umbraco gave it.</param>
    /// <returns>The same moment, marked UTC.</returns>
    internal static DateTime AsUtc(DateTime time) => time.Kind switch
    {
        DateTimeKind.Local => time.ToUniversalTime(),
        _ => DateTime.SpecifyKind(time, DateTimeKind.Utc),
    };

    /// <summary>Whether an item is a folder: Umbraco's own Folder type, which is what the tree calls one.</summary>
    /// <param name="media">The item.</param>
    /// <returns>True for a folder.</returns>
    private static bool IsFolder(IMedia media) => media.ContentType.Alias == Constants.Conventions.MediaTypes.Folder;

    /// <summary>The ids on an item's path above it, root and itself excluded.</summary>
    /// <param name="media">The item.</param>
    /// <returns>The ids, root first.</returns>
    private static IReadOnlyList<int> AncestorIdsOf(IMedia media) =>
        media.Path.Split(',', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => int.TryParse(part, out var id) ? id : Constants.System.Root)
            .Where(id => id != Constants.System.Root && id != media.Id)
            .ToList();

    /// <summary>The key of an entry's parent, or null at the root or when the parent is in the bin.</summary>
    /// <param name="entry">The entry.</param>
    /// <param name="entries">Every entry by id.</param>
    /// <returns>The key, or null.</returns>
    private static Guid? ParentKeyOf(Entry entry, IReadOnlyDictionary<int, Entry> entries) =>
        entries.TryGetValue(entry.ParentId, out var parent) ? parent.Key : null;

    /// <summary>An entry's names path, from the root down, with or without its own name.</summary>
    /// <param name="entry">The entry.</param>
    /// <param name="entries">Every entry by id.</param>
    /// <param name="includeSelf">Whether the entry's own name ends the path, as a folder's does.</param>
    /// <returns>The path, <c>/</c> for an item at the root.</returns>
    private static string PathOf(Entry entry, IReadOnlyDictionary<int, Entry> entries, bool includeSelf)
    {
        var names = entry.AncestorIds.Select(id => entries.TryGetValue(id, out var ancestor) ? ancestor.Name : $"#{id}").ToList();
        if (includeSelf)
        {
            names.Add(entry.Name);
        }

        return "/" + string.Join('/', names);
    }
}
