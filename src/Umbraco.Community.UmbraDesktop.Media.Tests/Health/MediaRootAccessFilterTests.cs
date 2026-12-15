using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Routing;
using NSubstitute;
using Umbraco.Cms.Core.Cache;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Models.Entities;
using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;
using Umbraco.Community.UmbraDesktop.Media.Health.Api;
using Xunit;

namespace Umbraco.Community.UmbraDesktop.Media.Tests.Health;

/// <summary>
/// Media Health reads the whole library in one check and stores one result for everyone, so it is
/// for people who may see the whole library. A user kept to part of it by a media start node would
/// otherwise get every item's name, folder and file address, including the parts Umbraco hides.
/// </summary>
public class MediaRootAccessFilterTests
{
    /// <summary>A media folder some users are kept to.</summary>
    private const int Marketing = 1234;

    /// <summary>
    /// Runs the filter for a signed-in user and says whether the action ran.
    /// </summary>
    /// <param name="user">Who is signed in, or null for nobody.</param>
    /// <returns>Whether the action ran, and the result the filter set instead.</returns>
    private static async Task<(bool Ran, IActionResult? Result)> Run(IUser? user)
    {
        var security = Substitute.For<IBackOfficeSecurity>();
        security.CurrentUser.Returns(user);
        var accessor = Substitute.For<IBackOfficeSecurityAccessor>();
        accessor.BackOfficeSecurity.Returns(security);
        var entities = Substitute.For<IEntityService>();
        entities.GetAllPaths(UmbracoObjectTypes.Media, Arg.Any<int[]>())
            .Returns(call => ((int[])call[1]).Select(id => new TreeEntityPath { Id = id, Path = $"-1,{id}" }));

        var filter = new MediaRootAccessFilter(accessor, entities, AppCaches.NoCache);
        var context = new ActionExecutingContext(
            new ActionContext(new DefaultHttpContext(), new RouteData(), new ActionDescriptor()),
            [],
            new Dictionary<string, object?>(),
            controller: new object());
        var ran = false;
        await filter.OnActionExecutionAsync(context, () =>
        {
            ran = true;
            return Task.FromResult(new ActionExecutedContext(context, [], controller: new object()));
        });
        return (ran, context.Result);
    }

    /// <summary>A user, with the start nodes given to them and their groups.</summary>
    /// <param name="own">Their own media start nodes.</param>
    /// <param name="group">Their one group's media start node, or null for none.</param>
    /// <returns>The user.</returns>
    private static IUser User(int[] own, int? group)
    {
        var userGroup = Substitute.For<IReadOnlyUserGroup>();
        userGroup.StartMediaId.Returns(group);
        var user = Substitute.For<IUser>();
        user.Id.Returns(42);
        user.StartMediaIds.Returns(own);
        user.Groups.Returns([userGroup]);
        return user;
    }

    /// <summary>Somebody whose group starts at the root sees the whole library, and may use it.</summary>
    [Fact]
    public async Task Lets_a_user_with_the_whole_library_through()
    {
        var (ran, result) = await Run(User([], group: -1));

        Assert.True(ran);
        Assert.Null(result);
    }

    /// <summary>Somebody kept to one folder is refused, with a 403 the window can explain.</summary>
    [Fact]
    public async Task Refuses_a_user_kept_to_part_of_the_library()
    {
        var (ran, result) = await Run(User([Marketing], group: null));

        Assert.False(ran);
        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsAssignableFrom<IStatusCodeActionResult>(result).StatusCode);
    }

    /// <summary>With nobody signed in there is nobody to let through.</summary>
    [Fact]
    public async Task Refuses_when_nobody_is_signed_in()
    {
        var (ran, result) = await Run(null);

        Assert.False(ran);
        Assert.Equal(StatusCodes.Status403Forbidden, Assert.IsAssignableFrom<IStatusCodeActionResult>(result).StatusCode);
    }

    /// <summary>Every action of Media Health is behind the filter, so none can be missed.</summary>
    [Fact]
    public void Guards_the_whole_media_health_controller()
    {
        var filters = typeof(MediaHealthController).GetCustomAttributes<TypeFilterAttribute>(inherit: false);

        Assert.Contains(filters, filter => filter.ImplementationType == typeof(MediaRootAccessFilter));
    }
}
