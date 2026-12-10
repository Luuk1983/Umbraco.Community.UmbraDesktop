# Umbraco 19 rc5 and 19.0.0

Date: 2026-12-09 (rc5) and 2026-12-10 (19.0.0, §4). .NET SDK 11.0.100. Follows
[the rc2 doc](2026-11-27-umbraco-19-rc2-design.md). A verification pass, not a full test: build,
the automated tests, one boot and a short smoke run in a browser.

## 1. The move

- `UmbraDesktopUmbracoFloor` and every frontend's `@umbraco-cms/backoffice` pin: `19.0.0-rc5`. UUI
  stays at `2.2.1`: rc5's backoffice still asks for `^2.2.1`.
- **Microsoft packages to 11.0.1.** rc5's "bump dependencies to latest patch versions" makes
  `Umbraco.Cms.Api.Common` require `Microsoft.AspNetCore.OpenApi >= 11.0.1` and
  `Umbraco.Cms.Persistence.EFCore` require EF Core `11.0.1`. Left at 11.0.0, restore fails on a
  downgrade (NU1605) in every project. `Microsoft.AspNetCore.OpenApi`,
  `Microsoft.EntityFrameworkCore.Design` and `Microsoft.EntityFrameworkCore.Sqlite` move to 11.0.1.
- Test instance: Advanced Permissions to `19.0.0-rc.2` (it requires rc3 or later). The floating
  packages now resolve to Workflow rc3, uSync rc3, Commerce rc.2, Deploy rc2, Engage rc2. The starter
  kit, Forms, UI Builder, Automate and Umbraco.AI have nothing newer than rc1 and allow rc5.
- The docs that name the floor say rc5.

## 2. What changed in core between rc2 and rc5

48 commits, nearly all server fixes (search, ModelsBuilder caches, publishing, validation, Delivery
API, output caching) and the Tiptap 3.35.1 update. None touches anything we call. The ones worth a
look:

| Change | Does it affect us |
|---|---|
| Patch bump of the Microsoft dependencies to 11.0.1 | Yes, see §1 |
| ImageSharp 4.1.4 for security fixes | No: we reference no ImageSharp. `AppIconSetFactory` only builds resizer URLs |
| Search abstractions get cancellation tokens (#24980) | No: we implement no search provider |
| Basic Auth reloads cross-site navigations so the SameSite=Strict cookie is sent (#25014) | No: the desktop never navigates across sites |

`tsc` against the rc5 backoffice confirms nothing we import moved.

## 3. Checked

- `pnpm run build` and `pnpm test` in all six packages against the rc5 backoffice: host 3267,
  Services.Arcade 208, Services.Media 375, Entertainment 684, Accessories 459, Media 1066 passed. One
  Media test (`redact.test.ts`, the blur timing limit of 700 ms) failed once at 780 ms while the C#
  tests ran beside it, and passed three out of three on its own. Load, not rc5.
- The four C# test projects on .NET 11: 307, 33, 87 and 115 passed. The counts match rc2.
- The test instance on a copy of the rc2 database, so the boot also ran the rc2 to rc5 upgrade. The
  unattended upgrade completed and the log has no warning or error.
- Headless Chrome signed in, the welcome wizard went through to the end, and the launcher listed every
  app, add-ons included. Each of these opened in a window and rendered: Content, Document Types,
  Forms, Engage, Workflow, Settings, Help, the Media Manager, Sticky Notes and the Arcade. The last
  three call our own server code.

**Workflow's SignalR hub answers 404 on the boot that runs the upgrade.** Every backoffice window
logs `WorkflowHub/negotiate` 404. After a restart, with no upgrade to run, the hub connects and the
console is clean. That is the same pattern as uSync's hub in the beta doc, and not a desktop bug.

**Commerce has no tile because of the data, not rc5.** Its section registers (`commerce`), but the
database's admin group has never had it. Grant the section to see it.

Not covered: the lock screen, drag and drop, themes other than the default, and the add-ons' own
features past opening them.

## 4. 19.0.0

Umbraco 19.0.0 is rc5 with the version number changed: one commit between the two tags. It asks for
the same Microsoft 11.0.1 packages and UUI `^2.2.1`.

### 4.1 The move

- `UmbraDesktopUmbracoFloor` is the stable `19.0.0`, which closes the floor's `TODO(19.0.0)`: no site
  resolves to a prerelease of the host any more. Every frontend's `@umbraco-cms/backoffice` pin is
  `19.0.0`.
- Everything that described 19 as a prerelease now describes the stable line: CLAUDE.md, RELEASE.md
  (the "Until Umbraco 19.0.0 ships" rules became one paragraph of history), the installation guide
  (a plain `dotnet add package`, no `--version "19.*-*"`), the add-ons' "Umbraco 19.0.0 or later"
  lines (two still said rc2), the service packages' example ranges (`[19.0.0, …]`), the build
  action's SDK comment and the CI job's `^19.0.0` (it was `^19.0.0-0` because `@19` matched nothing).
- Test instance: Advanced Permissions to `19.0.0-rc.3`. **Workflow and Engage are pinned** to rc3 and
  rc2: their 19.0.0 went up on NuGet the same day without the 19.0.0 of packages they depend on
  (`Umbraco.Analytics.UI` for both, `Umbraco.Engage.StaticAssets` for Engage), so floating to them
  fails restore. Float them again once those are out. This touches the test instance only.

### 4.2 Removed and deprecated APIs

- **C#:** every shipped project builds in Release, where warnings are errors, with no warning at all,
  so nothing calls an obsolete member. Three comments said an old overload "goes in 19" (the short
  `SearchChildrenAsync`, the token-less `RunJobAsync`, `AddUmbracoDbContext` without
  `shareUmbracoConnection`). Each is gone in 19, checked in its source, and the comments now say so.
- **TypeScript:** a scan of every package with TypeScript's own deprecation diagnostics found one
  Umbraco API: the media tree item's `mediaType`, which 19 deprecates for removal in 20 in favour of
  `contentType`. The other hits are browser APIs (`navigator.platform`, `execCommand`,
  `DOMMatrix.transformPoint`) with nothing to do with 19. One comment named a removed
  `requestThumbnailUrls` as merely deprecated, and now says it is gone.

**The scan found a bug of ours.** Core 19 maps a tree item with one type object under both names and
its tree item reads `contentType` first. The Media add-on's folder tree gives a place that is not a
folder the default list view as its collection, which is what puts core's collection badge on it and
opens it as a virtual folder (Media places design §19), but it wrote that only to `mediaType`. On 19
such a place kept an empty `contentType.collection` and lost the badge. `placesOf` now writes both,
the repository reads the type `contentType` first as core does, and a test pins it. Not seen in a
browser: the test database has no place that is not a folder.

### 4.3 Checked

- All six frontends against the 19.0.0 backoffice: 3267, 208, 375, 684, 459 and 1067 tests passed
  (the extra Media one is §4.2's).
- The four C# test projects: 307, 33, 87 and 115 passed.
- The test instance on the rc5 database, so the boot ran the rc5 to 19.0.0 upgrade: completed, and the
  log's one warning is Commerce's node lease at startup. Headless Chrome opened the same ten apps as in
  §3, all rendered. Workflow's hub answered 404 on the upgrade boot only, as in §3, and was clean
  after a restart.
