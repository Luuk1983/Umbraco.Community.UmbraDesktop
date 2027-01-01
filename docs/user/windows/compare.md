---
id: compare
title: Compare
description: See another version of the page you are editing, with what is different marked, and put it back.
sidebar_position: 8
---

# Compare

Compare shows another version of the page you are editing right beside it: the published one, or an older
one. What is not the same in your editor is marked in yellow. Unsaved changes count too.

![A content editor window with an older version of the same page docked inside it on the right. At the top is a large button that names the version. Under it are the same fields as in the editor. The ones that differ have a yellow line beside them, and the words that differ are marked in the text. Next to the name of each field are small buttons to restore it and to show it in the editor. At the bottom are the switch Only changes and the button Restore all.](../../screenshots/compare.png)

## Open and close it

- To open the comparison, select **Compare** at the right of a document window's path. It opens beside
  the editor, as [Live preview](live-preview.md) does, and the two can be open together.
- To open it as a window of its own straight away, hold Shift while you select **Compare**.
- To close it while it is docked, select **Hide** at the right of its header.

A page that was never published has no other version yet. **Compare** is then gray, and says so when you
point at it. How a docked pane is resized, popped out and docked again is the same as for the
[preview](live-preview.md#docked-or-in-a-window).

## Choose the version

The button at the top names the version you see. To see another one, select it. The list has:

- **Published version**: what visitors see now. The comparison opens on it, unless this language of the
  page is not published.
- **Version history**: the earlier published versions, each with its date and who made it. To get older
  ones, select **Show more versions**.

Umbraco keeps a version each time the page is published. A draft that was only saved is replaced by the
next save, so yesterday's draft is not in the list. A site can also be set to clean up old versions.

## Read it

You see the other version, with the same tabs, groups and fields as the page. Your own version is in the
editor beside it.

- A **tab** with something that differs has a yellow dot.
- A **field** that differs has a yellow line beside it.
- In a **text**, the words that are not in your editor are marked. Words that are only in your editor are
  not shown, because they are not in this version.
- A **block** that differs is yellow, in a list and in a text. To see what is different in it, select the block.
  A dashed line stands for a block that is only in your editor.
- A block that shows an item from the **Library** has the name of that item. You see whether it is the same item,
  and not what changed in the item itself: that is not part of this page.
- The **name** of the page is above the fields, and only when it is different.

What you can do:

- To see another tab, select it. Your editor stays where it is. When you open another tab in your editor, the
  comparison goes along.
- To leave out the fields and the tabs that are the same, turn on **Only changes** at the bottom. It stays the
  way you leave it, also the next time.
- To find a field in your editor, select **Show in editor** next to its name. The right tab opens, and the field
  lights up for a moment.

The comparison follows what you type. When somebody publishes the page while you are working on it, it
moves to the new published version right away and says who published it.

### Pages in several languages

The comparison is about the language you are editing. To compare another one, switch the editor to it. A
field that all languages share says **Shared across cultures**.

## Put something back

Restoring fills your editor and saves nothing. Look at the result, then save the page, or discard it.

- To put one field back, select **Restore** next to its name. If you changed that field and did not save it yet,
  you are asked first, because your value is not kept anywhere else.
- To put everything back, select **Restore all** at the bottom. You are always asked first: the question
  names the fields, which of them have unsaved changes, and which change in all languages.

Some things to know:

- A field is always put back as a whole. You cannot restore a single block from a list.
- When a shared field holds blocks with text in other languages, save those languages as well.
- The buttons are there for people who may use Umbraco's **Rollback** on the page and may edit it, and not
  for a page in the recycle bin. A field you may not edit has no **Restore**.
- Umbraco deletes an uploaded file when another replaces it, so an older version can name a file that is
  gone. The field then says so.
- The page's history says "saved" and not "rolled back". Umbraco's own **Rollback** is still in the
  page's menu.

## What it does not show

- The template. Umbraco does not say which template another version had.
- Your last save. To go back to that, use Umbraco's own way to discard your changes.
- Media and members. Umbraco keeps no versions of those.
