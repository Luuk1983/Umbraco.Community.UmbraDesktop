using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Umbraco.Cms.Core;
using Umbraco.Cms.Core.Cache;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Security;
using Umbraco.Cms.Core.Services;

namespace Umbraco.Community.UmbraDesktop.Media.Health.Api;

/// <summary>
/// Lets an action run only for someone who may see the whole media library, and answers 403 to
/// everyone else.
/// </summary>
/// <remarks>
/// <para>
/// Media Health reads the whole library in one check, with no user in it, and stores one result for
/// everyone: every item's name, folder and file address, and every file on disk that no item owns.
/// The Media section policy only says someone has the section. It knows nothing of media start
/// nodes, so a user kept to one folder would get the names and file addresses of everything Umbraco
/// hides from them, and media files are served to anyone who has the address. Core checks start
/// nodes on its own media endpoints; this is the same check for a tool that is about the whole library.
/// </para>
/// <para>
/// A filter on the controller rather than a check in each action, so an action added later is
/// covered without anyone remembering to. A 403, like the admin policy on deleting, so the window can
/// say why rather than look broken.
/// </para>
/// </remarks>
/// <param name="securityAccessor">Who is signed in.</param>
/// <param name="entityService">Umbraco's entity service, which resolves start nodes to paths.</param>
/// <param name="appCaches">Umbraco's caches, where it keeps a user's calculated start nodes.</param>
public sealed class MediaRootAccessFilter(IBackOfficeSecurityAccessor securityAccessor, IEntityService entityService, AppCaches appCaches) : IAsyncActionFilter
{
    /// <inheritdoc />
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var user = securityAccessor.BackOfficeSecurity?.CurrentUser;
        // Core's own HasMediaRootAccess is internal; it amounts to the user's calculated start nodes,
        // their own and their groups', including the root.
        if (user?.CalculateMediaStartNodeIds(entityService, appCaches) is not { } startNodes || !startNodes.Contains(Constants.System.Root))
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Title = "Media Health needs access to the whole media library.",
                Status = StatusCodes.Status403Forbidden,
            })
            {
                StatusCode = StatusCodes.Status403Forbidden,
            };
            return;
        }

        await next();
    }
}
