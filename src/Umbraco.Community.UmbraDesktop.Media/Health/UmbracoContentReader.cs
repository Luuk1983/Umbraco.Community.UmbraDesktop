using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Entities;
using Umbraco.Cms.Core.Services;

namespace Umbraco.Community.UmbraDesktop.Media.Health;

/// <summary>
/// The content of the site, wherever a value can name a media item or a file (design 2026-12-28 §4).
/// Apart from <see cref="IMediaLibraryReader"/>, so what counts as content is decided in one place: a
/// kind of content Umbraco adds is read here and nowhere else.
/// </summary>
internal interface IContentReader
{
    /// <summary>Read all of it, the recycle bin included.</summary>
    /// <param name="each">What to do with each; one may come twice.</param>
    /// <param name="progress">Told how many are done, of how many.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    void ReadAll(Action<IContentBase> each, Action<int, int> progress, CancellationToken cancellationToken);

    /// <summary>Read what changed since a time. More may come, never less.</summary>
    /// <param name="sinceUtc">The time.</param>
    /// <param name="each">What to do with each.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    void ReadSince(DateTime sinceUtc, Action<IContentBase> each, CancellationToken cancellationToken);
}

/// <summary>Documents, the Library's elements, document blueprints and members, from Umbraco's own services.</summary>
/// <remarks>
/// <para>
/// A page shows a Library element without holding what is in it, so an image picked in an element is named
/// nowhere else. Umbraco's element service cannot list its elements on every version this supports, so they
/// are listed as light rows by the entity service and loaded by key. An element counts whether or not a page
/// shows it, as a page counts whether or not anything links to it.
/// </para>
/// <para>
/// A blueprint can hold an uploaded file, and Umbraco deletes that file with it, so it owns it as a page
/// does. There are never many, and Umbraco hands them out in one go.
/// </para>
/// <para>
/// Members are read only when a member type has a property of the site's own: a site can have a hundred
/// thousand that hold nothing but a login.
/// </para>
/// <para>
/// A page of documents is smaller than a page of media, since one document can hold a whole page of
/// blocks, and Umbraco holds its read lock on the content tree while it loads one.
/// </para>
/// </remarks>
/// <param name="contentService">Umbraco's documents.</param>
/// <param name="elementService">The Library's elements.</param>
/// <param name="entityService">Umbraco's light list of everything, which lists the elements.</param>
/// <param name="memberService">Umbraco's members.</param>
/// <param name="memberTypeService">Umbraco's member types.</param>
/// <param name="pageSize">How many a page reads.</param>
internal sealed class UmbracoContentReader(
    IContentService contentService,
    IElementService elementService,
    IEntityService entityService,
    IMemberService memberService,
    IMemberTypeService memberTypeService,
    int pageSize = 100) : IContentReader
{
    /// <summary>The order things were made in, which <see cref="UmbracoPages.ReadAll{T}"/> needs.</summary>
    private const string MadeOrder = "id";

    /// <summary><see cref="MadeOrder"/> by the name the entity service knows it by.</summary>
    private const string EntityMadeOrder = "NodeId";

    /// <summary>The order things were last changed in.</summary>
    private const string ChangedOrder = "updateDate";

    /// <inheritdoc />
    public void ReadAll(Action<IContentBase> each, Action<int, int> progress, CancellationToken cancellationToken)
    {
        // Each kind is counted on from the ones before it, so the count never runs back.
        var before = 0;
        ReadKind(Documents(MadeOrder, Direction.Ascending));
        ReadKind(Elements());
        ReadBlueprints(each);
        if (MembersHoldValues())
        {
            ReadKind(Members(MadeOrder, Direction.Ascending));
        }

        void ReadKind<T>(UmbracoPages.Source<T> source)
            where T : IContentBase
        {
            var count = 0;
            UmbracoPages.ReadAll(source, pageSize, content => each(content), (done, total) =>
            {
                count = total;
                if (total > 0)
                {
                    progress(before + done, before + total);
                }
            }, cancellationToken);
            before += count;
        }
    }

    /// <inheritdoc />
    public void ReadSince(DateTime sinceUtc, Action<IContentBase> each, CancellationToken cancellationToken)
    {
        bool IsNew(IContentBase content) => UmbracoMediaLibraryReader.AsUtc(content.UpdateDate) >= sinceUtc;
        UmbracoPages.ReadWhile(Documents(ChangedOrder, Direction.Descending), pageSize, IsNew, each, cancellationToken);
        ReadElementsSince(sinceUtc, each, cancellationToken);
        ReadBlueprints(each);
        if (MembersHoldValues())
        {
            UmbracoPages.ReadWhile(Members(ChangedOrder, Direction.Descending), pageSize, IsNew, each, cancellationToken);
        }
    }

    /// <summary>Every document, the recycle bin included.</summary>
    /// <param name="orderBy">What to order by.</param>
    /// <param name="direction">Which way.</param>
    /// <returns>The pages.</returns>
    private UmbracoPages.Source<IContent> Documents(string orderBy, Direction direction) =>
        (long page, int size, out long total) => contentService.GetPagedDescendants(Constants.System.Root, page, size, out total, null, Ordering.By(orderBy, direction));

    /// <summary>Every Library element, the recycle bin included, in the order they were made.</summary>
    /// <returns>The pages.</returns>
    private UmbracoPages.Source<IElement> Elements() =>
        (long page, int size, out long total) => elementService.GetByIds(ElementRows()(page, size, out total).Select(row => row.Key).ToList());

    /// <summary>The same elements as light rows, which say when each last changed without its values.</summary>
    /// <returns>The pages.</returns>
    private UmbracoPages.Source<IEntitySlim> ElementRows() =>
        (long page, int size, out long total) => entityService.GetPagedDescendants(UmbracoObjectTypes.Element, page, size, out total, null, Ordering.By(EntityMadeOrder), includeTrashed: true);

    /// <summary>
    /// The elements changed since a time. The entity service cannot order by the last change, so every row
    /// is looked at, and only the elements that changed are loaded.
    /// </summary>
    /// <param name="sinceUtc">The time.</param>
    /// <param name="each">What to do with each.</param>
    /// <param name="cancellationToken">Stops the read between pages.</param>
    private void ReadElementsSince(DateTime sinceUtc, Action<IContentBase> each, CancellationToken cancellationToken)
    {
        var changed = new HashSet<Guid>();
        UmbracoPages.ReadAll(ElementRows(), pageSize, row =>
        {
            if (UmbracoMediaLibraryReader.AsUtc(row.UpdateDate) >= sinceUtc)
            {
                changed.Add(row.Key);
            }
        }, null, cancellationToken);
        foreach (var keys in changed.Chunk(pageSize))
        {
            cancellationToken.ThrowIfCancellationRequested();
            foreach (var element in elementService.GetByIds(keys))
            {
                each(element);
            }
        }
    }

    /// <summary>Every member.</summary>
    /// <param name="orderBy">What to order by.</param>
    /// <param name="direction">Which way.</param>
    /// <returns>The pages.</returns>
    private UmbracoPages.Source<IMember> Members(string orderBy, Direction direction) =>
        (long page, int size, out long total) => memberService.GetAll(page, size, out total, orderBy, direction, true, null, string.Empty);

    /// <summary>Every document blueprint.</summary>
    /// <param name="each">What to do with each.</param>
    private void ReadBlueprints(Action<IContentBase> each)
    {
        foreach (var blueprint in contentService.GetBlueprintsForContentTypes())
        {
            each(blueprint);
        }
    }

    /// <summary>Whether any member type has a property beyond the comments Umbraco gives each.</summary>
    /// <returns>Whether members are worth reading.</returns>
    private bool MembersHoldValues() =>
        memberTypeService.GetAll().Any(type => type.PropertyTypes.Any(property => property.Alias != Constants.Conventions.Member.Comments));
}
