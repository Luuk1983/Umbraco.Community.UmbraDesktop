using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// The site's own templates, stylesheets and scripts, which can name a media file or item as a page can
/// (design 2026-12-28 §11).
/// </summary>
internal interface ISiteFileReader
{
    /// <summary>
    /// Read each of them. All of them each time: a deploy can set any date on a file, so none says what
    /// changed since a check.
    /// </summary>
    /// <param name="each">What to do with each one's text; it is not kept, so a large site costs no memory.</param>
    /// <param name="cancellationToken">Stops the read between files.</param>
    void Read(Action<string> each, CancellationToken cancellationToken);
}

/// <summary>Templates from the content root, and stylesheets, scripts and pages from the web root.</summary>
/// <remarks>
/// Only what is on the site's disk. Templates compiled into the site without their source, and a front end
/// that runs elsewhere, cannot be read, which the user guide says. Files that can hold secrets, such as
/// <c>appsettings.json</c>, are not read.
/// </remarks>
/// <param name="contentRoot">The site's content root.</param>
/// <param name="webRoot">The site's web root, with what packages add to it.</param>
/// <param name="mediaUrl">The media folder's address, to leave that folder out.</param>
/// <param name="logger">Records a file that could not be read.</param>
internal sealed class SiteFileReader(IFileProvider contentRoot, IFileProvider webRoot, string mediaUrl, ILogger<SiteFileReader> logger) : ISiteFileReader
{
    /// <summary>The folders of the content root that hold templates.</summary>
    private static readonly string[] TemplateFolders = ["Views", "Pages"];

    /// <summary>What a template is called.</summary>
    private static readonly HashSet<string> TemplateExtensions = new([".cshtml"], StringComparer.OrdinalIgnoreCase);

    /// <summary>What in the web root can name a media file.</summary>
    private static readonly HashSet<string> WebExtensions = new([".css", ".js", ".mjs", ".html", ".htm"], StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The folders directly in the web root to leave out: Umbraco's own backoffice, which knows no site's
    /// media, and the media folder, which holds what the check is about and not what uses it.
    /// </summary>
    private readonly HashSet<string> _leftOut = new(["umbraco", mediaUrl.TrimEnd('/').Split('/')[^1]], StringComparer.OrdinalIgnoreCase);

    /// <inheritdoc />
    public void Read(Action<string> each, CancellationToken cancellationToken)
    {
        foreach (var folder in TemplateFolders)
        {
            ReadFolder(contentRoot, folder, TemplateExtensions, each, cancellationToken);
        }

        foreach (var entry in webRoot.GetDirectoryContents(string.Empty))
        {
            if (!entry.IsDirectory)
            {
                ReadFile(entry, WebExtensions, each, cancellationToken);
            }
            else if (!_leftOut.Contains(entry.Name))
            {
                ReadFolder(webRoot, entry.Name, WebExtensions, each, cancellationToken);
            }
        }
    }

    /// <summary>The files in a folder and every folder under it; a folder that is not there holds none.</summary>
    /// <param name="root">Where the folder is.</param>
    /// <param name="path">The folder, from that root.</param>
    /// <param name="extensions">Which files to read.</param>
    /// <param name="each">What to do with each text.</param>
    /// <param name="cancellationToken">Stops the read between files.</param>
    private void ReadFolder(IFileProvider root, string path, HashSet<string> extensions, Action<string> each, CancellationToken cancellationToken)
    {
        foreach (var entry in root.GetDirectoryContents(path))
        {
            if (entry.IsDirectory)
            {
                ReadFolder(root, $"{path}/{entry.Name}", extensions, each, cancellationToken);
            }
            else
            {
                ReadFile(entry, extensions, each, cancellationToken);
            }
        }
    }

    /// <summary>One file, when it is of a kind to read. One that cannot be read is logged and passed over.</summary>
    /// <param name="file">The file.</param>
    /// <param name="extensions">Which files to read.</param>
    /// <param name="each">What to do with its text.</param>
    /// <param name="cancellationToken">Stops the read before it.</param>
    private void ReadFile(IFileInfo file, HashSet<string> extensions, Action<string> each, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!extensions.Contains(Path.GetExtension(file.Name)))
        {
            return;
        }

        string text;
        try
        {
            using var reader = new StreamReader(file.CreateReadStream());
            text = reader.ReadToEnd();
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(exception, "Media Health could not read {File}, so media used only there may be listed as unused.", file.PhysicalPath ?? file.Name);
            return;
        }

        each(text);
    }
}
