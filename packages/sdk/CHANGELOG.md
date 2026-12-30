# @getbroccoli/sdk

## 0.2.36

### Added

- A record list source's `title` can be an SQL formula, for a record whose name is not in one column. `listRecords` hands its value to `toRecord` as the second argument, pages by it, and searches it.
- `ReceiptReading` has an optional `itemHighlights`: where each of the receipt's items is printed, by the item's index in `items`. `highlights` still holds the merchant, date, total, VAT and currency only.
- The module guide says how to show the record list on your own screen, and that a list view can set `group` and `empty`.

### Changed

- None.

### What to change in your module

- None. For a formula title, name `titleField` too, and set `"sdk": "^0.2.36"`.

## 0.2.35

### Added

- None.

### Changed

- `Employee.email` may be null: a workspace can add people who don't sign in without a work email. Everyone who signs in has one.

### What to change in your module

- Handle an employee without an email wherever the module reads `email`: leave the cell empty, and tell people apart by `id`. A notification to someone who doesn't sign in is still accepted, and sends no email.

## 0.2.34

### Added

- The `@getbroccoli/sdk/drivingDistances` subpath with the `DrivingDistances` handle. `between(ctx, { from, to })` asks Google Maps for the driving distance between two addresses in metres, or answers which address it couldn't find, that no route exists, or that it is unavailable. `available(ctx)` says whether the workspace can look distances up.

### Changed

- None.

### What to change in your module

- Nothing, unless the module shows driving distances. Then take `drivingDistances` from `create` and set `"sdk": "^0.2.34"`. Google's terms don't allow keeping an answer: show it, and never store or cache it.

## 0.2.33

### Added

- Uploading a module package answers `startupBytes`, what the module adds to the first page everyone loads, and `warnings` when that is over 35 kB or its web entry imports a large shared library. A warning refuses nothing.
- A person tab, the rows, note and settings section of employment terms, an approval preview and Today's cards may be React `lazy` components: the app shows a placeholder while one loads, or nothing for a note or a Today card, and carries on without one that fails.

### Changed

- The app loads the web entries of module packages together instead of one after another.
- The module guide covers what loads first, and says to choose an app page before a web entry.

### What to change in your module

- Nothing has to change. If an upload warns, load what the first page doesn't need with `lazy`; see "What loads first" in the guide.

## 0.2.32

### Added

- A record type may set `colour: true`: people who may update a record can give it one of the label colours, shown as a dot before its name in its list and wherever it is linked. Core stores the colour, writes it to the record's history and removes it with `records.delete`.

### Changed

- None.

### What to change in your module

- Nothing. Colours are off until you turn them on. To offer them, set `colour: true` and put a `RecordColour` in the record page's menu (web SDK 0.1.99).

## 0.2.31

### Added

- An app page may set `opensFirst`: another page of the module that opens in its place while `when` is true for the viewer, such as a setup nobody has finished.

### Changed

- The module guide covers `opensFirst`, a list's `menu` slot and opening the spreadsheet import from your own screen.

### What to change in your module

- Nothing.

## 0.2.30

### Added

- `RecordPort.closedWhen` names a filterable choice field and the option ids that close a record. `storedRecordType` accepts the same rule on its port.

### Changed

- With this rule, pickers for setting a link leave out closed records. Existing links, lists and filters still show them.

### What to change in your module

- Nothing is required. To leave finished jobs out of link pickers, for example, add `closedWhen: { field: "status", values: ["done"] }` to the job port.

## 0.2.29

### Added

- None.

### Changed

- The module guide now explains how the app shows loaded rows and matching totals beside the filters.

### What to change in your module

- Nothing. Existing record ports and pages work unchanged.

## 0.2.28

### Added

- `recordExports` in a module's contribution: formats people can export records in, their own or another module's, with a preview, problems, a download and past exports (`RecordExportRegistration` and its parts, from `@getbroccoli/sdk/records`). The recipe `recordExport.md` shows a whole one.
- `Records.readCustomFields(ctx, recordType, recordIds)`: the custom fields the caller may read on many records at once.
- A module profile's `coreGrants` may name `employee`, only to read sensitive fields the module declares itself.
- `BankAccounts.read` also gives the account name and the building society roll number.

### Changed

- `BankAccountDigits` is now `BankAccountDetails`, and the old name is deprecated.

### What to change in your module

- Import `BankAccountDetails` in place of `BankAccountDigits`. The old name still works.
- If you build a `BankAccounts` or `Records` of your own in tests, add the new members.

## 0.2.27

### Added

- A record type may set `omitsHiddenChangesOf`: the fields whose changes leave the history of everyone `hiddenFields` hides them from, so not even the change shows. An edit of nothing else leaves out its line.
- `employees.withReadableEndDate(ctx, employeeIds)` returns the people whose end date the caller may see.

### Changed

- A person's end date can be set in the People panel. `employees.readLeavingDates` returns it as before; approvals for the reports of a manager who has left go to the next manager above.

### What to change in your module

- Nothing is required. Set `omitsHiddenChangesOf` when knowing that a hidden field changed already says too much. If your module shows something that tells of a date still to come, such as the days after someone's last one, ask `withReadableEndDate` first.

## 0.2.26

### Added

- A record type's `create` may be only its `fields`: Broccoli checks the right and the values, inserts the row in the type's `storage` and writes the `CREATED` history line, for pages, imports and agents. `fill` sets the module's own values, `check` refuses a row and `created` runs what follows in the same transaction.
- `records.create(ctx, tx, { recordType, values })` creates a record the same way from a page action or a job.
- `maxLength`, `min`, `max` and `integer` on a field. Broccoli refuses a new value past them on create, save, bulk save, import and process pages; a stored one stays.

### Changed

- `RecordCreate.run` is gone. `check` gets an optional `tx`, given when a record is being created.
- `RecordPort.read` gets an optional third argument `tx`, given when the record may have been created in that transaction.
- A value a unique index already holds is refused with `INVALID_INPUT` and the field error code `taken`, under its field.
- Markdown fields without a `maxLength` hold 20,000 characters on the server too.

### What to change in your module

- Replace `create.run`: move the values it set itself to `fill`, its refusals to `check`, and events or related rows to `created`. Remove its rights check, insert and history line.
- A record type with `create` needs a `storage` on its port.
- A port with its own `read` that a link points to reads through `tx` when it is given: `read: (ctx, ids, tx) => …ormOf(tx ?? orm)…`. `storedRecordType` does so already.
- Replace checks of length or range in page actions and `fieldSaved` with the field's limits.

## 0.2.25

### Changed

- The left menu is one list. A `menu` entry with `section: "MANAGEMENT"` no longer sits under a Management label: it shows among the others, by position, to the same people. `section` is deprecated.
- An entry stays active on the pages its page's tabs open.

### What to change in your module

- Nothing is required. If your module has two entries, one for everyone and one for its managers, keep the first and link the second page from its tabs with a `Tab`'s `page` and `requiresProfile` (web SDK 0.1.88). Remove `section`.

## 0.2.24

### Added

- Nothing.

### Changed

- When a field save changes a link and the old or new record's title cannot be read, the save now fails instead of writing history without the title. A record the person may not read still saves without one.
- The module guide shows whole amounts with pence and says that a list's filter bar leaves out a field the list's own `filter` holds to one value, except labels.

### What to change in your module

- Nothing, unless a record port throws for a record the person may not read: leave that record out or refuse with `FORBIDDEN`, as any other error now stops the save.

## 0.2.23

### Added

- `TriggeringEventRegistration.label` and `fields`: the names admins see for your event, its payload fields and their values when they build a process in Settings.

### Changed

- Nothing.

### What to change in your module

- Nothing is required. Give your triggering events a `label` and `fields`, so admins can choose them; an event without a `label` stays out of the builder.

## 0.2.22

### Added

- Nothing.

### Changed

- The module guide says that a list's `toolbar: true` includes the filter bar.

### What to change in your module

- Nothing.

## 0.2.21

### Added

- `BankHolidayCalendar` takes any country's code, such as `DE`, and any region's, such as `DE-BY`, beside the UK's.

### Changed

- `BankHolidayCalendar` is a string with a calendar's code: `GB-ENG`, `GB-SCT` and `GB-NIR` replace `england_and_wales`, `scotland` and `northern_ireland`. `parseBankHolidayCalendar`, `BankHolidays.read` and the terms setup still accept the old names; what Broccoli returns has the new codes.
- `BANK_HOLIDAY_CALENDARS` is gone: the list of calendars grows with the built-in data.

### What to change in your module

- Compare a working week's `bankHolidayCalendar` with the new codes, such as `GB-SCT`.
- Replace a list built from `BANK_HOLIDAY_CALENDARS` with `HolidayCalendarPicker` of `@getbroccoli/web-sdk/terms`.

## 0.2.20

### Added

- `Records.findSameFiles(ctx, recordType, recordIds)`: the other records of the type that hold a byte-identical file, when the caller may see both files.
- `employees.trusted(tx).readWhoMay`: the active people who can sign in and hold a permission.
- `approvals.trusted(tx).moveApproval`: asks again for an approval that waits on one person, such as a former manager.
- The event `employees.manager_changed`, with the people whose manager changed and who managed them before.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.2.19

### Added

- `attachmentsReadableSince` on a record type with `attachments: true` returns the earliest time from which this reader may see each record's files. Core leaves older files out of every list and refuses them by id, for screens, links and agents alike.

### Changed

- Saving a field to a value that a unique index of the table turns down is refused with "Another <label> already has this <field>.", with a field error, instead of failing.

### What to change in your module

- Nothing. Without `attachmentsReadableSince`, whoever reads a record sees all its files.

## 0.2.17

### Added

- `RecordTypeRegistration.omitsLinesAbout`: a record type among `references` whose lines a history page leaves out for a reader who may not read the record they name, instead of showing them with hidden values.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.2.16

### Added

- Nothing.

### Changed

- Nothing a module sees: lint comments left the source.

### What to change in your module

- Nothing.

## 0.2.15

### Added

- `active` on a choice field's option: `false` keeps the option's name on records that hold it, while forms and imports no longer offer it.

### Changed

- An import finds a linked record by its title in any letter case, an exact title first, and adds a missing one once however the rows write it.

### What to change in your module

- Nothing.

## 0.2.14

### Added

- Nothing.

### Changed

- `formatDay` in `@getbroccoli/sdk/dates` always names a day with its year and no weekday, such as "20 Nov 2026", as lists, forms and records do. It no longer takes today.

### What to change in your module

- Call `formatDay(date)` without `today`; a module built before keeps working. Update a test that expects "Fri 20 Nov" from it. Use `formatShortDay` where a text should still name the weekday.

## 0.2.13

### Added

- `RecordTypeRegistration.subjectsOf` gets the transaction core reads in, when it has one, as its second argument.

### Changed

- `records.setFields` saves the custom fields of a record created in the same transaction.
- An imported row and its custom fields are saved together or not at all.
- `records.saveField` and `saveFields` refuse a field the type's `hiddenFields` hides from the caller, so nobody writes over a value they cannot see.
- `parseCalendarDate` refuses the year 0000, which Postgres cannot hold.

### What to change in your module

- Read through the second argument of `subjectsOf` when it is given: `subjectsOf: async (ids, tx) => …(tx ?? orm)…`. A type that ignores it cannot take custom fields on a record created in the same transaction, so its imported rows with custom fields are refused.

## 0.2.12

### Added

- `agentToolPart` and `agentTool` in `@getbroccoli/sdk/agents` build a module's `agentTools` part from one list, each tool with its name, scope, description, schemas and answer together.

### Changed

- Nothing.

### What to change in your module

- Nothing: a part with its own `scopes` and `register` still works. Move to `agentToolPart` to name each tool once.

## 0.2.11

### Added

- `@getbroccoli/sdk/exchangeRates` does the arithmetic of a rate exactly: `convertMinor` converts an amount, `cardRate` gives the rate a card used, `differsFromReference` compares two rates, `isUsableRate` checks a typed one, and `parseRate` and `formatRate` read and write one.
- `divideHalfAway` in `@getbroccoli/sdk/money` divides whole numbers and rounds half away from zero, as `multiplyMoney` does.

### Changed

- Nothing.

### What to change in your module

- Nothing.

## 0.2.10

### Added

- `csvTextOf` in the new `@getbroccoli/sdk/csv` writes rows as a CSV file a spreadsheet opens safely, and `withoutFormulaGuard` reads such a cell back.
- `nameTakenOr` in `@getbroccoli/sdk/db` turns a write that breaks a unique name into `INVALID_INPUT` on `name`, code `taken`.
- `requireEmployee` in `@getbroccoli/sdk/security` gives the caller's own employee id, or refuses with your message.

### Changed

- `labelConditions` matches nothing when it gets both `none` and `mustHaveLabels`. It used to ignore `mustHaveLabels`.

### What to change in your module

- Nothing.

## 0.2.9

### Added

- Nothing.

### Changed

- A field a record type's `hiddenFields` names for the reader, and whose value the record leaves out, no longer shows as an empty field in their forms, and its list cell cannot be edited. Saving used to write the empty value over the hidden one.

### What to change in your module

- If your port's `read` and `list` leave out a value some readers may not see, name its field in `hiddenFields`, and keep it out of a list's `bulkSetFields`.

## 0.2.8

### Added

- `formatDay` in `@getbroccoli/sdk/dates` names a day as `formatShortDay` does, such as "Fri 20 Nov", and one of another year than today's with its year, "20 Nov 2025".

### Changed

- An import reads a money field with the "<label> currency" column an export writes beside it, and refuses an amount with a mark it cannot read, such as `$12` at a company in pounds, instead of taking it as the company's currency.

### What to change in your module

- Where a text may name a day of another year, use `formatDay` in place of `formatShortDay`.

## 0.2.7

### Added

- A record type's `create` may give `check`: the refusal each row of an import would get, so the import's review shows it before anyone approves.

### Changed

- An import creates a missing linked record in the same transaction as the first row that names it. When that row is refused, the linked record is not left behind.
- A menu entry with `requiresProfile` also shows to Admins and Owners, who hold every right on modules' objects.
- The module guide explains `create.check` and the web part `personRemoval`.

### What to change in your module

- If a type's `create` has `createsMissing`, read the linked record in `run` through `tx`: another connection does not see it yet.
- If `run` can refuse a row, such as for a value already in use, add `check`.

## 0.2.6

### Added

- `keepAttachments` on a record type with `attachments: true` returns why a record's files may not be deleted now, or null when they may. Core refuses the delete with that sentence, and the record's attachments show it instead of Delete. Adding a file stays possible.

### Changed

- Nothing.

### What to change in your module

- Nothing. Without `keepAttachments`, files are deleted as before.

## 0.2.5

### Added

- Nothing.

### Changed

- Every night, core deletes the attachments of records that no longer exist, such as those a database cascade removed. It asks the record type's `loadRecords` which ones still do.

### What to change in your module

- If a record type has `attachments: true`, check that its `loadRecords` returns every stored record, archived ones included, and throws when loading fails. The files of a record it leaves out are deleted for good.

## 0.2.4

### Added

- Nothing.

### Changed

- The module guide says that changes to a list view, a module's own included, save to the viewer's account by themselves, and that Reset to default brings a module view back.

### What to change in your module

- Nothing.

## 0.2.3

### Added

- `labelConditions` from `@getbroccoli/sdk/records`: the SQL conditions that keep a list's records by their labels.
- A record type's `property` may set `sharing`, so each record says who reads it besides those with a grant on `all`. `RecordPropertyReach.sharedScopeOf` checks one record.

### Changed

- Nothing.

### What to change in your module

- Nothing required.

## 0.2.2

### Added

- A record type's `approvalDetails` gives the "Label: value" lines an approver reads about each record beside its Approve and Reject.
- `Tasks.listOpenTaskHolders` says who holds the open task on each record, and since when.

### Changed

- An approval's items carry their record's type, id and description.
- The module guide lists the web part `approvalPreviews`.

### What to change in your module

- Nothing required. Add `approvalDetails` when core's own description of the record is too little to decide on.

## 0.2.1

### Added

- The module guide shows how to verify record permissions in a preview.

### Changed

- Nothing.

### What to change in your module

- No SDK change required. Follow the preview check when testing restricted records.

## 0.2.0

### Added

- `ModuleCreateDependencies`: the core services and host handles a module's `create` receives.

### Changed

- `defineModule` infers those handles and checks the contribution's keys and value types. An unknown key, a misspelt handle, or a misspelt `parts` name is a compiler error, including when the contribution is held in a variable.

### What to change in your module

- Raise `sdk` to `^0.2.0` in `broccoli-module.json` and `@getbroccoli/sdk` to `^0.2.0` in `package.json`, then rebuild. Remove a repeated `create` annotation, or keep `Pick<ModuleCreateDependencies, ...>` for the handles you use. Correct unknown keys. A module that uses another module's exports keeps that provider's type and lists its id in `dependsOn` as a string literal, on a parameter that also includes `ModuleCreateDependencies`, such as `({ "acme.lookup": lookup }: ModuleCreateDependencies & { "acme.lookup": Lookup })`.

## 0.1.64

### Added

- `storedRecordType` derives records, checked reads and subjects from storage and scope. Pass `property` with a subject column; a sensitive value with no subject reaches only the owner and system. A title, text, choice or markdown field is text, varchar or char, and a boolean field is a boolean column. `complete` must keep each record's id, order and title.

### Changed

- The module guide uses the factory for ordinary records.

### What to change in your module

- Adopt the helper for UUID-backed plain records and keep special policy in custom ports. Pass `property` with a subject. A custom record type must itself treat a sensitive value without a subject as null, as the Example item does. Give text, choice and markdown fields a text column and a boolean field a boolean column.

## 0.1.63

### Added

- Nothing.

### Changed

- The module guide names the new places in Settings: People › Locations, and Manage modules (was Modules).

### What to change in your module

- Nothing required.

## 0.1.62

### Added

- Nothing.

### Changed

- The module guide describes saved list views as they work now: a view's filters, sort, group and columns save together with Save view, and the views and the `actions` slot sit above the table.

### What to change in your module

- Nothing.

## 0.1.61

### Added

- `TrustedEmployees.readWorkingWeeks` accepts `move`, a planned move to other terms, and answers with the weeks people would have after it.

### Changed

- Nothing.

### What to change in your module

- Nothing required.

## 0.1.60

### Added

- The module guide explains which versions a module's caret range accepts, and that an incompatible SDK is a new minor the module rebuilds for.

### Changed

- Nothing in the API.

### What to change in your module

- Nothing for this release.

## 0.1.59

### Added

- Nothing.

### Changed

- The module guide says what happens to a web entry the app refuses: the app opens without the screens that entry adds, and the browser console gives the reason. It also refuses a page at an address another page has, such as `/login`, and an entry that takes longer than 30 seconds to load.

### What to change in your module

- Nothing, unless a page of yours has an address that the app or another module has: give it its own.

## 0.1.58

### Added

- Nothing.

### Changed

- The module guide's introduction to modules moved to https://docs.getbroccoli.com/docs/extend/. The old address no longer works.

### What to change in your module

- Nothing required.

## 0.1.57

### Added

- The module guide links to a short introduction to modules, https://kb.getbroccoli.com/docs/develop/.

### Changed

- Nothing.

### What to change in your module

- Nothing required.

## 0.1.56

### Added

- `ReceiptReading.highlights`: where the merchant, date, total, VAT and currency are printed on the receipt, as `{ field, page, box }` with the box in fractions of the page. `ReceiptHighlight` and `ReceiptHighlightField` name them.

### Changed

- Nothing breaks: `highlights` is optional and missing when the reading found none.

### What to change in your module

- Nothing required. A module that shows receipts can draw the boxes and sets `"sdk": "^0.1.56"`.

## 0.1.55

### Added

- `Employees.readLeavingDates(ctx, employeeIds)`: each readable employee's leaving day, the end of their latest employment, past or future; others are left out.

### Changed

- `Employees` has one more method. A test double that builds the whole handle adds it.

### What to change in your module

- Nothing required. A module that lists who is leaving calls it and sets `"sdk": "^0.1.55"`.

## 0.1.54

### Added

- `Notifications.forPageAction(ctx, tx).notify(notice)`: a page action emails one person, or each person of a list, with a template the module registered. `PageNotice` names the recipient (`employee`, `record_employee` or `record_employees`), the template key, the record and a key of 1 to 200 characters. Email is the only channel. `PageActionMail` is that call.

### Changed

- `Notifications` has `forPageAction` beside `trusted`. A test double that builds the handle provides both.

### What to change in your module

- Nothing required. A page action that emails someone calls `forPageAction` with one of the module's own templates and sets `"sdk": "^0.1.54"`. `trusted` is unchanged, for process steps.

## 0.1.53

### Added

- `RecordCreate.createsMissing`: link fields for which an import creates the linked records no title matches, once per name, for an importer who may read and create them, through the linked type's own `create`, before the rows that name them. Each lists the linked type's `create` fields more import columns may fill.

### Changed

- Imports read link fields by the linked record's exact title and person fields by work email, so `create.run` may get a linked record's id or a person's employee id. A title or email that matches nothing, or several records, is a problem on its row.

### What to change in your module

- Nothing required. A record type whose `create.fields` names a link or person field now gets those columns in imports: check the id in `run` as your own edits do, and set `"sdk": "^0.1.53"`. Add `createsMissing` to a link whose missing records an import should add.

## 0.1.52

### Added

- `FieldOption.icon`: a Phosphor component name, such as `Laptop`, drawn before the option's label in lists, details and status.
- `FieldDescription.pastTone`: set `"NEGATIVE"` on a date field so a date before today shows in red. Today and later stay plain.

### Changed

- Nothing.

### What to change in your module

- Nothing required. A module that sets `icon` or `pastTone` sets `"sdk": "^0.1.52"`. A name that is not a Phosphor component name, `pastTone` on a field that is not a date, or any tone other than `NEGATIVE` is refused at startup. A page that shows a `Note`, a sub-menu, or an icon on a button or sub-menu sets its catalog and `broccoli.webSdk` to `^0.1.50`.

## 0.1.51

### Added

- `PageActionRegistration.shownWhen` and `PageActionShownWhen`: an action runs only while the record named by one of its params holds one of the listed values in a field. Broccoli refuses another call with `CONFLICT`, and one naming a record the caller cannot read with `NOT_FOUND`, before `run`. Broccoli refuses to start a module whose rule has no values, names a field that is no choice or link or an option its choice does not offer, or a `recordIdParam` the action's object params lack.
- `many: true` on an `AppPageDeclaration` param: the param lists up to 100 records by id, comma-separated, and the page gets them as a list of `{ id, title }`. The page opens only when the viewer reads every one.

### What to change in your module

- Nothing required. A module whose page button applies only in some record states gives the action and its Button the same `shownWhen`; a module whose list opens the checked rows on a page gives that page a `many` param. Set `"sdk": "^0.1.51"`.

## 0.1.50

### Added

- `RecordTypeRegistration.create` (`RecordCreate`): the fields it fills and `run(ctx, tx, values)`, which creates one record from field values by name. A record type that has it gets Import beside Export CSV on its lists: people who may create its records upload a CSV or Excel file, check every row, and approve to create the ready ones.

### What to change in your module

- Nothing required. A record type whose records people should import implements `create`, whose `run` checks the caller with `records.requireCreate` and its own rules, appends the `CREATED` history line, and sets `"sdk": "^0.1.50"`.

## 0.1.49

### Added

- `shownWhen` on `FieldDescription` and `CustomFieldDeclaration`: a field shows only while a choice or link field of the same record holds one of the listed values. Screens leave it out otherwise; its value is kept.
- `isFieldShown(field, values)`, `FieldShownWhen` and `fieldShownWhenSchema` in `@getbroccoli/sdk/customFields`, so agent tools, screens and core read and check the rule the same way.

### Changed

- `CustomFieldDefinition` carries the field's `shownWhen` rule when it has one.

### What to change in your module

- Nothing required. A module with fields that apply only to some records sets `shownWhen`, leaves hidden fields out of its agent tools with `isFieldShown`, and sets `"sdk": "^0.1.49"`.

## 0.1.48

### Added

- `FieldDescription.formula`: a read-only port field that shows a field of a linked record, such as `asset.name`. Broccoli reads it through the linked type's port with the reader's own rights and stores nothing; forms never show it and saves drop it.
- `RecordStorage.expressions`: the SQL value of each formula field a list filters, sorts or groups by.
- `Records.read(ctx, recordType, ids)`: the records the caller may read through the type's registered port, with formula fields filled, for agent tools. It keys each record as its id was given, leaves malformed ids out and refuses more than 1,000 ids.

### What to change in your module

- Nothing required. To show a linked record's field, add a formula field to the port and set `"sdk": "^0.1.48"`. A module that passed its own port to its agent tools may read through `records.read` instead to get formula values.

## 0.1.47

### Added

- A link field may name core's `location` record type: the company's locations, which Settings › Locations adds and renames. Lists filter by it and pages pick and show it by its current name.
- `Employees.readLocations(ctx, locationIds)` returns each location's id and name, when the caller may read any person. The `Location` type is exported from `@getbroccoli/sdk/employees`.

### What to change in your module

- Nothing required. A module that links its records to company locations adds a `uuid` column that references `public.locations(id) on delete set null`, a link field `to: "location"`, and sets `"sdk": "^0.1.47"`.

## 0.1.46

### Added

- `RecordTypeRegistration.approvalNotes`: short notes for an approval of the type's records, as the reader may see them. Core asks only when the decision shows more than the title.

### What to change in your module

- Nothing required. A record type whose approver should see a warning implements `approvalNotes` and sets `"sdk": "^0.1.46"`.

## 0.1.45

### Added

- The `@getbroccoli/sdk/exchangeRates` subpath with the `ExchangeRates` handle. `rateFor(tx, { from, to, on })` returns the cross rate between two currencies on a day, from the European Central Bank's daily rates. `available(ctx)` says whether any rate has been stored. Any signed-in caller may ask; a typed rate does not need it.

### What to change in your module

- Nothing, unless the module converts money at the daily rate. Then take `exchangeRates` from `create` and set `"sdk": "^0.1.45"`.

## 0.1.44

### Added

- `@getbroccoli/sdk/bankAccounts`: `BankAccounts.read(ctx, employeeIds)` returns the saved UK account digits the caller may read. A missing id is unreadable; `null` means they may read it and none is saved.
- `notifications` on the handles a module's `create` receives, so the module can queue its own email with `notifications.trusted(tx).notify`. The email is skipped when the recipient made the change.

### What to change in your module

- Nothing required. A module that reads bank details or sends its own email sets `"sdk": "^0.1.44"` and takes `bankAccounts` and `notifications` in `create`.

## 0.1.43

### Added

- `ModuleProfile.coreGrants`: read grants on core objects for a module profile's holders. `bank_account` is the only object a module may be granted; Broccoli refuses to start on any other object, on an action other than `read`, on `fields`, `sensitiveFields` or `onlyRecords`. A module that is off gives none.
- The `bank_account` permission object: a person's UK bank details, whose subject is the person.
- The module guide explains core grants with a Finance profile example.

### Changed

- Built-in Employee reads and changes their own bank details; built-in Admin, and so Owner, reads and changes everyone's.

### What to change in your module

- Nothing, unless a profile needs to read bank details. Then add `coreGrants: [{ key: "<module id>.bank_account.read.all", object: "bank_account", actions: ["read"], scope: "all" }]` to it and set `"sdk": "^0.1.43"` in `broccoli-module.json`.

## 0.1.42

### Added

- The `@getbroccoli/sdk/files` subpath with the `Files` handle (`readReceipt`, `receiptReadingAvailable`) and the receipt reading types `ReceiptReading`, `ReceiptField`, `ReceiptItem`, `ReceiptItems`, `ReceiptReadInput`, `ReceiptReadResult`, `ReceiptReadFailureReason` and `ReceiptUnreadReason`.
- The `files.receipt_read` domain event, carrying the attachment id with either the reading or a failure reason (`unavailable`, `refused`, `unreachable`).
- `RecordAttachment.sha256`: the lowercase hex SHA-256 of the attachment's file bytes, so a module can find exact duplicates.

### Changed

- Record attachment lists and reads carry `sha256`.

### What to change in your module

- Nothing required. A module that receives the `files` handle can call `files.readReceipt(tx, { attachmentId, categoryNames })` to queue a receipt reading and listen for `files.receipt_read`; ask `files.receiptReadingAvailable(ctx)` before showing receipt scanning. Use `sha256` to compare attachments.

## 0.1.41

### Changed

- Source comments name the new import lint rule; nothing a module uses changed.

### What to change in your module

- Nothing.

## 0.1.40

### Added

- Approval requests accept optional `items` (1 to 100 distinct records) and `requireRejectReason`. `approvals.approval_requested` carries both, and `approvals.approval_finished` carries each item's result in request order, plus `outcome.onBehalfOfEmployeeId` when someone decided for the assignee.
- `cancelApproval` treats the reason `"replaced"` as reserved: the task closes with "Replaced by a newer request" and `approvals.approval_finished` ends with `endedWithoutOutcome: "replaced"`.
- `APPROVE_FOR_OTHERS` core operation for deciding an approval task for its assignee with a comment. Admin and Owner hold it by default.
- `TaskResultForm` gains an `"items"` kind; `TaskItemDecisionCode`, `TaskItemResult` and `MAX_RESULT_COMMENT_LENGTH` are exported.

### Changed

- `ApprovalRequest` takes an optional `items` list and `requireRejectReason`; `ApprovalRequestedPayload` gains both fields. `ApprovalFinishedPayload` gains `items`, `outcome.onBehalfOfEmployeeId`, and `"replaced"` in `endedWithoutOutcome`.
- `TaskResultForm` is now a union of choice and items forms; read `options` only on a `"choice"` form.

### What to change in your module

- Switch exhaustively on `endedWithoutOutcome` must handle `"replaced"`; a feature that replaces its own request cancels with `reason: "replaced"` and ignores that ending for its record.
- `approval_finished` readers that need item results read `items` (empty without items or an outcome); `approval_requested` listeners read the new fields.
- Narrow `TaskResultForm` on `kind` before reading `options`; an items form's results are in `approval_finished.items`.

## 0.1.39

### Added

- Scoped record types can register one property with ordinary and sensitive values. A module can narrow grants on its own permission object with `onlyRecords`.
- `Records.securityForWrite(ctx, tx)` gives the caller's context with every record check (read, delete, write and the SQL reach lists build) reading the reporting line through `tx`, for checks after locking a record. While acting as someone, each check also refuses an actor who may no longer act as that employee. It is built on the optional `SecurityContext.withDirectory(directory)`.

### Changed

- Core history, attachments and labels apply the registered property's reach. SDK query helpers apply it to lists, search and counts when the query source includes the property. Custom queries apply the same check to the stored subject and value. Write checks use the field limits of the grants that reach the stored value.
- `SecurityContext.hasGrant` no longer counts a `self` grant narrowed by `onlyRecords` while someone acts as its holder, as that grant reaches no record then. A type with a property also refuses custom fields at startup until custom field visibility follows the record's value.

### What to change in your module

- For records that are private until shared, follow the [recipe](recipes/privateRecords.md). Types without a registered property keep their existing scope rules.
- After locking a record in a transaction, check it with `records.securityForWrite(ctx, tx)` instead of `ctx`, so a reporting line changed earlier in that transaction counts.

## 0.1.38

### Added

- A `@getbroccoli/sdk/money` subpath with exact `Money` and `MoneyJson` values, the ISO 4217 minor-units table `CURRENCY_MINOR_UNITS`, `parseCurrencyCode`, `parseMoney`, `moneyJson`, `parseMoneyAmount`, `moneyAmountText`, `moneyText`, exact `addMoney`, `subtractMoney`, `multiplyMoney` (decimal rate, half away from zero), `splitMoney`, `totalsByCurrency` (one subtotal per currency in first-seen order, never converted), and the `CompanyCurrency` handle contract.
- The `money` field kind in record ports, with `FieldDescription.currency` accepting `"company"` to default to the current company currency and allow any supported currency, a fixed ISO 4217 code to require that currency, or no setting to allow any supported currency with no default. A money value in a port record, on the wire and in saves is MoneyJson, such as `{ "minor": "18640", "currency": "GBP" }`, or `null`.
- `RecordStorage.money` for each money field's `{ minor, currency }` column pair; `recordStorage` checks both columns against the table. `listRecords` sorts money by currency code, then exact minor units. `listRecords` and `countRecords` apply money conditions before paging or counting, respectively.
- `bigint` and `char` column builders exported from `@getbroccoli/sdk/db`.

### Changed

- `FieldDescription.currency` on other kinds is refused with a message naming number and money fields.
- `RecordCondition` range bounds may hold MoneyJson values in one currency for money fields; `recordConditionSql` needs the currency expression for every money condition.

### What to change in your module

- Nothing required for existing fields. To add money, use `kind: "money"`, choose the default and currency rule above, give the port a `storage.money` pair for its two columns, and return MoneyJson in the port's values. Raise your module's SDK range to `^0.1.38`. Number fields with `currency` keep their existing formatting, such as £1,650. Exact money shows the currency’s full scale, such as £1,650.00.

## 0.1.37

### Added

- `AppPageDeclaration.menu.section`, `"MAIN"` (the default) or `"MANAGEMENT"`. A `MANAGEMENT` entry must name `requiresProfile` and shows under the left menu's Management label, after the main entries. GraphQL `appMenu` returns each entry's `section`.
- The module guide explains the Management section.

### What to change in your module

- Existing modules need no changes. To add a page to the Management section, set `section: "MANAGEMENT"`, set `requiresProfile` to the name of a profile your module declares, and set `"sdk": "^0.1.37"` in `broccoli-module.json`.

## 0.1.36

### Added

- `FieldDescription.searchable` on `text` and `markdown` fields, and `RecordListArgs.search`, `RecordCountArgs.search` and `RecordGroupArgs.search` for every-word record list search. A record matches when every whitespace-separated word appears, ignoring case as a literal substring (`%`, `_` and `\` literal) of the title or a field marked `searchable`, in any order. The title is always searched; custom fields and unmarked fields never are.
- `RecordListSource.titleField`, the logical title field name when it differs from the title column's SQL name, so a searchable title descriptor needs no column entry.
- `listRecords`, `countRecords` and `countRecordGroups` apply `search` with the caller's read scope, filters, labels, `titleContains`, custom fields and limits before paging or grouping. The record API enforces the 10-word and 1000-character search limits; the SDK helpers do not, so direct SDK callers must bound untrusted input.
- The module guide explains `searchable`, word search limits, custom port implementations and record-list search behavior.

### Changed

- `RecordCountArgs` now includes `search`, so `RecordGroupArgs` carries it too.
- A port that marks `searchable: true` on a field other than `text` or `markdown` is refused at startup as `is searchable, which only a text or markdown field can be`.

### What to change in your module

- Nothing required for ports that forward their full arguments to `listRecords`, `countRecords` and `countRecordGroups`; they gain word search on the title. To include text or Markdown fields beside the title, set `searchable: true` on them and keep their columns in the list source; the title field is always searched through `source.title` and needs no column entry when marked. A port with its own `list`, `count` or `groups` must apply `args.search` itself over the title and searchable fields with the same readable scope and word rule, bound untrusted search to 10 words and 1000 characters, and combine it with the other conditions before paging or grouping. `titleContains` remains one literal title substring for record pickers and combines with `search`. Page catalog `^0.1.40` adds the Filter pill's word search, search chip, `?q=` address state and title highlight on `filterBar: true` lists.

## 0.1.35

### Added

- `notIn` record conditions and the `notInJson` field filter (GraphQL `RecordFieldFilter`, `RecordFieldFilterInput`) for excluding listed values. A null field matches `notIn`; an empty exclusion list adds no restriction; an empty string is a stored value and matches only when it is not listed. Values follow the field kind's stored form, capped at 100, and mixed operators are refused like `inJson`. The server must support SDK `^0.1.35` for `notInJson`.
- `RecordListArgs.labels.noneOf` and label filtering for records carrying none of the listed labels, including records without labels. Core translates `notIn` conditions on `labels` into it, combined with `anyOf`, `none`, `mustHaveLabels` and `alsoAnyOf`; another condition that requires a label still excludes unlabelled records.
- The module guide explains the new filter operator and personal saved list views.

### Changed

- `RecordCondition` gains `{ field, notIn: readonly unknown[] }`; `recordConditionSql` and `labelConditions` handle it.

### What to change in your module

- Nothing required for ports forwarding their full arguments to `listRecords`/`countRecords`/`countRecordGroups`; they gain `notIn` support. `recordConditionSql` translates one ordinary-field condition, not label constraints. A port with its own list, count or group query must apply both `args.labels` (including `noneOf` and `mustHaveLabels`) and `notIn` conditions for ordinary fields before paging, counting or grouping. Page-spec `notIn` declares support with page catalog `^0.1.39` on a server running SDK `^0.1.35`; lists with `views` gain personal saved views on a supporting Broccoli build without module changes.

## 0.1.34

### Added

- Optional `RecordPort.count(ctx, args)`, `RecordCountArgs` and `countRecords`, beside `countRecordGroups`: one `count(*)` query over the records the caller may read that match a list's conditions, labels and custom fields.
- The module guide explains list totals from SDK `^0.1.34`, and link fields in `bulkSetFields` and total counts with page catalog `^0.1.38`.

### Changed

- `RecordGroupArgs` now builds on `RecordCountArgs`; its shape and behavior are unchanged.

### What to change in your module

- To show a list's total, add `count: (ctx, args) => countRecords(ctx, args, SOURCE)` to the record port with the same source as `listRecords`. Without it, lists show no total and tabs keep their first-page count with a `+`. Raise the page catalog to `^0.1.38` to let `bulkSetFields` name link fields (registered in `editableFields`) and use the footer total and tab count; an ungrouped list shows the footer for a nonzero total only, grouped lists keep their group counts, and a grouped tab sums those group counts while an ungrouped tab shows `+` without a port count only when another page follows.

## 0.1.33

### Added

- A read-only `datetime` record field kind for an ISO 8601 instant string in UTC, such as `2026-12-15T14:32:00.000Z`. It may be `sortable`; `listRecords` sorts and pages it by instant with empty values last and checks its cursor. Lists show its date in the browser's time zone; hover, details and history show the date and time to the minute in the browser's time zone, and default task descriptions use Europe/London.
- Sorting a text-backed date-time column treats malformed or non-finite stored text as empty without failing the list, and its cursors carry exact epoch seconds across the timestamp range.
- The module guide explains the `datetime` field kind and `ReadOnlyRecordAttachments`'s optional `recordType` and `recordId` props.

### What to change in your module

- Existing modules need no changes. To add a date-time field, use `kind: "datetime"`, let its port return the stored ISO 8601 instant string in UTC or `null`, and keep its column holding that instant. It may be `sortable`; leave out `filterable`, `groupable`, `required`, `default`, `options`, `currency` and `to`, and do not name it in `editableFields` or `permissions.sensitiveFields`.

## 0.1.32

### Changed

- Broccoli rejects unsupported top-level arguments to built-in and module agent tools before the tool runs, naming the tool and offending fields and pointing agents to `tools/list`.
- The module guide explains unsupported argument rejection, inspecting tool input and output schemas through `tools/list`, and the offset paging convention for new list tools.

### What to change in your module

- Nothing in your tool registrations. Callers must stop sending undeclared top-level fields to closed inputs; explicitly open inputs keep their declared behavior.

## 0.1.31

### Added

- `menu.requiresProfile` on an app page declaration: the name of one of the module's own profiles, such as `"HR"` for `<module id>.HR`. Only holders of that profile see the menu entry; the start refuses a profile the module does not declare. The module guide's Pages in the main layout section describes it.

### What to change in your module

- Add `requiresProfile` to a page's menu entry to list it only for holders of that module profile. A direct visit to the page keeps the page's own checks.

## 0.1.30

### Changed

- The module guide's review step says an agent publishes a ready preview itself only when it has `sandbox_publish` and the person asked it to; otherwise the person publishes it in Studio.

### What to change in your module

- Nothing.

## 0.1.29

### Changed

- The module guide's scaffold step passes `--sdk` and `--web-sdk` with this Broccoli's versions to `npm create @getbroccoli/module@latest`, so the generated module asks for the SDK and web SDK versions this Broccoli runs.

### What to change in your module

- Nothing.

## 0.1.28

### Added

- `TURN_MODULES_ON_AND_OFF`, the operation of Settings › Modules, held by the Admin profile: an admin turns optional modules off and on there.

### Changed

- A live start leaves out a module package Broccoli refuses, or whose SDK range does not include the server's SDK version, and keeps it off as stopped working until a new version is published, Broccoli updates, or an admin tries again. A failed migration or start of one package does the same on the next start.

### What to change in your module

- Keep the module's `sdkRange` up to date with the SDK it is built with, so an update of Broccoli does not switch it off.

## 0.1.27

### Added

- `lte` from Drizzle's query builders, beside `gte`, for a filter "on or before".
- `EmployeePageArgs`, which `Employees.list` takes: its `search` keeps the employees whose full name or email contains the text, ignoring case.
- `HistoryAuthor.employeeId`, which `Records.readHistory` sets to the employee behind a signed-in person or their connected agent, or to null for the other kinds and for a person without an employee.
- A call over an agent's rate limit now answers HTTP 429 with a JSON-RPC error whose `data.retryAfterSeconds` says how long to wait, and the module guide gives both limits.

### What to change in your module

- Nothing. Find a person by name with `employees.list(ctx, { search })` instead of paging through everyone, and read a history line's author with `employees.read(ctx, line.author.employeeId ? [line.author.employeeId] : [])`.

## 0.1.26

### Changed

- A sandbox's demo admin sample person is Laura Simmons, the Operations Manager, and Nadia Hussain, the People Partner, holds the People Partner profile with time off for everyone.

### What to change in your module

- Nothing.

## 0.1.25

### Added

- `groupable` on a record field description: a filterable choice, person or boolean field a list may group its records by.
- `RecordPort.groups`, which counts the records the caller may read that meet the list's conditions by a groupable field's value, and `countRecordGroups`, which builds it from the same source as `listRecords`. `RECORD_GROUPS_MAX` (50) is the most groups a list shows.
- The module guide describes the Group menu, column drag and resize, and one saved view for every record's page of a module page pattern.

### What to change in your module

- To let a list group its records, mark the field `groupable: true` and add `groups: (ctx, args) => countRecordGroups(ctx, args, source)` to its port, with the source its `list` gives `listRecords`.

## 0.1.24

### Changed

- The module guide describes a list's filter chips from web SDK 0.1.33: a view's conditions show as its chips, chips live in the page address and come back on the next visit, the open view puts its own back, and one list per page carries a filter bar.

### What to change in your module

- Nothing.

## 0.1.23

### Added

- `ilike` from Drizzle's query builders, for a search that `containsPattern` turns into a literal match.
- A sandbox's demo company holds one admin, Nadia Hussain, the People Partner, so an agent can check a screen, flow or operation only admins can use before asking for review.

### What to change in your module

- A record port with its own list method may search titles with `ilike(table.title, containsPattern(text))`.

## 0.1.22

### Changed

- The module guide describes a list's one-row toolbar from web SDK 0.1.31: views as tabs, the Filter pill that also finds title text, a Sort menu, and Reset view in its "…" menu.

### What to change in your module

- Nothing.

## 0.1.21

### Added

- The module guide explains `RecordList.bulkSetFields`, the built-in "Set field" menus in a list's bulk bar, for web SDK 0.1.30 or later.

### Changed

- None.

### What to change in your module

- Nothing. Use `bulkSetFields` instead of a bulk action that only sets one field.

## 0.1.20

### Changed

- The module guide explains a person’s panel tabs: `personTabs`, each tab’s `useShown` hook, and the ids the panel reserves.

### What to change in your module

- A module that shows its own tab on a person’s panel adds a `personTabs` part built for web SDK 0.1.28 or later, instead of a `personOverview` part.

## 0.1.19

### Added

- `recordConditionSql` applies a parsed record filter to a SQL expression and field kind.
- The module guide describes `RecordList.filterBar` in catalog `^0.1.27`.

## 0.1.18

### Added

- A record port's optional `describe(ctx, ids)` returns Markdown that describes records to their reader; `records.describe(ctx, recordType, ids)` returns it, or core's own description from the title and the first readable fields. An approval's task shows it beside the record's attachments and a link to its page.
- A menu entry without an `icon` shows the window icon, and a preview start warns about a missing or repeated icon.
- A module's own History causes use a lowercase namespaced kind such as `acme.expenses.submitted`, with their words in `historyCauses`.
- A demo part's `fill` may return sample people with the module's own profiles to give them in a sandbox.
- `sandbox_logs` reads the last ended run's log until the next run starts.

### What to change in your module

- Give each menu entry an `icon` that differs from the other entries.
- Optionally add `describe` to a record port whose approvals need more than its title, and declare `historyCauses` for your own causes.

## 0.1.17

### Added

- Record types can opt into shared labels. `Records` reads and replaces a record’s labels with the caller’s rights. `TrustedRecords` assigns labels for demo data and imports and removes links for module-managed deletes and resets.
- `list_labels` gives agents the active catalogue. `MANAGE_LABELS` opens Settings › Labels.

### Changed

- `listRecords` filters by labels before pagination on participating record types.
- `records.delete` removes the record's label links in the same transaction.

### What to change in your module

- To add labels, set `labels: true` on the registration and pass list arguments through to `listRecords`. See the labels recipe.
- In a tool, call `records.setLabels(ctx, recordType, recordId, labelIds)` on a committed record and pass the full set of labels to keep.

## 0.1.16

### Added

- `records.delete(ctx, tx, target)` checks delete access, removes the record and its attachments, and keeps a deletion history line.
- App pages and manual processes accept an optional sidebar icon from `MENU_ICONS`.

### Changed

- The module guide covers delete and bulk actions, breadcrumbs, and attachments in Markdown forms.

### What to change in your module

- To offer deletion, give the type's port a `storage` and call `records.delete` from your page action after handling related records.
- To choose a sidebar icon, set `menu.icon` on your page or manual trigger.

## 0.1.15

### Added

- The package ships this `CHANGELOG.md`, and Broccoli serves the SDK and web SDK changelogs at `/api/sdk-changelog`; the module guide says how to move a module to newer SDK versions.
- The module guide names `createdBy`, which shows who created a record on a page.

### Changed

- `sandbox_request_review` requires the release note: a short summary of what the version changes, then its key pages and its tables.

### What to change in your module

- Pass `note` to `sandbox_request_review`.
- Optionally show a record's creator with `createdBy` where a text field the module fills holds the same person and every record has a creation line in its history; keep a stored field you filter, sort or edit, or whose person may differ.

## 0.1.14

### Added

- The module guide documents the page catalog's list `views`, list `toolbar` and list `actions` slot (catalog `^0.1.22`), and pasting or dropping a PNG or JPEG into a Markdown field (web SDK `^0.1.22`).

## 0.1.13

### Changed

- `sandbox_update` keeps the preview's test data while live and the migrations that already ran are unchanged: only migrations the data has not applied run, and only a module new to the preview, or one whose demo part failed, writes its demo data. Never edit a migration that already ran.

## 0.1.12

### Added

- `recordStorage({ table, id, columns })` names a record type's table and column once; give the port that `storage` and pass it to `listRecords` in place of `table`, `id` and `columns`, and Broccoli lists and saves those plain fields itself.
- `Records.saveField` and `Records.saveFields` save a record's fields with the caller's rights, and a record type's `fieldSaved(ctx, tx, { recordId, field, oldValue, newValue })` runs in the same transaction for the save's side effects.
- A `RecordForm` on an app page binds `change` to `saveField` (catalog `^0.1.21`), so each field saves as the person edits it and the form may hold several fields.

## 0.1.11

### Added

- `@getbroccoli/sdk/recipes/approvalRequest.md`: ask the manager of the person a request is about to approve a record, write the decision onto the record before the commit, and offer asking again once rejected and withdrawing while it waits.

## 0.1.10

### Changed

- `sandbox_start` opens a preview before the module has packages, and the module guide explains the release note `sandbox_request_review` takes: a first paragraph, its key pages and its tables.

## 0.1.9

### Added

- A choice field's options take a `tone` (`POSITIVE`, `NEGATIVE`, `PENDING` or `NEUTRAL`), which screens show as a coloured pill, and a `number` field takes `currency`, an ISO 4217 code, so screens show its value as money.

## 0.1.8

### Changed

- A page action's result without a `message` saves quietly: the page reads again and shows no toast.

## 0.1.7

### Added

- A `choice` field takes a `default` option id: a blank `RecordForm` starts with it, so a create dialog needs no pick for it.
- The guide documents a record type that decides its own readers and editors with `readableIds`, `editableIds`, `deletableIds` and `editableFields`, instead of grants.

## 0.1.6

### Added

- `ModuleContribution` types everything `defineModule`'s `create` may return, with `DemoPart`, `SetupPart`, `ResetPart` and `ModuleParts`; give `create` that return type so the compiler checks what the module adds.
- The guide shows a create dialog: a blank `RecordForm` in a `Dialog`, with a Button that calls the create action with the form's values.
- While a sandbox is prepared, `sandbox_start` and `sandbox_submit_candidate` answer `state: "PREPARING"` with `retryAfterSeconds` to call again after.

## 0.1.5

### Changed

- `sandbox_update` restarts the preview on fresh starting data, and `sandbox_start` takes `startingData`: `"DEMO_DATA"` for the demo people, or a copy of live data where the installation can copy it.

## 0.1.4

### Added

- A `FieldError` takes an optional `message`, shown under its field, to say what to do.
- `appendHistory` takes the `ADDED_WITH_DEMO` cause, so a demo row's history line reads "Added with demo".
- `reachesRecordValue` from `@getbroccoli/sdk/security` checks whether a grant's `onlyRecords` reaches a record value.

## 0.1.3

### Added

- Recipes for numbered records, emailing someone when a record changes, demo history, and a choice a person must set.
- A `choice` field marked `required`, whose form offers no None, and `optionPosition`, which sorts a choice by the order its options show.
- A grant's `onlyRecords` narrows it to records whose registered property holds one of the values, and a record type's `deletableIds` decides who may delete its records through the type's own rules.

## 0.1.2

### Added

- `people` fields, and a list that filters and orders by custom fields through `listRecords`'s `customFields`.
- Record attachments: turn them on with `attachments: true`, read them with `Records.listAttachments`, and give an agent a one-time upload link with `Records.attachmentUploadLink`.
- `Records.setFields` writes custom field values, with `customFieldsColumn` and `recordCustomFields` storing and reading them; `NotificationEmailTemplate` draws a module's process email in Broccoli's layout.

## 0.1.1

### Added

- `defineModule` from `@getbroccoli/sdk/module`: a module's id, version, SDK range, the modules whose handles it takes, and the `create` that builds what it adds.
- New subpaths: `employees`, `bankHolidays`, `approvals`, `tasks`, `records`, `processes`, `customFields`, `notifications`, `agents`, `ai` and `testing`.
- App pages and their page actions, settings admins change (`ModuleOptionsContribution`), record types with `listRecords` and `paginate`, and `moduleGuide.md` shipped with the package.

## 0.1.0

### Added

- First release.
