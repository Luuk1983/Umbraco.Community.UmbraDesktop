# Security policy

## Supported versions

UmbraDesktop's version follows the Umbraco major it runs on, and each major has its own branch.
Security fixes ship as a patch release on every major that is still maintained.

| Version | Umbraco | Supported |
|---|---|---|
| 19.x | 19 | Yes |
| 18.x | 18 | Yes |
| 17.x | 17 | Yes |
| Older | | No |

Fixes go into the latest minor of each supported major only, so update to that first. This covers
every package released from this repository: the desktop, its add-ons (Entertainment, Accessories,
Media) and the service packages they depend on.

## Reporting a vulnerability

Do not open a public issue. Report it privately instead:

1. Open the repository's [Security tab](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/security).
2. Select **Report a vulnerability**.
3. Describe what someone could do, on which version, and how to reproduce it.

The report is visible only to the maintainer until an advisory is published.

A vulnerability in Umbraco CMS itself, rather than in UmbraDesktop, goes to Umbraco through
[their own security policy](https://github.com/umbraco/Umbraco-CMS/security/policy).

## What happens next

UmbraDesktop is maintained by one person in their own time, so these are targets, not promises:

- An answer within 7 days, saying whether the report is confirmed.
- For a confirmed vulnerability, a fixed release on every supported major, usually within 30 days.
  A fix that needs a larger change can take longer, and you will hear why.
- You are kept informed along the way and credited in the advisory, unless you would rather not be.

## Disclosure

A fix is released first. Once the patched packages are on NuGet, a
[GitHub security advisory](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/security/advisories)
is published with the details. GitHub's advisory database feeds Dependabot and NuGet's vulnerability
warnings, so sites on an affected version are told.

Please keep the details to yourself until the advisory is published. If a fix is taking too long,
say so in the report and we will agree on a date.

## Software bill of materials

Every release on the
[Releases page](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/releases) has a CycloneDX
SBOM per package attached, as `<package id>.<version>.cdx.json`. It lists what the package brings with it, at the versions it was
built and tested against. That includes the JavaScript bundled inside it, which NuGet's dependency
list does not show: today only Fabric.js, in the Media add-on.
