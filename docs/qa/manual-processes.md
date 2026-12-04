# QA: manual processes

A manual check that a person opens a module's manual process from the app menu or its link and sees its first page in the frame its layout asks for, and that opening and leaving it stores nothing, using the example fleet module's Dispatch, which opens full screen, against a development stack.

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
- [ ] Dispatch opens full screen: the company's name and logo (Broccoli's sprout when it has none) and "Back to Broccoli" above the page, and no app menu on screen.
- [ ] Opening Dispatch from the menu focuses the "Jobs today" heading.
- [ ] After reloading `/apps/acme.fleet/dispatch`, not acting as anyone, the first Tab reaches "Back to Broccoli" and further Tabs never reach a menu item.
- [ ] A screen reader's landmarks list a banner and the main content, and no navigation.
- [ ] "Back to Broccoli" opens Today with the menu; the browser's back and forward buttons move between Today and the board, each in its own frame, with no flash of the other.
- [ ] At a phone width (390 px), the header fits on one line, the table scrolls sideways with Truck pinned, and nothing else overflows the page.
- [ ] Opening another page and coming back shows the board again; the counts noted in setup are unchanged.

## Moving between pages, as Ben

- [ ] On the board, clicking J-1's row shows the "Job" page: its Reference (J-1), a Planned status badge, then Truck ACME 1, Driver Samuel with his photo or initials, and today's Date; the heading has focus.
- [ ] Back returns to "Jobs today" with focus on the heading; picking J-2 now shows J-2's page, never J-1's.
- [ ] With the keyboard only: Tab reaches the first cell of each row as a button ("Choose J-1" to a screen reader); Enter opens its page; Tab reaches Back; Enter returns to the board.
- [ ] At 390 px, the job's fields stack label over value, Back spans the page's width, and nothing overflows.
- [ ] Pressing a row twice quickly opens one job page; the address stays `/apps/acme.fleet/dispatch` throughout.
- [ ] With the browser offline (devtools' Network panel), picking a row shows "That did not go through. Try again." above the board; back online, picking the row opens the job. Restarting the API instead drops the run: picking a row then shows "This process can't go on from here. Reload the page to start it again.", and reloading opens the board.
- [ ] After moving between pages several times, the counts noted in setup are unchanged.

## As Samuel, an employee

- [ ] Dispatch is in his menu; the board lists only J-1, his, with an empty Truck cell (drivers cannot read trucks); never Ben's J-2 or J-4.
- [ ] `/apps/acme.fleet/dispatch/<J-1 id>` opens the board; the same with J-2's id, a made-up uuid or `x` shows Page not found.
- [ ] Picking J-1 shows its page with an empty Truck (drivers cannot read trucks).
- [ ] `/apps/acme.fleet/nope` and `/apps/acme.garage/dispatch` show Page not found.

## With navigation

- [ ] With `layout: "full_screen"` removed from Dispatch's trigger in `packages/module-fleet/src/app/dispatch.ts`, the board opens beside the app menu, with the demo banner and profile menu as on other pages; at 390 px the menu sits above the page. Restore the line afterwards.
- [ ] As the owner, with your agent connected ([Connect your agent](connect-your-agent.md)), going from People to that board and on to Today keeps the app menu and the dot beside Your agent on screen without flashing.

## Acting as

- [ ] Acting as Samuel, the full-screen board shows the "Acting as Samuel Adeyemi" banner above the frame. "Stop acting as" opens your own Today, without the banner.
- [ ] Act as Samuel again and open Dispatch. With `/api/auth/act-as/stop` blocked (devtools › Network › Block request URL), "Stop acting as" opens Today, still acting as Samuel, with the toast "Couldn’t stop acting. Try again." Remove the block and stop acting.

## Signed out

- [ ] Opening `/apps/acme.fleet/dispatch` signed out shows the sign-in page; signing in returns to the board, full screen.

## Without the fleet

- [ ] With the fleet removed from `optionalModules` again, the menu has no Dispatch and `/apps/acme.fleet/dispatch` shows Page not found.

## Afterwards

- [ ] The counts from setup are unchanged.
- [ ] The API's log shows "Screen run started", "Screen run result given" and "Screen run closed" lines with ids, step keys, visit numbers and result codes only, and "Screen run refused" with `outcome` and, for a known process, its module and process ids, never the text of the link.
