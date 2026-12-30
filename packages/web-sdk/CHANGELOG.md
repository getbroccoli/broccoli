# @getbroccoli/web-sdk

## 0.1.103

### Added

- `AppRecordList` from `@getbroccoli/web-sdk/records` shows the app's record list on your own screen: saved views, Filter, Group, Sort, Columns and the exports. You can draw cells yourself and add columns no field fills.
- `useReadRecordListsAgain` from `@getbroccoli/web-sdk/records` has the record lists on screen read their rows again. Call it after your own save made over a list, such as from a dialog.
- A view of a `RecordList` can set `group`, the field its rows are grouped by until the viewer picks another, and `empty`, what it says when it has no rows.

### Changed

- `RecordList` lines money up on the right, under a heading on the right, unless it is the first column.
- Group leaves out a field that the list's own `filter` holds to one value, such as the employee on a list of one person's records.

### What to change in your module

- Nothing. If your own screen has a table of records with its own filters, `AppRecordList` can replace it.

## 0.1.102

### Added

- A `RecordList` on an app page takes `importButton: true`: Import a spreadsheet then shows as a button beside the list's own actions, in the empty list too, instead of in its “…” menu.
- A `RecordForm` takes `createsMissing`, the link fields whose picker offers to add a record named as typed when none has that name.

### Changed

- A page under another one shows the link back to it at every width, not only on phones. It returns to the list as the person left it when they came from there.
- `Employee.email` in the core GraphQL schema may be null, for a person added without one.

### What to change in your module

- Handle a null `email` where a page queries employees. To use the new properties, set the page's `catalog` to `^0.1.102`.

## 0.1.101

### Added

- A `PersonTabPart`’s `useShown` may answer undefined while it still reads whether the person has the tab. The panel then shows its tabs together once every answer is in, so none moves.

### Changed

- Ticking a row in a long `DataTable` or `RecordList` is about twice as fast: only the checkboxes that change are drawn again.

### What to change in your module

- Nothing. If your `useShown` waits for a query, return undefined instead of false until it answers.

## 0.1.100

### Added

- PDF attachment previews have a Full screen button, in the Sheet and in the side panel.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.1.99

### Added

- `RecordColour` in the page catalog: the menu item "Set colour" for one record, with None and the ten label colours, and an optional `icon`. It goes in a `Menu`, and its record type sets `colour: true` (SDK 0.2.32).

### Changed

- None.

### What to change in your module

- Nothing. To let people colour records, raise the page's `catalog` to `^0.1.99` and add a `RecordColour` to its menu.

## 0.1.98

### Added

- `RecordList` takes a `menu` slot: Buttons shown as items of the list's own "…" menu, after Import.
- `useRecordImportSheet` from `@getbroccoli/web-sdk/records` opens the app's spreadsheet import from a module's own screen and says how many records it created.
- `SetupWizardStep`, `SetupChoiceCard`, `SetupChecklist`, `SetupChecklistRow` and `SetupStepBars` from `@getbroccoli/web-sdk/setup`: the parts of a setup inside the app, as Documents and Inventory have.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.1.97

### Added

- Page helpers resolve visible list views and their record queries for the web app and API.

### Changed

- The filter bar and page helpers share the same chip validation and field operators.

### What to change in your module

- Nothing. Existing page declarations and saved views work unchanged.

## 0.1.96

### Added

- The generated GraphQL schema includes the optional `openOnly` argument on `records`.

### Changed

- Link pickers in forms and bulk edits leave out records the linked type marks closed. List filters still offer them.

### What to change in your module

- Nothing. To mark records closed, set `closedWhen` on their record port with server SDK 0.2.30 or later.

## 0.1.95

### Changed

- A `DataTable` or `RecordList` that ends its page takes the height left in the window: its rows scroll, and the page does not. With content under it, a side column taller than the window, on a phone or in a short window, the table shows all its rows and the page scrolls.
- A list with content under it loads more rows from its Load more button, not as you scroll. The button's focus moves to the last row, so the new ones come next.
- A list does not load by itself while its Load more button has the focus.
- An open group's heading sticks right under the column names.
- A shade at the table's bottom edge shows that more rows follow.
- The bar for selected rows stays in view under the page title while the page scrolls.

### What to change in your module

- Nothing. For rows that scroll inside the table, make it the last thing on its page or tab.

## 0.1.94

### Added

- None.

### Changed

- The record list page description now explains how the app shows loaded rows and matching totals beside the filters.

### What to change in your module

- Nothing. Existing record ports and pages work unchanged.

## 0.1.93

### Added

- `useTablePages` from `@getbroccoli/web-sdk/data` appends cursor pages to a query's first result. Pass its `more` to `DataTable` or render `TableMore` under a narrow list.

### Changed

- Record lists and open table groups load more rows as you scroll. A button loads the same rows by keyboard and retries a failed request. The host uses `TableRevisionProvider` to refresh loaded pages on live changes and reconnects.

### What to change in your module

- Record lists and static tables need no changes. For custom tables use `useTablePages(query, data => data.items, row => row.id)` and render the returned connection's rows. Keep `pager` for workflows tied to one page.

## 0.1.92

### Added

- `useRecordExports` from `@getbroccoli/web-sdk/records`: the menu entries "Export in another format…" and "Past exports" for a list you build yourself, their panel, and an export of picked records. Broccoli's own record lists have them already.
- `downloadExport` from `@getbroccoli/web-sdk/records`: downloads the answer of an export request under the name the server gives it.
- `dateTimeText` from `@getbroccoli/web-sdk/format`: a day and time, such as "28 Dec 2026, 10:07".

### Changed

- A `DataTable`'s own `menu` entries come before Reset columns.

### What to change in your module

- Nothing.

## 0.1.91

### Added

- The generated core GraphQL schema includes `Employee.endDate` and `EmployeeUpdateInput.endDate`.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.1.90

### Added

- The page action `createRecord` adds a record of a type that declares `create`, from a form's state, with no page action of the module: `{ recordType, values, then }`.

### Changed

- Text and Markdown inputs of a record stop at the field's `maxLength`.

### What to change in your module

- Nothing is required. A page that uses `createRecord` asks for catalog `^0.1.90`; a page action that only creates one record can go.

## 0.1.89

### Added

- `PopoverContent` takes `collisionPadding`, the space it keeps from the screen's edge.

### Changed

- On a phone, a list's filter menu and its value pickers stay within the list's card.
- `CommandList` shows a shadow at its bottom while more rows follow.

### What to change in your module

- Nothing.

## 0.1.88

### Added

- A `Tab` of an app page can open another page of the module with `page`, and show only to a profile's holders, Admins and Owners with `requiresProfile`.

### Changed

- The left menu is one list. A `MenuItem` with `section: "MANAGEMENT"` no longer sits under a Management label: it shows among the others to the same people. `section` and `MenuSection` are deprecated.

### What to change in your module

- Nothing is required. Remove `section` from your menu items.

## 0.1.87

### Added

- Nothing.

### Changed

- `formatMoney` in `@getbroccoli/web-sdk/format` shows a whole amount with its currency's decimals, such as "£1,650.00", as record descriptions do. Number fields with a `currency` show the same in lists and record pages.
- A `RecordList`'s filter bar no longer offers a field that the list's own `filter` holds to one value with `equals`, `isMe` or `isEmpty: true`. Labels stay offered beside `equals`, as a record can carry several.

### What to change in your module

- Nothing, unless a test expects a whole amount without decimals.

## 0.1.86

### Added

- Nothing.

### Changed

- A `RecordList` with `toolbar: true` shows the same "Filter…" bar as `filterBar: true`, with word search and editable chips, in place of its own Filter button. A saved link with the button's `?filter=` opens the list without that filter.

### What to change in your module

- Nothing. `filterBar: true` beside `toolbar: true` still works and does nothing more.

## 0.1.85

### Changed

- `GroupMenu` in `@getbroccoli/web-sdk/ui` closes when a person picks how to group.

### What to change in your module

- Nothing.

## 0.1.84

### Added

- Nothing.

### Changed

- A row of a grouped `DataTable` that moves to another group no longer stays in its old group as well.

### What to change in your module

- Nothing.

## 0.1.83

### Added

- `HolidayCalendarPicker` in `@getbroccoli/web-sdk/terms`: picks a country, then a region, whose public holidays apply. It takes a fixed width from 640px, and the full width below.
- `holidaysOf` in `@getbroccoli/web-sdk/terms`: a calendar's holidays in words, "Scotland bank holidays" or "Germany – Berlin public holidays"; `isUkCalendar` tells the two apart.

### Changed

- `BankHolidayCalendar` left `@getbroccoli/web-sdk/graphql`: the API answers a calendar as a string with its code, such as `GB-SCT`.

### What to change in your module

- Import the `BankHolidayCalendar` type from `@getbroccoli/sdk/bankHolidays`, and replace `BankHolidayCalendar.Scotland` with `"GB-SCT"`.

## 0.1.82

### Added

- Nothing.

### Changed

- Nothing a module sees: only the package's own lint setup changed.

### What to change in your module

- Nothing.

## 0.1.81

### Added

- Nothing.

### Changed

- `change` and `writePromise` of `AgentPart` in `@getbroccoli/web-sdk/agents` are optional, so a module can name its tools' calls with `toolLabels` alone.
- A long unbroken name wraps in the header of a `Dialog` and an `AlertDialog`, in the title and the description.
- A long unbroken name wraps in the suggestions of a list's filter box and in a menu.

### What to change in your module

- Nothing.

## 0.1.80

### Added

- Nothing.

### Changed

- Nothing a module sees: lint comments left the source.

### What to change in your module

- Nothing.

## 0.1.79

### Added

- Nothing.

### Changed

- `prompts` and `abilities` of `AgentPart` in `@getbroccoli/web-sdk/agents` are optional and deprecated: no page shows them any more.

### What to change in your module

- Nothing. You can delete `prompts` and `abilities`, and their copy.

## 0.1.78

### Added

- Copy keys `table.automaticWidth` and `table.columnWidth`.

### Changed

- A screen reader reads a `DataTable` column header by its label alone, and the resize handle with the column's width.
- `RecordAttachments` hides its file input from screen readers, as its button opens it.

### What to change in your module

- Nothing.

## 0.1.77

### Added

- Nothing.

### Changed

- `RecordAttachments` names the file it refuses.

### What to change in your module

- Nothing.

## 0.1.76

### Added

- Nothing.

### Changed

- `formatCalendarDate`, and so `DatePicker` and every list, form and history of the app, shows a date as "11 Dec 2026". It was "11/12/2026" in some places and "Fri 11 Dec" in others.

### What to change in your module

- Nothing, unless a test expects "11/12/2026" from `formatCalendarDate`.

## 0.1.75

### Added

- `DiscardPrompt` takes `changes` to name the record that would lose changes, and how many when they are counted, `onDiscard` to drop them when the page stays open, and a function as `unsaved` to be asked as the person leaves. It goes on by itself when a save finishes while it asks.
- `DiscardDialog` in `@getbroccoli/web-sdk/ui`: the same question for changes dropped without leaving the page.
- `Drawer` takes `loading`, for a drawer that another one replaces once its record is read: focus then goes to the new drawer and not back to the page.

### Changed

- A dialog's close button stays in its corner when a long dialog scrolls. `DialogContent` and `AlertDialogContent` now lay their children out as a column that scrolls as one. The button's × is the one drawers use.

### What to change in your module

- A dialog that takes away the padding of `DialogContent` should drop `closeLabel` and place its own `DialogClose`, as the close button now takes its corner from that padding.
- A dialog that gave its body its own scroll can drop it.

## 0.1.74

### Added

- Nothing.

### Changed

- `parts.personCache` also runs after a person is removed, so a module drops the rows it cached about them.

### What to change in your module

- Nothing. A module that caches a person's rows can set `personCache` to drop them.

## 0.1.73

### Added

- `DrawerForm` in `@getbroccoli/web-sdk/ui`: a record to add or change in a drawer over its list, full screen on a phone, with Cancel and Save. It stays open while `busy`, and asks before closing when `unsaved`.
- `Drawer`, `DrawerHeader` and `DrawerPlaceholder` in `@getbroccoli/web-sdk/ui`: the same drawer for a record that is only read, and for one that is loading, failed to load or is gone.

### Changed

- Nothing.

### What to change in your module

- Nothing. A module that built its own drawer from `Sheet` can use `DrawerForm`.

## 0.1.72

### Added

- `filterBarText` in `@getbroccoli/web-sdk/ui`: the filter bar's own phrases, also in the shared copy as `filters.*`.
- `Notice` in `@getbroccoli/web-sdk/ui`: the amber box that tells the reader something before they go on.
- `RemovalWarning` in `@getbroccoli/web-sdk/people` shows what a `PersonRemovalPart` found, and that it is checking.
- `PersonLine` in `@getbroccoli/web-sdk/people`: a small photo and a name on one line.
- `sendAttachment` and `MAX_ATTACHMENT_BYTES` in `@getbroccoli/web-sdk/records` upload a file to a record outside `RecordAttachments`.
- `saveFile` and `saveResponseFile` in `@getbroccoli/web-sdk/data` save a file to the viewer's downloads.

### Changed

- `FilterBar` no longer needs `text`; without it, the bar uses `filterBarText()`.

### What to change in your module

- Nothing. A module that copied the filter phrases can delete them.

## 0.1.71

### Added

- `convertMinor`, `cardRate`, `differsFromReference`, `isUsableRate`, `parseRate` and `divideHalfAway` in `@getbroccoli/web-sdk/format`: the same arithmetic as in `@getbroccoli/sdk`, so a form shows what the server will store.
- `currencyLabelOf` in `@getbroccoli/web-sdk/format` names a currency in a list, such as `GBP · British pound`.
- `moneyAmountText` in `@getbroccoli/web-sdk/format`: an amount as the plain text its input shows, such as `186.40`.

### Changed

- The package now depends on `@getbroccoli/sdk`, whose money and rate arithmetic it re-exports.

### What to change in your module

- Nothing.

## 0.1.70

### Added

- Nothing.

### Changed

- A segmented `TabsList` with more tabs than fit grows by its scrollbar where scrollbars take up space, as on Windows. The scrollbar used to cover the lower half of the tabs.

### What to change in your module

- Nothing.

## 0.1.69

### Added

- `ListView.basedOn` and `ListViewSaveInput.basedOn` in the core schema: the module view a person's own view was copied from.

### Changed

- A copy of a module's list view keeps the view's conditions that no filter shows, such as a date before `$today`. It listed more records than the view before. Renaming or removing the view in your module takes these conditions off its copies.

### What to change in your module

- Nothing.

## 0.1.68

### Added

- `hiddenFields` on `RecordRow` in the core schema: the fields that are empty because the reader may not read their value. Leave them out of a form.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.1.67

### Added

- `SETTINGS_FIELDS` (`custom.*`): name it in the `fields` of a `RecordDetail` or an app page's `RecordForm` to show every field admins added to the record type in Settings, in their order.

### Changed

- Nothing.

### What to change in your module

- If a record type takes custom fields, add `custom.*` to its record page, or the fields admins add there never show. Range your page's catalog at `^0.1.67`.

## 0.1.66

### Added

- Nothing.

### Changed

- The reason for rejecting an item in `TaskDecision` is a box of three lines, so a long reason stays readable.
- `TaskResultForm` renders nothing while it has no choices or comment to show, instead of an empty form that leaves a gap.

### What to change in your module

- Nothing.

## 0.1.65

### Changed

- An approval whose items the approver can no longer open, such as after a manager change, says how to get it decided.

### What to change in your module

- Nothing.

## 0.1.64

### Changed

- Picking a field in a `FilterBar` opens its values at once, instead of leaving a chip that reads "select…".
- A date filter in a `FilterBar` opens its calendar at once, and picking a day closes it.
- While someone types in a `FilterBar`, headings without a match are left out.

### What to change in your module

- Nothing.

## 0.1.63

### Added

- `parts.personRemoval` (`PersonRemovalPart`): a module's warning in the dialog that asks to remove a person, such as assets they still hold.
- `RecordForm`'s `images`: `false` keeps images out of its Markdown fields.

### Changed

- Nothing.

### What to change in your module

- If a Markdown field is hidden from some readers of the record, set `images: false` on its form: an image joins the attachments, which they see.

## 0.1.62

### Added

- In the core schema, `RecordAttachments.keptReason` says why nobody may delete a record's files now, and `deleteAttachment` answers `ConflictError` with that reason.

### Changed

- `RecordAttachments` shows that reason under the files and leaves out Delete while a record keeps its files.

### What to change in your module

- Nothing. To keep a record's files, return the reason from `keepAttachments` in its record type, with SDK `^0.2.6`.

## 0.1.61

### Added

- `DiscardPrompt` from `@getbroccoli/web-sdk/ui` asks "Discard your changes?" before a page with unsaved changes is left or reloaded. With `saving` it lets the person leave while the changes are being saved.

### Changed

- `byteSizeText`, and so a record's attachments, shows a file between 1 KB and 1 MB in kilobytes. A small photo no longer reads "0.0 MB".

### What to change in your module

- Nothing.

## 0.1.60

### Changed

- The core schema says that a document category's `folders` are the ones the caller sees. Someone who only reads documents gets the folders holding a file they may open, not every folder.

### What to change in your module

- Nothing.

## 0.1.59

### Changed

- A `DataTable` whose `selection` has `canSelect` hides its checkboxes while no row shown can be picked and none is ticked. When only some can, the other rows stay in line with them.

### What to change in your module

- Nothing.

## 0.1.58

### Changed

- A `Checkbox` with `indeterminate` shows a dash instead of a tick, so a table's header no longer looks as if every row is selected when only some are.

### What to change in your module

- Nothing.

## 0.1.57

### Changed

- On a phone, a `Toaster` toast is a centred pill as wide as its text, as on a computer. It no longer runs to the right edge.

### What to change in your module

- Nothing.

## 0.1.56

### Added

- A module's `approvalPreviews` part shows its own component for a record in an approval, such as a receipt with its values marked. Without one, the approver sees the record's first file.
- `TaskDecision` takes `itemPreview`, what the selected item shows, and `about`, what comes under the items.
- Items of a `TaskDecision` may carry `recordType`, `recordId` and `descriptionMarkdown`, and attachments of `useRecordAttachments` say whether they open `opensInline`.

### Changed

- An item approval shows its items in a list with the selected one beside it; on a phone, one at a time. A request with one item uses the same layout, and no item starts as approved.

### What to change in your module

- Nothing required. If you render `TaskDecision` for a form of kind `ITEMS` yourself, put it in a flex column with a height: it fills its container and keeps its footer at the bottom.

## 0.1.55

### Changed

- A module's `settingsMenu` items show in the Settings menu under Modules, listed with the other modules' from A to Z.

### What to change in your module

- Nothing.

## 0.1.54

### Added

- A `FilterField` option can be `loading`: its chip shows a placeholder bar until the name is known.
- `PopoverContent` takes an `anchor`, the element it opens at when that is not its trigger.
- The generated core GraphQL schema includes `ListView.layout` and `ListViewSaveInput.layout`, a view's saved sort, group and columns.

### Changed

- The white background of a segmented `Tabs` strip slides to the tab you open. It moves at once under reduced motion.
- `FilterBar` keeps its `trailing` actions on the filter field's row; the chips take the rows below.
- A table toolbar no longer draws a divider before its "…" menu.
- On a phone, a table toolbar's filter field, Group, Sort, Columns and "…" are 44 px high.
- `SortMenu` and `GroupMenu` show their choice in grey after the label, and their rows, like the "…" menu's, are 44 px high on a phone. The toolbar no longer uses the copy keys `table.sortedBy` and `table.groupedBy`; they stay for modules.
- A filter chip is light grey throughout, and the filter field's icon is a grey outline.
- A `DataTable`'s rows fade for 200 ms while they reload, and at once under reduced motion.

### What to change in your module

- Nothing.

## 0.1.53

### Added

- The generated core GraphQL schema includes `EmployeeCreateInput.locationId`; the person starts on that location's default terms.
- It also includes `Setup.inviteOrigin`, the address invite links open at, and `User.canAddPeople`, whether the signed-in user may add people.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.1.52

### Added

- `@getbroccoli/web-sdk/codegen` is published with its types. A GraphQL Code Generator config imports `documentsOutput`, `schemaTypesOutput` and `cacheOutputs` from it.

### Changed

- That import now resolves from the npm package. The helpers are unchanged.

### What to change in your module

- Nothing. An existing import of `@getbroccoli/web-sdk/codegen` stays as it is.

## 0.1.51

### Changed

- A `DataTable` row with `onRowClick` no longer opens when a click lands in a menu or dialog its cells opened, such as a row menu's Rename.
- A right-aligned `DataTable` column's header ends over its values; a sortable one shows its sort arrow before the label.
- A row with an open menu is highlighted whole, its pinned first cell too.
- A compact table's footer starts where its cells' text does.
- A dialog or alert dialog opened over a panel or another dialog fades what sits under it.

### What to change in your module

- Nothing.

## 0.1.50

### Added

- `Note`: an info line with an information icon. Its `text` may be literal or read from the page's state. It changes nothing.
- A `Menu` may hold sub-menus, one level deep. Each child's label is the item, with a ›, and its buttons open beside it. A sub-menu needs a label and holds only buttons.
- `DropdownMenuSub`, `DropdownMenuSubTrigger` and `DropdownMenuSubContent` are exported for that sub-menu.
- A `Button` and a sub-menu may name `icon`, a Phosphor component name drawn before the label.

### Changed

- A choice option's `icon` is drawn before its label in lists, details and status. A date field's `pastTone` of `NEGATIVE` shows a date before today in red.

### What to change in your module

- Nothing required. A page that uses `Note`, a sub-menu, or an icon on a button or sub-menu sets its catalog to `^0.1.50` and `broccoli.webSdk` to `^0.1.50`.

## 0.1.49

### Added

- `Button.shownWhen` `{ recordType, recordId, field, values }` in the page catalog: the button shows only while the record's field holds one of `values`, as the viewer reads it.
- `MAX_LISTED_RECORDS` (100) from `@getbroccoli/web-sdk/pages`: the most records a page param listing records takes; the browser refuses a navigate with more.

### Changed

- A navigate binding's param may be a list of ids, such as a list's `bulkSelection`; the address joins them with commas for a page param that lists records.

### What to change in your module

- Nothing required. A page with such a button sets `catalog` to `^0.1.49` and `broccoli.webSdk` to `^0.1.49`, and gives the action it calls the same `shownWhen` so the server refuses a call while the button is hidden.

## 0.1.48

### Added

- `StatusPill` takes an optional `className`, merged after its own classes, so a long warning can wrap (`whitespace-normal`) without changing every status.

### Changed

- Approval notes under a decision item wrap when the sentence is wider than the card.

### What to change in your module

- Nothing required. A screen that shows a long warning in a `StatusPill` passes `className` and sets `broccoli.webSdk` to `^0.1.48`.

## 0.1.47

### Added

- `TaskDecisionItem.notes`: short warnings shown under an approval item's title. A query that omits them still renders the decision.

### What to change in your module

- Nothing required. A task query that shows a decision adds `notes` on each result-form item. Set `broccoli.webSdk` to `^0.1.47` when the module's own screen renders those notes.

## 0.1.46

### Added

- `MenuSection`, and `MenuItem.section` (`MAIN` or `MANAGEMENT`, default `MAIN`) and `MenuItem.requiresProfile` (a full profile key). The app shows a Management item, or one that names a profile, to holders of that profile and to Admin and Owner.
- `Viewer.permissionProfiles`: the profile keys the session already returns, so a page can read `useViewer().permissionProfiles`.
- `notFound` from `@getbroccoli/web-sdk/router`, so a module page can refuse a direct address.

### What to change in your module

- Nothing required. A management screen sets `section: "MANAGEMENT"` and `requiresProfile`, and sets `broccoli.webSdk` to `^0.1.46`.

## 0.1.45

### Added

- `DatePicker` and `CalendarDayPicker` take an optional `toDate`, the latest `YYYY-MM-DD` date that can be picked, such as today for a day already past.

### What to change in your module

- Nothing.

## 0.1.44

### Changed

- Source comments name the new import lint rule; nothing a module uses changed.

### What to change in your module

- Nothing.

## 0.1.43

### Added

- `TaskDecision` item decisions mode: one Approve/Reject choice per item, "Approve all", a rejection reason for each rejected item, an overall comment, counts, Submit and Cancel. Partial choices persist in local storage keyed by user and task; rejection reasons and the comment stay in the page's memory only, so reopening keeps them and a reload clears them. A draft clears on submit and cancel, stays after a refused decision, and the host clears it for a closed task, sign-out, a session refused as signed out and a switch of person. A one-item decision keeps its choice and reason the same way: `taskDecisionDraftKey`, `readTaskDecisionDraft`, `saveTaskDecisionDraft`, `clearTaskDecisionDraft` and `clearTaskDecisionDrafts`.
- `TaskDecision` takes optional `commentForName`, `draftKey`, `forAssignee` (relabels choices as "Approve for {name}" / "Reject for {name}" with a required comment) and `onCancel`; `useAppTaskActions().markDone` takes optional `{ forAssignee }`; a one-item request keeps the plain buttons.
- `TaskResultForm` takes optional `initialComment` and `onCommentChange`, so a host can keep a comment it typed.
- `DataTable` selection accepts optional `canSelect(row)` so only rows the person may act on get a checkbox.

### Changed

- `TaskDecisionForm` gains optional `kind`, `items` and `requireRejectReason`; `display` may be null for an items form. `TaskDecisionItem.readable` tells `TaskDecision` when to block a decision on an item the viewer cannot open.

### What to change in your module

- Existing choice forms keep their behaviour. Code reading a task form directly should narrow to a choice form before using `display` or `options` and check for null or omitted values. Code reading a submitted result should check `code` before using it as a string because item decisions supply `items`.
- Include `items.readable` when querying an item decision form for `TaskDecision`.
- To enable delegation in a module dialog, pass the current assignee's display name as `forAssignee`. The server records the decision for the task's actual assignee. Pass a `draftKey` if the dialog should save a partial item decision.

## 0.1.42

### Added

- `formatMoneyValue`, `parseMoneyAmount`, `CURRENCY_CODES` and `CURRENCY_MINOR_UNITS` in `@getbroccoli/web-sdk/format`: money is formatted in its own currency always with the scale's digits ("£186.40", "¥1,000"), and decimal input parses exactly into MoneyJson by the ISO 4217 scale. The form editor and record lists use them for the new `money` field kind, and the Workspace settings currency card lists the supported codes.

### Changed

- `formatMoney` for `number` fields keeps its existing formatting, such as £1,650. Exact money shows the currency’s full scale, such as £1,650.00.

### What to change in your module

- Nothing required. To show or edit a `money` record field, core lists, details and forms use web SDK `^0.1.42`; a custom screen may call `formatMoneyValue` and `parseMoneyAmount` for MoneyJson values.

## 0.1.41

### Added

- The generated core GraphQL schema includes `AppMenuEntry.section`, which is `MAIN` or `MANAGEMENT`.

### What to change in your module

- Existing modules need no changes.

## 0.1.40

### Added

- `FilterBarSearch.description` for a second line under the filter field's find entry, `FilterBarSearch.placeholder` for a search input naming what it searches, `FilterBarSearch.removeLabel` for the search chip's remove button name, and `FilterBarSearch.accepts` to refuse a typed search while keeping the entry open with its draft. `FilterCommand` shows the description beneath the search entry with an Enter key hint, and `FilterBar` keeps the search chip's remove button accessible.
- The page catalog's `RecordList` description explains word search on a `filterBar: true` list from the Filter pill over the title and fields marked `searchable`, the `?q=` address state, the search chip, title highlighting, and the searched empty state with Search all and Clear search (`^0.1.40`).

### Changed

- The web app's record lists replace the title-only Find entry with word search over the title and searchable fields, keep the query in the address, highlight matched words and offer Search all and Clear search when a searched view has no rows.

### What to change in your module

- Nothing required; existing `FilterBar` callers keep their `onFind` behavior and close the entry as before, and `description`, `placeholder`, `removeLabel` and `accepts` are optional. To let a `filterBar: true` record list's word search read a text or Markdown field, mark it `searchable: true` on the record type with SDK `^0.1.36`; the search entry's placeholder and second line name the records and matching fields.

## 0.1.39

### Added

- The `notAnyOf` filter chip operator, labelled "is not any of", on choice, person, labels and link fields, mapped to `notInJson` with the same value shape, picker and availability checks as `isAnyOf` (`^0.1.39`). It requires a server running SDK `^0.1.35` for `notInJson`.
- Page catalog `RecordListFilter.notIn` (`^0.1.39`), mapped to `notInJson` for every filterable field kind, filled for `$today` and checked for page-state reads like `in`. With `filterBar: true`, `notIn` shows as an editable `notAnyOf` chip only on choice, person, labels and link fields; other kinds keep it as a hidden condition.
- Personal saved list views for every `RecordList` with `views` on a supporting Broccoli build (`^0.1.39`): module views can be edited, renamed, hidden and restored per person, people add their own views, chips save to the account, and sort, shown columns, order, group, folded groups and widths stay in the browser per view. Lists without `views` keep the existing browser-remembered view.
- `DataTable` accepts optional `columnWidthsFallbackId`; `useSavedWidths` reads that fallback's widths when the table's own widths key is absent or malformed, so a new view reads the list-wide widths (`^0.1.39`). It requires the newer web SDK.

### Changed

- The page catalog's `RecordList` description explains personal saved views, `notIn` filters and the new chip operator.
- Existing `DataTable` callers keep their widths and layout.

### What to change in your module

- Nothing required. `catalog: "^0.1.39"` declares page-spec `notIn` support; `columnWidthsFallbackId` requires web SDK `^0.1.39`; existing lists with `views` gain personal saved views on a supporting server build without module changes; `notInJson` and the new chip require server SDK `^0.1.35`.

## 0.1.38

### Added

- Record lists show an optional total when the record type's port offers `count`: an ungrouped list with a nonzero total shows "N <labelPlural>" in its footer for the current view, filters and chips, and a `Tab`'s `count` shows that total without a `+` (`^0.1.38`). Grouped lists keep their group counts and no footer total, and a grouped tab sums those group counts; without a port count, ungrouped lists stay as before and a tab shows `+` only when another page follows.
- `RecordList.bulkSetFields` accepts `link` fields (`^0.1.38`) registered in `editableFields`; their menu searches linked records the viewer may read, and an optional link also offers "No <field>" to clear it.

### Changed

- The page catalog's `RecordList` and `Tab` descriptions explain link bulk set and list totals.

### What to change in your module

- Nothing required. With `@getbroccoli/sdk` `^0.1.34` and page catalog `^0.1.38`, a port with `count` shows the list footer total and an exact tab count; name link fields in `bulkSetFields` (registered in the record type's `editableFields`, with an update grant covering the field) to let people set them in bulk.

## 0.1.37

### Added

- Markdown attachments and Markdown documents preview as formatted Markdown, read from the authorized URL up to 256 KiB; an unavailable file shows its message with Download. Raw HTML stays text, links are limited to web and mail addresses, and images load only from the record's own attachments, including attachments on other loaded pages. `FilePreview` takes optional `sizeBytes` and `attachments`; `ReadOnlyRecordAttachments` takes optional `recordType` and `recordId` to resolve referenced images.
- `RecordAttachments` takes `preview: "side"`: below viewport width 64rem it keeps the Sheet over the page, and at wider viewports it shows an inline preview beside the list when the section is at least 42rem wide, stacking it below the list in narrower containers; without it the Sheet stays. The page catalog's `Attachments` takes the same `preview` prop (`^0.1.37`).
- `filePreview.loading`, `filePreview.markdownUnavailable` and `attachments.previewEmpty` copy strings.

### Changed

- CSV previews share the capped preview reader and fetch with `cache: "no-store"`.
- The page catalog's `Attachments` says picking a file previews it.

### What to change in your module

- Set `preview: "side"` on an `Attachments` element to show an inline preview beside the list when the section is at least 42rem wide at viewport widths of 64rem or more (stacking below the list in narrower containers), opening it over the page below that width; existing callers keep the Sheet. If you render `FilePreview` yourself, pass `sizeBytes` and the record's attachments for Markdown previews.

## 0.1.36

### Added

- `DataTable` takes `groups`: each group's heading with its count sticks to the top while its rows scroll, folds, and ends with "Show N more" when more rows load on demand.
- `GroupMenu`, the toolbar's "Group · Status" menu, with fields that may show as unavailable and why.
- `BulkBar` takes `selectAll`: "Select all N" once the page is selected, then "All N selected".
- `DataTable` takes `onColumnsReorder` and `columnWidthsId`: viewers drag a header to move its column and drag its edge to change its width, and the widths are kept.

### Changed

- The Sort menu's trigger names the sorted column and its direction.
- The Markdown editor shows an image upload as a block with a spinner and the file name at the image's size, and a refused upload as its reason with Retry and Remove. An image shows a ring on hover and when selected, with a remove button, and a line shows where a dragged image lands.

### What to change in your module

- None.

## 0.1.35

### Added

- None.

### Changed

- A table's first column keeps its normal right padding beside a row's checkbox, so its header fits, and shows its edge line only while the rows are scrolled sideways.
- `FilterBar` wraps a chip's text instead of cutting it, and on a narrow list gives its `trailing` actions a row of their own, so a chip and Clear stay on one line.
- `BulkBar` keeps Clear on the count's row on a narrow screen.

### What to change in your module

- None.

## 0.1.34

### Added

- `DatePicker` takes `format`, how the chosen date reads on its button, and `clearLabel`, which shows a Clear button under the calendar that empties the value and closes it.
- `CalendarDayPicker` is the calendar of a `YYYY-MM-DD` value, for a part that opens a day without a field button, such as a bulk "Set <field>".
- `FilterBar` takes `trailing`, the toolbar's actions, which it keeps at the end of its chip row instead of letting them take a row of their own.

### Changed

- `TableToolbar` and `DataTable`'s `toolbar` take a function that receives the actions, so a toolbar whose chips wrap keeps Sort, Columns and the "…" menu beside the chips.
- The page catalog says a bulk "Set <field>" opens its values for one click, that a labels cell changes in place and follows the record's update right rather than a storage column, and that a label is created from the picker with a colour of its own.

### What to change in your module

- A date field clears from inside its calendar now: drop any clear button you drew beside `DatePicker` and pass `clearLabel` to name it.
- If you build a toolbar with `FilterBar`, give `TableToolbar` a `start` function that passes the actions to `FilterBar`'s `trailing`, so a wrapping chip row keeps them on its line.

## 0.1.33

### Added

- None.

### Changed

- `TableViews` reports a pick of the open view too, so a caller puts back what that view sets.
- A page spec allows one list whose views, toolbar or filter bar uses the page address: chips live in the address, as views and sort do, so a page with a second such list is refused.
- A view's filter holds fixed values: a condition that reads the page's state is refused, because a chip would freeze that value into the address.
- Segmented `TabsTab`s carry their side padding, so a label no longer touches its pill's edge.
- The page catalog's `RecordList` text says a view's conditions on chip fields show as its chips, that a chip row lives in the page address and comes back on the next visit.

### What to change in your module

- If a page has more than one list with `filterBar: true`, keep one: their chips would share one address. Split the page, or drop the filter bar on the other list.
- If you render `TableViews` yourself, its `onChange` also fires for the open view; ignore a pick equal to `active` when it must not repeat.
- Move a view's condition that reads the page's state, such as `{ "$state": "/me" }`, to the list's own `filter`, where it stays hidden from the chips; use `isMe` for the viewer.

## 0.1.32

### Added

- `FilterBar` offers a `labels` kind, whose chip picks from the shared labels, and a `link` kind, whose chip picks the linked record type's records through `renderLinkPicker`.

### Changed

- A link chip keeps the ids its picker selected while their titles are missing from the cache, showing a fallback label until the titles come back; only its label changes, never the condition it sends.
- The page catalog's `RecordList` text names the labels and link fields a `filterBar` filters on.

### What to change in your module

- A list with `filterBar: true` now offers chips on its filterable labels and link fields too; nothing changes in the page spec.

## 0.1.31

### Added

- `TableToolbar`, `TableToolbarButton`, `TableViews` and `SortMenu` build a table's one-row toolbar: views as tabs with a "More…" menu, a Sort menu and icon buttons whose labels hide on narrow screens.
- `DataTable` takes `toolbarEnd`, shown before Columns, and `menu`, items of a "…" menu after Reset columns.
- `FilterBar` takes `search`, to find typed text as a removable chip, and `views`, to open a saved view from its command.

### Changed

- `FilterBar` opens from a "Filter…" pill and renders no box of its own: put it in a toolbar or another wrapping flex row. Its chips wrap onto their own line.
- `ColumnsMenu` no longer has Reset columns; `DataTable` puts it in the "…" menu.
- A `DataTable`'s bulk bar stays while its rows reload, its buttons disabled.
- Segmented `TabsTab`s keep their label on one line; a strip too wide for its row scrolls.
- A `RecordList`'s toolbar is one row: views, the Filter pill, actions, Sort, Columns and a "…" menu with Reset columns and Reset view. Typing in the pill finds text in the title field. "Set `<field>`" in the bulk bar changes every checked row (at most 500), on other pages too, and the page's other lists show the change.

### What to change in your module

- If you render `FilterBar` yourself, wrap it in `TableToolbar` or a `flex flex-wrap` row.

## 0.1.30

### Added

- A `RecordList` takes `bulkSetFields`, the choice, person, date and checkbox fields the viewer can change on every checked row. The bulk bar then starts with a "Set `<field>`" menu for each, says how many rows it could not change, and offers Undo. It needs `bulkSelection` and a record type with `storage`.
- Lists with more than five `views` show the first four and a "More…" menu for the rest.

### Changed

- None.

### What to change in your module

- Nothing. Add `bulkSetFields` to a list to replace a bulk action that only sets one field.

## 0.1.29

### Added

- `DataTable` takes an optional `tableId`. The table then shows a Columns menu where each person hides, shows and reorders its columns, and the browser remembers the choice per person.

### Changed

- None.

### What to change in your module

- Nothing.

## 0.1.28

### Changed

- A person’s panel takes a module’s own tabs through `personTabs` (`PersonTabPart`) instead of parts under their key facts through `personOverview` (`PersonOverviewPart`). Each tab names its `id` in the panel’s `tab` parameter, says with `useShown` whether this person has it, and reads what it shows with its `Component`.

### What to change in your module

- Replace `personOverview` with `personTabs`, and a `PersonOverviewPart` with a `PersonTabPart` whose `useShown` reads only what decides the tab’s visibility. A definition that still adds `personOverview` is refused at start, so nobody runs a module missing its screen.
- The panel’s own tab ids `overview`, `documents`, `terms` and `history` are taken, and two modules may not use one tab id.

## 0.1.27

### Added

- `FilterBar` lets viewers find fields and choice values and edit filter chips. It shares the record filter shape.
- Set `filterBar: true` on a catalog `RecordList` to let viewers narrow its results with filter chips.

## 0.1.26

### Added

- An input form's month field takes and returns a `YYYY-MM` value.
- A CSV attachment shows a preview of its first 50 rows and downloads directly.
- `ReadOnlyRecordAttachments` lists a record's attachments without upload or removal.

### Changed

- CSV previews say when more rows are available and skip fetching oversized attachments.

## 0.1.25

### Added

- A page’s `Labels` block shows a record’s labels and lets people who can change the record create, assign and remove labels.

### Changed

- `Field` and `RecordList` show the built-in `labels` field as coloured chips.
- `usePayloadMutation` also reads the payload of a root mutation that selects its `error` field.

### What to change in your module

- Use page catalog `^0.1.25` for `Labels`, and turn labels on for its record type in the server entry.

## 0.1.24

### Added

- The page catalog offers an overflow `Menu`, a destructive Button variant and a delete-access check for Buttons.
- `RecordList` can bind bulk selection to page state and show Buttons or Menus for the selected rows.
- `MarkdownField` accepts attachments and previews their images as they arrive. It can report the attachment ids its images reference.

### Changed

- Editable picker cells omit the trailing chevron.
- The page catalog explains breadcrumbs and what a Markdown form needs to accept an image.

### What to change in your module

- Use catalog `^0.1.24` to add menus, destructive Buttons, delete-access checks or bulk actions.
- If you render `MarkdownField` directly, pass `attachments={attachments}` and `onImage={upload}` from `useRecordAttachments` to show and upload images. To load just the referenced attachments, pass the ids reported by `onAttachmentImagesChange` to the hook.

## 0.1.23

### Added

- A `RecordList` binds `change` to `saveField` (catalog `^0.1.23`), so a viewer who may update a row changes its choice, person, people, date and checkbox cells in place; the list's record type needs a port `storage`. In a list whose rows can be picked, the first column picks the row and stays read-only.
- `RecordDetail`, `Field` and a `RecordList` column show `createdBy`, who created the record, as its history names them.
- The package ships this `CHANGELOG.md`.

## 0.1.22

### Added

- A `RecordList` takes `views` (2 to 6 named views, each with its own filter, order and columns) or `toolbar: true`, with filters and optional columns, and keeps the open view, sort, filters and shown columns in the page address; its `actions` slot holds Buttons above the rows.
- A Markdown field takes pasted, dropped or picked PNG and JPEG images through `MarkdownField`'s `onImage`, fed by `useRecordAttachments(...).upload`: the upload inserts an attachment reference into the text.
- `MAX_LIST_FILTERS` states how many conditions a list may take.

## 0.1.21

### Added

- Bind an app page `RecordForm`'s `change` to `saveField`: Broccoli saves each changed field itself, so the form may hold several fields and needs no page action.

## 0.1.20

### Changed

- A dialog with no body puts its header and footer together, without the empty band between them.

## 0.1.19

### Added

- `StatusPill` shows a status in one of four `StatusTone`s, and `formatMoney` and `formatNumber` format money and plain numbers.

## 0.1.18

### Changed

- The Markdown editor's whole box takes a click and puts the cursor where it was clicked, and a clickable table row shows the hand cursor over its buttons too.

## 0.1.17

### Added

- `TableSkeleton` takes a `columns` count, for a table of another width.

### Changed

- Toasts read calmer: a step's result shows one short message, attachments say "File added" or "File deleted", and an upload shows its percentage.

## 0.1.16

### Added

- An app page `RecordForm` shows a date field (`YYYY-MM-DD`, `null` once cleared) and starts a choice field at its `default`.
- `DatePicker` takes `disabled`.

## 0.1.15

### Added

- `usePayloadMutation` takes `awaitRefetch`, which resolves before the refresh finishes, and `TaskDecision`'s `onSettled` receives the outcome that ended the task.

## 0.1.14

### Added

- `useRefetchOnFocus` reads a query again when the window regains focus.

## 0.1.13

### Changed

- The page catalog's descriptions say that `Page.titleField` names a text field, and that a form saves a text or number field on Enter or when it loses focus.

## 0.1.12

### Changed

- Every dialog shares one frame with three widths (`s`, `m`, `l`), and Enter in a one-line field of a page's dialog presses its first primary Button.

## 0.1.11

### Changed

- Tables take the prototype's look: the first column stays put while the rows scroll sideways, rows are denser and open on a click, and a group's heading folds its rows and shows their count.

## 0.1.10

### Added

- `Tabs` and `Tab` in the page catalog, with an optional row count and tabs hidden while empty; `Page.titleField` shows a form's field as the page title, and a `RecordList` takes an `empty` line.
- A `RecordForm` takes `save` (`as_you_go` or `on_button`) and `hints`, and gives the `change` and `save` events; an `InputForm` input takes a `hint`.
- `FilePreview` and `useRecordAttachments` upload a record's files with progress, cancel and retry, and `tabSlugOf` gives a tab's part of the address.

## 0.1.9

### Added

- `byteSizeText` writes a file's size for a screen.

## 0.1.8

### Added

- Attachments on a record: `RecordAttachments`, `useRecordAttachments`, and the catalog's `Attachments` and `History` components.
- `Progress` in the page catalog, and a `RecordList` that takes `order`, `fold`, `checkField` and `checkState`; an app page's `RecordForm` shows every kind of field and gives `change`.
- A menu item takes an `operation`, so only a person who may do it sees it.

## 0.1.7

### Added

- `Dialog` in the page catalog, for an app page only: a form over the page, whose Buttons save, and whose state starts empty each time it opens.

## 0.1.6

### Added

- `@getbroccoli/web-sdk/markdown`: `Markdown` shows a record's Markdown, `MarkdownField` edits it with a toolbar, and `MAX_MARKDOWN_LENGTH` is what a field holds.
- The catalog's `Markdown` component shows one Markdown field formatted, and a `RecordForm` edits a Markdown field.

## 0.1.5

### Added

- `defineWebModule` takes `pages` in the app shell, in Settings or in setup, with typed paths, search and nested pages; `webSdkRange` and `WEB_SDK_VERSION` state which web SDK a module was built for.
- `parsePageSpec(input, { kind })` checks a page as a process page or as an app page: named slots, the `call` and `navigate` actions, a subtitle and side column on `Page`, `Button.requires` with `access: "create"`, and `RecordList.selectionField`.
- A setup part may give `freshFinishInput`, and setup's `SetupFrame` and `BackToReview` say where going back leads.

## 0.1.4

### Added

- `InputForm` in the page catalog: text, email and long text inputs that read no record, each checked against its kind; `pageInputsOf` and `inputStateOf` read the state a page's inputs write, and `MAX_INPUT_LENGTHS` holds each kind's limit.

## 0.1.3

### Added

- `TaskList` in the page catalog shows the viewer's own open tasks, soonest due first, each opening its page or the task.
- `Button.requires` shows a button only to a viewer who may update the record.

## 0.1.2

### Added

- `RecordForm` in the page catalog: inputs for a record type's fields, each writing its state path and starting from the record's values.

## 0.1.1

### Added

- `@getbroccoli/web-sdk/pages`: the page catalog, `parsePageSpec`, `stateValueAt` and `portFilterOf`, so a module describes its process pages in one place.
- Task screens: `TaskDecision`, `TaskResultForm` and `TaskResultButtons`, with `useAppTaskActions` to mark a task done.
- `defineWebModule` takes pages in the app shell, Settings and setup; `useViewer` gives the signed-in person, and a setup part lets a module add its own setup step.

## 0.1.0

### Added

- First release.
