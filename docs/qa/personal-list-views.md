# QA: personal list views

A manual check that each person can save, edit, reorder and restore their own record-list views. Filters, sort, group and columns save to the account by themselves, in own and built-in views alike; widths and folded groups stay in the browser, as do changes that could not be saved yet.

## Setup and fallback

Use the example module's Item list on `/all-items` and an asset page's item list on `/assets/<asset>` from [QA: app pages](app-pages.md#setup). Those lists have `views` and a toolbar; the asset page's item list shares one list id across every asset page, like a project page's issue list. This repository has no Issues module, so run these checks on the example lists; when an Issues package is loaded, run the first section on Issues and on a project page's issue list too.

Check at 1440 and 390 px. Use generated demo data only.

## Views on Issues (or the example Item list)

- [ ] The views, "+" and the list's primary action sit above the table card. The card's first row has Filter…, Group, Sort, Columns and "…"; chips and Clear take the rows below, and many chips wrap without moving the buttons.
- [ ] "…" in the open tab is the view's menu. An own view has Rename…, Duplicate, Move left, Move right and Delete view…; a built-in one has Rename…, Duplicate, Reset to default (only once you have changed or renamed it) and Hide view. Arrow keys, Home and End in the menu don't switch tabs.
- [ ] "…" in the card is the table's menu: Export CSV, "Export in another format…" and "Past exports" (when a module adds a format for these records), Import… (for someone who may import), Reset columns and, only after changing or hiding a built-in view, Restore built-in views.
- [ ] Open "+" ("New view"): a popover opens under it with a name field prefilled with the open view's name followed by " copy", text selected, and Cancel and Create. Empty/whitespace or 61-character names leave Create disabled; Enter creates a valid name.
- [ ] With scrollbars that take up space (Windows, or a Mac set to always show them), narrow the window until the views don't fit: the strip grows by a thin scrollbar, no name is cut in half, and dragging the bar reaches the last view. Opening a view, a new one or one from a link scrolls its tab into sight.
- [ ] On a built-in view, group by Status, sort by a column and set a recognizable column width, then open "+" and create `Dark Factory`. The new view opens with the grouping, sort and widths, its address uses `view=saved-<id>`, and the built-in view keeps the grouping and sort you gave it.
- [ ] Change a chip, the sort, the group or the columns of `Dark Factory`: about a second after the last change one `SaveListView` request saves all four parts. Folding a group, resizing a column or searching sends none.
- [ ] On a built-in view nobody changed yet, add a filter and tick one value: its list of values stays open while the view saves, and the rows never go back to the unfiltered ones.
- [ ] The first save after opening a view shows "View updated" with Undo; later ones are silent. Undo brings back the view as it was when that save was made, also on a built-in view. Opening another view takes the message away.
- [ ] Change a view and open another one, or leave the page, within a second: the change is saved. Change a view and reload within a second: it is saved after the reload.
- [ ] Add a filter without picking a value: nothing saves until it has one, and the empty chip stays while another change saves.
- [ ] Change the filters, sort and columns of a built-in view and rename it: they save for you only. "…" › "Reset to default" brings back the filters, sort, group, columns and name the module gives it; own views do not offer it.
- [ ] Duplicate opens a copy at once, named with " copy" and holding what is on screen; the view you came from keeps its changes.
- [ ] Duplicate a built-in view with a condition no filter shows, such as Overdue on Inventory: the copy, and a copy of that copy, list the same records as the view, also after a reload and a new sort. Create a view from it with "+" and check the same.
- [ ] Open the same list with only `?view=<slug>` in a fresh browser context signed in as the same person: `Dark Factory` has its saved chips, sort, group and columns, while widths are the defaults and no group is folded. Create, rename or delete a view in one context and reload the other to see the account change.
- [ ] Select a built-in view and then an own view on a plain list address; navigate away and back, and reopen the plain address: the last selected view, its chips, layout, folded groups and widths return without `?view=` in the address. Reload in a fresh browser context signed in as the same person: the account views and order are there, but a plain address opens the first tab.
- [ ] Open an address with `?view=<slug>` or with `chips`, `sort`, `columns`, `group` or `folded` overrides (including empty values) while another view is remembered: the address wins and the remembered view stays unchanged. Follow an explicit view link, then open the plain address: the link did not overwrite the remembered view.
- [ ] Delete or hide the remembered view in another context (or remove it from the module), then open the plain address: the first remaining usable tab opens with its chips and browser layout, and the remembered view becomes that fallback. With a fixture or API setup that hides every module view and has no own views, open the plain address: no stale remembered view remains and Restore built-in views stays reachable. A second person and another list keep their own remembered view.
- [ ] As a second person, `Dark Factory` is not in the tabs; they can create a view with the same name. Module views are separate per person.
- [ ] Rename or hide a built-in view. It changes only for you; "Restore built-in views" appears in the table's menu and brings back all built-in views as declared while keeping your own views.
- [ ] Delete your own `Dark Factory` from its "…" › "Delete view…": the confirm says exactly "Delete Dark Factory? Only this view goes; the records stay." with Cancel and Delete. Deleting the open view opens the first remaining tab; with one tab left, Delete view… and Hide view are not offered.
- [ ] Create four own views: the first three sit beside the module tabs, and the rest are in "More"; opening one from More shows its name on the trigger cut off with an ellipsis.
- [ ] Drag an own view's tab before or after another own view (mouse and touch): the drag starts after 5 px, the tab lifts, its neighbours slide aside and it settles on release; built-in views stay fixed before own views. The order is saved at once and stays after a reload and in a fresh browser context. Dragging never opens a view; Escape and pointer cancel put the tab back. A shorter press opens the view.
- [ ] Open an own view and use its "…" › "Move left" and "Move right": the view swaps only with adjacent own views, invalid directions are disabled at the boundaries, menu focus returns to the trigger, and a polite screen-reader status says "Moved {name} to position {position} of {total}." Move left/right is hidden for a built-in view or when there is only one own view.
- [ ] After reordering, "More" after three own views, the phone dropdown and the FilterBar Saved views picker follow the new order. A new view appends last; deleting one keeps the rest's order; Restore built-in views keeps own order.
- [ ] Open another view: the white tab slides to it and the rows fade in, 200 ms, and a second click is never held back. With reduced motion enabled nothing slides or fades and dragging still works. At 1440 and 390 px there is no sideways scroll.
- [ ] At 390 px one dropdown shows the open view, with "…" for its menu and the primary action beside it; there is no drag and the menu says Move up and Move down. The dropdown lists the built-in and own views and ends with "New view…", which stays visible when the list scrolls. Group, Sort, Columns and "…" are icons with accessible names, and targets are 44 px high. Escape and an outside click close popovers and return focus to their trigger.
- [ ] Open a view that has saved chips with `chips=%5B%5D` in its address: no chips apply and nothing saves. Press the open view: the saved chips are back. Open the link again and change the sort: the sort is saved and the saved chips are not lost.
- [ ] On All items, filter by a linked record so that its rows leave the list (for example Asset is not any of one asset), save and reload: the chip shows the record's name, with a short placeholder while it loads. A deleted or unreadable record says "Unavailable"; when the names request fails, the chip says "Couldn't load name".
- [ ] With a search chip active, switch views or choose Reset to default: the search stays in the address and chip until cleared. `Search all {records}` keeps the query and opens a view without filters or hides the filters for now, without changing the saved view, and `Clear search` removes only the query and keeps the view's chips.
- [ ] Simulate a failed save (block only the `SaveListView` GraphQL operation in devtools) and change a view: the change stays on screen, one toast says exactly "Couldn't save this view. Try again." with "Save again" and stays until it saves or another view opens, and there is no automatic retry until the next change, reload or return to the view. Allow requests and press Save again: it saves.
- [ ] Block only `ReorderListViews` and drag or use Move left/right: the UI keeps the new order and all views, one toast says exactly "Couldn't save this view. Try again.", and there is no automatic retry loop. Allow requests and move again: the order persists. An unsaved order survives New view, Delete view and Restore built-in views.
- [ ] Open the Item list on an asset page and create a view from it; its chips, sort, group and columns are saved with it. The same view on another asset page looks the same but lists only that asset's items.
- [ ] Logs show identifiers and outcomes for create, rename, delete/hide, restore and reorder (with the ordered view ids), a debug line for each save of chips or layout, and warn lines for refused saves and reorders (with field and reason), with no view names, chip values or layout values.

## Live changes

- [ ] Group a list, use a group's "Show more" and keep the page open while a second session changes a listed record's status: the rows stay on screen without a blank or dimmed table, the group keeps the rows "Show more" added, and the record moves to its new group. Let your agent call a tool that only reads: the open list sends no request.
- [ ] Block only the `AppPage` GraphQL operation in devtools and change a listed record in a second session: the page and its rows stay on screen. Allow requests and change it again: the page updates.

## Shared project or parent pages

- [ ] With Issues available, create a view on one project's issue list and open another project's issue list: the view is in the tabs with its saved sort, group and columns, and applies that project's filter.

## Widths fallback and cleanup

- [ ] On an existing view, remove its own width key `broccoli:table:<user>:<listId>:<slug>:widths` and set a distinct width in the list-wide key `broccoli:table:<user>:<listId>:widths`; reload and check it reads the list-wide width. Resize a column and check it saves under the view's own key. Set widths on a list view, create a new view from it, and check the new view starts with those widths.
- [ ] Delete a view: its `broccoli:list:<user>:<listId>:<slug>:layout` and `:folded` keys and its own widths key are removed, while the list-wide widths key and other views' keys stay. "Restore built-in views" removes the built-in views' keys and keeps your own views' keys.
- [ ] In a browser that holds a sort, group or columns for a view saved before layouts were (or set `list_views.layout` to null), the list looks as before, and opening the view saves the layout in the account.
