using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// The site's own templates, stylesheets and scripts, which can name a media file as a page can (design
/// 2026-12-28 §11). Read from real folders, since what is in question is which files on disk are read.
/// </summary>
public sealed class SiteFileReaderTests : IDisposable
{
    /// <summary>A site's folder of its own, gone after the test.</summary>
    private readonly DirectoryInfo _site = Directory.CreateTempSubdirectory("umbradesktop-site-files-");

    /// <inheritdoc />
    public void Dispose() => _site.Delete(recursive: true);

    /// <summary>Put a file on the site, holding its own path so a test sees which were read.</summary>
    /// <param name="path">Its path under the site's folder.</param>
    private void Put(string path)
    {
        var file = Path.Combine(_site.FullName, path);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, path);
    }

    /// <summary>What is read from the site.</summary>
    /// <param name="mediaUrl">The media folder's address.</param>
    /// <returns>The texts, in order.</returns>
    private List<string> Read(string mediaUrl = "/media/")
    {
        Directory.CreateDirectory(Path.Combine(_site.FullName, "wwwroot"));
        using var contentRoot = new PhysicalFileProvider(_site.FullName);
        using var webRoot = new PhysicalFileProvider(Path.Combine(_site.FullName, "wwwroot"));
        var texts = new List<string>();
        new SiteFileReader(contentRoot, webRoot, mediaUrl, NullLogger<SiteFileReader>.Instance).Read(texts.Add, CancellationToken.None);
        return texts.Order(StringComparer.Ordinal).ToList();
    }

    /// <summary>Templates at any depth, and stylesheets, scripts and pages of the web root.</summary>
    [Fact]
    public void Reads_templates_stylesheets_and_scripts()
    {
        string[] files = ["Pages/Contact.cshtml", "Views/Home.cshtml", "Views/Partials/grid/hero.cshtml", "wwwroot/404.html", "wwwroot/App_Plugins/Acme/acme.js", "wwwroot/css/site.css", "wwwroot/scripts/app.mjs"];
        foreach (var file in files)
        {
            Put(file);
        }

        Assert.Equal(files, Read());
    }

    /// <summary>
    /// What a file is for decides, not where it is: a picture or a source map names no media, and settings
    /// can hold secrets that need not be read.
    /// </summary>
    [Fact]
    public void Leaves_other_files_alone()
    {
        Put("appsettings.json");
        Put("Program.cs");
        Put("Views/notes.txt");
        Put("wwwroot/css/site.css.map");
        Put("wwwroot/images/logo.png");

        Assert.Empty(Read());
    }

    /// <summary>
    /// The media folder holds what the check is about, never what uses it, and can be very large; Umbraco's
    /// own backoffice knows no site's media. The media folder can have another name.
    /// </summary>
    [Fact]
    public void Leaves_the_media_folder_and_umbracos_own_files_alone()
    {
        Put("wwwroot/media/abc12345/page.html");
        Put("wwwroot/umbraco/backoffice/app.js");
        Put("wwwroot/uploads/abc12345/page.html");
        Put("wwwroot/site/media/player.js");

        Assert.Equal(["wwwroot/site/media/player.js", "wwwroot/uploads/abc12345/page.html"], Read());
        Assert.Equal(["wwwroot/media/abc12345/page.html", "wwwroot/site/media/player.js"], Read("https://cdn.example.test/uploads/"));
    }

    /// <summary>A headless site has neither folder, which is not a fault.</summary>
    [Fact]
    public void Reads_nothing_on_a_site_without_templates() => Assert.Empty(Read());

    /// <summary>A file that cannot be read costs itself alone.</summary>
    [Fact]
    public void Goes_on_past_a_file_that_cannot_be_read()
    {
        Put("wwwroot/css/a.css");
        Put("wwwroot/css/b.css");
        using var locked = new FileStream(Path.Combine(_site.FullName, "wwwroot/css/a.css"), FileMode.Open, FileAccess.Read, FileShare.None);

        Assert.Equal(["wwwroot/css/b.css"], Read());
    }

    /// <summary>A stop ends the read between files.</summary>
    [Fact]
    public void Stops_between_files()
    {
        Put("Views/A.cshtml");
        Put("Views/B.cshtml");
        using var stop = new CancellationTokenSource();
        using var contentRoot = new PhysicalFileProvider(_site.FullName);
        var reader = new SiteFileReader(contentRoot, new NullFileProvider(), "/media/", NullLogger<SiteFileReader>.Instance);

        Assert.Throws<OperationCanceledException>(() => reader.Read(_ => stop.Cancel(), stop.Token));
    }
}
