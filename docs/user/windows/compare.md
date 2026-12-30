---
id: compare
title: Compare
description: See what is different between the page you are editing and another version of it, and put an older version back.
sidebar_position: 8
---

# Compare

Compare shows, field by field, what is different between what is in the editor now and another version
of the same page: the published one, your last save, or an older one. Unsaved changes count too.

![A content editor window with the comparison docked inside it on the right. The title and introduction show removed words struck through and added words underlined, the older image and tags appear in their own editors, and the changed and added blocks are listed. At the bottom is the button Restore this version.](../../screenshots/compare.png)

## Open and close it

- To open the comparison, select **Compare** at the right of a document window's path. It opens beside
  the editor, as [Live preview](live-preview.md) does, and the two can be open together.
- To open it as a window of its own straight away, hold Shift while you select **Compare**.
- To close it while it is docked, select **Hide** at the right of its header.

A page that has never been saved has nothing to compare with, so it has no **Compare** button. How a
docked pane is resized, popped out and docked again is the same as for the
[preview](live-preview.md#docked-or-in-a-window).

## Choose what to compare with

The list at the top of the pane offers:

- **Published version**: what is live. It is there when this language of the page is published, and the
  comparison then opens on it. What it shows is what goes live when you publish.
- **Last saved version**: what you changed since the last save. The comparison opens on it when the
  page was never published.
- **Older versions**: each with its date and who made it.

Umbraco keeps a version each time the page is published. A draft that was only saved is replaced by the
next save, so yesterday's draft is not in the list. A site can also be set to clean up old versions.

## Read the differences

The comparison always goes from the other version to what you have now, and follows what you type. The
rows are in the order of the page.

- **Text** shows removed words with a line through them and added words underlined.
- **Blocks** are listed by what happened to them: **Added**, **Removed**, **Moved up**, **Changed** and
  so on. To see the fields of a block, select it.
- **Everything else**, such as an image, a picked page, a date or a toggle, shows the older value under
  **Before**, in the same editor as on the page, read-only. The value you have now is in the page beside
  it. In a block it is shown as well, under **Now**.

To see the fields that did not change, select **12 fields are the same**, or whatever number it says.

### Pages in several languages

The pane shows the language you are editing. A field that all languages share is marked **All
languages**. When something differs in another language too, a line at the end says so.

- To see that language, select the line, for example **Dutch also differs**.
- To go back, select **Back to** with the name of the language you are editing.

## Put an older version back

1. In the list, choose the version.
2. Select **Restore this version**. For the published version the button is **Go back to the published
   version**.
3. If you have unsaved changes, confirm that they may be replaced.
4. Look at the result in the editor, then save it, or discard it.

Restoring fills the editor and saves nothing. It changes only the language on screen and the fields all
languages share. When a shared field holds blocks with text in other languages, save those languages
as well.

Some things to know:

- The button is there for people who may use Umbraco's **Rollback** on the page and may edit it, and not
  for a page in the recycle bin.
- A field you may not edit is left as it is, and the pane names it.
- Umbraco deletes an uploaded file when another replaces it, so an older version can name a file that is
  gone. The row then says so.
- The page's history says "saved" and not "rolled back". Umbraco's own **Rollback** is still in the
  page's menu.

## What it does not show

- The template, except against the last saved version. Umbraco does not say which template the other
  versions had.
- Media and members. Umbraco keeps no versions of those.
