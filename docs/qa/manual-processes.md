# QA: manual processes

A manual check that a person opens a module's manual process from the app menu or its link and sees its first page in the frame its layout asks for, that opening and leaving it stores nothing, and that saving a reassigned item stores the run and changes the item with the person as author, using the example module's full-screen Items process on the composed app. The Item page also shows the item's [attachments](record-attachments.md).

## Setup

1. Follow steps 1 and 2 in [module records](module-records.md#setup) to set up the owner and load the example. Add two new employees, Ben Abbott and Samuel Abbott. Select Coordinator in Ben's invite dialog and leave Samuel on Employee. Accept the copied invitations in separate browser profiles. Verify Ben has Coordinator after joining and use each person's own signed-in session.
2. Run the seed SQL from step 3 of [module records](module-records.md#setup) once, with Ben Abbott's and Samuel Abbott's employee IDs, today's London date for I-1, I-2 and I-4 and the next London date for I-3.
3. Before opening anything, note the counts in the Compose database:

   ```sql
   select (select count(*) from process_runs) as runs,
          (select count(*) from process_run_step_progress) as steps,
          (select count(*) from tasks) as tasks,
          (select count(*) from record_history) as history;
   ```

## As Ben, a coordinator

- [ ] The app menu shows Items after the modules' items and before Your agent; it opens `/apps/acme.example/items`.
- [ ] The page's heading is "Items today", and the browser tab reads "Items today · Broccoli".
- [ ] The table's columns are Asset, Assignee and Status: I-1 shows Asset 1, Samuel with his photo or initials, and Planned; I-2 and I-4 show Ben with Active and Done; I-3 (tomorrow) and I-5 (no date) are absent.
- [ ] Hovering I-1's row shows the hand cursor over its empty space and over Asset 1 alike, and the same at 390 px where the row reads as rows.
- [ ] Items opens full screen: the company's name and logo (Broccoli's sprout when it has none) and "Back to Broccoli" above the page, and no app menu on screen.
- [ ] Opening Items from the menu focuses the "Items today" heading.
- [ ] After reloading `/apps/acme.example/items`, not acting as anyone, the first Tab reaches "Back to Broccoli" and further Tabs never reach a menu item.
- [ ] A screen reader's landmarks list a banner and the main content, and no navigation.
- [ ] "Back to Broccoli" opens Today with the menu; the browser's back and forward buttons move between Today and the board, each in its own frame, with no flash of the other.
- [ ] At a phone width (390 px), the header fits on one line, the board reads as rows (Asset, then Assignee and Status below it), and nothing scrolls sideways.
- [ ] Opening another page and coming back shows the board again; the counts noted in setup are unchanged.

## Moving between pages, as Ben

- [ ] On the board, clicking I-1's row shows the "Item" page: its Reference (I-1), a Planned status badge, then Asset 1, Assignee Samuel with his photo or initials, and today's Date, then an empty Notes section, Edit notes, Reassign and Back; the heading has focus.
- [ ] Back returns to "Items today" with focus on the heading; picking I-2 now shows I-2's page, never I-1's.
- [ ] With the keyboard only: Tab reaches the first cell of each row as a button ("Choose I-1" to a screen reader); Enter opens its page; Tab reaches Back; Enter returns to the board.
- [ ] At 390 px, the item's fields stack label over value, Back spans the page's width, and nothing overflows.
- [ ] Pressing a row twice quickly opens one item page; the address stays `/apps/acme.example/items` throughout.
- [ ] With the browser offline (devtools' Network panel), picking a row shows "That did not go through. Try again." above the board; back online, picking the row opens the item. Restarting the API instead drops the run: picking a row then shows "This process can't go on from here. Reload the page to start it again.", and reloading opens the board.
- [ ] After moving between pages several times, the counts noted in setup are unchanged.

## As Samuel, an employee

- [ ] Items is in his menu; the board lists only I-1, his, with an empty Asset cell (employees without the asset grant cannot read assets); never Ben's I-2 or I-4.
- [ ] `/apps/acme.example/items/<I-1 id>` opens the board; the same with I-2's id, a made-up uuid or `x` shows Page not found.
- [ ] Picking I-1 shows its page with an empty Asset (employees without the asset grant cannot read assets), an empty Notes section and no Edit notes, and no Reassign.
- [ ] `/apps/acme.example/nope` and `/apps/acme.garage/items` show Page not found.

## Reassigning an item, as Ben

- [ ] Open Items afresh (a new run, from the menu) and pick I-1. On its page, Reassign shows "Reassign item": I-1's reference and an Assignee input showing Samuel, and Back; Save appears once you pick an assignee or explicitly select None.
- [ ] Without picking, Back returns to I-1's page with Samuel still its assignee; the counts noted in setup are unchanged.
- [ ] Reassign again, pick Ben in the Assignee input (search "Ben Abbott"), and Save: "Items today" shows again with Ben as I-1's assignee. Note the run id: `screenRun.id` in the Save response (network panel).
- [ ] I-1's history (`recordHistory(recordType: "acme.example.Item", recordId: "<I-1 id>")` from the [browser's GraphQL console request](module-records.md#setup)) has one new line: author Ben, cause `PROCESS_RUN_STEP` with ref `<run id>/6`, Assignee from Samuel to Ben with their names.
- [ ] `manualProcessRun(id: "<run id>")` shows status IN_PROGRESS and visits board (open), item (reassign), reassign (back), item (reassign), reassign (save, assignee Ben's id), save, board, in that order; as Samuel it is null.
- [ ] The counts show three more runs (the board's, I-1's review for its new assignee, and the notice of Ben's new task), one more step progress (that notice's), two more history lines (I-1's assignee and Ben's new task) and one more task (Ben's review).
- [ ] Leaving the board then makes the board's run CANCELLED, its visits kept; the review's run stays IN_PROGRESS.
- [ ] Slow the record read to see the input's loading placeholder with Save hidden. Use browser request interception to fail only the next GraphQL `PageRecord` query, letting Reassign open the form. It shows "The record could not load." and Try again. Remove the interception and retry. The input loads with Save hidden, Back works and an explicit choice of a person or None reveals Save.
- [ ] At 390 px, the Assignee input, Save and Back span the page's width, and the search list fits the screen.

## Notes in Markdown, as Ben

I-1's notes hold agent-written Markdown. Run the checks at 1280×800 and 390×844.

Seed I-1's notes with the text of `packages/web-sdk/src/markdown/markdownEditor.fixture.md` in the Compose database, and keep a copy to diff against:

````sql
update example_items set notes = $md$## Goal

Ship **bold**, *italic*, `code` and [a link](https://example.com) this week.

### Steps

1. Draft the plan
   - Ask the team
   - Write it down
2. Review it

- [x] Pick the editor
- [ ] Ship the notes

| Left | Centre | Right |
| :--- | :----: | ----: |
| a    |    b   |     c |

```ts
const answer = 42;
```

![Screenshot](attachment:00000000-0000-4000-8000-000000000001)

~~strike~~ and <https://auto.link>

Line one<br>line two
$md$ where reference = 'I-1';
````

- [ ] As Ben, open Items and pick I-1: under **Notes**, "Goal" as a heading, bold text, a table with borders, two disabled checkboxes with one ticked, a code block, and "Screenshot" as plain text for the image; `Line one<br>line two` shows the tag as text. The link opens `https://example.com` in a new tab; the app tab stays.
- [ ] **Edit notes** shows I-1's reference and the notes editor with its toolbar, showing the notes formatted (heading, bold, table, checkboxes, code block, "Screenshot" as a chip for the image, `<br>` as text), not raw Markdown; no Save yet, and the network list has no new image request. **Back**, then **Edit notes** again, type a letter and undo it: Save appears; **Back**: `valuesJson.notes` is byte-identical to the copy.
- [ ] **Edit notes** and click in the empty space below the notes, and in the box's padding: the cursor lands at the end of the text each time; a click inside a line puts it where clicked. The box's border and ring light up whenever the editor has focus.
- [ ] **Edit notes**: change one table cell's text (Tab moves between cells), tick the open task, and add lines at the end using each toolbar button once: bold, italic, a heading, a bullet item, a numbered item, a checklist item, a link to `https://example.org` through the link form, and inline code. **Save**: the item page shows all of it formatted; opening Items afresh keeps it; `records(recordType: "acme.example.Item") { edges { node { valuesJson } } }` returns Markdown, not HTML, and the diff against the copy shows only that table row (padded again if a column's width changed), `[x]` and the new lines. That read is what an agent reading the record gets.
- [ ] **Edit notes**, select all and delete, **Back**: the old notes stay. Edit again, empty it, **Save**: the Notes section shows nothing and `valuesJson.notes` is null.
- [ ] Seed I-1's notes with `update example_items set notes = repeat('>', 5000) where reference = 'I-1'`: the item page shows the text as it is, escaped, and **Edit notes** shows the same with "This text is too complex to edit here." instead of an editor, so the text cannot be saved over.

Then seed this hostile sample, which only agent-written text can carry, since the editor writes no raw Markdown syntax:

```sql
update example_items set notes = $md$<img src=x onerror=alert(1)>

<script>alert(1)</script>

[click](javascript:alert(1)) and [data](data:text/html,<b>x</b>)

![pixel](https://example.com/pixel.png)$md$ where reference = 'I-1';
```

- [ ] On the item page: no dialog; the tags show as literal text; "click" and "data" are plain text without links; "pixel" is a link to the address and the network list has no request to `example.com`.
- [ ] **Edit notes**: no dialog; the tags show as text; the editor root holds no `img[src]`, `script` or `iframe` (the editor adds an empty separator `img` without `src`); the `javascript:` and `data:` links have no `href`; "pixel" is a chip; no request to `example.com`.
- [ ] Paste, as a synthetic `paste` event with `text/html` (agent-browser cannot use the system clipboard; report it as simulated), `<p>Hi <b>bold</b> <a href="javascript:alert(1)">click</a></p><script>alert(1)</script><img src="https://example.com/p.png" alt="p"><iframe src="https://example.com"></iframe>`. The editor shows the hostile text, then "Hi **bold** click", with "bold" bold and the unsafe link as plain text; no link, image or iframe. **Save**: the saved text has `Hi **bold** click` and none of the pasted tags; no request to `example.com`.
- [ ] As Samuel in a private window: I-1's page shows the notes formatted; no **Edit notes**. Giving `editNotes` and `save` through the screen run API (the network panel's request, edited) is refused and the notes are unchanged. Saving notes as Ben starts no Review item task.
- [ ] At 390×844: the table and code block scroll inside their boxes, on the item page and in the editor, and the page does not scroll sideways; the toolbar wraps onto two rows with all eight buttons visible and tappable; the link form fits the width and its Apply works by touch; the editor fills the width; Save and Back are reachable.
- [ ] Keyboard: Tab reaches Edit notes, then on the notes page the eight toolbar buttons, the editor, Save once a change reveals it, and Back in order; the editor's screen reader name is "Notes" (role textbox, multi-line) and each button reads its name and pressed state; Ctrl/Cmd+B bolds; Tab inside a plain paragraph leaves the editor; Escape closes the link form and returns focus to the editor.

## A review task

Changing an item's assignee gives them a Review item task. Use the assignee's browser profile to answer it. While the task is open, note its ID from Tasks. Find its run with `select run_id from process_run_visits where task_id = '<task id>'` in the Compose database, then read the run with `manualProcessRun` in the owner's session.

- [ ] As Ben, after the reassignment above, Tasks lists "Review item" of type Page with "Open page". Its panel shows "Open page" and no "Mark done".
- [ ] Reassign I-1 back to Samuel: Ben's Review item task is CANCELLED and Samuel has a different task ID. As owner, use the new ID to find the same run and verify that it still has one open review visit.
- [ ] As Ben, `/tasks/<Samuel's task id>/page` shows Page not found.
- [ ] As Samuel, "Open page" opens `/tasks/<task id>/page` full screen, as the review's layout asks, with "Back to Broccoli" and no app menu: "Review item" with I-1's reference, its status and date, and Finished and Problem.
- [ ] Submit `mutation { tasks { markDone(input: { id: "<task id>" }) { error { __typename ... on Error { message } } } } }` from Samuel’s browser console as in [module records](module-records.md#setup). Expect `ConflictError` with "Open this task's page to finish it." Then query `task(id: "<task id>") { status }` as Samuel and expect `TO_DO`.
- [ ] Finished opens Today. The task is DONE, I-1's status is done, its history has a line by Samuel with cause `PROCESS_RUN_STEP` and ref `<review run id>/2`, and the run is FINISHED.
- [ ] Reopening the task's page shows Page not found.
- [ ] As Ben, reassign I-2 to Samuel and note the task and run IDs while the task is open. Reassign to None. Samuel's task is CANCELLED and the owner sees the run CANCELLED with `cancelled_because_step_assignee_was_removed`.
- [ ] With two windows, Samuel on I-2's Review item page (reassign it to him again) and Ben on the Reassign page: Ben saves Ben as assignee, then Samuel presses Finished: Samuel sees "This page is no longer yours to answer. It may have been answered or given to someone else.", and I-2's status is unchanged.
- [ ] As Ben, reassign the Active item I-2 to Samuel. As Samuel, press Problem on its review page. The task is DONE, I-2 stays Active and the run is FINISHED.
- [ ] At 390 px, the Review item page fits the screen and its buttons span the page's width.

## A problem emails the coordinator

The example module's review process emails the item's coordinator when its assignee reports a problem. On the `package-qa` stack from [Setup](#setup), run these checks at 1280×800.

- [ ] Start Mailpit on the stack's network for this check only: `docker run -d --rm --name package-qa-mailpit --network package-qa_default -p 127.0.0.1::8025 axllent/mailpit:v1.31.4`. This is the image `pnpm dev` already uses; nothing is added to any Compose file.
- [ ] As the owner, in Settings › Workspace › Email, save `smtp://package-qa-mailpit:1025` as [Email settings](email-settings.md) shows.
- [ ] Set I-2's coordinator to Ben Abbott, then its reference to `<img src=x onerror=alert(1)>`, in the Compose database:

  ```sh
  docker compose -p package-qa exec postgres psql -U broccoli -d broccoli -c "update example_items set coordinator_id = '<Ben id>' where reference = 'I-2'"
  docker compose -p package-qa exec postgres psql -U broccoli -d broccoli -c "update example_items set reference = '<img src=x onerror=alert(1)>' where reference = 'I-2'"
  ```

- [ ] As Ben, reassign I-2 to Samuel (give it to Ben and back if it is already his) so a new Review item task starts. As Samuel, press Problem on it, at desktop.
- [ ] Mailpit (`docker port package-qa-mailpit 8025`) has one email to Ben in Broccoli's layout: the company line, the paragraph, "Open the item", the written-out link and the footer.
- [ ] The subject and body show the reference as text. Mailpit's HTML source has `&lt;img` and no `<img src=x`, and the button href starts with the stack's own address.
- [ ] Afterwards, `docker stop package-qa-mailpit`.

## With navigation

- [ ] Stop `package-qa-run` with Ctrl-C and keep its database and original file ID and digest. Remove `layout: "full_screen"` from the Items trigger in `packages/module-example/src/app/items.ts`. Rebuild, store and [run the package](module-packages.md#run-a-package-on-the-stock-image) with its new file ID and digest. Get its current address with `docker port package-qa-run 3000`. The board opens beside the app menu and the profile menu is visible. At 390 px the app menu sits above the page.
- [ ] As the owner, with your agent connected ([Connect your agent](connect-your-agent.md)), going from People to that board and on to Today keeps the app menu and the dot beside Your agent on screen without flashing. Stop `package-qa-run` again, restore the source line and start it with the original file ID and digest. Use the port printed for the new container.

## Acting as

- [ ] Acting as Samuel, the full-screen board shows the "Acting as Samuel Abbott" banner above the frame. "Stop acting as" opens your own Today, without the banner.
- [ ] Act as Samuel again and open Items. With `/api/auth/act-as/stop` blocked (devtools › Network › Block request URL), "Stop acting as" opens Today, still acting as Samuel, with the toast "Couldn’t stop acting. Try again." Remove the block and stop acting.

## Signed out

- [ ] Opening `/apps/acme.example/items` signed out shows the sign-in page; signing in returns to the board, full screen.

## A public form, signed out

The example module's request form is public at `/f/acme.example/request`. Use a private window, signed out.

- [ ] The page shows the company's name and logo (Broccoli's sprout when it has none), no "Back to Broccoli" and no menu; its heading "Send a request", followed by the "Your name", "Email" and "What do you need?" inputs and Send.
- [ ] In the network panel, opening or reloading the link makes one `POST …/screen-runs` and no `/api/graphql` request, also in a tab signed in as Ben. With a company logo configured, it loads from `/api/public-processes/acme.example/request/logo/<id>`. With no logo configured, the page shows Broccoli's sprout.
- [ ] The browser tab shows the company logo from `/api/public-processes/acme.example/request/logo/<id>` when the company has one, and Broccoli's icon with no logo or on a refused link such as `/f/acme.example/nope`.
- [ ] In the network panel, opening either `/f/acme.example/request` or `/f/acme.example/nope` shows no request to `/api/auth/get-session` or `/api/graphql`.
- [ ] Send with "Your name" empty: the browser names that field and focuses it, the network panel shows no result `POST`, and no count changes. With all filled, Send shows "Sent" and the counts show one more run and one more service request (`select count(*) from example_requests`); for the newest request, `select author_kind from record_history where record_type = 'acme.example.Request' and record_id = (select id::text from example_requests order by created_at desc limit 1)` returns `public_visitor`.
- [ ] Opening the link and leaving changes no count.
- [ ] In a fresh minute, the 31st start or send from one address (count every `POST …/screen-runs` and result in the network panel; logo reads do not count; reload the page quickly, or `curl -X POST` the start) shows "Too many tries just now. Wait a minute, then try again." (the start answers 429); another address still opens it.
- [ ] Signed in as Ben in another tab, the link still shows the public form without his menu or name, and his menu has no request form.
- [ ] At 390 px, the inputs and Send span the page's width and nothing overflows.
- [ ] On the published `package-qa-run` address, check that the link's document has `Content-Security-Policy: frame-ancestors https://acme.example`, any other `/f/…` path has `frame-ancestors 'none'`, and `/apps/acme.example/items` has none from this feature. A page on another origin framing the link (`<iframe src="http://localhost:<port>/f/acme.example/request">`) shows the browser's refusal. On a controlled local page served at `https://acme.example`, the same frame loads. This policy comes from the built server; Vite's development page has no frame policy.

## A checklist, as Ben

Seed one more asset in the Compose database: `insert into example_assets (name) values ('Asset 2') returning id;`, then eight items on it: C-1 and C-2 done with 1 point each, C-3 done with no points, C-4 and C-5 planned with 8, C-6 active with 5, C-7 planned with 5, C-8 active with 2; assignees alternating Ben and Samuel; dates spread over the last week, C-8 without one (`insert into example_items (reference, asset_id, assignee_id, date, status, points) values …`). Seed an asset without items: `insert into example_assets (name) values ('Empty asset') returning id;`. Open `/apps/acme.example/checklist/<Asset 2 id>` as Ben, at 1440 px and at 390 px.

- [ ] The page "Checklist" shows "Points done", a bar about 7 % full and "2 of 30". A screen reader announces a progress bar at 2 of 30.
- [ ] "Items" lists C-4 to C-8 with Reference, Points and Assignee, each row starting with an unticked checkbox; assignees show photo or initials and name.
- [ ] Below, a "Done · 3" button, folded. Pressing it shows C-1 to C-3 with ticked checkboxes; pressing again folds them. Clicking a checkbox changes nothing and sends no mutation; Tab reaches the fold button, Enter opens it.
- [ ] "Latest items" lists all eight newest date first, the undated item last.
- [ ] At 390 px, every list reads as rows; Items and Done show a checkbox, the reference, then "Points 8", "Assignee" and the person, wrapping; Latest items shows the reference, then Date and Status. Nothing scrolls sideways (`document.documentElement.scrollWidth` is 390), rows are at least 44 px high, the fold button spans the width, and the bar and "2 of 30" fit. The Items board reads as rows too, and picking a row still opens the item.
- [ ] At 1440 px, the Items board is the same table as before: Asset, Assignee and Status, a row pick, the pager.
- [ ] As Samuel, `/apps/acme.example/checklist/<Asset 2 id>` shows Page not found; his Items board shows only his items, as rows at 390 px.
- [ ] `/apps/acme.example/checklist/<Empty asset id>` shows "0 of 0", an empty bar, "No items to show." and no Done button.
- [ ] The example module's Warranty process has no menu entry; its link `/apps/acme.example/warranty/<asset id>` opens "Warranty", with Warranty end and Save.

## Without the example module

- [ ] After starting the ordinary server again, the menu has no Items, and `/apps/acme.example/items` and `/f/acme.example/request` show Page not found.

## Afterwards

- [ ] The counts from setup changed only by the reassignments and reviews above, their runs, tasks, the new tasks' notices and history lines, by the notes saves, their runs and step progress, with no history line or task, and by the public service request: its run and its history line, and no task.
- [ ] The API's log shows "Screen run started", "Screen run result given" and "Screen run closed" lines with ids, step keys, visit numbers and result codes only, "Screen run change stored" with the action steps' keys, "Stored screen run ended" with `cancelled_because_person_left`, "Screen run refused" with `outcome` and, for a known process, its module and process ids, "Event process run checked" with the event, record and its `outcome`, and "Task page result given" and "Task page result refused" with task, run and visit ids, never the text of the link or a person's name. Public requests log only process ids and visitor ids: "Public process request rate limited" with `count`, "Public result refused as spam", never a form's values or a token.
