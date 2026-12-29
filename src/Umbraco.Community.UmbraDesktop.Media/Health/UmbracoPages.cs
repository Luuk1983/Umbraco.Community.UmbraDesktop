namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// Reading a long list from Umbraco a page at a time, without missing an item when the list changes
/// under it (design 2026-12-28 §4).
/// </summary>
internal static class UmbracoPages
{
    /// <summary>One page of a list, as Umbraco's services hand it out.</summary>
    /// <typeparam name="T">What the list holds.</typeparam>
    /// <param name="page">The page, from 0.</param>
    /// <param name="size">How many to a page.</param>
    /// <param name="total">How many the whole list holds now.</param>
    /// <returns>The items.</returns>
    public delegate IEnumerable<T> Source<T>(long page, int size, out long total);

    /// <summary>
    /// Read everything, from the last page to the first. The list must be in the order things were made.
    /// </summary>
    /// <remarks>
    /// An item deleted meanwhile moves every later one up by one. Read front to back, one of them would
    /// slip into a page already read and be missed, and a file it owns listed as orphaned. Back to front
    /// it can only move into a page still to come. An item made meanwhile lands behind what was read; it is
    /// newer than the check, which is what the re-check before a delete looks at.
    /// </remarks>
    /// <typeparam name="T">What the list holds.</typeparam>
    /// <param name="source">The list, oldest first.</param>
    /// <param name="size">How many to a page.</param>
    /// <param name="each">What to do with each item; one that moved may come twice.</param>
    /// <param name="progress">Told how many are done, of how many, at the start and after each page.</param>
    /// <param name="cancellationToken">Stops the read between pages.</param>
    public static void ReadAll<T>(Source<T> source, int size, Action<T> each, Action<int, int>? progress, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        _ = source(0, 1, out var total).Count();
        // Told before the first page, so a step does not show the one before it as finished until then.
        progress?.Invoke(0, (int)total);
        var done = 0;
        for (var page = (total + size - 1) / size - 1; page >= 0; page--)
        {
            cancellationToken.ThrowIfCancellationRequested();
            foreach (var item in source(page, size, out _).ToList())
            {
                each(item);
                done++;
            }

            progress?.Invoke((int)Math.Min(done, total), (int)total);
        }
    }

    /// <summary>Read the newest items, until one is old enough to have been read before.</summary>
    /// <typeparam name="T">What the list holds.</typeparam>
    /// <param name="source">The list, last changed first.</param>
    /// <param name="size">How many to a page.</param>
    /// <param name="isNew">Whether an item is still new; the first that is not ends the read.</param>
    /// <param name="each">What to do with each new item.</param>
    /// <param name="cancellationToken">Stops the read between pages.</param>
    public static void ReadWhile<T>(Source<T> source, int size, Func<T, bool> isNew, Action<T> each, CancellationToken cancellationToken)
    {
        for (long page = 0; ; page++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var items = source(page, size, out var total).ToList();
            foreach (var item in items)
            {
                if (!isNew(item))
                {
                    return;
                }

                each(item);
            }

            if (items.Count == 0 || (page + 1) * size >= total)
            {
                return;
            }
        }
    }
}
