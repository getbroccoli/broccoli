# QA: app pages

A manual check that a module's app pages open at their own addresses in the main layout, that a menu entry opens them, that their buttons write only what the viewer may write, and that a phone shows them whole.

## Setup

1. Follow steps 1 and 2 in [module records](module-records.md#setup) to set up the owner and load the example. Add two new employees, Ben Abbott and Samuel Abbott, and invite both, selecting Coordinator in Ben's invite dialog. Accept each invitation in its own private browser profile and stay signed in there for their checks. The owner holds every module grant, so needs no Asset manager profile.
2. Run the seed SQL from step 3 of [module records](module-records.md#setup) once, with Ben Abbott's and Samuel Abbott's employee IDs.

## An entry for holders of a profile

- [ ] At desktop width and at 390 px as Ben, "All items" shows among the module entries, before "Assets", with no "Management" label. Click it.
- [ ] At both widths as Ben, the link opens `/all-items` in the main layout. Only "All items" is highlighted and announced as the current page.
- [ ] At both widths as Samuel, check that the menu has no "All items". Open `/all-items` by address. The list shows I-1, I-3 and I-5, omits I-2 and I-4, and shows no Asset name for I-1.
- [ ] At both widths as the owner, verify this menu order: Today (house), Tasks (checked square), People (people), Documents (page), Time off (calendar), Expenses (receipt), Example module (app window), Items (app window), All items (app window), Assets (app window), Inventory (package), Your agent (robot). There is no "Management" label. In Settings, the "Modules" label shows on desktop and hides at 390 px.
- [ ] While the Example module is running, open Assets and the Items manual process from their main menu entries.
- [ ] After completing the other Example checks on this page, [return to the ordinary server on the same database](module-packages.md#return-to-the-ordinary-server). At its published address, check that none of the three accounts sees "All items".

## As the owner, who may do what an asset manager may

- [ ] The app menu shows Assets after the manual processes' entries; it opens `/assets` in the main layout, with the menu on screen.
- [ ] The page's heading is "Assets" with "What we look after." immediately under it. The header-to-content gap matches People.
- [ ] With assets, "New asset" sits at the right of the list toolbar. Open a list with no assets and check that the same button is centred below the empty message.
- [ ] A page with one parent has a link back to it above the title at every width; a page with two or more shows the whole breadcrumb. Coming from that parent's list, the link returns to it as you left it: tab, view, filters, sort and scroll, also after changing tabs on the page. Opening and closing a panel over a list, such as a person over People, leaves the list where it was scrolled.
- [ ] The table lists the assets by name; picking Asset 1 opens `/assets/Asset%201`, titled "Asset 1", with its items in the main column and its points in the side column.
- [ ] Picking an item row opens `/items/<reference>`, titled with the reference, showing its date, status and assignee.
- [ ] On an asset's page with more items than one page of the list, open an own view with a filter and scroll until the second page loads. Right-click a reference on that page: the browser's link menu offers to open `/items/<reference>` in a new tab. Middle-click and Ctrl-click (Cmd-click on a Mac) open it in another tab, and so does Ctrl-Enter with the reference focused. Each time the list keeps its address, view, filter, loaded rows and scroll. The same holds with rows ticked in a list with bulk actions, such as Inventory's Assets: they stay ticked.
- [ ] A click on a reference, or Enter with it focused ("Open I-1" to a screen reader), opens the item in the same tab. Ticking a row, editing a cell and opening a "…" menu open nothing.
- [ ] Move Reference so another column comes first: that column's cell is a link too, and Reference stays one. Tab stops only at the first of the two. With Reference hidden, the first column's cell is the only link.
- [ ] In the Items manual process, picking an item still gives the step's result: its rows are buttons and right-clicking one offers no link.
- [ ] Typing `/items/I-5`, whose date, asset and assignee are empty, opens its page with no details block at all: no label stands above nothing.
- [ ] "New asset" opens a dialog over the page, titled "New asset", with the name field focused and Cancel then Save at the bottom right.
- [ ] Entering `Truck-12` and Save closes the dialog and says "Truck-12 added" at the top centre; the address stays `/assets` and Truck-12 is in the list. "New asset" has focus again.
- [ ] Cancel and Save are the same height. Typing `Truck-20` in the name field and pressing Enter saves it as Save does.
- [ ] "New asset" again shows an empty field. Typing a name, then Cancel, adds nothing; the same with Escape and with ×. Each time, reopening shows an empty field.
- [ ] Saving `Truck-12` again shows "An asset with this name already exists." inside the dialog only, not under the page header; the dialog stays open with the name; Cancel closes it and the message is gone.
- [ ] Saving an empty name shows "Fill this in." under Name and no line above the buttons, and changes nothing.
- [ ] While Save is on its way, Save and Cancel are disabled and Escape leaves the dialog open.
- [ ] Typing `/assets/new` opens the page that adds an asset; entering `Truck-13` and Save opens `/assets/Truck-13`, titled "Truck-13".
- [ ] Clicking the title of Truck-12, typing `Truck-14` and pressing Enter opens `/assets/Truck-14`, titled "Truck-14"; `/assets/Truck-12` now shows not found.
- [ ] Pressing Save twice quickly saves once.
- [ ] Typing `/items/<reference>` of an item in the address bar opens it directly, as does reloading any app page; reloading `/assets`, which the server answers at `/assets/`, still shows Assets.
- [ ] An address of no asset, such as `/assets/Nothing`, and an unknown address, such as `/nothing-here`, show not found.
- [ ] Back and forward move between the app pages, with the heading focused after each move.

## As Ben, a coordinator

- [ ] Assets is in the menu; `/assets` shows no "New asset".
- [ ] On an asset's page, clicking the title, typing another name and pressing Enter shows "You can't change assets." under the title, and the name is unchanged after a reload.

## As Samuel, an employee

- [ ] `/assets/Asset%201` shows not found, the same as `/assets/Nothing`: he can't read assets.
- [ ] `/items/<reference>` of an item he can read opens it.

## History

Run Reassign on one of Ben's items as Ben, then open `/items/<reference>`.

- [ ] As the owner, a "History" block shows Ben's reassign naming him, with its time.
- [ ] As Ben, the same block shows the reassign as "You", with its time.
- [ ] After a change by that person's agent, the next reload shows its line above the person's, worded "ben@… through their agent" for the owner and "You, through your agent" for Ben. Without an agent tool for items, insert one `connected_agent` line with SQL and mark the step simulated.
- [ ] A demo line shows "Added with demo" on a module record and on an employee: insert one `ADDED_WITH_DEMO` line for an item and one for an employee with SQL, and mark the step simulated.
- [ ] As Samuel, `/items/<reference>` of an item he may not read shows not found and no history.

## At a phone width (390 px)

- [ ] The menu strip has Assets.
- [ ] On `/assets`, "New asset" sits above the first row. With no assets it sits below the empty text.
- [ ] On `/assets`, the "New asset" dialog fits the width with a margin on each side; Cancel and Save stay side by side and reachable, and the name field stays in view at 844 px tall.
- [ ] Saving the empty name at 390 px wraps "Fill this in." under Name, with Save still reachable and nothing scrolling sideways.
- [ ] On an asset's page, the side column shows above the items.
- [ ] History lines on `/items/<reference>` wrap with no sideways scroll, for the owner and for Ben; Samuel's refusal has no History block.
- [ ] Nothing scrolls sideways.

## Saving on change

On the same stack, seed the asset with eight items C-1 to C-8 as [a checklist](manual-processes.md#a-checklist-as-ben) seeds it. Check at 1440 and 390 px.

- [ ] As Ben at `/assets/<asset>`: each row starts with a checkbox, then Reference, Points, Status, Assignee and Date. Ticking C-4 disables the page briefly, shows no toast, and the box stays ticked after the page reads again; the click does not open the item.
- [ ] At `/items/C-5`: changing Points to 3 and pressing Enter saves with no toast and no "Saved" under the field; Escape on an edit puts the value back. Picking Samuel as Assignee and setting Status to Active save the same way.
- [ ] With an item whose Status is empty (simulated in the database), the status button reads "Choose…" and its menu offers no "None"; picking one saves as usual.
- [ ] Rewriting the save's request to send `""` as `status` (simulated) shows "Choose one of the options." under Status, marks the Status button `aria-invalid="true"`, shows no line at the top and leaves the status; picking Active saves and clears the error.
- [ ] Sending `lost` as `status` (simulated) shows "Choose one of the options." under Status and leaves the status.
- [ ] Rewriting the save to send `{ itemId, done: "x" }` (simulated) shows "The input is invalid." at the top, with no field marked.
- [ ] At `/items/C-5`, Members shows none. Adding Samuel, then the owner, saves each time and each row shows an avatar and the name; Samuel is gone from the Add search once added. Removing Samuel saves too.
- [ ] At `/items/C-5`, opening Asset and typing part of another asset's name lists it; picking it saves and the button shows its name. Picking "None" saves too.
- [ ] Reloading keeps every value, the members and the asset too. The `/assets/<asset>` list shows C-5 under the asset it now belongs to. `recordHistory` for C-4 and C-5 from the [browser's GraphQL console request](module-records.md#setup) shows the lines with Ben as their author, the member additions, the removal and the asset among them.
- [ ] Tab reaches the row's checkbox, Add, each member's remove button and the asset picker; Space ticks the box, Enter picks, Escape closes without a change. Each control has its field's label for a screen reader.
- [ ] At `/items/C-7`, which is planned, Members is not shown; setting Status to Active shows it, and setting Planned again hides it.
- [ ] As Samuel at an active item of his, such as C-5 after Status became Active: the values, members and asset show, every control is disabled, with no Add and no remove button and the asset picker stays shut, and the network panel shows no mutation.
- [ ] At 390 px: list rows read as the checklist's rows, with a 44 px checkbox; the item page's side column shows first with its fields, and a refused Status wraps its error under the field; member rows and buttons are at least 44 px, the picker's popover stays inside the viewport, and nothing scrolls sideways.

## Save modes

On the same stack, at 1440 and 390 px.

- [ ] As the owner, open an asset. The title shows the asset's name. Click it, change it, press Enter: nothing under the title; the page stays on the asset and the address shows the new name; no toast.
- [ ] With the save slowed down, press a button or click an item row while the title saves: neither does anything. Both work again once the name is saved or refused.
- [ ] Rename the asset to another asset's name: the reason shows under the title with "Undo"; Undo puts the old name back, with no call.
- [ ] Click the title, type, press Esc: the old name is back and nothing saved.
- [ ] Name the asset with its 100 characters and click the title: the editor covers the same lines as the heading did, with the whole name readable, the cursor after it and nothing below it moving. It grows and shrinks a line as you type, and a pasted line break is saved as a space. After Enter or Esc the title has the focus, on a grey fill that the editor does not have, or the page's heading when the rename changed the address, and Enter on the title opens it again. Buttons in the header, on a page that has them, stay beside a long title, or go below it at 390 px when they do not fit.
- [ ] On an item, change the status in the side panel: rows show the label left and the value right; the status saves as you go.
- [ ] Open the same asset in Inventory in two browsers. Change its Notes in one: the other, with nothing typed, shows the new text by itself. Text being typed there stays when the first browser saves another field, and saving your own notes never moves the cursor or reloads the editor.
- [ ] Type in Notes, a text field, Purchase price or the page's title and press the browser's Back without leaving the field: the change is saved. Type in one of them and reload: the browser asks first; with nothing typed it does not. Change the tag and press Back: the list shows the new tag.
- [ ] Press "Edit" on an item. Save is disabled. Change the points: Save enables. Press Cancel: the old points are back.
- [ ] Change the reference to another item's reference and press Save: "Another item has this reference." under the title; other values kept.
- [ ] Fix it and press Save: spinner, no toast, the item page opens with the new reference; history shows one entry with every changed field.
- [ ] Change a field and click a menu entry: "Discard your changes?". "Keep editing" stays; "Discard" leaves. Reload with a change: the browser asks.
- [ ] As Samuel, an employee, open the edit page: fields disabled, no buttons; the asset title is plain text.
- [ ] At 390 px: the side rows come first and fit; Save and Cancel fit on one line; the title input does not overflow.

## List views and side details

- [ ] View tabs, "+" and the list's own actions sit above the card; the card's first row has Filter…, Group, Sort, Columns and "…", and chips take the rows below. A list whose only control is "…" keeps its actions beside it. The full personal saved views checks are in [Personal list views](personal-list-views.md).
- [ ] Open a plain list address after selecting a view: the last selected built-in or own view returns without `?view=` in the address. An address with `?view=` or chips/sort/columns/group/folded overrides opens that view or the first tab and leaves the remembered view alone. A deleted or hidden remembered view falls back to the first remaining tab and updates memory.
- [ ] Reorder own views by dragging their tab or with the open view's "…" › Move left/right: built-ins stay first in declared order, the new order persists in the account across reloads and browsers, and More, the phone dropdown and Saved views follow it. A failed order save keeps the order and shows one toast; the next move retries.
- [ ] On a list with `views`, rename the open view from its "…" › "Rename…" to a 60-character name; the name field is prefilled with the current name, Cancel/Enter work, and the saved tab shows the new name. A taken name shows "You already have a view with this name." under the field and keeps the popover open. A fourth own view folds under "More" and opening it from More shows its name on the trigger cut off on one line.
- [ ] With `toolbar: true` or `filterBar: true`, type words in Filter… and pick `Search “…”`: a search chip appears and the rows match every word in the title or searchable fields. Typing a view's name offers it under Saved views. The full checks are in [Word search in record lists](list-word-search.md).
- [ ] Sort's column and Descending set `sort=-date`; the header caret agrees, and on a list with personal views the view saves the sort by itself and the address keeps no `sort`. Pressing the open view clears other address overrides and keeps any word search `q` and its chip.
- [ ] On an asset with both open and done items, All items shows both. Open items shows the open rows for that asset. Reload `?view=open-items`; an unknown view opens All items.
- [ ] Press Date three times. The address gets `sort=date`, then `sort=-date`, then drops `sort` and restores the original order.
- [ ] In Filter… pick a field: its chip appears with its values open. Escape closes them and puts the focus on the chip; pressing Filter… instead opens it. A date field opens its calendar; picking a day closes it and puts the focus on the chip. Reloading or changing view opens no values. Type words that match no field: no Fields or Choice values heading shows.
- [ ] On a phone (390px wide), Filter… and an open chip's values stay within the list's card. While more fields follow, the field menu has a shadow at its bottom, also after typing; at the end of the list it is gone.
- [ ] Use Filter… to add Status and a Points range. Add an Assignee filter with a person and repeat with Me. Check the chips and that the rows satisfy all active filters. Clear one chip with its remove button.
- [ ] Filter until the list says "No matches." Verify the filter controls and chips are still available, inside the table card. Keep typing in a text chip after it matches nothing: the chip keeps focus and its text. Reload with an invalid filter alongside a valid one and check that only the valid chip applies.
- [ ] Use Columns to add Members and hide other columns; planned rows leave the Members cell empty. The last visible column cannot be hidden. Reload to check the shown columns. Changing view replaces the filters with that view's chips, applies its own saved layout, or the module/list defaults, and takes the list back to its first page.
- [ ] At 390 px, the controls wrap and the list fits. A folded list with rows puts its action next to its title and a folded list without rows stays hidden.
- [ ] Give the Item list `bulkSelection` and `bulkSetFields: ["status"]`, with at least two pages, and open the same items in a second list on the page. Check a row on page one and another on page two, then Set Status › Done. Both rows change, the bulk bar says nothing was refused, and the second list shows the new status without a reload. As Ben, set a field on rows he may not update and check "N of M not changed", then Undo restores the rows that changed.
- [ ] Checking a row swaps the toolbar for the bulk bar in the same place; the bar stays while the rows reload after Set, its buttons disabled until they load.
- [ ] Open a page with tabs and check the active underline and any tab counts. On an asset page the read-only side values share the edit rows' label alignment and show as plain text. A `RecordDetail` in the main column still shows its card.

## Record colours

On the example module's Items and Assets, at 1440 and 390 px:

- [ ] On an item of `Asset 1`, open "…" › Set colour: None and ten colours, each named in words beside its dot, with None marked. Pick Purple: the menu closes and nothing on the item's own page heading changes.
- [ ] In All items a purple dot stands before that item's name and no space stands before names without a colour. The same dot shows on the item list of its asset's page. A long name still shortens beside its dot.
- [ ] Open "…" › Set colour again: Purple is marked. Pick None: the dot is gone from both lists without a reload.
- [ ] On Asset 1's page set Green: the dot shows in Assets, before Asset 1 in the Asset column of All items, on the item's Asset row and in its asset picker once Asset 1 is chosen. The picker's search results show no dots.
- [ ] Keep All items open in a second person's browser while the owner changes a colour: the dot changes there without a reload.
- [ ] The item's History names the field "Record colour" and the colours in words, such as Green → Purple, with the person who changed it. Picking the colour a record already has adds no line.
- [ ] As Samuel, an employee, open an item assigned to him: no Set colour in "…", and the dots show in the lists he may open.
- [ ] Block only the `SetRecordColour` GraphQL operation in devtools and pick a colour: a toast says exactly "Couldn't save the colour. Try again." and the old dot stays.
- [ ] A screen reader reads a coloured name as the name alone, and each menu choice as its colour's name.

## Bulk set links and list totals

On the example module's All items page (`/all-items`) with at least two pages of items, two assets (`A Source` and `B Target`), and three items on `A Source`: a Done item worth 3 points and two Planned items worth 1 point each, at 1440 and 390 px:

- [ ] Tick the Done 3-point item and the two Planned 1-point items, open Set Asset, type part of another asset's name in the search and pick it: every ticked item changes, the rows reload, `A Source` loses 5 Points and 3 Points done while `B Target` gains the same, and both asset pages show the new figures. Then tick the two Planned items on `B Target` and pick "No asset": they unlink, `B Target` loses 2 Points and keeps its Points done, and `A Source` stays as it was.
- [ ] Rows the viewer may not update are refused per row and counted: in the browser, as a viewer who may update some checked rows but not others, the warning says "N of M not changed" and Undo restores the changed rows; rewriting a saveFieldOfMany request so one row's value is a hidden or deleted asset id refuses that row while the others save, with no partial single-row failure. The mutation's per-row refusal and saved state are also covered by `packages/server/test/e2e/recordSaveFieldOfMany.test.ts`.
- [ ] The link menu shows "No `<field>`" first for an optional link, only linked records the viewer may read, and no "No `<field>`" for a required link; while a search is unsettled its record rows are disabled and Enter does not clear the link, an empty search says "No records found." and a failed search says "Couldn’t search records. Type again to retry."; Escape closes it and returns focus to "Set `<field>`", and keyboard arrows and Enter pick a row. At 390 px the menu stays inside the viewport.
- [ ] Beside the filter, check “50 of 120 items”, then “100 of 120 items” and finally “120 items” as rows load. Change the view or filter and check the new result count. Without a port count, Assets shows “50+ assets” until the last page. Grouped lists count all groups, including collapsed ones. A folded list keeps its title count.
- [ ] The Items tab's count shows the full total without a `+` and stays while paging; the Assets tab on the same page shows the loaded count with a `+` when more pages follow. At 390 px check the compact count beside the view selector and its full screen reader text.

## Closed records in link pickers

At 1440 and 390 px, use a link to a type with `closedWhen` on a filterable status choice, one closed record and over 50 open records.

- [ ] In a form and in the bulk Set menu, search for the closed record by name. Neither offers it. A record with no status is available in both.
- [ ] Open a link to the closed record. It appears once, ticked and highlighted directly under None. Press Enter and reload. The link stays. Repeat with an open record beyond the first 50 and one on the first page.
- [ ] Type another name. Only matches appear. Clear the search and check the current link is highlighted again. Pick another record, save and reopen. The old closed record is gone.
- [ ] Search for a record and press Enter twice quickly. The new link stays. In the form and bulk Set menu, search again and press Escape then Enter while the picker closes. No links change.
- [ ] In a form with a Save button, edit another field and replace the closed link. Reopen the picker. The saved record appears once below the ticked choice. Pick it to restore the link without losing the other edit. Pick None and reopen. The closed record stays until you save.
- [ ] Delay the title read. If the current link is in the search results, its title and tick appear. If neither query returns its title, no row is highlighted and Enter leaves the link alone.
- [ ] Highlight another record and close it in a second session. When its row disappears, Enter keeps the current link. If the search fails, explicitly choosing None by mouse or keyboard still clears the link.
- [ ] Find the closed record in its list. Filter the other list by that link and check the linked rows appear.

## Viewer filter chips

- [ ] Set `filterBar: true` on an Item `RecordList` with a list filter excluding Done and an active view with its own filter and at least two pages. Scroll until the second page loads. Pick Planned from Choice values and confirm the list returns to page one with only Planned items from the view. Add Assignee and check both chips apply. Markdown and multi-person fields stay out of Fields.
- [ ] Open an asset's page and press Filter… on its item list: Asset is not offered, as the page already holds it to this asset. On All items it is.
- [ ] On a numeric chip type `1.01` and press Enter. The field keeps the decimal while typing and the applied chip shows `1.01`.
- [ ] Filter to zero rows and use Clear: the rows come back constrained by the list filter and the view's conditions the chips cannot show. Reload with a chip active and confirm the chips come back, also after leaving the list and returning to it.
- [ ] Open the view whose filter the chips can show: its conditions appear as removable chips. Remove one and the rows widen, and the view saves; "…" › "Reset to default" brings the condition back. "Restore built-in views" brings back the declared chips.
- [ ] With 19 conditions from the list filter and the view's hidden ones, add chips until Filter… lists no field: the cap counts those conditions. On a list without views or word search, check that Filter… is disabled at the cap; on a searchable list, Filter… stays enabled and word search still applies while field choices are hidden. Change the view and check that its chips replace yours.
- [ ] Open a link that carries `chips` in its address: it wins over the remembered chips. Open a list after a page's field was removed: its remembered chip for that field is gone. An old link that carries `filter` opens the list without that filter.
- [ ] After selecting another view on a plain address, open an address with `chips` (including `chips=%5B%5D`) or another override: the address overrides win, the remembered view does not change, and a plain address still restores the remembered view.
- [ ] Start with a folded list on an empty view, switch to a populated view, and check that its controls and rows stay visible.
- [ ] At 390 px, add several chips and open a value picker with the keyboard. Check that the chips wrap and Clear stays reachable.
- [ ] Add Status, Assignee, Labels and Asset chips with "is not any of": listed values disappear, combining with other chips applies AND, and the chips survive a URL reload. On Assignee, unassigned rows stay; on Asset, rows without an asset stay; on Labels, records with none of the selected labels including unlabelled rows stay. On an optional choice field (when one is offered), rows without a choice stay; Status is required so it has no empty rows. The 20-condition cap still counts all chips.

## Date-time fields

On a module page whose record type declares a `datetime` field, such as an issue list's Created column and its issue details:

- [ ] At 1440 px the list cell shows only a date, such as "15 Dec 2026", with no clock time.
- [ ] Hovering the cell shows the time to the minute in the title tooltip, such as "15 Dec 2026, 14:32"; the cell is a `<time dateTime="…">` whose screen-reader text includes it.
- [ ] Opening the record's details shows the local date and time to the minute inline, and its History shows the same format.
- [ ] The date and time follow the browser's time zone to the minute in the en-GB 24-hour format. In a non-UTC browser time zone the local day and time are shown; default task descriptions use Europe/London.
- [ ] At 390 px the narrow list row keeps the date-only cell with its title and screen-reader text, and the detail line wraps without sideways scroll.
- [ ] Text that is not an ISO instant (simulated in the Compose database) shows unchanged in the list cell, details and history.

## State buttons and ticked rows

- [ ] At 1440 px and 390 px an item in Planned shows **Start** beside Edit, and an Active or Done item shows no Start. Start makes the item Active and its button goes without a reload.
- [ ] As the owner, calling `appPages { call(input: { action: "acme.example.startItem", valuesJson: { itemId: "<id>" } }) }` on an Active item answers `ConflictError` "This action isn't available for this record now." and the status stays Active; on an id nobody can read it answers `NotFoundError`.
- [ ] On All items, ticking three rows and choosing **Open selected** opens `/items/selected/<three ids>` titled "Selected items", listing those three, each a card with its reference, status and assignee; Back returns to All items. In the bar, **Open selected** is as small as **Set Asset**, and at 390 px it keeps its own width.
- [ ] As Samuel, the same address with one item he can't read shows not found, and with only his own items lists them.
- [ ] With more than 100 items, ticking the header, choosing **Select all** and then **Open selected** keeps All items open and toasts "Select 100 rows or fewer to do this at once." at 1440 px and 390 px.

## Email assignee

I-1 is assigned to Samuel and its status is Planned, as [module records](module-records.md#setup) seeds it. Ben holds Coordinator, so he may update items. Samuel may not.

- [ ] As Ben, at 1440 px and 390 px, open `/items/I-1`. **Email assignee** shows beside **Start**. Press it. A toast says "Email sent", and the status stays Planned.
- [ ] Mailpit shows one message to Samuel. The subject is "You are assigned I-1". The body has a paragraph "I-1 is assigned to you.", a button **Open the item**, and a footer that names his email and "you are assigned this item".
- [ ] As Samuel, `/items/I-1` shows no **Email assignee**.
