# QA: Custom fields

A manual check that a module's custom fields show, save and reach history on a person's panel, against a development stack with the example module, which only the test server composes.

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

Add the sensitive Salary and National Insurance number fields and the example module's grants: in `packages/server/src/modules.ts`, import `EXAMPLE_FIELDS`, `EXAMPLE_SALARY`, `EXAMPLE_NATIONAL_INSURANCE` and `EXAMPLE_GRANTS` too and return `exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY, EXAMPLE_NATIONAL_INSURANCE], EXAMPLE_GRANTS)`, then restart with `pnpm dev`, keeping the database. The grants let admins read and change Salary, and managers read their reports' Salary. No grant names the National Insurance number, so only a custom profile naming it reaches it.

- [ ] As the owner, open a person who reports to a manager able to sign in, not the owner's own person: Custom fields show Salary after Badge name. Set it to 60000 with a change reason and Save: the panel and History show the value and the reason. The checks below mean this person's Salary.
- [ ] Signed in as an employee who is not an admin and has no reports, not acting, their own Salary shows read-only; a colleague's panel has no Salary.
- [ ] Signed in as a manager who is not an admin, a report's Salary shows read-only; a peer's panel has no Salary.
- [ ] As a manager acting as a report, the report's panel has no Salary, and the report's History shows the Salary line with its values and reason hidden.
- [ ] The National Insurance number is hidden the same way unless a profile names it: the owner's view of the person has no such field, nor has a manager's view of their report.
- [ ] After [Permissions](permissions.md) "Fields" builds HR with the number's View and Edit and gives it to Ana, Ana's view of Carl shows it in Custom fields and lets her change it; the owner's view still has none.
- [ ] Without the grants (`exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY, EXAMPLE_NATIONAL_INSURANCE])`), the owner's view of that person has no Salary or National Insurance number, and History shows the earlier Salary line with its values and reason hidden, while the other custom fields stay editable.
- [ ] A grant naming another module's field stops the start with a message naming the module, the grant and the field.

## Example off

Restore `modules.ts` and restart the stack with `pnpm dev`, keeping the database.

- [ ] A person's panel has no Custom fields section, and neither has a task's; People has no Territory column.
- [ ] History still shows the earlier lines, a Salary line with its values and reason hidden. Without the module the web app no longer knows the fields, so each change reads by its field id, such as `example.territory`, and its value as stored, such as `true` or `2026-12-15`; a choice and a person keep the name the change stored, such as North or the person's name.
- [ ] Add the example back as you had it, Salary, National Insurance number and the grants included if you ran Sensitive fields, and restart: the earlier values show again in Custom fields.
- [ ] Finally, restore the file with `git checkout packages/server/src/modules.ts` and restart the stack.
