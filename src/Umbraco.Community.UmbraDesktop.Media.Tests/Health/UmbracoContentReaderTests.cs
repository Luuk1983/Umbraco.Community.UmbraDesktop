using NSubstitute;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Entities;
using Umbraco.Cms.Core.Persistence.Querying;
using Umbraco.Cms.Core.Services;
using Umbraco.Cms.Core.Strings;
using Umbraco.Community.UmbraDesktop.Media.Health;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// Every place a file or an item can be named that Umbraco keeps values for (design 2026-12-28 §4):
/// documents and the Library's elements, both recycle bins included, blueprints, and members that hold
/// more than a name.
/// </summary>
public class UmbracoContentReaderTests
{
    /// <summary>Umbraco's documents.</summary>
    private readonly IContentService _content = Substitute.For<IContentService>();

    /// <summary>The Library's elements.</summary>
    private readonly IElementService _elements = Substitute.For<IElementService>();

    /// <summary>Umbraco's light list of entities, which is what the elements are listed by.</summary>
    private readonly IEntityService _entities = Substitute.For<IEntityService>();

    /// <summary>Umbraco's members.</summary>
    private readonly IMemberService _members = Substitute.For<IMemberService>();

    /// <summary>Umbraco's member types.</summary>
    private readonly IMemberTypeService _memberTypes = Substitute.For<IMemberTypeService>();

    /// <summary>The order the documents were asked for in, last.</summary>
    private Ordering? _ordering;

    /// <summary>The reader, two to a page.</summary>
    private UmbracoContentReader Reader() => new(_content, _elements, _entities, _members, _memberTypes, pageSize: 2);

    /// <summary>A document changed at a time.</summary>
    /// <param name="id">Its id.</param>
    /// <param name="updated">When it was last changed, as Umbraco hands it out.</param>
    /// <returns>The document.</returns>
    private static IContent Document(int id, DateTime updated = default)
    {
        var document = UmbracoMediaLibraryReaderTests.Page(id, "");
        document.UpdateDate.Returns(updated);
        return document;
    }

    /// <summary>Give the site its documents, in the order a page is asked for.</summary>
    /// <param name="all">The documents.</param>
    private void Documents(params IContent[] all) =>
        _content.GetPagedDescendants(Constants.System.Root, Arg.Any<long>(), Arg.Any<int>(), out Arg.Any<long>(), Arg.Any<IQuery<IContent>>(), Arg.Any<Ordering>())
            .Returns(call =>
            {
                _ordering = call.ArgAt<Ordering>(5);
                call[3] = (long)all.Length;
                return all.Skip((int)(call.ArgAt<long>(1) * call.ArgAt<int>(2))).Take(call.ArgAt<int>(2)).ToList();
            });

    /// <summary>
    /// Give the Library its elements, each with its id and last change. Umbraco lists them as light rows and
    /// loads them by key.
    /// </summary>
    /// <param name="all">The elements, in the order they were made.</param>
    /// <returns>The keys, in the same order.</returns>
    private IReadOnlyList<Guid> Library(params (int Id, DateTime Updated)[] all)
    {
        var elements = all.Select(each =>
        {
            var element = Substitute.For<IElement>();
            element.Id.Returns(each.Id);
            element.Key.Returns(Guid.NewGuid());
            return element;
        }).ToList();
        var keys = elements.Select(element => element.Key).ToList();
        var rows = keys.Select((key, at) =>
        {
            var row = Substitute.For<IEntitySlim>();
            row.Key.Returns(key);
            row.UpdateDate.Returns(all[at].Updated);
            return row;
        }).ToList();
        _entities.GetPagedDescendants(UmbracoObjectTypes.Element, Arg.Any<long>(), Arg.Any<int>(), out Arg.Any<long>(), Arg.Any<IQuery<IUmbracoEntity>>(), Arg.Any<Ordering>(), includeTrashed: true)
            .Returns(call =>
            {
                Assert.Equal("NodeId", call.ArgAt<Ordering>(5).OrderBy, ignoreCase: true);
                Assert.Equal(Direction.Ascending, call.ArgAt<Ordering>(5).Direction);
                call[3] = (long)rows.Count;
                return rows.Skip((int)(call.ArgAt<long>(1) * call.ArgAt<int>(2))).Take(call.ArgAt<int>(2)).ToList();
            });
        _elements.GetByIds(Arg.Any<IEnumerable<Guid>>()).Returns(call => elements.Where(element => call.Arg<IEnumerable<Guid>>().Contains(element.Key)).ToList());
        return keys;
    }

    /// <summary>
    /// The Library's elements are read after the documents, the recycle bin included, and counted on from
    /// them. A page shows an element without holding what is in it, so an image picked there is named
    /// nowhere else.
    /// </summary>
    [Fact]
    public void Reads_the_librarys_elements()
    {
        Documents(Document(1));
        Library((201, default), (202, default), (203, default));
        var seen = new List<int>();
        var progress = new List<(int, int)>();

        Reader().ReadAll(content => seen.Add(content.Id), (done, total) => progress.Add((done, total)), CancellationToken.None);

        Assert.Equal([1, 201, 202, 203], seen.Order());
        Assert.Equal([(0, 1), (1, 1), (1, 4), (2, 4), (4, 4)], progress);
    }

    /// <summary>
    /// Since a time, only the elements that changed are loaded. Umbraco cannot list them by their last
    /// change, so every light row is looked at instead.
    /// </summary>
    [Fact]
    public void Loads_only_the_elements_that_changed_since()
    {
        var since = new DateTime(2026, 12, 28, 8, 0, 0, DateTimeKind.Utc);
        var keys = Library((201, since.AddMinutes(5)), (202, since.AddDays(-1)), (203, DateTime.SpecifyKind(since, DateTimeKind.Unspecified)), (204, since.AddMinutes(-1)));
        var seen = new List<int>();

        Reader().ReadSince(since, content => seen.Add(content.Id), CancellationToken.None);

        Assert.Equal([201, 203], seen.Order());
        _elements.DidNotReceive().GetByIds(Arg.Is<IEnumerable<Guid>>(asked => asked.Contains(keys[1]) || asked.Contains(keys[3])));
    }

    /// <summary>Give the site one member, whose type has the given properties.</summary>
    /// <param name="id">The member's id.</param>
    /// <param name="aliases">Its type's properties.</param>
    /// <param name="updated">When it was last changed.</param>
    private void Member(int id, string[] aliases, DateTime updated = default)
    {
        var strings = new DefaultShortStringHelper(new DefaultShortStringHelperConfig());
        var type = Substitute.For<IMemberType>();
        var properties = aliases.Select(alias => new PropertyType(strings, "Umbraco.UploadField", ValueStorageType.Nvarchar, alias)).ToArray();
        type.PropertyTypes.Returns(properties);
        _memberTypes.GetAll().Returns([type]);
        var member = Substitute.For<IMember>();
        member.Id.Returns(id);
        member.UpdateDate.Returns(updated);
        _members.GetAll(Arg.Any<long>(), Arg.Any<int>(), out Arg.Any<long>(), Arg.Any<string>(), Arg.Any<Direction>(), Arg.Any<bool>(), Arg.Any<string?>(), Arg.Any<string>())
            .Returns(call =>
            {
                call[2] = 1L;
                return call.ArgAt<long>(0) == 0 ? [member] : [];
            });
    }

    /// <summary>Documents, blueprints and members are all read, documents in the order they were made.</summary>
    [Fact]
    public void Reads_documents_blueprints_and_members()
    {
        Documents(Document(1), Document(2), Document(3));
        IContent[] blueprints = [Document(50)];
        _content.GetBlueprintsForContentTypes().Returns(blueprints);
        Member(70, ["avatar"]);
        var seen = new List<int>();
        var progress = new List<(int, int)>();

        Reader().ReadAll(content => seen.Add(content.Id), (done, total) => progress.Add((done, total)), CancellationToken.None);

        Assert.Equal([1, 2, 3, 50, 70], seen.Order());
        Assert.Equal("id", _ordering?.OrderBy, ignoreCase: true);
        Assert.Equal(Direction.Ascending, _ordering?.Direction);
        // Two to a page, last page first; then the member, counted on from the documents.
        Assert.Equal([(0, 3), (1, 3), (3, 3), (3, 4), (4, 4)], progress);
    }

    /// <summary>
    /// A site can have a hundred thousand members that hold nothing but a login. With no property of the
    /// site's own there is nothing to find in them, so they are not read.
    /// </summary>
    [Fact]
    public void Leaves_members_alone_when_their_types_hold_nothing()
    {
        Documents(Document(1));
        Member(70, [Constants.Conventions.Member.Comments]);
        var seen = new List<int>();

        Reader().ReadAll(content => seen.Add(content.Id), (_, _) => { }, CancellationToken.None);

        Assert.Equal([1], seen);
    }

    /// <summary>Since a time, documents and members come last changed first and stop there; blueprints, of which there are few, all come.</summary>
    [Fact]
    public void Reads_only_what_changed_since()
    {
        var since = new DateTime(2026, 12, 28, 8, 0, 0, DateTimeKind.Utc);
        Documents(Document(1, DateTime.SpecifyKind(since.AddMinutes(1), DateTimeKind.Unspecified)), Document(2, since), Document(3, since.AddMinutes(-1)), Document(4, since.AddDays(-1)));
        IContent[] blueprints = [Document(50)];
        _content.GetBlueprintsForContentTypes().Returns(blueprints);
        Member(70, ["avatar"], since.AddDays(-1));
        var seen = new List<int>();

        Reader().ReadSince(since, content => seen.Add(content.Id), CancellationToken.None);

        Assert.Equal([1, 2, 50], seen.Order());
        Assert.Equal("updateDate", _ordering?.OrderBy);
        Assert.Equal(Direction.Descending, _ordering?.Direction);
    }
}
