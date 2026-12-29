# Media Cleanup: never list a file or item that is in use (2026-12-28)

Issues #221, #222 and #228, for a patch on every supported line: 17.5.3, 18.0.3 and 19.0.3. Builds on
`2026-10-26-media-health-design.md` §15 and replaces the open end in
`2026-12-14-security-hotfix-design.md` §4.

Status: approved 2026-12-28 and built on 17 the same day (§8). The two cases #228 does not mention, trashed media and uploads inside
blocks, are reproduced on running sites (§1.1). The rest is read in Umbraco's source at 17.6.0 and 19.0.0.

## 1. What is wrong

Media Cleanup asks two questions with too little information.

**Which files does nothing own?** Only media items count as owners today. Deleting an orphaned file is
permanent, so each of these is a possible data loss:

- Files in an Upload or Image Cropper property on a document or member (#228).
- The same files inside a block. Umbraco stores uploads inside Block List, Block Grid and rich text
  blocks. The fix #228 proposes looks at a property's own editor, so it would miss these.
- Files of trashed media. With `EnableMediaRecycleBinProtection`, Umbraco renames a trashed item's file
  to `photo.deleted.jpg` and leaves the stored value at `photo.jpg`. The setting is off by default in
  17 and on in 18 and 19. The check looks for the stored name, so the renamed file reads as orphaned,
  including the files of items our own Clean up has just trashed. Deleting one breaks Restore.
- Files on a document blueprint, and Umbraco Forms attachments under `forms/`.

**Which items does no page use?** Only Umbraco's `umbMedia` relations count today. They miss editors
that report no references (#222), and they include pages in the recycle bin (#221). A wrong answer
here is recoverable, because the item goes to the recycle bin.

### 1.1 Reproduced on 2026-12-28

Through the same API the window uses, with the released code of 19.0.2 and 17.5.2.

- **Trashed media, Umbraco 19.0.0, default settings.** Two images uploaded: neither listed. Both trashed:
  both files renamed to `.deleted.png`, both listed as orphaned. One deleted through Media Health, then
  both restored. Umbraco answers 200 for both, but the deleted one's file answers 404 and the other's 200.
- **Upload inside a Block List, Umbraco 17.7.1.** A published page with one file in an Upload property and
  one in a block. Both listed as orphaned. The block's file deleted: the page is still published and still
  names it, and its address answers 404.

In both, the re-check at the moment of deleting let the file through.

## 2. Goals

- A file or item named anywhere in current content is never listed as orphaned or unused.
- A page in the recycle bin does not keep an item in use, but does keep its own uploaded files.
- When in doubt, count it as in use.
- Still nothing until someone presses **Check**, and no raw SQL.

Not in this patch: use outside content (templates, CSS, package settings, links from other sites). The
user guide already says those are not seen. (§9 and §11 added all but the last.)

## 3. Approaches

| | How | Trade-off |
|---|---|---|
| **A. Search the text of all content (proposed)** | One pass over all content. Every stored value is searched for media keys and media file paths. The answer feeds both questions. | Reads every page, so a check takes longer. Covers blocks, package editors and hand-typed paths without knowing any of them. |
| B. Read per editor | Collect upload fields as #228 describes, and add a walk through each block editor. | Reads as much as A, and misses every editor we do not know. A miss can delete a file in use. |
| C. SQL on the property table | One text query. | Fastest, but goes around Umbraco's services and needs two database dialects. #222 already ruled it out. |

A is proposed because B costs the same read and fails in the dangerous direction.

## 4. The check

**Order.** Media library, then content, then disk, as now with content added in the middle.

**What is read.** All documents (recycle bin included), document blueprints, and members when a member
type has properties. On 18 and 19 also the Library's elements. Both the draft and the published value
of each property, a page of 100 at a time.

Pages are read from the last to the first, oldest content first in the list. An item deleted during the
read moves every later one up by one; read front to back, one of them would slip into a page already
read, and its file would be listed as orphaned. The media library is now read the same way.

**What is searched for.** `MediaMentions`, free of Umbraco types and tested on its own, takes a text
and gives:

- media keys: GUIDs with or without dashes, which includes `umb://media/` UDIs. Only keys of media in
  the library are kept;
- file paths under the media folder's address. A path is compared from the start of the mention with a
  known file, so the search never has to guess where a file name ends. The text is decoded first
  (JSON `\u` escapes, HTML entities, `%20`), and case is ignored.

**Usage (#221, #222).** Each mention becomes a page-to-item relation beside Umbraco's own. Relations
from anything in the recycle bin are dropped, from both sources. `MediaUsageClassifier` then runs
unchanged, so its folder rule gets the same filter: a folder picked only by a trashed page does not
make its files used.

**Owned files (#228).** A file is owned when a media item stores it, or when any content that was read
mentions it, trashed content included. A trashed media item owns both `photo.jpg` and
`photo.deleted.jpg`, whatever the setting is now, since it may have been switched since. The disk scan
skips `forms/`. (Replaced by the folder rule in §9.)

**Progress.** The step "finding which pages use them" gets its own phase and count, since it is now the
long one.

## 5. The delete

- Only files in the last finished check's orphan list can be deleted. Anything else in the request is
  skipped. Today the server accepts any path an administrator sends.
- The re-check stops reading the whole library. Everything owned at the time of the check is already off
  the list, so only something saved since can have claimed a file. It reads content and media newest
  first and stops at the check's start time, less one hour for servers whose clocks differ.
- **The update clears stored results.** A list made by an older version can name files in use, and the
  re-check above trusts the list. A migration removes the stored checks, so Media Cleanup asks for a new
  check after the update. What people marked as **Keep** stays.
- **Orphaned files** stays unticked in Clean up. It is still the one thing that cannot be undone.

## 6. Two differences from the issues

**Old versions do not count (#228 says "across all versions").** Reading them multiplies the work by the
number of versions kept. Umbraco itself deletes a file when an upload field gets a new one, so most old
versions have already lost theirs. The exception is a block with an upload that was removed from a
page: its file stays on disk, only an old version names it, and Media Cleanup will list it as orphaned.
Rolling back to that version after a clean-up brings the block back without its file. The user guide
will say so.

**No list of editors that report no references (#222, part B).** The text search finds what those editors
store, so the line would warn about items that are no longer missed. What stays invisible is use outside
content, which such a list would not name either.

## 7. Building and checking it

Tests first, each seen failing:

1. Both cases of §1.1 as tests. After the fix, the same two runs again on running sites.
2. `MediaMentions`: every key form, paths in rich text and nested block JSON, encoded names, a path that
   is the start of a longer one.
3. The reader: used only by a trashed page, a folder picked only by a trashed page, an upload on a
   trashed page, a blueprint, a member, trashed media under both names.
4. The deleter: a path outside the list, and a file claimed after the check.
5. The migration on SQL Server and SQLite: results gone, keeps still there.

**Speed is the open risk.** Measure a check on 10,000 pages with block content before release: time, and
memory at its peak. If a check that size takes more than five minutes, come back to this design before
shipping.

Docs: the user guide's **Unused items**, **Orphaned files**, **Clean up** and "What the check reads". No
README, marketplace or screenshot change.

**Release.** Built on 17 and merged up. The Library pass is added on 18. The three versions are released
together.

## 8. As built (2026-12-28, on 17)

- `MediaMentions` keeps the text after each mention of the media folder and finds a file by binary search
  over those texts. `UmbracoContentReader` is the one place that decides what counts as content, so the
  Library on 18 and 19 is added there. `UmbracoPages` holds the two ways of reading a long list.
- `MediaFilesInUse` replaces the plain set of owned paths in the check, the disk scan and the delete.
- A new check phase `Content`. The store lists the phases a check runs in; one missing there is taken
  for a stopped check, so a test covers it.
- The migration is `ClearResults`, one per database provider.
- The window's texts no longer say a page's upload or a form's attachment may still use an orphaned file. §9 changes
  them again.

**Checked on running sites**, 17.7.1 and 19.0.0 (the same patch applied to 19), through the API: both
cases of §1.1, uploads on a page in the bin, a form attachment, a real orphan, items named by key and by
path (#222), an item only a page in the bin uses (#221), a file claimed after the check, and a delete that
names files in use. Everything as designed on both. Updating cleared the stored result on SQL Server.

**Speed.** 10,000 pages with eight blocks each, about 11,000 characters in the draft and as much in the
published version, on LocalDB: 9 seconds, and about 100 MB more memory. Umbraco kept answering within
50 ms. Members were not measured.

**The Library, on 18 and 19.** `UmbracoContentReader` also reads the Library's elements, the recycle bin
included. A page shows an element without holding its values, so an image picked in one is named nowhere
else. An element counts whether or not a page shows it.

- `IElementService` has no way to list its elements on 18 (paging came to its interface in 19), so they are
  listed as light rows by `IEntityService` and loaded by key. The code is the same on both versions.
- The entity service cannot order by the last change. The re-check before a delete looks at every light row
  and loads only the elements that changed.

## 9. Use outside content, added the same day

Asked how complete the check is, a search through every table of the test site's database showed what §4
still missed:

- **Profile pictures.** Umbraco keeps them as loose files in `UserAvatars/`. They were listed as orphaned,
  also in the released versions.
- **Umbraco Engage** names its icons by number in its own tables. All 28 read as unused, 4 of them in use.
- **Commerce** keeps an image on payment and shipping methods and a logo on a store, **Workflow** an
  attachment on a request.
- **Our own** app icon and wallpapers, in Umbraco's key-value and user data stores.

A package can keep a reference anywhere, so this can never be complete. Three answers, by how bad a miss is:

**Files: only list what can be placed.** The scan looks only in folders named as Umbraco's media path
schemes name them: eight characters `a-z0-5`, a guid's 32 hexadecimals, or an old item's number.
Everything else is somebody else's and left alone, so a package nobody here knows is safe without a rule.
A name of only letters (`invoices`) or only digits (`2024`) counts only when the folder holds one file and
nothing else, as Umbraco's own do. The price: leftovers in other folders are no longer found, and a site
with a path scheme of its own gets no orphaned files. `UmbracoMediaFolders`.

**Items: read what can be read.** Umbraco's key-value and user data stores, whole, whichever package wrote
them. Engage's icons through its two icon pickers, whose keys are fixed in its install step and which start
in its folders. And a list of four known columns, skipped when absent. Another package with a table of its
own is one line in `UmbracoOutsideUseReader.Columns`. A folder that is merely named in a stored value does
not put its items to use; without that, a setting remembering the last folder would hide everything in it.
No raw SQL was a goal in §2. Reading those four columns breaks it on purpose: they are packages' own
tables, and a reference to each package's assemblies is worse.

**Words: say what was found, not what is true.** "No use found" replaces "nothing uses" and "no page uses".
A line over both lists says what the check cannot see, and the Clean up sheet says a package may still use
an item, and that an item in the recycle bin may disappear from the site.

Not chosen: an extension point where packages report their use. No package would use it on day one, and
the list covers the ones we know. It can be added on top of `IOutsideUseReader` when one asks.

## 10. What is checked?

One line cannot explain what the check sees, so **What is checked?** opens the Help app at the user guide's
section on it. The button is on the start screen, the overview, over the two lists and in the Clean up
sheet: wherever the window makes a claim that rests on the check. It is one element,
`umbradesktop-health-explain`, and uses the desktop's own `umbradesktop-open-help` event, so the text exists
once, in the guide, and opens in a window of its own while the list stays where it is.

Not chosen: a dialog with its own text, which would be a second copy to keep right, and an info popup
(#167), which is not built and is meant for a sentence or two.

Help falls back to a front page when a page or heading is gone, so a rename would break the button without
anyone noticing. The docs check now reads every constant whose name ends in `HELP_TARGET` and fails the
build when it names no published page or heading. That is the check #111 asks for, for all its help links.

## 11. Templates, stylesheets and scripts

Comparing with the other cleanup packages for current Umbraco versions (their code read on 2026-12-28, not
run) showed one that looks further than §9 did: uMediaOps also searches templates, stylesheets and scripts.
Our text search only needed the files.

- **What is read:** `.cshtml` under `Views` and `Pages`, and `.css`, `.js`, `.mjs`, `.html` and `.htm` in the web
  root, with what packages add to it. Through the site's own file providers, so it is what the site serves.
  Left out are the media folder and Umbraco's own `umbraco` folder. Settings files are not read: they can
  hold secrets.
- **A folder named in a template counts for everything in it**, since a template that names a folder shows
  what is in it. A folder named in a stored setting still does not (§9).
- **The re-check before a delete reads them all again.** A deploy can put any date on a file.
- **Not seen:** templates compiled into the site, a front end that runs elsewhere, an item named by its
  number, and an address put together from parts. The user guide says so.

Checked on 17.7.1: an item named by key in a template, one in a folder a template names, one in a stylesheet
and a loose file in a script are all in use, and all listed once those files are gone. A stylesheet deployed
after the check saves its file from the delete.

**Speed.** On the test site 1,574 files, 16 MB, in under a second, also right after a start. A check still
takes 8 seconds on 10,000 pages. A check pressed right after a start waits for Umbraco's background queue,
which starts a minute later and runs one thing at a time. One such check took two minutes; Umbraco's index
rebuild uses the same queue and most likely went first. That was so before this patch.
