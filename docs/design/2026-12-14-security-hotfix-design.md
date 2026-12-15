# Security hotfix: dialog text, proxy answers, Media Health access (2026-12-14)

A security review of 17.5.0, 18.0.0 and 19.0.0 found ways for a less trusted party to run script in
a backoffice user's session, and two problems in Media Health. This patch fixes the ones that are
small and certain, on every supported line. The review itself is kept privately; this note records
what changed and why.

## 1. Confirm dialogs take a template, never a filled-in string

Core's `umbConfirmModal` renders a string `content` through `localize.htmlString`, which is
`unsafeHTML` and escapes only the arguments passed to it separately. Five of our dialogs filled a
name into the sentence first (`localize.string`, `term`, `termOrDefault`, `say`, a template literal)
and passed the result as a string, so the name was parsed as markup:

| Dialog | Name in it, chosen by |
|---|---|
| Media Manager, Delete on a tree folder | the folder's, any Media editor |
| Arcade, Remove score and Reset name | the player's display name, any desktop user |
| Media item, Replace file, save first | the item's, any Media editor |
| Services.Media, overwrite a changed item | the item's, any Media editor |
| Desktop, stop a window's work | an app's progress caption; Transfers names items and folders |

Each now passes a template: `` html`${this.localize.htmlString('#key', name)}` `` for core's term,
the way core's own Trash action does, or `` html`${sentence}` `` for our own words. Lit escapes the
text binding. The connection-removal dialog has the same shape but only Settings users name a
connection, so it is not changed in a hotfix.

Tests render each dialog's `content` the way core's confirm does (a string through `unsafeHTML`, a
template as it is) and count `<img>` elements, with a name that is markup. Counting, because a
failing equality on an element hangs the runner. Core's confirm element is not exported, so the
helper (`confirm-content.test-helper.ts`, one copy per package) repeats its one branch.

The rule is in `CLAUDE.md` and in `docs/developer/desktop-apps.md` §8 for app authors, since any
add-on that calls `umbConfirmModal` can make the same mistake.

## 2. The connection proxy's answers are inert

`ConnectionProxyController` wrote the connected instance's answer back with its own content type,
from this instance's origin. A connected instance is somebody else's server and may be compromised;
an HTML or SVG answer would have been this instance speaking, to anyone sent to that URL.

Now JSON, problem details and plain text keep their type, which is everything the management API
answers with. Anything else goes out as `application/octet-stream` with
`Content-Disposition: attachment`. Every answer carries `X-Content-Type-Options: nosniff` and
`Content-Security-Policy: sandbox; default-src 'none'`. None of these change the remote viewer's own
fetch calls, which never render a response.

The remote content viewer gets further hardening in a later patch.

## 3. Media Health is for people who may see the whole library

A check reads every item with no user in it and stores one result for everyone. The Media section
policy knows nothing of start nodes, so a user kept to one folder could read every item's name,
folder and file address. `MediaRootAccessFilter`, on the whole controller, answers 403 unless the
user's calculated media start nodes include the root. A filter on the controller rather than a check
per action, so an action added later is covered. Core's `HasMediaRootAccess` is internal in 17.6, so
the filter uses the public `CalculateMediaStartNodeIds`, which is what that method reads.

The window shows a refusal as its own phase, `denied`: the start view says checking needs access to
the whole library and greys **Check my media library**, rather than inviting a check that fails.

## 4. Orphaned files start unticked

"Orphaned" means no media item owns the file. Core also stores a document's or member's upload and
image cropper files in the media file system, with the same path shape, and Umbraco Forms keeps its
attachments there, so some orphans are in use. Deleting them is permanent. Until the check counts
those owners too, **Orphaned files** starts unticked in Clean up and the sheet no longer says no item
uses them.

**Not fixed here: the owned set.** Building it from every upload and image cropper property, across
documents, members, media and elements, and leaving `forms/` alone, is the real fix and needs its
own design.

## Left for later

The rest of the review's findings are tracked privately and land in later patches, each with its own
note once it ships.
