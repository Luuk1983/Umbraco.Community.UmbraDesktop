using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>Reading a long list a page at a time without missing one when the list changes under it.</summary>
public class UmbracoPagesTests
{
    /// <summary>A page source over a list, which a test can change between pages.</summary>
    /// <param name="list">The list.</param>
    /// <param name="asked">Told each page asked for.</param>
    /// <returns>The source.</returns>
    private static UmbracoPages.Source<int> Over(List<int> list, Action<long, int>? asked = null) => (long page, int size, out long total) =>
    {
        asked?.Invoke(page, size);
        total = list.Count;
        return list.Skip((int)(page * size)).Take(size).ToList();
    };

    /// <summary>Everything is read once, and progress runs from nothing to the total, so a step that follows another does not stand at its end.</summary>
    [Fact]
    public void Reads_everything()
    {
        var seen = new List<int>();
        var progress = new List<(int, int)>();

        UmbracoPages.ReadAll(Over([1, 2, 3, 4, 5]), 2, seen.Add, (done, total) => progress.Add((done, total)), CancellationToken.None);

        Assert.Equal([1, 2, 3, 4, 5], seen.Order());
        Assert.Equal([(0, 5), (1, 5), (3, 5), (5, 5)], progress);
    }

    /// <summary>
    /// An item deleted while the list is read moves the ones after it up by one. Read front to back, one
    /// of them would slip into a page already read and be missed, and its file listed as orphaned.
    /// </summary>
    /// <param name="deleted">The item that goes after the first page is read.</param>
    [Theory]
    [InlineData(1)]
    [InlineData(4)]
    [InlineData(8)]
    public void Misses_nothing_when_an_item_goes_meanwhile(int deleted)
    {
        var list = Enumerable.Range(1, 9).ToList();
        var seen = new HashSet<int>();

        UmbracoPages.ReadAll(Over(list), 2, item =>
        {
            seen.Add(item);
            list.Remove(deleted);
        }, null, CancellationToken.None);

        Assert.Superset(Enumerable.Range(1, 9).Where(item => item != deleted).ToHashSet(), seen);
    }

    /// <summary>An empty list reads nothing.</summary>
    [Fact]
    public void Reads_nothing_from_an_empty_list() =>
        UmbracoPages.ReadAll(Over([]), 2, _ => Assert.Fail("Nothing to read"), null, CancellationToken.None);

    /// <summary>Newest first, reading stops at the first item that is old enough, and asks for no further page.</summary>
    [Fact]
    public void Reads_newest_first_until_old_enough()
    {
        var seen = new List<int>();
        var pages = new List<long>();

        UmbracoPages.ReadWhile(Over([9, 8, 7, 6, 5, 4, 3], (page, _) => pages.Add(page)), 2, item => item > 6, seen.Add, CancellationToken.None);

        Assert.Equal([9, 8, 7], seen);
        Assert.Equal([0, 1], pages);
    }

    /// <summary>When everything is new, reading ends with the list.</summary>
    [Fact]
    public void Reads_to_the_end_when_all_is_new()
    {
        var seen = new List<int>();

        UmbracoPages.ReadWhile(Over([4, 3, 2, 1]), 2, _ => true, seen.Add, CancellationToken.None);

        Assert.Equal([4, 3, 2, 1], seen);
    }

    /// <summary>A stop between pages ends the read.</summary>
    [Fact]
    public void Stops_between_pages()
    {
        using var stop = new CancellationTokenSource();

        Assert.Throws<OperationCanceledException>(() => UmbracoPages.ReadAll(Over([1, 2, 3, 4]), 2, _ => stop.Cancel(), null, stop.Token));
    }
}
