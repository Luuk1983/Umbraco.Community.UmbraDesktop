using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// The media named in the text of content (design 2026-12-28 §4): media keys, and file paths under the
/// media folder. What Umbraco's relations and a look at upload fields both miss, a value in a block, in
/// a package's own editor or typed by hand, still has to spell out one of the two.
/// </summary>
/// <remarks>
/// <para>
/// It errs on the side of finding: a file named here is never listed as orphaned, and deleting one is
/// permanent. So a value is read as text and never parsed, and a path is kept in each form it may have
/// been escaped from.
/// </para>
/// <para>
/// Where a file name ends in running text cannot be known, since names hold spaces and dots. So the text
/// after the media folder is kept as it runs on, and a file is found when some kept text starts with its
/// path. Kept sorted, that is one binary search per file.
/// </para>
/// </remarks>
/// <param name="mediaUrl">The media folder's address, as Umbraco's media file system gives it.</param>
/// <param name="mediaKeys">The keys of the site's media; any other key in a text is some other thing's.</param>
public sealed partial class MediaMentions(string mediaUrl, IReadOnlySet<Guid> mediaKeys)
{
    /// <summary>The most text kept after the media folder: longer than any path a file system takes in practice.</summary>
    private const int MaxPath = 1024;

    /// <summary>What no file name holds, so where a path has certainly ended.</summary>
    private const string Ends = "\"<>|\\\r\n\t";

    /// <summary>What a mention of a file starts with, such as <c>/media/</c>.</summary>
    private readonly string _root = RootOf(mediaUrl);

    /// <summary>The live pages naming each media key.</summary>
    private readonly Dictionary<Guid, HashSet<int>> _keys = [];

    /// <summary>The text after each mention of the media folder, with the live pages it is on; none for one only in the recycle bin.</summary>
    private readonly Dictionary<string, HashSet<int>> _paths = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The keys of <see cref="_paths"/> in order, or null since the last text was added.</summary>
    private string[]? _sorted;

    /// <summary>Take in one stored value.</summary>
    /// <param name="contentId">The page, member or blueprint it is on.</param>
    /// <param name="live">
    /// Whether that is out of the recycle bin. A page in the bin still needs its own files for a restore,
    /// but does not put an item to use (#221).
    /// </param>
    /// <param name="text">The value.</param>
    public void Add(int contentId, bool live, string text)
    {
        var plain = text.Contains('\\') ? Unescape(text) : text;
        if (live)
        {
            foreach (var match in KeyPattern().EnumerateMatches(plain))
            {
                if (Guid.TryParse(plain.AsSpan(match.Index, match.Length), out var key) && mediaKeys.Contains(key))
                {
                    PagesOf(_keys, key).Add(contentId);
                }
            }
        }

        for (var at = plain.IndexOf(_root, StringComparison.OrdinalIgnoreCase); at >= 0; at = plain.IndexOf(_root, at + 1, StringComparison.OrdinalIgnoreCase))
        {
            var start = at + _root.Length;
            var tail = plain.AsSpan(start, Math.Min(MaxPath, plain.Length - start));
            var end = tail.IndexOfAny(Ends);
            AddPath(contentId, live, (end < 0 ? tail : tail[..end]).ToString());
        }
    }

    /// <summary>The live pages that name a media item's key.</summary>
    /// <param name="key">The item's key.</param>
    /// <returns>The pages' ids.</returns>
    public IReadOnlyCollection<int> PagesNaming(Guid key) => _keys.TryGetValue(key, out var pages) ? pages : [];

    /// <summary>The live pages that name a file.</summary>
    /// <param name="relativePath">The file, relative to the media folder, with forward slashes.</param>
    /// <returns>The pages' ids.</returns>
    public IReadOnlyCollection<int> PagesNaming(string relativePath)
    {
        var pages = new HashSet<int>();
        foreach (var text in StartingWith(relativePath))
        {
            pages.UnionWith(_paths[text]);
        }

        return pages;
    }

    /// <summary>Whether anything names a file, the recycle bin included.</summary>
    /// <param name="relativePath">The file, relative to the media folder, with forward slashes.</param>
    /// <returns>Whether it is named.</returns>
    public bool Names(string relativePath) => StartingWith(relativePath).Any();

    /// <summary>Keep a path in each form it may have been escaped from; a form that is no file's costs nothing.</summary>
    /// <param name="contentId">Where it is.</param>
    /// <param name="live">Whether that is out of the recycle bin.</param>
    /// <param name="path">The text after the media folder.</param>
    private void AddPath(int contentId, bool live, string path)
    {
        var html = path.Contains('&') ? WebUtility.HtmlDecode(path) : path;
        foreach (var form in new[] { path, html, html.Contains('%') ? Uri.UnescapeDataString(html) : html }.Distinct(StringComparer.Ordinal))
        {
            if (form.Length == 0)
            {
                continue;
            }

            var pages = PagesOf(_paths, form);
            _sorted = null;
            if (live)
            {
                pages.Add(contentId);
            }
        }
    }

    /// <summary>The kept texts that start with a path: they sit together, from where the path itself would.</summary>
    /// <param name="path">The path.</param>
    /// <returns>The texts.</returns>
    private IEnumerable<string> StartingWith(string path)
    {
        if (_sorted is null)
        {
            _sorted = [.. _paths.Keys];
            Array.Sort(_sorted, StringComparer.OrdinalIgnoreCase);
        }

        var at = Array.BinarySearch(_sorted, path, StringComparer.OrdinalIgnoreCase);
        for (var index = at < 0 ? ~at : at; index < _sorted.Length && _sorted[index].StartsWith(path, StringComparison.OrdinalIgnoreCase); index++)
        {
            yield return _sorted[index];
        }
    }

    /// <summary>The pages under a key, made when it is new.</summary>
    /// <typeparam name="TKey">What the pages are kept by.</typeparam>
    /// <param name="index">The index.</param>
    /// <param name="key">The key.</param>
    /// <returns>The pages.</returns>
    private static HashSet<int> PagesOf<TKey>(Dictionary<TKey, HashSet<int>> index, TKey key)
        where TKey : notnull
    {
        if (!index.TryGetValue(key, out var pages))
        {
            index[key] = pages = [];
        }

        return pages;
    }

    /// <summary>
    /// JSON's escapes undone at any depth. A block's values are JSON in JSON, so one slash or letter can
    /// be behind any number of backslashes.
    /// </summary>
    /// <param name="text">The value.</param>
    /// <returns>The value with its letters and slashes as they are.</returns>
    private static string Unescape(string text) =>
        EscapedSlash().Replace(
            EscapedLetter().Replace(text, match => ((char)int.Parse(match.Groups[1].ValueSpan, NumberStyles.HexNumber, CultureInfo.InvariantCulture)).ToString()),
            "/");

    /// <summary>
    /// What a mention starts with: the media folder's own name between slashes, so the same file is found
    /// whether or not the value carries the host or the folder the site runs under. An address with no
    /// folder of its own, a media host at its root, is looked for whole.
    /// </summary>
    /// <param name="mediaUrl">The media folder's address.</param>
    /// <returns>The start.</returns>
    private static string RootOf(string mediaUrl)
    {
        var path = Uri.TryCreate(mediaUrl, UriKind.Absolute, out var address) && address.Scheme.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? address.AbsolutePath : mediaUrl;
        var folder = path.Trim('/').Split('/')[^1];
        return folder.Length > 0 ? $"/{folder}/" : mediaUrl.TrimEnd('/') + "/";
    }

    /// <summary>A key, with dashes or without.</summary>
    [GeneratedRegex("[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex KeyPattern();

    /// <summary>A letter as JSON escapes it, behind any number of backslashes.</summary>
    [GeneratedRegex(@"\\+u([0-9a-fA-F]{4})")]
    private static partial Regex EscapedLetter();

    /// <summary>A slash as some JSON writers escape it, behind any number of backslashes.</summary>
    [GeneratedRegex(@"\\+/")]
    private static partial Regex EscapedSlash();
}
