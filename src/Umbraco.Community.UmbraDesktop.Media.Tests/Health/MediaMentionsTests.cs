using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// Finding media in the text of content (design 2026-12-28 §4): by key in every form an editor stores
/// one, and by file path however deep it is nested and whatever escaped it on the way.
/// </summary>
public class MediaMentionsTests
{
    /// <summary>A media item the site has.</summary>
    private static readonly Guid Known = Guid.Parse("bf7e6a3c-0f0e-4a53-9d2b-6a6a6e0c9c11");

    /// <summary>Mentions over one text on page 100, on a site with one media item.</summary>
    /// <param name="text">The stored value.</param>
    /// <param name="live">Whether the page is on the site, not in the recycle bin.</param>
    /// <returns>The mentions.</returns>
    private static MediaMentions In(string text, bool live = true)
    {
        var mentions = new MediaMentions("/media/", new HashSet<Guid> { Known });
        mentions.Add(100, live, text);
        return mentions;
    }

    /// <summary>A key counts with dashes, without, in a UDI, in any case, and inside JSON.</summary>
    /// <param name="text">The stored value.</param>
    [Theory]
    [InlineData("bf7e6a3c-0f0e-4a53-9d2b-6a6a6e0c9c11")]
    [InlineData("BF7E6A3C0F0E4A539D2B6A6A6E0C9C11")]
    [InlineData("umb://media/bf7e6a3c0f0e4a539d2b6a6a6e0c9c11")]
    [InlineData("""{"image":"{\"mediaKey\":\"bf7e6a3c-0f0e-4a53-9d2b-6a6a6e0c9c11\"}"}""")]
    public void Finds_a_key_in_every_form(string text) => Assert.Equal([100], In(text).PagesNaming(Known));

    /// <summary>A key that is no media item's, such as a block's own, is not kept.</summary>
    [Fact]
    public void Leaves_out_keys_that_are_not_media()
    {
        var other = Guid.NewGuid();

        Assert.Empty(In(other.ToString("D")).PagesNaming(other));
    }

    /// <summary>
    /// A file is found by its path: as an upload stores it, in rich text, on a full address, with resizer
    /// parameters, in any case, in a block nested in a block, and with its name escaped as JSON, HTML or a URL.
    /// </summary>
    /// <param name="text">The stored value.</param>
    /// <param name="path">The file, relative to the media folder.</param>
    [Theory]
    [InlineData("/media/abc/report.pdf", "abc/report.pdf")]
    [InlineData("""<p><a href="/media/abc/report.pdf">Report</a></p>""", "abc/report.pdf")]
    [InlineData("See https://www.example.test/media/abc/report.pdf for more.", "abc/report.pdf")]
    [InlineData("/media/abc/photo.jpg?width=200&rmode=crop", "abc/photo.jpg")]
    [InlineData("/Media/ABC/Report.pdf", "abc/report.pdf")]
    [InlineData("""{"src":"\/media\/abc\/report.pdf"}""", "abc/report.pdf")]
    [InlineData("""{"v":"{\"v\":\"{\\\"src\\\":\\\"/media/abc/report.pdf\\\"}\"}"}""", "abc/report.pdf")]
    [InlineData("""{"v":"{\"src\":\"/media/abc/caf\\u00E9.pdf\"}"}""", "abc/café.pdf")]
    [InlineData("""<img src="/media/abc/salt&amp;pepper.jpg">""", "abc/salt&pepper.jpg")]
    [InlineData("/media/abc/my%20report.pdf", "abc/my report.pdf")]
    [InlineData("/media/abc/my report.pdf", "abc/my report.pdf")]
    [InlineData("/media/abc/100%.pdf", "abc/100%.pdf")]
    [InlineData("/media/logo.svg", "logo.svg")]
    public void Finds_a_file_by_its_path(string text, string path)
    {
        Assert.Equal([100], In(text).PagesNaming(path));
        Assert.True(In(text).Names(path));
    }

    /// <summary>Every file in one value is found, not only the first.</summary>
    [Fact]
    public void Finds_every_file_in_one_value()
    {
        var mentions = In("""<img src="/media/a/1.jpg"><img src="/media/b/2.jpg">""");

        Assert.True(mentions.Names("a/1.jpg"));
        Assert.True(mentions.Names("b/2.jpg"));
    }

    /// <summary>A neighbour whose name only starts alike is not found, nor one in another folder.</summary>
    [Fact]
    public void Leaves_other_files_alone()
    {
        var mentions = In("/media/abc/photo.jpg");

        Assert.False(mentions.Names("abc/photo.jpg.webp"));
        Assert.False(mentions.Names("abc/photo-2.jpg"));
        Assert.False(mentions.Names("def/photo.jpg"));
    }

    /// <summary>
    /// A page in the recycle bin still needs its own uploaded files, for a restore, but does not put an
    /// item to use (#221).
    /// </summary>
    [Fact]
    public void A_page_in_the_bin_keeps_its_files_but_uses_nothing()
    {
        var mentions = In($"/media/abc/report.pdf {Known:D}", live: false);

        Assert.True(mentions.Names("abc/report.pdf"));
        Assert.Empty(mentions.PagesNaming("abc/report.pdf"));
        Assert.Empty(mentions.PagesNaming(Known));
    }

    /// <summary>Each page counts once, however often it names a file, and a later page is still seen after asking.</summary>
    [Fact]
    public void Counts_each_page_once()
    {
        var mentions = new MediaMentions("/media/", new HashSet<Guid>());
        mentions.Add(1, true, "/media/a/x.jpg and /media/a/x.jpg?width=10");
        mentions.Add(2, true, "/media/a/x.jpg");
        Assert.Equal([1, 2], mentions.PagesNaming("a/x.jpg").Order());

        mentions.Add(3, true, "/media/a/x.jpg");

        Assert.Equal([1, 2, 3], mentions.PagesNaming("a/x.jpg").Order());
    }

    /// <summary>
    /// The media folder's name comes from the address the file system gives, whatever the site is under
    /// and wherever its files are served from.
    /// </summary>
    /// <param name="address">The media folder's address.</param>
    /// <param name="text">A value naming a file in it.</param>
    [Theory]
    [InlineData("/media/", "/media/abc/x.jpg")]
    [InlineData("/media", "/media/abc/x.jpg")]
    [InlineData("/cms/media/", "/media/abc/x.jpg")]
    [InlineData("https://cdn.example.test/files/", "/files/abc/x.jpg")]
    [InlineData("https://cdn.example.test/", "https://cdn.example.test/abc/x.jpg")]
    public void Knows_the_media_folder_from_its_address(string address, string text)
    {
        var mentions = new MediaMentions(address, new HashSet<Guid>());
        mentions.Add(1, true, text);

        Assert.True(mentions.Names("abc/x.jpg"));
    }
}
