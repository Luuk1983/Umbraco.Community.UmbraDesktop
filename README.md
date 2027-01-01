![UmbraDesktop](src/Umbraco.Community.UmbraDesktop/Package-image_128_128.png)

# UmbraDesktop

A desktop for the Umbraco backoffice. Open your sections and tools as real windows, and work in several of them side by side.

[![NuGet](https://img.shields.io/nuget/v/Umbraco.Community.UmbraDesktop)](https://www.nuget.org/packages/Umbraco.Community.UmbraDesktop) [![NuGet Downloads](https://img.shields.io/nuget/dt/Umbraco.Community.UmbraDesktop)](https://www.nuget.org/packages/Umbraco.Community.UmbraDesktop) [![License](https://img.shields.io/github/license/Luuk1983/Umbraco.Community.UmbraDesktop)](LICENSE)

![The UmbraDesktop desktop: the content editor showing a list of products and the media library showing their images, open side by side as two overlapping windows, the site's name written large in the top right corner of the wallpaper, and a taskbar along the bottom with a button for each window.](docs/screenshots/hero.png)

The Umbraco backoffice shows you one thing at a time. That is fine for editing one page, and it fights you the moment two things belong together: a page and the media it uses, an editor and the page it renders, a setting and the thing it affects.

UmbraDesktop turns the backoffice into a desktop. A launcher opens your sections and tools as windows you can move, resize and snap next to each other. Inside each window is the backoffice you already know, with the same trees, editors and shortcuts, so there is nothing new to learn and nothing to set up beyond one permission.

## What you get

- **Real windows, side by side.** Drag, resize, maximise, or snap two windows into halves. [Windows](docs/user/windows/README.md)
- **A warning before you overwrite someone.** Plain Umbraco lets the second save win silently; the desktop tells you, and never throws away unsaved work without asking. [Overwrite protection](docs/user/windows/overwrite-protection.md)
- **Your page beside its editor.** A live preview that reloads on every save, headless sites included, the document's Info, and what changed since an older version. [Live preview](docs/user/windows/live-preview.md), [Views beside the editor](docs/user/windows/views-beside-the-editor.md), [Compare](docs/user/windows/compare.md)
- **A launcher that fits how you work.** Apps grouped by what they do, pinned to the taskbar, arranged the way you like. [Launcher](docs/user/launcher/README.md)
- **Five themes.** Umbraco, Umbraco 4, macOS, Windows 11 and Windows 98, each with a wallpaper to match. [Appearance](docs/user/appearance/README.md)
- **It follows you.** Your settings live on your Umbraco account, and your windows come back after a reload. [Settings](docs/user/settings/README.md)
- **It knows your packages.** Forms, Deploy, Workflow, Commerce and the rest get proper apps, and Umbraco AI's chat sits in a window beside your pages. [Apps](docs/user/apps/README.md)
- **Help on the desktop.** The documentation for the version you run, for the desktop and its add-ons, in a window of its own. [Help](docs/user/apps/help.md)
- **Built to be extended.** Your own package can add apps, tiles, launcher groups and themes. [Developer guide](docs/developer/README.md)

![A content editor window with the rendered page docked beside it in the same window, and the Preview button in its path shown as pressed.](docs/screenshots/live-preview.png)

## Make it yours

Pick the chrome you like working in. A theme restyles the launcher, the taskbar and the window frames, and leaves the backoffice inside the windows alone.

![The same desktop in all five themes: Umbraco, Umbraco 4, macOS, Windows 11 and Windows 98, each over the wallpaper it brings.](docs/screenshots/theme-gallery.png)

## Get started

UmbraDesktop's version follows Umbraco's, so install the release with your site's major. On the newest stable Umbraco this is all it takes; for an older major or a prerelease, [Installation](docs/user/getting-started/installation.md) has the command.

```bash
dotnet add package Umbraco.Community.UmbraDesktop
```

Then give a user group access to the **Desktop** section, under **Settings** > **User Groups**, and have its users sign out and back in. That step is required: until it is done, nothing appears. After it, the desktop icon shows in the backoffice header, top right.

UmbraDesktop grants no access of its own. A user only sees apps for the sections they could already reach.

[Installation](docs/user/getting-started/installation.md) has the details, and [First steps](docs/user/getting-started/first-steps.md) shows you around.

## Add-ons

Optional packages, each adding apps to the desktop. The desktop is unchanged without them. Its [Add-ons](docs/user/apps/add-ons.md) app lists them, and anyone else's from the Umbraco Marketplace, with what to send to whoever builds your site.

- [`Umbraco.Community.UmbraDesktop.Accessories`](https://www.nuget.org/packages/Umbraco.Community.UmbraDesktop.Accessories): the tools Windows kept under Accessories. Notepad and Paint that edit files in your media library, Sticky Notes of your own and shared with your team, Calculator, Character Map, Clock, a screen saver, Disk Cleanup and System Information.
- [`Umbraco.Community.UmbraDesktop.Entertainment`](https://www.nuget.org/packages/Umbraco.Community.UmbraDesktop.Entertainment): Minesweeper, Snake and Solitaire, and umbraCoffee, the community's monthly live show.
- [`Umbraco.Community.UmbraDesktop.Media`](https://www.nuget.org/packages/Umbraco.Community.UmbraDesktop.Media): your media library in desktop windows, one folder per window, with dragging between them, copy and paste, files from your computer and undo, on top of everything the Media section does; and an Image Editor that crops, adjusts, marks up, redacts and resizes images and saves them back or as a copy.

## Documentation

- The [user guide](docs/user/README.md) covers installing, using and setting up the desktop, one short page per feature.
- The [developer guide](docs/developer/README.md) explains how it works and how to extend it from your own package.

## License

- UmbraDesktop, the Entertainment and Accessories add-ons and the service packages: [Mozilla Public License 2.0](LICENSE). Free to use and to build on, client sites and add-ons of your own included. Pass on a changed copy of these packages' files and you pass on the changes too.
- The Media add-on: [FSL-1.1-MIT](src/Umbraco.Community.UmbraDesktop.Media/LICENSE.md). Free to use, client sites included, but not in a product that competes with it. Each version becomes MIT two years after its release.
- Every release before this change, and all code contributed before it, stays available under [MIT](licenses/MIT.txt).

[Contributing](CONTRIBUTING.md) says which licence a contribution comes under.
