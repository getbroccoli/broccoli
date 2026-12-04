# QA: manual processes

A manual check that a person opens a module's manual process from the app menu or its link and sees its first page, and that opening and leaving it stores nothing, using the example fleet module's Dispatch against a development stack.

## Setup

1. Compose the fleet and seed trucks and jobs as in [module records](module-records.md#setup), with today's London date for J-1, J-2 and J-4 and the next London date for J-3. For the signed-out check, start the demo from a terminal and create the owner account as in [QA setup](setup.md#create-the-owner), rather than exploring the demo without an account.
2. Give Ben Foster the Dispatcher profile (People › his panel › Permissions), and keep Samuel Adeyemi on Employee only. Act as each from the People page ([Acting as](act-as.md)), or sign in as them.
3. Before opening anything, note the counts in the development database:

   ```sql
   select (select count(*) from process_runs) as runs,
          (select count(*) from process_run_step_progress) as steps,
          (select count(*) from tasks) as tasks,
          (select count(*) from record_history) as history;
   ```

## As Ben, a dispatcher

- [ ] The app menu shows Dispatch after the modules' items and before Your agent; it opens `/apps/acme.fleet/dispatch`.
- [ ] The page's heading is "Jobs today", and the browser tab reads "Jobs today · Broccoli".
- [ ] The table's columns are Truck, Driver and Status: J-1 shows ACME 1, Samuel with his photo or initials, and Planned; J-2 and J-4 show Ben with Driving and Done; J-3 (tomorrow) and J-5 (no date) are absent.
- [ ] Tab reaches the table's pager after the menu; the heading receives focus after opening Dispatch from the menu.
- [ ] At a phone width (390 px), the menu sits above the page, the table scrolls sideways with Truck pinned, and nothing else overflows the page.
- [ ] Opening another page and coming back shows the board again; the counts noted in setup are unchanged.

## As Samuel, an employee

- [ ] Dispatch is in his menu; the board lists only J-1, his, with an empty Truck cell (drivers cannot read trucks); never Ben's J-2 or J-4.
- [ ] `/apps/acme.fleet/dispatch/<J-1 id>` opens the board; the same with J-2's id, a made-up uuid or `x` shows Page not found.
- [ ] `/apps/acme.fleet/nope` and `/apps/acme.garage/dispatch` show Page not found.

## Signed out

- [ ] Opening `/apps/acme.fleet/dispatch` signed out shows the sign-in page; signing in returns to the board.

## Without the fleet

- [ ] With the fleet removed from `optionalModules` again, the menu has no Dispatch and `/apps/acme.fleet/dispatch` shows Page not found.

## Afterwards

- [ ] The counts from setup are unchanged.
- [ ] The API's log shows "Screen run started" and "Screen run closed" lines with ids only, and "Screen run refused" with `outcome` and, for a known process, its module and process ids, never the text of the link.
