# Security hardening: reporting, scanning, pinned actions and SBOMs (2026-12-21)

Prompted by Sam Mullins's article on the EU Cyber Resilience Act and open source
(sammullins.co.uk, 20 December 2026), which maps the Act's vulnerability-handling rules onto GitHub
features. UmbraDesktop is free and not monetised, so the Act most likely puts no duty on it (not legal
advice). The steps are worth taking anyway, for the people who install the packages, and because a
company that builds them into a product it sells has to check what it builds in.

## 1. What was done

Settings, switched on by the GitHub API on 2026-12-21 (RELEASE.md, "Security settings"):
private vulnerability reporting, Dependabot alerts and security updates, secret scanning with push
protection, CodeQL default setup, and on the `production` environment the owner as a required
reviewer plus a rule that only `v*` tags deploy.

Files: `SECURITY.md`, `.github/dependabot.yml`, every action pinned to a commit SHA, explicit
read-only permissions on CI, and an SBOM per package on every build (`tools/sbom`).

Left out: OpenSSF Scorecard and the Best Practices badge (a trust signal, little to fix that this
change does not already fix), and property-based tests (worth it for parsers, of which there are few).

## 2. The approval gate reverses an earlier decision

RELEASE.md recorded the empty `production` environment as deliberate: no reviewers, no branch rules,
so nothing holds up a hotfix. That was not read before the settings changed, and the owner was told
straight after. What changed the answer: prerelease tags are now pushed by Claude on request, and the
only thing between such a tag and nuget.org was the instruction not to publish. A required reviewer
enforces it. The tag rule keeps the part that mattered, since a hotfix branch can still be tagged.
The cost is one approval per tag. Removing the reviewer undoes it alone.

## 3. Dependabot updates actions only

Version updates for npm and NuGet would fight two existing decisions. Umbraco and the backoffice are
pinned to the floor on purpose, and each major has its own branch with changes flowing up by merge,
so the same bump made on three branches conflicts in the lock files at every merge-up. What ships
from npm is one package, Fabric.js, already held to a notices list by the Media build. Security
updates stay on for both ecosystems, through the repository setting rather than this file. Actions get
monthly grouped updates against `v17/main`, which is what keeps SHA pins from going stale.

## 4. The SBOM comes from the projects and the bundle

The article's warning held here before anything was tried: a generic SBOM action reads .NET
dependencies from lock files or build output only. CycloneDX's .NET tool reads the restored projects,
but its raw output was wrong in three ways, found by checking it against the packed nuspecs:

- It listed build-only references (`PrivateAssets="all"`: MinVer, SourceLink, EF Core's design tools,
  21 packages for Media) as required. `tools/sbom` reads them from each project and excludes them,
  which keeps packages they share with real dependencies (EF Core itself stays).
- It gave sibling projects version 1.0.0, because MinVer only versions a project when it builds.
  All packages ship off one tag, so the release's version is stamped on.
- It knows nothing about bundled JavaScript. The Media build already traces every module in its
  chunks for the licence check, so the same trace writes the packages to
  `obj/npm-bundled-components.json` (in `obj`, not the served output folder). That is what ships,
  where the lock file would also claim Lit, which the backoffice supplies.

After the fixes each SBOM's direct NuGet dependencies equal its nuspec's, for all six packages.
The step runs in `build-packages`, so every pull request writes them. A release keeps them on the run
and attaches them to the GitHub release when the owner made one; the attach is a separate job, the
only one with a token that can write, so no dependency's install script ever gets that token.

## 5. First triage (2026-12-21)

Switching the scanners on raised everything at once: 186 Dependabot alerts and 22 CodeQL findings.

Dependabot: every alert was build or test tooling. The two marked runtime were Fabric.js's optional
Node-only packages (canvas, jsdom), which the bundle never contains. `pnpm update` in all six packages
on `main` fixed 64. The other 122 come from exact pins and were dismissed as tolerable risk, each with
its parent named: the backoffice at the floor and its monaco-editor (dompurify, tiptap), the OpenAPI
client generator that comes in as the backoffice's peer (cross-spawn, js-yaml, semver), the test
runner's Chrome download (extract-zip, which has no fix at all, and basic-ftp), svgo (css-what), and
the test runner's dev server (esbuild, low). Overriding the backoffice's own dependencies was rejected
because the tests would no longer run against the floor.

CodeQL: 14 "missing CSRF token" warnings on Management API controllers were dismissed as won't fix.
The backoffice token is an httpOnly `__Host-` cookie with `SameSite=Strict`, and every core controller
has the same shape, so antiforgery is core's model. One log-forging warning was a false positive (the
key is logged only after it matched a registered key). The OpenAPI generator's certificate bypass and
three mockup build scripts are local tooling, never shipped. The three `ci.yml` permission warnings
are fixed by this change.

