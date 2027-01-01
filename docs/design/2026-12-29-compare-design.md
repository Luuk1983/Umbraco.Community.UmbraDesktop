# Compare - Design

> A pane beside a document that shows what is different between what you have in the editor and
> another version of the same page: an older version, the published one, your last save, or what a
> colleague just saved. The comparison itself only shows. What you can do with it depends on what you
> compare with: put an older version back in your editor, or combine a colleague's changes with yours.

- **Status:** Step 1 is built, and built again after using it: where §14 says something else than §3, §5, §6 or §13,
  §14 holds, and §15 over §14 for how the fields look. Steps 2 and 3 are not built. The four
  uncertain points were tried on a running 17.7.1 site first and hold (§9). Other facts about Umbraco are read in
  its source at 17.6.0
- **Date:** 2026-12-29
- **Branch:** `compare-versions`
- **Issues:** step 1 is [#246](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/issues/246), step 2 is
  [#38](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/issues/38), step 3 is
  [#31](https://github.com/Luuk1983/Umbraco.Community.UmbraDesktop/issues/31)
- **Builds on:** [attached windows](2026-09-27-attached-windows-design.md) and the
  [overwrite guard](2026-09-08-overwrite-guard-design.md). Replaces §10 of the latter
- **Mockup:** [`mockups/compare/fields.html`](mockups/compare/fields.html) for §15,
  [`mockups/compare/redesign.html`](mockups/compare/redesign.html) for §14,
  [`mockups/2026-12-29-compare.html`](mockups/2026-12-29-compare.html) for the first design and for step 2
- **Target:** `v17/main` first, then merged up

---

## 1. Why

Three questions an editor has are the same question: what is different?

- What did this page say before, and what changed since?
- What goes live if I publish this now?
- A colleague saved this page while I was in it. What did they change, and what would I overwrite?

Umbraco answers the first one in its Rollback dialog, and not well. It compares the raw stored data, so
a block list is a wall of JSON. It covers the editor, shows one language at a time, and compares with
the last save instead of with what is in the editor. To the second it only says that there are unpublished
changes, not which. The third it does not answer at all: our own notice says that somebody saved, not what.

**Goals**

- One pane, one way of showing a difference, for every source.
- Readable by an editor. Names and sentences, never stored data.
- Nothing is saved by the pane. Whatever it changes lands in the open editor, unsaved.

**Not goals**

- Merging inside a field. A field is taken whole.
- Showing the old page as it looked. That is Preview's kind of work, and it can come later.
- Replacing Umbraco's Rollback. It stays where it is.
- Comparing two different pages.

**It has failed if** it shows a difference that is not there, stays silent about one that is, or loses
text somebody typed.

## 2. The steps

| Step | What | Issue |
|---|---|---|
| 1 | The pane, with older versions, the published version and your last save. Restore an older version | #246 |
| 2 | A colleague's save, and combining it with yours | #38 |
| 3 | The copy on another environment, look only | #31 |

Each step ships by itself. Step 1 comes first because it is useful alone and because Umbraco's roadmap has
"Editor Collaboration" under Next, with comparing and merging changes in it and no date. It does not
mention older versions. Look at what they have before starting step 2.

Step 3 keeps its own open question, which connections are the same site. This design only makes sure a
source can come from there.

## 3. What the editor sees

**Opening it.** A **Compare** button beside **Preview** in the path strip, for a saved document. It works as
Preview does: it opens a pane on the right, Shift-click opens a window, and a docked pane goes away with its own
**Hide**. It is not in the launcher.

**Choosing what to compare with.** A list at the top of the pane:

- **Published version**, when there is one
- **Last saved version**
- **Older versions**, each with its date and who published it

It opens on the published version, or on the last saved one when the page was never published. Below the
older versions stands: "Umbraco keeps a version each time the page is published." Without that line people will look for
yesterday's draft and think it is broken (§4).

**The list of differences.** One row per field that differs, in the order of the document type, with the
field's own label. The direction is always the same: from the other version to what you have now. The line
above the list says so: "From 12 December, 14:20 to what you have now".

At the end: **"12 fields are the same"**. Opening it shows those as well, so the pane can be read as the
whole older version.

**Following along.** The pane follows what you type, shortly after you stop. The other version is fetched
once, and again after a save or publish.

**Languages.** The pane shows the language you are editing, plus the fields all languages share, which
carry the mark **All languages**. When other languages differ too, a line says which, and choosing one
shows it.

**When there is nothing:** "No differences."

## 4. What a version is in Umbraco

Three facts decide a lot here.

1. **Only publishing keeps a version.** A save overwrites the current draft. On publish, that draft becomes
   the published version and a new draft is made (`DocumentRepository.PersistUpdatedItem`). So a draft
   that was saved and never published is not in the list, and restoring over one loses it for good.
2. **Old versions can be cleaned up.** Umbraco can remove them by age. That is off by default. A
   version that is gone when it is asked for gives "This version no longer exists", and the list reloads.
3. **Restoring one language also restores the shared fields.** Umbraco's own rollback does this without
   saying so (`ContentRepositoryExtensions.CopyFrom`). The **All languages** mark says it.

`GET document-version` lists the versions, per language, 100 at a time. `GET document-version/{id}` gives
all names and values of one. Core's `rollback` repository drops the segment of a value, so read the API's
own answer.

**The published version comes from `GET document/{id}/published`,** not from the version list. On a page
with several languages, publishing English stores the draft of the other languages in that version too.
Read from the version, German would show drafts as if they were live.

## 5. What a difference looks like

`conflict/value-compare.ts` already decides what counts as something an editor wrote, by field, language and
segment, and the pane uses the same rule. One addition: a missing value, `null`, an empty text and an empty
list are the same, or a field added to the document type last week would differ on every older version. And in
rich text, empty paragraphs at the end do not count: the editor adds one by itself after a block (§9).

| Kind of field | What the row shows |
|---|---|
| Text, text area, Markdown, code | The text with removed and added words marked |
| Rich text | The same, on the plain text. If only the markup differs: "Formatting changed". Blocks inside it as below |
| Block List, Block Grid, single block | See below |
| Everything else, fields of other packages included | The older value in the field's own property editor, readonly, under "Before" |
| A field whose editor is not there | Before and after in words, or "Changed" when there are none |

**[decided 2026-12-29, after the first build]** The first version put everything but text and blocks in words. Luuk
asked for the property editors, as the remote content viewer has them: people recognise a field by how it looks. Text
and blocks stay as they were, because an editor shows one value and cannot show what changed in it.

- The new value is left out where the page beside the pane shows it, in the same editor. It is there, under "Now", in
  a block and in a language that is not the one being edited.
- A block that was added or removed, and the fields that are the same, are shown in the editors as well, text
  included: there is nothing to mark. Blocks in such a block stay a list, since an editor shows only their names.
- An empty value says "Empty" rather than drawing an empty editor.

**Blocks.** Every block has a key that stays the same, so blocks are matched by key:

- **Added**, **Removed**, **Moved**, **Changed**, each with the block's type name.
- A changed block opens to its own fields, by the same table, however deep it goes.
- Settings count as fields of the block. A different width or place in a grid is "Layout changed". Hidden or
  shown in this language is a difference as well.

This goes further than the overwrite guard's §10 and #38, which would only count blocks. On a site built
with blocks most pages are one block field, and "4 blocks, was 3" says nothing about what somebody wrote.

**Before and after in words,** for a field whose editor is gone or cannot be loaded, comes from Umbraco's `valueSummary` extensions, matched on the editor's alias.
17.6 has one for most of its own editors, a package can add its own, and it turns keys into names. They
are made for a table cell, so check each one: the block editors only give a count and rich text only a
tick, which is why those two are ours. A toggle is only an icon and a date is the stored text, so those get
words and a date of our own too. Without a summary, plain text, a number or a list of those is shown as it is.
Anything else, a key and JSON in a text included, is a field we do not know. When a before and after come out
the same although the values differ, show "Changed".

**Never put stored markup in the page.** Text is taken from rich text with an inert parser
(`DOMParser`), and shown as text.

**Removed and added must not depend on colour.** Removed is struck through, added is underlined, and both
have a word for a screen reader.

## 6. Restoring an older version

A button at the bottom of the pane: **Restore this version**. It also shows for the published version, as
**Go back to the published version**. Not for the last saved version: Umbraco's own discard does that.

**It fills your editor and saves nothing.** Every field that differs gets the older value, in the language
shown and in the shared fields. The name too. Then the pane says "Restored in your editor. Save to keep it."
You look, change something if you like, and save or discard.

**If you have unsaved changes, it asks first,** because those are replaced and exist nowhere else.

**An uploaded file can be gone.** Umbraco deletes a file that is replaced in an upload field, so an older version can name
a file that no longer exists. Its own rollback has the same problem. Check it, and say so in the row.

**Who sees it:** people who may use Umbraco's Rollback on this page, and may edit it. Not in the recycle bin. The button starts hidden and appears when the answer is yes, because a no never
comes (§9).

**Why not Umbraco's rollback call?** It saves at once. An unpublished draft is then gone for good (§4), as is
everything unsaved in the editor, and the only way to look at the result is to have done it. The price of
our way: the page's history says "saved" and not "rolled back", and a package that listens for a rollback
does not hear one.

## 7. A colleague saved the same page (step 2)

The conflict notice gets a third button, **Show changes**, placed first. It opens the pane on **What was just
saved**, which is in the list only while there is a conflict.

This one compares three versions: what you both started from, what you have, and what they saved. Every field
that differs lands in one group:

1. **Changed by both of you.** Open. Per field both versions, and a choice: **Mine** or **Theirs**.
2. **Changed by them.** Open. These come along.
3. **Changed by you.** Folded. These stay.

All languages are shown here, not only the one you edit. If you save English, Umbraco sends the other
languages as you loaded them, so a colleague's German edit is reverted without anybody touching German.

At the bottom: **Combine**. It waits until every field in the first group has a choice. Without such fields it
is ready at once. Afterwards the notice goes, and the pane says "Combined in your editor. Save to keep it."

**How it combines.** Load theirs first, then put your own changes back on top:

1. Take a copy of what you both started from and of what you have. Fetch their version once more: if it is no
   longer what the pane shows, show the new groups and stop here.
2. `reload()` the workspace. Now it holds their version, as saved and as current.
3. Set each field that you changed and did not give up, and the names, back to yours.

The other way around, writing their values into your editor, looks simpler and is wrong. The workspace would
still believe the old version is the saved one, and would send old values for a language you leave out of the
save. Done this way, the conflict is over for the workspace as well: the next save elsewhere is a new
conflict, and raises a new notice.

**What can go wrong**

- **`reload()` can fail without an error.** It does nothing when no data comes back. So check that the saved
  version is now theirs before step 3, and otherwise stop with everything as it was.
- **They save again between 1 and 2.** What was loaded is then newer than what you chose from. Put all your own changes
  back, and show the groups again, with the copy of what you both started from. Nothing of either is lost, and
  the choice is made on what is really there.
- **A field cannot be put back**, for example because it left the document type. Keep your text in the
  pane with a **Copy** button. Never drop it.

**A block list counts as one field.** If you both changed something in it, even in different blocks, you
choose the list as a whole. The row shows which blocks each of you changed. On a page with several languages
in one shared block list, two people each working in their own language get this choice too. If that turns out to
be common, combining per block is the next step. Do not build it before.

**The deleted page.** Its notice gets **Show my changes**, which opens the pane on the last saved version, so unsaved
text can be read and copied before the window closes.

#38 first said "informative only, no per-property take or keep". Decided otherwise on 2026-12-29: without combining,
the only two choices are losing your work or theirs.

## 8. How it is built

```
desktop/compare/
  compare.element.ts        the pane: the list to choose from, the rows, the buttons
  compare-model.ts          the app, its alias and its size
  field-diff.ts             two or three versions in, a list of differences out. Pure
  block-diff.ts             the same for blocks. Pure
  text-diff.ts              words, and rich text to plain text. Pure
  labels.ts                 field and block names from the document type
  editors.ts                the editor of a field, from its data type
  rows.ts                   the differences as rows, for one language. Pure
  repository.ts             everything asked of the server
  sources/                  one file per source
  apply.ts                  filling the editor: restore and combine
  values/                   one small element per row of the table in §5
```

**A source is small on purpose,** since this is what makes it one feature:

```ts
/** Something the editor's version can be compared with. */
interface UmbraDesktopCompareSource {
  /** Which kind this is. The pane decides by it which button to offer. */
  kind: 'published' | 'last-save' | 'version' | 'elsewhere' | 'environment';
  /** The label in the list. */
  label: string;
  /** The other version: names, template and values. */
  load(): Promise<UmbraDesktopComparable>;
  /** The version both started from. Only for a colleague's save. */
  base?(): UmbraDesktopComparable;
}
```

It is internal. An extension point for other packages can come when one asks for it.

**The pane** is attached content of the document window: alias `umbradesktop.compare`, docked right, like
Preview. It runs in the desktop, not in the page, and reads the editor through the window's subject
(`UmbraDesktopWorkspaceSubject`), which has what is saved, what is in the editor, and `reload()`.

**The subject needs three more calls:** set a value, set a name, and tell when what is in the editor changes.
All three exist on Umbraco's workspace (`setPropertyValue`, `setName` and its data), and so does `setTemplate`
for the template. #203 plans to have a window publish its subject to add-ons. It should carry
these over.

**Labels** come from the document type and the element types, both loaded through Umbraco's own repository.

**Speed.** A comparison is redone after typing stops, not per key. Text longer than 20,000 characters is
compared per paragraph instead of per word. A page with 200 blocks was measured: §13.

## 9. Tried first

Four things this leans on were tried on 2026-12-29 with throwaway scripts, on a real 17.7.1 site with Advanced
Permissions, Workflow and the other packages of the test site. The page had fifteen fields, two languages and two
published versions.

1. **Open editors show a value that is set from outside. Yes.** Text, text area, rich text with a block in it, Block
   List, Block Grid, media picker, tags, toggle, date, number and link were all set through `setPropertyValue` from
   the desktop's side while on screen. Every one showed the new value. Typing on in text and rich text
   continued from it.
   - Rich text with a block at the end gets an extra `<p></p>` from the editor. Without the rule in §5 a restored page
     would show a difference nobody made.
2. **`valueSummary` elements work in the desktop. Yes,** with an `UmbValueSummaryCoordinatorContext` around them.
   Without it the media picker shows nothing.
3. **We can ask whether this person may roll back. Yes.** An `UmbExtensionsManifestInitializer` for
   `Umb.EntityAction.Document.Rollback`, on an element inside the page, follows Advanced Permissions as well. When it
   is allowed it answers, when it is denied it stays silent.
4. **Loading theirs and putting yours back. Yes.** With one field changed by both, three by them and two by me, the
   result was exactly the two together. It took 42 ms. The scroll position, the elements and the
   address stayed the same, and in 153 painted frames their title never showed. The next save elsewhere raised a new
   notice.
   - The other order is wrong, as §7 says: with their Dutch title written into the editor, saving
     only English still sent the old Dutch title.
   - Without a connection `reload()` returns normally and changes nothing. The check in §7 is needed.

**Not tried:** Umbraco 17.6.0, 18 and 19; the page's name and template; segments; grids with areas; a block that is
open for editing while its list is set; pickers for pages, dropdowns, checkbox lists and colours; fields of other
packages.

## 10. Tests

Written first. The three pure files carry most of it:

- `field-diff`: same, changed, only on one side, empty against missing, a field per language, a segment. With
  three versions: each group, both made the same change (no difference), and the German case of §7.
- `block-diff`: added, removed, moved, changed, moved and changed, a block in a block, settings, layout,
  hidden in one language.
- `text-diff`: words, long text, only formatting changed, markup never ends up in the page.
- `apply`: restore touches only this language and the shared fields. Combine in the order of §7, each of the
  failures there, and nothing is ever saved.
- The pane: which source it opens on, which button shows when, and a version that no longer exists.
- Every theme shows removed and added so that they can be told apart.

Captured answers from a real site are the fixtures, not hand-written ones: a page with a Block List, a Block
Grid and rich text with a block in it, in two languages.

**In a browser:** the four of §9 again on the real thing and what was not tried there, two people on one page, and the pane docked,
floating and beside an open Preview.

## 11. Done

- User guide: `docs/user/windows/compare.md`, linked from `live-preview.md` and the category's
  README. Step 2 adds to it and to `overwrite-protection.md`.
- `docs/developer/attached-windows.md`: name Compare as a second consumer.
- Marketplace: tags, and one screenshot. The package README gets one line.
- 18 and 19: the same code. Library elements have versions there too (`element-version`), which is a follow-up.
- Media and members have no versions in Umbraco. Media does have the conflict notice, so step 2 can work there
  with **What was just saved** alone. Decide that in step 2.

## 12. Approaches considered

**One pane with sources (chosen).** One thing to learn and one thing to test. The risk is that the shared part grows
an exception per source. The source interface in §8 is the guard: what does not fit in it belongs to
the source or to its button.

**A separate feature each: a version browser and a conflict panel.** Each could be shaped for its job. But the hard part,
showing a difference in a block or a rich text, would be built twice and look different twice.

**Two real editors side by side, the other one read-only.** The remote content viewer shows this can be done, and
it needs no code per kind of field. But you would have to find the differences yourself, which is the
question we set out to answer. It could be added later as "show the whole old page".

**Which actions:** choosing per field everywhere was considered and dropped. For an older version you look, or you
want all of it, and text can be copied from the pane. Only a colleague's save has no good answer without it.

## 13. What building step 1 changed and taught

**Changed from the design**

- Values are shown in the property editors (§5).
- **A field somebody may not see is left out, and one they may not edit is not restored.** Umbraco can hide a field or make
  it read-only per group of people, and only its editor enforces that. Without this the pane would show what the
  editor hides, and restoring would write what the editor refuses. The open workspace answers for the page's own
  fields. For fields in blocks it only does once a block is opened, so there Umbraco's rule is applied to the
  signed-in person's rights (`property-right.ts`).
- **A picked link is compared by what somebody chose,** not by the address, icon and published state Umbraco looks up
  for a page inside the site. A picture picked again is the same picture. A toggle that was never set is off.
- Inside a shared block field all languages are shown, each with its name, because restoring that field
  restores all of them.
- The interface has no `base()` yet. Step 2 adds it when it needs it.

**About Umbraco**, read at 17.6.0 and seen on 17.7.1

- `GET document/{id}/published` says of every page that it has no template: `DocumentRepository.MapDtoToContent` never sets
  `PublishTemplateId`. So an empty template there is not believed, and the template is compared with the
  last save only. A version's answer has no template at all.
- The eye dropper goes through hue, saturation and lightness, and turns `#112233` into `#112131` when it is given the
  value. A step of 2 in a colour channel counts as the same.
- `UmbContentTypeStructureManager` throws from its own observers when it is let go while data types are still
  arriving. The types are asked for directly.
- `UmbApiError.isUmbApiError` throws when it is given nothing, which is what a request that went well has for an error.
- Saving one language of a page leaves changed text of the other languages in a shared block field unsaved. After
  restoring such a field the pane keeps showing that against the last save, and it is right to.

**About a property editor outside its page** (`values/editor.element.ts`)

- It needs the language to fall back to, or a picked page has no name. That comes by inheriting Umbraco's variant context.
- It needs its value before its settings: the date editors read the value when they are set up.
- It must not be set up again because its value changed. Block editors write to their value while being set up, and that hung
  the page.
- No click may get through: a picked page is a link, and the desktop's router takes every link.

**Measured** on 17.7.1: with 200 blocks in one field, all of them changed and all drawn, the longest gap between two frames was
31 ms, both when choosing the version and after typing. The fields of a closed block are not drawn, and more than ten
changed blocks start closed.

**Tried on 17.7.1:** the criteria of #246, two pages with 34 fields between them, restoring and saving and comparing again, a language that is not
published, a page loaded again, the recycle bin, somebody without the rollback right, a hidden and a read-only
field, docked and floating, beside a preview, the five themes and the dark backoffice.

**Not tried:** Umbraco 17.6.0, 18 and 19 at run time, segments, editors of other packages, a version that is really cleaned up (only a key that does not
exist).

**Left as it is**

- With Preview and Compare both docked, a window on a screen of 1700px leaves the editor about 330px. That is the rule for
  attached windows, which asks for little room for the editor.
- Popping the pane out, or docking it, starts it again on the published version. Attached content is mounted anew
  when it moves, and holds nothing.

## 14. The redesign after using it

Luuk used the first build on 2026-12-31. What it does was good, how it looked was not: what you compare with looked like a
footnote, "No differences" and the number of unchanged fields were easy to miss, and nothing about it looked like
Umbraco. This was decided with a [mockup](mockups/compare/redesign.html), and built the same day.

**The pane shows the other version, and nothing of yours.** Your version is in the editor beside it. So there is no
before and after, no "Your editor" in the header, and no text that has both in it.

**The header holds one thing: which version you see.** It is a large button with the name and the date, in a header
as high as the editor's own (`--umb-header-layout-height`, 70px). It opens a list with the published version, and
under **Version history** the older ones by date and person. The list holds choices and no explanation.

**The last saved version is no longer a choice.** It only differs from the editor while there are unsaved changes, and
Umbraco's own discard goes back to it. So a page that was never published has nothing to compare with: its
**Compare** button is disabled and says why.

**The fields are drawn by Umbraco's `umb-property-layout`,** with the name and the description, in groups, in the order
of the page. It puts the name beside the editor when there is room and above it when there is not, so we
do not. "Shared across cultures" is a line of text under the name, in core's own words.

**The whole version, or only the changes.** Those are two different questions: what did this page look like, and what
changed. The pane opens on the whole version, because Umbraco's Rollback does. A switch in the footer, **Only
changes (4)**, leaves the fields that differ. It is remembered per person.

**What differs is yellow.** The background of the field among other fields, a block in a list, and the words of the older
text that are not in yours. Words that are only in yours are not marked: they are not in this version. A block that is
only in your editor is a dashed line that says so. No pills. The colour is never the only sign, since only a field that
differs has **Restore**, and a screen reader hears it in words.

**Under each value** are **Restore**, only where the field differs, and **Show in editor**, which opens the right tab, scrolls the
editor to the field and lights it up for a moment.

**Restoring one field is possible now,** which §12 had dropped. It is always the whole value of a field, never a single block.

- A field that was changed and not saved asks first, because that value exists nowhere else. Any other field is restored
  at once.
- **Restore all** is in the footer, level with the editor's Save buttons. It always asks, names the fields, and says which of
  them have unsaved changes.
- Afterwards a line says that it is in the editor and has to be saved.

**It always follows a publish.** The first build missed some when there were unsaved changes: it listened to the window's
`changedElsewhere`, which is raised once and not when the published content equals the last save. The pane follows an event
of the server for the page, one that this package sends itself (see below). When somebody else published, it says so.

**Languages.** The pane follows the language of the editor and does not show another one. When nothing differs on a page with
several languages it names the language: "No differences in English".

**No differences** fills the pane when only the changes are shown, and says what that means.

**Step 2** opens this same pane from the notice, with "Just saved by" as the version.

**Considered and dropped:** both values side by side, for which there is no room and no need. Scrolling the two sides together, which
needs both pages equally long and half the window. **Show in editor** does the same when it is asked for. An undo after
restoring, which the question before it replaces. A button that takes the editor to another language that differs.

### What the build taught

Three things were tried on a running 17.7.1 site before anything was built.

1. **`umb-property-layout` works in the pane.** In a pane of 440px it puts the name above the value, in a window of 900px beside
   it.
2. **A field can be found on another tab.** Core puts a `data-mark` on every tab (`content-tab:tab/<name>`) for its own tests. Pressing
   the link inside it opens the tab, and the field is there within 0.2 seconds. The address changes and nothing asks about
   unsaved changes.
3. **Umbraco does not announce a publish.** `ServerEventSender` listens to `ContentSavedNotification` and to nothing about
   publishing. "Save and publish" is a save that is announced and a publish that is not, so whoever fetches what is live at that
   moment is too early. Publishing a saved page, and scheduled publishing, are not announced at all. So the package does it:
   `ServerEvents/DocumentPublishEventSender.cs` sends `Published` and `Unpublished` through Umbraco's own `IServerEventRouter`, as
   events about documents, so they reach the people who already hear of a save. Later versions of 17 also check start nodes there,
   through a call 17.6.0 does not have, so that one is looked up when the site runs (`StartNodeEventRoute.cs`, until 19: §16). Core's backoffice knows neither type
   and leaves them alone. Measured: the pane shows the new version 0.1 seconds after the publish. Asking the server every few
   seconds was the other way, and was not chosen.

What came up while building:

- **What is live is asked, not read off the open page.** The editor does not hear of a publish either, so its state can be old. The
  answer of `GET document/{id}/published` says per language whether it is live and since when, and is a 404 when nothing is.
- **The template is gone from the comparison.** An older version does not name one, and the published page always says it has
  none. With the last save no longer a choice there was nothing left to compare it with.
- **Words in a rich text are marked from the outside,** with the browser's own highlights (`values/highlight.ts`), so the text is
  in Umbraco's editor with its headings and lists. A highlight is styled inside the shadow root its text is in.
- **Blocks are in the order of the older version,** and are called what the data type calls them, as on the page. What is not in
  a field, such as another place or another width, is a few words of plain text.
- **`scrollIntoView` scrolls too much.** It also scrolls what is around the frame, and pushed the whole window up inside its own
  frame. Only the part of the editor that scrolls is moved.
- **A window knows which page it shows before that page has arrived.** The **Compare** button read the saved page too early after
  going to another page, and never looked again.
- **A page that is not live can still have older versions,** when it was taken offline. That is asked once, and only for such a
  page, before **Compare** says there is nothing.
- **No differences is also said above the whole version,** as a green line. Filling the pane with it would hide the version somebody
  asked for.
- **The tabs of the page are headings** above the groups, when it has more than one.

Not tried: Umbraco 18 and 19, segments, editors of other packages, and a screen reader. 17.6.0 was tried later (§15).

## 15. The fields, after using it again

Luuk used the redesign on 2027-01-01. The header, the switch and the footer were fine. The fields were "a complete blur of
fields and colors and headers": every field that differs was a yellow area with a line above it and a row of buttons under
it, and its blocks were yellow in yellow. This was decided with a [mockup](mockups/compare/fields.html).

**The fields look as they do in the editor.** White, with Umbraco's own spacing and no lines between them. So what stands out
is only what is different.

**A field that differs has one yellow line beside it.** Inside it only the words or the block that differ are yellow. This
replaces the yellow background of §14.

**Restore and Show in editor are icons next to the name of the field,** in the slot where Umbraco has its own menu in the editor.
The words are in the tooltip, and a screen reader hears them with the name of the field.

**The pane has the tabs of the page,** which §14 had as headings in one long list. A yellow dot says which ones have something that
differs. The pane goes along when the editor goes to another tab. Choosing a tab in the pane leaves the editor where it is.
**Only changes** leaves out the tabs without any, and the pane then stays where it is when the editor goes to one of those.

**A block opens where it stands, also in a rich text.** The block was shown in the text, and again under it with its fields, and
nobody could tell why there were two. All blocks are closed at first, as in the editor.

**The name of the page is above the tabs,** where the editor has it, and only when it differs.

### What the build taught

- **A rich text lets something stand in for a block.** Core draws a block as an element of its own, `umb-rte-block`, and
  the editor only watches the text around it. What is added to the element's shadow root is not noticed and not undone
  (`values/stand-in.ts`). A block in the middle of a sentence is another element without room to open, so that one is listed
  under the text, and so is a block that an editor of somebody else does not draw this way.
- **Core leaves the first view out of the address.** A tab is at `…/en-US/tab/content`, and only after somebody pressed
  **Content** at `…/en-US/view/content/tab/content`. The first version of the code knew only the second.
- **UUI's tab group is as high as what it is in,** and reports a `ResizeObserver` loop of its own in a test. Umbraco's layout
  hides the first; here it needs `height: auto`.
- **The server knows of no older versions of a page with languages when it is not told which language.** It then answers 0. So
  **Compare** stayed gray on such a page once it was taken offline. It is now asked per language.

**Tried on 17.6.0,** the oldest version the package supports, on 2027-01-01: tabs, blocks in a list and in a text, following a
publish with unsaved changes (0.15 seconds), restoring one field and all of them, an older version, a page that was taken offline and
one that was never published, in Dutch and in all five themes. It looks and works as on 17.7.1.

## 16. On Umbraco 18 and 19

Merged up on 2027-01-01 and tried on 18.2.1 and 19.0.0, with the same pages and the same steps as on 17.

**18 needed nothing.** Its oldest supported version, 18.1.0, does not have the event call with start nodes either, so the lookup of
§14 stays there.

**19 has that call in every version,** so `StartNodeEventRoute.cs` is gone and the sender calls Umbraco itself.

**19 stores blocks in another way,** which the tries found and no test did:

- **The place of a block has a key of its own,** beside the key of its content. In the markup of a rich text it is
  `data-key`. The editor adds it to a block from before the upgrade, with the key of the content as its value, and Compare then said "A block
  moved in the text" after a restore. `block-key.ts` says when two blocks are the same one.
- **A block can show an item of the Library.** The page then stores which item it is and no content, and a block without content was
  skipped. So with another item in its place, Compare said "No differences". Such a block now has the name of its item, as
  in the editor, and is marked when it was added, removed or exchanged. Two blocks can show the same item, and only the key of
  the place tells those apart.
- **What is in the item is not compared.** It is not part of the page and the same for every version of it, so there is nothing to
  open and nothing to restore.

Not tried on either: segments, editors of other packages, a screen reader, and a publish by a second person.
