# QA: personal list views

A manual check that each person can save, edit and restore their own record-list views, with chips in the account and layout in the browser.

## Setup and fallback

Use the example module's Item list on `/all-items` and an asset page's item list on `/assets/<asset>` from [QA: app pages](app-pages.md#setup). Those lists have `views`, a toolbar and, on `/all-items`, `filterBar`; the asset page's item list shares one list id across every asset page, like a project page's issue list. This repository has no Issues module, so run these checks on the example lists; when an Issues package is loaded, run the first section on Issues and on a project page's issue list too.

Check at 1440 and 390 px. Use generated demo data only.

## Views on Issues (or the example Item list)

- [ ] On the list, "…" shows "Rename view…", "Delete view", then after a separator "Reset columns" and "Reset view"; "Restore built-in views" appears only after changing or deleting a module view.
- [ ] Open "+" ("New view"): a popover opens under it with a name field prefilled with the open view's name followed by " copy", text selected, and Cancel and Create. Empty/whitespace or 61-character names leave Create disabled; Enter creates a valid name.
- [ ] On a populated view, group by Status and set a recognizable column width, then open "+" ("New view") and create `Dark Factory`. The new view opens selected, keeps the grouping, layout and widths, and its address uses `view=saved-<id>`.
- [ ] Configure a width on one column, fold one group, and add a second chip. Change a chip and wait half a second: the chips save with no Save, Save as new, Discard or changed dot. Reopen the list with only `?view=<slug>` in the address: the saved chips and the browser grouping, folded group and widths return.
- [ ] Open the same list with only `?view=<slug>` in a fresh browser context signed in as the same person: `Dark Factory` is in the tabs with its saved chips, while the default layout, widths and no folded groups apply. Create/rename/delete a view in one context and reload the other to see the account change.
- [ ] As a second person, `Dark Factory` is not in the tabs; they can create a view with the same name. Module views are separate per person.
- [ ] Edit a module view (add a chip, rename it, or hide it with Delete view). The module view changes only for you; "Restore built-in views" appears and brings back all module views as declared while keeping your own views.
- [ ] Delete your own `Dark Factory` from "…" › "Delete view": the confirm says exactly "Delete Dark Factory? Only this view goes; the issues stay." with Cancel and Delete. Deleting the open view opens the first remaining tab; with one tab left "Delete view" is hidden.
- [ ] Create four own views: the first three sit beside the module tabs, and the rest are in "More"; opening one from More shows its name on the trigger cut off with an ellipsis.
- [ ] At 390 px the whole tab row is one dropdown showing the open view; it lists the module and own views and ends with "New view…", which opens the same name form and fits the screen with no sideways scroll. Escape and outside click close popovers and return focus to their trigger.
- [ ] Open a view that has saved chips with `chips=%5B%5D` in its address: no chips apply, and no account save happens until you change a chip; then the change saves 500 ms later.
- [ ] With a search chip active, switch views or use Reset view: the search stays in the address and chip until cleared. `Search all {records}` keeps the query while removing the view's filters, and `Clear search` removes only the query and keeps the view's chips.
- [ ] Simulate a failed save (block only the `SaveListView` GraphQL operation in devtools): the chips stay on screen, one toast says exactly "Couldn't save this view. We'll try again on your next change.", and there is no automatic retry. Allow requests and change a chip again: it saves.
- [ ] With `filterBar` off, open the Item list on an asset page and create a view from it; its chips, grouping and widths are kept for that view. The same view on another asset page keeps that layout but lists only that asset's items.
- [ ] Logs show identifiers and outcomes for create, rename, delete/hide and restore, a debug line for each chip save, and warn lines for refused saves, with no view names or chip values.

## Shared project or parent pages

- [ ] With Issues available, create a view on one project's issue list and open another project's issue list: the view is in the tabs and applies that project's filter. Sort, columns, group, folded groups and widths stay per view in the browser.

## Widths fallback and cleanup

- [ ] On an existing view, remove its own width key `broccoli:table:<user>:<listId>:<slug>:widths` and set a distinct width in the list-wide key `broccoli:table:<user>:<listId>:widths`; reload and check it reads the list-wide width. Resize a column and check it saves under the view's own key. Set widths on a list view, create a new view from it, and check the new view starts with those widths.
- [ ] Delete a view: its `broccoli:list:<user>:<listId>:<slug>:layout` and `:folded` keys and its own widths key are removed, while the list-wide widths key and other views' keys stay. "Restore built-in views" removes the built-in views' keys and keeps your own views' keys.
- [ ] Change a layout part (sort, columns, group, folded groups) and check the network panel: no account mutation fires. Only chip and name changes touch list views.
