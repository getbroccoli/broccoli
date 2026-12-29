# QA: Custom fields

A manual check that custom fields show, save and reach history on people and tasks, against a development stack: the ones an admin adds in Settings, and a module's, which only the test server composes.

## Settings

Admins add, change and switch off a record's own custom fields in Settings › Fields & labels › Custom fields, without a restart. These checks run on a plain stack with the example module off until the last parts, at desktop width unless a check says otherwise.

1. Start the stack on a fresh database with `pnpm dev --drop-db`. On "How to start" choose "Demo data" and "Explore the demo" to sign in as the demo's owner, as [QA setup](setup.md) describes.
2. Open `/settings/custom-fields`.

### The page

- [ ] The Settings menu has "Fields & labels" after "People"; it opens on the Custom fields tab, before Labels.
- [ ] The left pane lists People and Tasks, each "No custom", and the table beside it shows People's fields: the demo's eight built-in fields A–Z, each with the "Built-in" badge, under the line "8 built-in · 0 custom".
- [ ] Typing "as" in the search leaves only Tasks; "zz" reads "No record matches “zz”.".
- [ ] "Hide records without custom fields" leaves the left pane empty, with no message; untick it.
- [ ] "Hide built-in fields" leaves an empty table; untick it.
- [ ] Choosing Tasks in the left pane, it has no "In the list" column.

### Adding a field

- [ ] "Add field" opens the drawer "New custom field" with the note "On People · on each person's panel. Chosen in the record list; fixed once saved.", Label, Type Text with "You can't change the type once saved.", and Save disabled.
- [ ] Label "T-shirt size", Type Choice and options S, M and L, with "Show as a column in the people list" on, shows the footer "Saving adds T-shirt size to every person, empty until someone fills it in.".
- [ ] Save toasts "T-shirt size added" and adds the row "T-shirt size · Choice · 3 options · Shown · Settings" in its A–Z place, the count line reading "8 built-in · 1 custom".
- [ ] Adding "t-shirt size" again, with an option S, shows "There is already a field called t-shirt size on people." under Label, with a red border, and Save stores nothing. Saving a Choice without an active option also reads "Add at least one active option." beside Options.
- [ ] Add "Badge name" (Text), "Contract renewal" (Date), "Laptop returned" (Yes/no) and "Desk number" (Text): the rows sort A–Z, the count line reads "8 built-in · 5 custom", and "Hide records without custom fields" leaves only People, "5 custom".

### On a person

- [ ] A person's panel shows Custom fields after Job, Personal and Access, with the five fields in the order they were added, each empty.
- [ ] Set T-shirt size to S and Save with no reason: the panel shows S after a reload, and History shows one line, "T-shirt size" from empty to S.
- [ ] Give two other people M and L. People shows a T-shirt size column after the built-in columns; clicking its header sorts by it, ascending as S, M, L and then the empty ones, descending as L, M, S with the empty ones still last, and the address holds `sort=custom.tShirtSize`.

### Changing a field

- [ ] Opening T-shirt size shows its label in the header with "Choice · on people · added in Settings", the hint "Renaming keeps every value and its history.", Type "Choice" with "Fixed once saved.", the list switch on, Position "10" and Active on.
- [ ] Rename it "Tee size", set Position to 1, add option XL with "+ Add option" and make S inactive: Save toasts "Tee size saved", the list shows "Tee size · Choice · 4 options" in its A–Z place, and the panel shows it first.
- [ ] The person keeps the S they had: the panel shows S, and its picker offers M, L, XL and "Clear value" only.

### Making a field inactive

- [ ] Switching Laptop returned's Active off and saving shows its "Inactive" badge in its A–Z place, on a muted row, and, since nobody had a value, takes it off people's panels.
- [ ] Switching Tee size's Active off and saving takes it off the person's panel and People's columns, while History keeps its line.
- [ ] Back on People, the sort parameter has gone from the address, which reads `/people` and lists people in the same order as by name, on the first page.
- [ ] "Hide built-in fields" leaves the five rows added in Settings, the inactive ones included.

### On a task

Tasks lists what the signed-in person's employee holds. Make the owner hold the demo's tasks, as [Tasks](tasks.md) does, in the development database (`docker exec <dev postgres container> psql -U broccoli -d broccoli`):

```sql
update employees set user_id = (select owner_user_id from instance) where email = 'oliver.bennett@example.com';
```

That sets the same value when setup has already linked them, so run it before these checks either way.

- [ ] On the Tasks record, "Add field" shows the note "On Tasks · on each task's panel. Chosen in the record list; fixed once saved.", no list switch, and the footer "Saving adds Reviewer to every task, empty until someone fills it in.".
- [ ] Add "Reviewer" (Person): the row reads "Person" and Added by "Settings", and Tasks reads "5 built-in · 1 custom".
- [ ] Open "Sign James Whitfield's new contract" from Tasks, a to-do the owner now holds: Custom fields shows Reviewer after what is asked; set it to any person, Save, and the panel shows them by name with a line in History.
- [ ] Making Reviewer inactive takes it off task panels and keeps its History line.

### Keyboard and phone

- [ ] Drawers and rows work by keyboard: Tab reaches each, Enter opens a row, Escape closes a drawer, and a refusal sits under the control it refuses.
- [ ] Closing a changed drawer with ×, Cancel or Escape asks "Discard 1 unsaved change?"; "Keep editing" stays and "Discard" closes without saving.
- [ ] On a slow connection, save a change, press Back while it saves, choose "Discard" and open another field: when the first save finishes, the second field's drawer stays open.
- [ ] At 390 px the left pane becomes a "Record" picker above the list, reading "People · 5 custom", then "Tasks · 1 custom"; rows stay A–Z with their type and an Inactive or Built-in badge, and "Hide built-in fields" stays.
- [ ] "Add field" at phone width opens a full-width drawer with its footer at the bottom, and adding and editing work there.

### Deleting a field

- [ ] "Delete field" on Tee size shows "Records or their history hold values of this field. Make it inactive instead." beside it, with a "Make inactive" button; the field stays.
- [ ] "Delete field" on Desk number, which nobody filled in, toasts "Desk number deleted" and the row goes.
- [ ] An unknown field id, such as `/settings/custom-fields/custom.nothing`, says "This field could not be found.".

### A module's field

The page lists a module's fields too, read-only. Turn the example module on as Setup below describes and restart, keeping the database.

- [ ] People now lists the example's six fields beside the four added in Settings, each Added by "example", the module's id.
- [ ] Badge name appears twice: opening the Settings one shows "Another field on people is also called Badge name." under Label, and the example's one opens read-only.
- [ ] Opening Territory shows "Territory" with "Choice · on people · from the example", the note "The example adds this field, so it changes only when the module does. You can still fill it in on each person.", the Field card with Options "North · South · West (inactive)", and Close only.
- [ ] Tasks counts the example's Deal value too: "5 built-in · 2 custom".
- [ ] A person's panel offers the example's fields beside the Settings fields that stay active, and "Hide built-in fields" leaves only the fields from Settings and the module.

### A field a process uses

1. With the example module on, add a published process that reads Contract renewal: run the SQL under "Processes on custom fields" below with the key `qa_contract_renewal` and `"dateField": "custom.contractRenewal"` in place of the example's field.
2. Remove it afterwards as that section says.

- [ ] Opening Contract renewal and switching Active off shows "This field must stay active while process qa_contract_renewal uses it." under Active; Save stores nothing.

### Access

- [ ] Signed in as an employee who is not an admin, `/settings/custom-fields` opens Today and the workspace menu has no Settings, as [App shell](app-shell.md) shows.
- [ ] Signed in as a person allowed only Terms and working weeks, created and given as [Permissions](permissions.md#allowed) shows, the Settings menu lists Employment terms only, and `/settings/custom-fields` redirects to it.

## Setup

1. In a disposable checkout, add the example module to the build: in `packages/server/src/modules.ts`, import `exampleFieldsModule` from `../test/support/exampleFieldsModule` and return it after the other modules:

   ```ts
   return [
     ...(enabled.timeOff ? [{ definition: timeOffModule, migrations: timeOffMigrations }] : []),
     exampleFieldsModule(),
   ];
   ```

2. Start the stack on a fresh database with `pnpm dev --drop-db`. On "How to start" choose "Demo data" and "Explore the demo" to sign in as the demo's owner, as [QA setup](setup.md) describes; `/readyz` answers ready once the fields loaded.

"Example off" at the end restores the file.

The example module adds Territory (a choice of North, South and an inactive West), Quota (a number), Renewal date, Works remotely (yes or no), Account owner (a person) and Badge name (text) to people, and Deal value (a number) to tasks.

## Example on

- [ ] A person's Overview shows a Custom fields section after Job, Personal and Access, with the six fields in that order, each empty.
- [ ] Territory offers North and South, not West. Pick North and Save: the panel shows North after a reload.
- [ ] History shows one line for the change, "Territory" from empty to North; the change reason, when given, shows with it.
- [ ] Each other field saves and reads back: a quota of 12.5, a renewal date, Works remotely Yes, an account owner by name, a badge name. Emptying a field saves it empty.
- [ ] Several built-in and custom fields changed together save as one history line.
- [ ] An employee without permission to edit people sees the section read-only, with no pencil.
- [ ] Fields work by keyboard: Tab reaches each and Enter opens it. In a text field, Escape reverts that field; in an open menu, arrows and Enter pick an option and Escape closes the menu, reverting the field. Once a menu is closed, Escape is the panel's and asks to discard unsaved changes.
- [ ] At phone width the section stacks under the others and its values stay readable.

## People list

Territory is marked for the list. People shows 50 people a page and the demo has 40, so first add at least 15 people as [QA setup](setup.md) describes. Give a few people a territory, one of them West as in "A held inactive option" below, and leave the rest empty, so the empty ones reach the second page.

- [ ] People shows a Territory column after the built-in columns, each value by its label and an empty one as a dash; no other custom field shows as a column.
- [ ] Sorting by Territory ascending lists North, then South, then West, then the empty ones; descending lists West, South, North, then the empty ones. People with the same territory follow by name.
- [ ] With more than one page, the order continues across pages and the empty ones stay last in both directions.
- [ ] Sorted by Territory, change a person's Territory on their panel, Save and close it: the list shows the new value in its new place, and History shows the change.
- [ ] Reloading keeps the sort, which the address holds as `sort=example.territory`. An address sorting by a field People doesn't show, such as `sort=example.quota` with a cursor, becomes `sort=name` on the first page.
- [ ] At phone width the list scrolls sideways to Territory and the sort control works.
- [ ] With the browser's developer tools blocking the `PeopleCustomFields` request, People sorted by name shows the built-in columns and "Couldn’t load custom field columns."; unblock it and Try again brings Territory back.

## Wrong values refused

- [ ] A quota of `twelve` is refused with "Enter a number." on Quota; the other edits stay, and nothing saves or reaches History.
- [ ] A badge name longer than 1,000 characters is refused with "This is too long."
- [ ] An account owner removed from the company before Save is refused with "This person was removed. Choose someone else."

## A held inactive option

West can't be picked while it is inactive, so make it active for one run:

1. In `packages/server/test/support/exampleFieldsModule.ts`, remove `active: false` from West and restart the stack with `pnpm dev`, keeping the database.
2. Pick West for a person's Territory and Save.
3. Put `active: false` back and restart again, keeping the database.

- [ ] The panel shows West; the picker offers North, South and Clear value only.

## On a task

Open Tasks and a task you hold that is to do, such as "Sign James Whitfield's new contract".

- [ ] The panel shows a Custom fields section after what is asked, above History, with Deal value empty.
- [ ] Set Deal value to 12000 and Save with a reason: History shows "You set deal value to 12000" with the reason at the top, without a reload, and the value stays after a reload.
- [ ] Change Deal value to 15000 and Save: History adds "You changed deal value" from 12000 to 15000 at the top.
- [ ] `twelve` is refused with "Enter a number." and nothing reaches History.
- [ ] Emptying Deal value and saving clears it, with a line in History.
- [ ] On a task you asked for, such as "Agree the updated expenses policy", the section is editable too.
- [ ] Change Deal value without saving and close the panel: "Discard 1 unsaved change?" asks first; Keep editing keeps the edit.
- [ ] Fields work by keyboard as on a person; at phone width the panel is full screen and the section stays readable.
- [ ] Back on "Sign James Whitfield's new contract", set and save Deal value again, then Mark done: the section stays, read-only, with its value.

## Processes on custom fields

No screen builds a process, so this adds one in the development database (`docker exec <dev postgres container> psql -U broccoli -d broccoli`) and starts the daily job by hand. Use people from the demo.

1. On a person's panel set Renewal date to 30 days from today and Account owner to someone who can sign in, such as the owner's employee; on a second person set only Renewal date.
2. Add a process that, 30 days before a renewal date, gives the Account owner a task, else the person's manager, else the owner:

   ```sql
   insert into processes (key, name, description, turned_on_at) values ('qa_renewal', 'QA: renewal', 'QA only', now());
   insert into process_versions (process_id, version, status, definition_schema_version, definition)
     select id, 1, 'published', 1, '{"subject": {"recordType": "employee"},
       "trigger": {"kind": "on_record_date", "recordType": "employee", "dateField": "example.renewalDate",
         "offset": {"amount": -30, "unit": "calendar_days"}, "maxDaysLate": 0},
       "steps": [{"key": "prepare_renewal", "kind": "task", "task": {
         "assignee": {"kind": "record_employee", "field": "example.accountOwner",
           "otherwise": {"kind": "subjects_manager", "otherwise": {"kind": "workspace_owner"}}},
         "title": "Prepare the renewal for {firstName}", "description": null,
         "due": {"amount": 3, "unit": "business_days"}}}]}'::jsonb
     from processes where key = 'qa_renewal';
   update processes set active_version_id = v.id from process_versions v
     where v.process_id = processes.id and processes.key = 'qa_renewal';
   ```

3. Run the daily job now: `insert into pgboss.job (name, data) values ('processes.startDueRuns', '{}');`

- [ ] Within seconds the Account owner's Tasks shows "Prepare the renewal for …"; the person themself does not see it.
- [ ] The second person's task goes to their manager, or to the owner when they have none.
- [ ] Running the job again adds no task.
- [ ] Marking Renewal date inactive (`active: false` in `exampleFieldsModule.ts`) and restarting keeps `/readyz` unavailable, and the log names `qa_renewal` and the field. Put it back, restart, and the values are still there.
- [ ] Finally, remove the process with its tasks and runs: `delete from tasks where id in (select task_id from process_run_step_progress where run_id in (select id from process_runs where process_id = (select id from processes where key = 'qa_renewal')));`, then `delete from process_runs where process_id = (select id from processes where key = 'qa_renewal');` and `delete from processes where key = 'qa_renewal';`.

## Sensitive fields

A field added in Settings can be sensitive: only the permission profiles ticked under Who sees it read or change it, and All fields never reaches it.

1. Create Ana, Priya and Carl as [QA setup](setup.md) shows under Add employees, invite Ana and Priya and join as each in its own browser, as [Permissions](permissions.md) setup does; the owner stays signed in in its own.
2. In Permissions, open New profile and call it HR; on People tick View and Edit on the Everyone row, and save. Then give HR to Ana from the Access section of her panel.
3. As the owner, open Settings › Fields & labels › Custom fields › People and add "Salary band" (Text). Turn Sensitive on: Who sees it lists Employee, Admin and HR under "The owner's own profile never changes, so the owner sees it only through a profile the owner holds."; tick HR's View and Edit, where ticking Edit ticks View too, and Save.

Desktop 1280 px:

- [ ] Save toasts "Salary band added", and its row shows the "Sensitive" badge.
- [ ] Reopening it shows Sensitive on, HR's View and Edit ticked, and the same list.
- [ ] In Permissions › HR › People, Fields shows Salary band with its badge beside it, View and Edit ticked on Everyone, and HR's History has one new line.
- [ ] Signed in as Ana, Carl's panel shows Salary band in Custom fields; set it to B3 and Save, and the panel and History show the value.
- [ ] Signed in as Priya, Carl's and Ana's panels have no Salary band, People has no Salary band column, and a URL with a filter or sort on the field is refused.
- [ ] Signed in as Priya, Carl's History shows the Salary band line with its value hidden.
- [ ] As the owner, who holds no HR, Carl's panel has no Salary band.

Phone 390 px:

- [ ] The add and edit drawers fill the width, the Sensitive switch and the Who sees it list stay readable, every tick is reachable by touch, and Save stays visible in the footer.
- [ ] Ana sees Salary band on Carl's panel, and Priya's view of it has none.

Boundary checks:

- [ ] Edit Salary band and untick HR's View: its Edit clears with it. Save, and Ana's view of Carl has no Salary band after a reload, while HR's History has a line.
- [ ] With B3 stored, turn Sensitive off and Save: it is refused with "Records or their history hold values of this field, so it stays sensitive.", the drawer stays open, and the field stays sensitive; close and reopen it, and HR's View and Edit are still ticked while Permissions › HR reads "All fields + 1 sensitive", so Ana still sees the value.
- [ ] Add "Pay grade" (sensitive, HR ticked, no value), then untick HR and turn Sensitive off in the same save: it saves, and the row has no badge.
- [ ] Add the ordinary field "Shirt size" and give it a value on Carl, then turn Sensitive on with no tick: Ana's and Priya's views of Carl lose the value, while Carl still sees it on his own record, and the earlier History line hides its value for them.
- [ ] Adding a field on Tasks shows no Sensitive switch, and its row has no badge.
- [ ] Create a profile with only Workspace settings ticked under Allowed and give it to Priya, as [Permissions](permissions.md) does: Salary band's Sensitive switch is disabled and reads "Only an admin who can manage permissions can change this.", its row keeps the badge, and the drawer shows no Who sees it list. Remove the profile from Priya afterwards.
- [ ] As the owner acting as Priya, Priya's view has no Salary band, and her History hides its value.
- [ ] Switch Salary band's Active off and open it: Who sees it is disabled and reads "An inactive field can't be given to a profile. Make it active first.".
- [ ] With Salary band inactive, open HR in Permissions, change another field's tick and Save: the save stores no name for Salary band, and making it active again does not bring it back; only ticking it under Who sees it again gives it to HR. This is expected: the catalog leaves an inactive field out, so a save drops the name.

The example module's own sensitive fields still come from its code and grants. Add the sensitive Salary and National Insurance number fields and the module's grants: in `packages/server/src/modules.ts`, import `EXAMPLE_FIELDS`, `EXAMPLE_SALARY`, `EXAMPLE_NATIONAL_INSURANCE` and `EXAMPLE_GRANTS` too and return `exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY, EXAMPLE_NATIONAL_INSURANCE], EXAMPLE_GRANTS)`, then restart with `pnpm dev`, keeping the database. The grants let admins read and change Salary, and managers read their reports' Salary. No grant names the National Insurance number, so only a permission profile naming it reaches it, and a Settings change never reaches a module's field.

- [ ] As the owner, open a person who reports to a manager able to sign in, not the owner's own person: Custom fields show Salary after Badge name. Set it to 60000 with a change reason and Save: the panel and History show the value and the reason. The checks below mean this person's Salary.
- [ ] Signed in as an employee who is not an admin and has no reports, not acting, their own Salary shows read-only; a colleague's panel has no Salary.
- [ ] Signed in as a manager who is not an admin, a report's Salary shows read-only; a peer's panel has no Salary.
- [ ] As a manager acting as a report, the report's panel has no Salary, and the report's History shows the Salary line with its values and reason hidden.
- [ ] The National Insurance number is hidden the same way unless a profile names it: the owner's view of the person has no such field, nor has a manager's view of their report.
- [ ] After [Permissions](permissions.md) "Fields" builds HR with the number's View and Edit and gives it to Ana, Ana's view of Carl shows it in Custom fields and lets her change it; the owner's view still has none.
- [ ] Without the grants (`exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY, EXAMPLE_NATIONAL_INSURANCE])`), the owner's view of that person has no Salary or National Insurance number, and History shows the earlier Salary line with its values and reason hidden, while the other custom fields stay editable.
- [ ] A grant naming another module's field stops the start with a message naming the module, the grant and the field.

## On a module's records

A record type with a record port takes custom fields of its own, whose column the port reads and sorts by. These checks use the Example module's Assets on their own stack, so run them after the ones above, from a fresh database: the column comes from an edited migration.

1. Set up the test server with the Example module on as [module records](module-records.md#setup) and [app pages](app-pages.md#setup) describe: the owner, Ben Abbott as a Coordinator, Samuel Abbott, and the seed SQL. Add two more assets in the Compose database (`docker compose -p package-qa exec postgres psql -U broccoli -d broccoli`): `insert into example_assets (name) values ('Asset 2'), ('Asset 3');`.
2. Run the queries below in the browser's console as [module records](module-records.md#setup) shows.

As the owner:

- [ ] Settings › Fields & labels › Custom fields shows Assets in the Record list, under the Example module's name or id, with Name, Points done and Points total as its built-in rows, A–Z.
- [ ] Adding "Warranty end" (Date) saves with no list-column switch in the drawer, and the row reads Added by "Settings".
- [ ] Adding "Purchased on" (Date) saves the same way.
- [ ] Adding a field called Name is refused: Assets already has a field with that label.
- [ ] `appPages.call` `acme.example.setAssetFields` with Asset 1's id and `{ "custom.warrantyEnd": "2027-03-01", "custom.purchasedOn": "2026-01-15" }`, then Asset 2's id and `"2026-06-30"`, each answers `resultJson: null` and no error.
- [ ] Opening `/assets/Asset%201` without a reload shows Warranty end and Purchased on after Points done and Points total in the side column, as 1 Mar 2027 and 15 Jan 2026 in the app's date format.
- [ ] `records(recordType: "acme.example.Asset", order: { field: "custom.warrantyEnd", direction: ASC })` lists Asset 2, Asset 1, then the assets without a value; `DESC` lists Asset 1, Asset 2, then the empty ones.
- [ ] Setting `"custom.warrantyEnd": "soon"` is refused, and the page action log line says `invalid_input`.
- [ ] Opening `/apps/acme.example/warranty/<Asset 1 id>` asks for Warranty end with a date picker; picking 1 Jun 2028 and Save ends the run.
- [ ] `/assets/Asset%201` shows Warranty end 1 Jun 2028 without a reload.
- [ ] `recordHistory(recordType: "acme.example.Asset", recordId: "<Asset 1 id>", first: 1)` shows a line by the owner with cause `PROCESS_RUN_STEP` and the change of `fields.custom.warrantyEnd`.
- [ ] Making Warranty end inactive is refused: "This field must stay active while process acme.example/warranty uses it." shows, and Save stores nothing.
- [ ] Making Purchased on inactive takes it off the asset page without a reload, and `records(recordType: "acme.example.Asset", order: { field: "custom.purchasedOn", direction: ASC })` is refused; active again, the value is back.
- [ ] Deleting Warranty end while an asset holds a value offers "Make inactive" instead.

As Ben, a Coordinator:

- [ ] The asset page shows Warranty end and Purchased on, and `setAssetFields` is refused as forbidden.
- [ ] Opening `/apps/acme.example/warranty/<Asset 3 id>` and saving 1 Mar 2027 is refused as forbidden; Asset 3 still has no value, and its history has no new line.

As Samuel:

- [ ] Assets is not in the menu, and `records` on assets is refused.

At 390 px, as the owner:

- [ ] The asset page stacks the side column under the items, each detail label above its value, and Warranty end and Purchased on stay readable.
- [ ] The warranty page fits the width, its date picker opens as a full-width popover, and Save is reachable.
- [ ] Settings shows Assets in the Record picker, and the add drawer fills the width.

## Shown when

As the owner at 1440 px, with the example on as above.

- [ ] Add on People "Right to work" (Choice: British, Settled status, Visa) and "Visa expiry" (Date, "Show as a column in the people list" on). In Visa expiry's drawer, "Show only when" reads "Always show"; picking Right to work lists British, Settled status and Visa as checkboxes with "Tick at least one value." and Save disabled; ticking Visa enables Save.
- [ ] After Save, the "Shown" column reads "Right to work is Visa" for Visa expiry and "Always" for the other fields.
- [ ] Opening Visa expiry again, ticking Settled status as well and saving shows "Right to work is Visa or Settled status" in the column.
- [ ] Right to work's drawer has no picker under "Show only when"; it reads "Other fields show by this one (Visa expiry), so it always shows."
- [ ] On a person without a Right to work, Custom fields has no Visa expiry. Picking British and saving still shows none. Picking Visa shows Visa expiry at once, before Save; set a date and Save.
- [ ] Picking British again and saving hides Visa expiry; People shows that person's Visa expiry cell empty. Picking Visa again shows the date kept.
- [ ] A task field with a rule hides and shows the same way on the task panel.
- [ ] Making Right to work inactive shows Visa expiry on every person. Visa expiry's drawer reads "Right to work (can't decide now)" under "Show only when", with "Right to work is inactive, so this field always shows, not only when Right to work is Visa. Make Right to work active again, or pick Always show and save." below it; picking "Always show" and saving clears the rule, and the column reads "Always".
- [ ] A rule by a linked record, such as "Category is Tools", names the record. While the names load or cannot load it reads "Category is …", never an id. At 390 px a long record name wraps inside the list of values.
- [ ] At 390 px, Settings shows the rule as the row's second line, "Shown only when Right to work is Visa", the drawer fills the width, and the panel shows or hides Visa expiry as above.

## Example off

Restore `modules.ts` and restart the stack with `pnpm dev`, keeping the database.

- [ ] A person's panel has no Custom fields section, and neither has a task's; People has no Territory column.
- [ ] History still shows the earlier lines, a Salary line with its values and reason hidden. Without the module the web app no longer knows the fields, so each change reads by its field id, such as `example.territory`, and its value as stored, such as `true` or `2026-12-15`; a choice and a person keep the name the change stored, such as North or the person's name.
- [ ] Add the example back as you had it, Salary, National Insurance number and the grants included if you ran Sensitive fields, and restart: the earlier values show again in Custom fields.
- [ ] With the Example module's package turned off as [module records](module-records.md#without-the-example-module) describes, keeping the database, Settings lists no Assets, and the start succeeds with a Warranty end field stored.
- [ ] Finally, restore the file with `git checkout packages/server/src/modules.ts` and restart the stack.
