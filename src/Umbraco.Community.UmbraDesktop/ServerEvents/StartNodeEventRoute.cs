using System.Reflection;
using Umbraco.Cms.Core.Models.ServerEvents;
using Umbraco.Cms.Core.ServerEvents;

namespace Umbraco.Community.UmbraDesktop.ServerEvents;

/// <summary>
/// Sends an event about a node to the people whose start nodes include it, as Umbraco does with its own.
/// </summary>
/// <remarks>
/// Umbraco 17.6.0, which this package is built against, sends events about documents to everybody who may
/// see documents. Later versions of 17 have a second call that is also told where the node is, and hold the
/// event back from people who have no access there. That call is looked up here by its shape, since it is
/// not there to compile against. Without it the event goes the way Umbraco's own does on that version.
/// Once the floor has the call, this class is one line and can go.
/// </remarks>
internal sealed class StartNodeEventRoute
{
    /// <summary>The property Umbraco reads the node's path from.</summary>
    private const string PathProperty = "EntityPath";

    private readonly MethodInfo? _send;
    private readonly Type? _contextType;
    private readonly PropertyInfo? _path;

    /// <summary>Looks the call up, once for every event that follows.</summary>
    /// <param name="routerType">The type of the router.</param>
    public StartNodeEventRoute(Type routerType)
    {
        foreach (var method in routerType.GetMethods().Where(method => method.Name == nameof(IServerEventRouter.RouteEventAsync)))
        {
            var parameters = method.GetParameters();
            if (parameters.Length != 2 || parameters[0].ParameterType != typeof(ServerEvent) || method.ReturnType != typeof(Task))
            {
                continue;
            }

            var contextType = parameters[1].ParameterType;
            var path = contextType.GetProperty(PathProperty);
            if (path?.PropertyType != typeof(string) || !path.CanWrite || contextType.GetConstructor(Type.EmptyTypes) is null)
            {
                continue;
            }

            (_send, _contextType, _path) = (method, contextType, path);
        }
    }

    /// <summary>Sends an event.</summary>
    /// <param name="router">Umbraco's sender of live events.</param>
    /// <param name="serverEvent">The event.</param>
    /// <param name="path">The path of the node it is about.</param>
    /// <returns>When it was sent.</returns>
    public Task SendAsync(IServerEventRouter router, ServerEvent serverEvent, string path)
    {
        if (_send is null || _contextType is null || _path is null)
        {
            return router.RouteEventAsync(serverEvent);
        }

        var context = Activator.CreateInstance(_contextType);
        _path.SetValue(context, path);
        return (Task)_send.Invoke(router, BindingFlags.DoNotWrapExceptions, null, [serverEvent, context], null)!;
    }
}
