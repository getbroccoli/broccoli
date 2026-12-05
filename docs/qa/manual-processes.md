# QA: manual processes

A manual check that a person opens a module's manual process from the app menu or its link and sees its first page in the frame its layout asks for, that opening and leaving it stores nothing, and that saving a reassigned job stores the run and changes the job with the person as author, using the example fleet module's Dispatch, which opens full screen, against a development stack.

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

- [ ] On the board, clicking J-1's row shows the "Job" page: its Reference (J-1), a Planned status badge, then Truck ACME 1, Driver Samuel with his photo or initials, and today's Date, then Reassign and Back; the heading has focus.
- [ ] Back returns to "Jobs today" with focus on the heading; picking J-2 now shows J-2's page, never J-1's.
- [ ] With the keyboard only: Tab reaches the first cell of each row as a button ("Choose J-1" to a screen reader); Enter opens its page; Tab reaches Back; Enter returns to the board.
- [ ] At 390 px, the job's fields stack label over value, Back spans the page's width, and nothing overflows.
- [ ] Pressing a row twice quickly opens one job page; the address stays `/apps/acme.fleet/dispatch` throughout.
- [ ] With the browser offline (devtools' Network panel), picking a row shows "That did not go through. Try again." above the board; back online, picking the row opens the job. Restarting the API instead drops the run: picking a row then shows "This process can't go on from here. Reload the page to start it again.", and reloading opens the board.
- [ ] After moving between pages several times, the counts noted in setup are unchanged.

## As Samuel, an employee

- [ ] Dispatch is in his menu; the board lists only J-1, his, with an empty Truck cell (drivers cannot read trucks); never Ben's J-2 or J-4.
- [ ] `/apps/acme.fleet/dispatch/<J-1 id>` opens the board; the same with J-2's id, a made-up uuid or `x` shows Page not found.
- [ ] Picking J-1 shows its page with an empty Truck (drivers cannot read trucks), and no Reassign.
- [ ] `/apps/acme.fleet/nope` and `/apps/acme.garage/dispatch` show Page not found.

## Reassigning a job, as Ben

- [ ] Open Dispatch afresh (a new run, from the menu) and pick J-1. On its page, Reassign shows "Reassign job": J-1's reference and a Driver input showing Samuel, and Back; Save appears only once a driver is picked, any pick, None included.
- [ ] Without picking, Back returns to J-1's page with Samuel still its driver; the counts noted in setup are unchanged.
- [ ] Reassign again, pick Ben in the Driver input (search "Ben"), and Save: "Jobs today" shows again with Ben as J-1's driver. Note the run id: `screenRun.id` in the Save response (network panel).
- [ ] J-1's history (GraphiQL: `recordHistory(recordType: "acme.fleet.Job", recordId: "<J-1 id>")`) has one new line: author Ben, cause `PROCESS_RUN_STEP` with ref `<run id>/6`, Driver from Samuel to Ben with their names.
- [ ] `manualProcessRun(id: "<run id>")` shows status IN_PROGRESS and visits board (open), job (reassign), reassign (back), job (reassign), reassign (save, driver Ben's id), save, board, in that order; as Samuel it is null.
- [ ] The counts show three more runs (the board's, J-1's journey for its new driver, and the notice of Ben's new task), one more step progress (that notice's), two more history lines (J-1's driver and Ben's new task) and one more task (Ben's journey).
- [ ] Leaving the board then makes the board's run CANCELLED, its visits kept; the journey's run stays IN_PROGRESS.
- [ ] With the record's read slowed (devtools › Network › Slow 3G) on the reassign page, the input shows a loading placeholder and no Save until it loads. On Slow 3G, block `/api/graphql` (devtools › Network › Block request URL) once Reassign has opened the page but before its record loads, so only the `PageRecord` request fails: the page shows "The record could not load." and Try again, and no Save. Unblock: Try again loads the job, and Back still works.
- [ ] At 390 px, the Driver input, Save and Back span the page's width, and the search list fits the screen.

## A journey task

Changing a job's driver gives the new driver a Journey task, whose page they answer.

- [ ] As Ben, after the reassignment above, Tasks lists "Journey" of type Page with "Open page". Its panel shows "Open page" and no "Mark done".
- [ ] Reassign J-1 back to Samuel: Ben's Journey task is CANCELLED and Samuel has a new one; `manualProcessRun` of the journey's run (`process_runs` where `start_cause` is `started_on_event`) still shows one open visit, journey.
- [ ] As Ben, `/tasks/<Samuel's task id>/page` shows Page not found.
- [ ] As Samuel, "Open page" opens `/tasks/<task id>/page` full screen, as the journey's layout asks, with "Back to Broccoli" and no app menu: "Journey" with J-1's reference, its status and date, and Finished and Problem.
- [ ] `markTaskDone` on that task in GraphiQL is refused with "Open this task's page to finish it."; the task stays to do.
- [ ] Finished opens Today. The task is DONE, J-1's status is done, its history has a line by Samuel with cause `PROCESS_RUN_STEP` and ref `<journey run id>/2`, and the run is FINISHED.
- [ ] Reopening the task's page shows Page not found.
- [ ] As Ben, reassign J-4 to Samuel, then, as Samuel, press Problem on its Journey: the task is DONE, J-4's status is unchanged and its run FINISHED.
- [ ] As Ben, reassign J-2 to Samuel, then to None: Samuel's J-2 Journey task is CANCELLED and its run CANCELLED with `cancelled_because_step_assignee_was_removed`.
- [ ] With two windows, Samuel on J-2's Journey page (reassign it to him again) and Ben on the Reassign page: Ben saves Ben as driver, then Samuel presses Finished: Samuel sees "This page is no longer yours to answer. It may have been answered or given to someone else.", and J-2's status is unchanged.
- [ ] At 390 px, the Journey page fits the screen and its buttons span the page's width.

## With navigation

- [ ] With `layout: "full_screen"` removed from Dispatch's trigger in `packages/module-fleet/src/app/dispatch.ts`, the board opens beside the app menu, with the demo banner and profile menu as on other pages; at 390 px the menu sits above the page. Restore the line afterwards.
- [ ] As the owner, with your agent connected ([Connect your agent](connect-your-agent.md)), going from People to that board and on to Today keeps the app menu and the dot beside Your agent on screen without flashing.

## Acting as

- [ ] Acting as Samuel, the full-screen board shows the "Acting as Samuel Adeyemi" banner above the frame. "Stop acting as" opens your own Today, without the banner.
- [ ] Act as Samuel again and open Dispatch. With `/api/auth/act-as/stop` blocked (devtools › Network › Block request URL), "Stop acting as" opens Today, still acting as Samuel, with the toast "Couldn’t stop acting. Try again." Remove the block and stop acting.

## Signed out

- [ ] Opening `/apps/acme.fleet/dispatch` signed out shows the sign-in page; signing in returns to the board, full screen.

## A public form, signed out

Fleet's service request is public at `/f/acme.fleet/service-request`. Use a private window, signed out.

- [ ] The page shows the company's name and logo (Broccoli's sprout when it has none), no "Back to Broccoli" and no menu; its heading "Request a service", the intro text, then the "Your name", "Email" and "What do you need?" inputs and Send.
- [ ] In the network panel, opening or reloading the link makes one `POST …/screen-runs` and no `/api/graphql` request, also in a tab signed in as Ben; the logo loads from `/api/public-processes/acme.fleet/service-request/logo/<id>`.
- [ ] Send with "Your name" empty: the browser names that field and focuses it, the network panel shows no result `POST`, and no count changes. With all filled, Send shows "Sent" and the counts show one more run and one more service request (`select count(*) from fleet_service_requests`); the request's history line names "A visitor to a public form" as author.
- [ ] Opening the link and leaving changes no count.
- [ ] In a fresh minute, the 31st start or send from one address (count every `POST …/screen-runs` and result in the network panel; logo reads do not count; reload the page quickly, or `curl -X POST` the start) shows "Too many tries just now. Wait a minute, then try again." (the start answers 429); another address still opens it.
- [ ] Signed in as Ben in another tab, the link still shows the public form without his menu or name, and his menu has no service request.
- [ ] At 390 px, the inputs and Send span the page's width and nothing overflows.
- [ ] Against the composed server (`pnpm build`, then the API serving the built web app; `pnpm dev` serves `/f/…` from Vite, without the frame policy): the link's document has `Content-Security-Policy: frame-ancestors https://acme.example`, any other `/f/…` path has `frame-ancestors 'none'`, and `/apps/acme.fleet/dispatch` has none from this feature. A page on another origin framing the link (`<iframe src="http://localhost:<port>/f/acme.fleet/service-request">`) shows the browser's refusal, as only `https://acme.example` may frame it.

## Without the fleet

- [ ] With the fleet removed from `optionalModules` again, the menu has no Dispatch, and `/apps/acme.fleet/dispatch` and `/f/acme.fleet/service-request` show Page not found.

## Afterwards

- [ ] The counts from setup changed only by the reassignments and journeys above, their runs, tasks, the new tasks' notices and history lines, and by the public service request: its run and its history line, and no task.
- [ ] The API's log shows "Screen run started", "Screen run result given" and "Screen run closed" lines with ids, step keys, visit numbers and result codes only, "Screen run change stored" with the action steps' keys, "Stored screen run ended" with `cancelled_because_person_left`, "Screen run refused" with `outcome` and, for a known process, its module and process ids, "Event process run checked" with the event, record and its `outcome`, and "Task page result given" and "Task page result refused" with task, run and visit ids, never the text of the link or a person's name. Public requests log only process ids and visitor ids: "Public process request rate limited" with `count`, "Public result refused as spam", never a form's values or a token.
