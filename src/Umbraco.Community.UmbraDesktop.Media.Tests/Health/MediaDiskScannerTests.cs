using NSubstitute;
using Umbraco.Cms.Core.IO;
using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// The media folder on disk, walked through Umbraco's own file system so blob storage counts too,
/// and the files in it that no item owns (design §15).
/// </summary>
public class MediaDiskScannerTests
{
    /// <summary>A media file system with two folders of files and an empty folder.</summary>
    /// <returns>The file system.</returns>
    internal static IFileSystem FileSystem()
    {
        var fs = Substitute.For<IFileSystem>();
        fs.GetDirectories("").Returns(["abc12345", "def45123", "empty"]);
        fs.GetFiles("").Returns([]);
        fs.GetFiles("abc12345").Returns(["abc12345/report.pdf"]);
        fs.GetDirectories("abc12345").Returns([]);
        fs.GetFiles("def45123").Returns(["def45123/photo.jpg", "def45123\\photo-copy.jpg"]);
        fs.GetDirectories("def45123").Returns(["def45123/thumbs"]);
        fs.GetFiles("def45123/thumbs").Returns(["def45123/thumbs/small.jpg"]);
        fs.GetDirectories("def45123/thumbs").Returns([]);
        fs.GetFiles("empty").Returns([]);
        fs.GetDirectories("empty").Returns([]);
        fs.GetSize(Arg.Any<string>()).Returns(call => call.Arg<string>().Length * 100L);
        fs.GetUrl(Arg.Any<string>()).Returns(call => "/media/" + call.Arg<string>().Replace('\\', '/'));
        fs.GetLastModified(Arg.Any<string>()).Returns(new DateTimeOffset(2026, 10, 1, 12, 0, 0, TimeSpan.Zero));
        fs.GetRelativePath(Arg.Any<string>()).Returns(call => call.Arg<string>().Replace("/media/", ""));
        return fs;
    }

    /// <summary>Every file in every folder, at any depth, with its size, URL and date, and the path normalised.</summary>
    [Fact]
    public void Walks_every_folder()
    {
        var files = new MediaDiskScanner(FileSystem()).Walk(CancellationToken.None);

        Assert.Equal(["abc12345/report.pdf", "def45123/photo.jpg", "def45123/photo-copy.jpg", "def45123/thumbs/small.jpg"], files.Select(file => file.RelativePath));
        var photo = files.Single(file => file.RelativePath == "def45123/photo.jpg");
        Assert.Equal("/media/def45123/photo.jpg", photo.Url);
        Assert.Equal(1800, photo.SizeBytes);
        Assert.Equal(new DateTime(2026, 10, 1, 12, 0, 0, DateTimeKind.Utc), photo.LastModifiedUtc);
    }

    /// <summary>
    /// Only a folder Umbraco itself makes for a media item or an upload is looked in: eight letters and
    /// digits, or a guid's 32. Whatever else is in the media folder is somebody else's, such as the
    /// pictures of backoffice users, and never listed (design 2026-12-28 §9).
    /// </summary>
    /// <param name="folder">The folder's name.</param>
    /// <param name="ours">Whether it is one Umbraco makes.</param>
    [Theory]
    [InlineData("m4elogdv", true)]
    [InlineData("00dj42yx", true)]
    [InlineData("0a1b2c3d4e5f60718293a4b5c6d7e8f9", true)]
    [InlineData("UserAvatars", false)]
    [InlineData("invoices-2026", false)]
    [InlineData("m4elogd9", false)]
    [InlineData("M4ELOGDV", false)]
    [InlineData("cache", false)]
    public void Looks_only_in_folders_umbraco_makes(string folder, bool ours)
    {
        var fs = Folder(folder, ["one.pdf", "two.pdf"]);

        Assert.Equal(ours ? 2 : 0, new MediaDiskScanner(fs).Walk(CancellationToken.None).Count);
    }

    /// <summary>
    /// Eight letters can also be a word, and digits a year or an old item's number. Such a folder counts as
    /// Umbraco's only when it holds one file and nothing else, as Umbraco's own do.
    /// </summary>
    /// <param name="folder">The folder's name.</param>
    [Theory]
    [InlineData("invoices")]
    [InlineData("qjbpezpu")]
    [InlineData("2024")]
    [InlineData("1057")]
    [InlineData("20240512")]
    public void Looks_in_a_folder_that_may_be_a_word_only_when_it_holds_one_file(string folder)
    {
        Assert.Single(new MediaDiskScanner(Folder(folder, ["one.pdf"])).Walk(CancellationToken.None));
        Assert.Empty(new MediaDiskScanner(Folder(folder, ["one.pdf", "two.pdf"])).Walk(CancellationToken.None));
        Assert.Empty(new MediaDiskScanner(Folder(folder, ["one.pdf"], ["05"])).Walk(CancellationToken.None));
    }

    /// <summary>A file loose in the media folder itself was put there by hand, so it is left alone.</summary>
    [Fact]
    public void Leaves_loose_files_alone()
    {
        var fs = FileSystem();
        fs.GetFiles("").Returns(["robots.txt"]);

        Assert.DoesNotContain(new MediaDiskScanner(fs).Walk(CancellationToken.None), file => file.RelativePath == "robots.txt");
    }

    /// <summary>A media folder holding one folder; blob storage gives a folder's name with a slash behind it.</summary>
    /// <param name="name">The folder.</param>
    /// <param name="files">The files in it.</param>
    /// <param name="folders">The folders in it.</param>
    /// <returns>The file system.</returns>
    private static IFileSystem Folder(string name, string[] files, string[]? folders = null)
    {
        var fs = Substitute.For<IFileSystem>();
        fs.GetFiles(Arg.Any<string>()).Returns([]);
        fs.GetDirectories(Arg.Any<string>()).Returns([]);
        fs.GetDirectories("").Returns([name + "/"]);
        fs.GetFiles(name).Returns(files.Select(file => $"{name}/{file}").ToArray());
        fs.GetDirectories(name).Returns((folders ?? []).Select(folder => $"{name}/{folder}").ToArray());
        return fs;
    }

    /// <summary>
    /// Umbraco Forms keeps its attachments under <c>forms</c> in the media folder, where only a form's
    /// entry names them, which no content does (#228). They are never listed.
    /// </summary>
    [Fact]
    public void Leaves_form_attachments_out()
    {
        var fs = FileSystem();
        fs.GetDirectories("").Returns(["Forms", "abc12345"]);
        fs.GetFiles("Forms").Returns(["Forms/loose.pdf"]);
        fs.GetDirectories("Forms").Returns(["Forms/upload"]);
        fs.GetFiles("Forms/upload").Returns(["Forms/upload/cv.pdf"]);
        fs.GetDirectories("Forms/upload").Returns([]);

        Assert.Equal(["abc12345/report.pdf"], new MediaDiskScanner(fs).Walk(CancellationToken.None).Select(file => file.RelativePath));
    }

    /// <summary>A file content names is in use, though no item owns it.</summary>
    [Fact]
    public void Leaves_out_a_file_content_names()
    {
        var mentions = new MediaMentions("/media/", new HashSet<Guid>());
        mentions.Add(1, true, "/media/def45123/thumbs/small.jpg");
        var files = new MediaDiskScanner(FileSystem()).Walk(CancellationToken.None);

        var orphans = MediaDiskScanner.OrphansOf(files, new MediaFilesInUse(["abc12345/report.pdf", "def45123/photo.jpg"], mentions));

        Assert.Equal(["def45123/photo-copy.jpg"], orphans.Select(file => file.RelativePath));
    }

    /// <summary>A file is orphaned when no item's file path names it, whatever the slashes and case.</summary>
    [Fact]
    public void Keeps_the_files_no_item_owns()
    {
        var files = new MediaDiskScanner(FileSystem()).Walk(CancellationToken.None);

        var orphans = MediaDiskScanner.OrphansOf(files, new MediaFilesInUse(["ABC12345/Report.pdf", "def45123\\photo.jpg"]));

        Assert.Equal(["def45123/photo-copy.jpg", "def45123/thumbs/small.jpg"], orphans.Select(file => file.RelativePath));
    }
}
