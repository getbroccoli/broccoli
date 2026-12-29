# QA: Review your people

A manual check of the setup review step, between the import and Approve, on a development stack.

## Setup

1. Run `pnpm dev` (and once in the Docker image) with or without `OPENROUTER_API_KEY` and follow the [import step](import-step.md): upload a CSV and, when a Slack workspace is available, connect Slack.
2. Give the CSV over 50 people, one row without an email, one without a start date and one whose name is one word. With Slack, also have one member whose name is one word, members with and without an uploaded profile photo, and give two CSV rows the emails of Slack members, one with a different job title.

## The page

- [ ] "Review your people" opens `/setup/import/review`, titled "Review your people". In the step list, "Add your people" is current with its pages beneath it: "Gather everyone’s details" checked and "Review your people" in a card.
- [ ] "Details came from" lists the Slack workspace and the file, each with its mark (a PDF its PDF icon, an Excel file its Excel icon); the search field sits at the right of that row.
- [ ] A chip's × asks "Remove <name>?"; confirming takes its people out of the table and the chip away. Removing Slack also disconnects it on the import page.
- [ ] The table lists one row per person, by name: Person (Slack photo or initials, and name), Email, Job title, Location, Start date ("Not set" when missing), Sources, and a menu; its footer reads "N people".
- [ ] The one-word Slack member shows an amber "No last name" pill under the name; the row without an email shows "No valid work email" and its email "Not set" in amber.
- [ ] Someone in both Slack and the file shows once, with both source marks overlapping in Sources; hovering them names the sources.

## Settling values

- [ ] The person whose job title differs shows an amber "2 job titles" pill instead of the title. Clicking it opens "{name} has 2 job titles", "staff.csv and {workspace} disagree. Pick the one to keep." and one button per value with its source.
- [ ] Clicking a value closes the popover, shows it in the cell and a toast "Job title set to …" with Undo; Undo brings the pill back.
- [ ] Clicking any other value, such as an email or a start date, opens "{Field} for {name}" with a field and Save. A bad email shows "Enter a valid email"; a 101-character name "Use 100 characters or fewer". A good value shows in the cell.
- [ ] A start date is picked from a calendar: "Pick a date" opens it with UK English month and weekday names and Monday first, regardless of browser language; the picked day shows as "5 Jan 2026" in the field and, after Save, in the cell.
- [ ] Typing a last name for the one-word member removes its "No last name" pill and raises the Approve count by one.
- [ ] Typing, for the row without an email, the email of another person shows "Another person already uses this email. Enter a different email." and changes nothing.
- [ ] Change one person's email, give their previous email to another person, then Undo the first change. The toast shows "Another person already uses this email. Enter a different email."; both people and their current emails remain.
- [ ] "Leave out" in a row's menu dims the row and shows "Left out"; "Add back" undoes it. The Approve count follows.

## Things to check

- [ ] "N things to check" opens a list of kinds: "1 person with different job titles in their sources" with "Use staff.csv for all", "Use {workspace} for all" and "One by one"; "1 person without a work email" with "Leave them out" and "Show them".
- [ ] "Use {workspace} for all" settles every open job-title conflict with Slack's value and the kind disappears.
- [ ] "One by one" narrows the table, with "Showing people with different job titles" and "Show everyone"; once the last one is settled, the line reads "All checked".
- [ ] "Leave them out" leaves out every person without a work email.
- [ ] Back and returning, and a reload, keep every choice; removing the CSV on the import page makes its picks fall back to Slack's values.

## Edge cases

- [ ] Two files with the same email in another case or with spaces (`AVERY@…` and `avery@…`) show one row.
- [ ] Two rows of one file with the same email show one row; its values list that file once.
- [ ] Three files with three job titles show "3 job titles", and the popover reads "Your sources disagree. Pick the one to keep."
- [ ] A value only one source has shows without a pill.
- [ ] A blank typed value, job title and start date included, shows "Enter a value"; typing a person's own current email again is accepted.
- [ ] After a Slack pick, refreshing Slack with a changed value for that member shows the new value, still picked.
- [ ] A left-out person with an email stays left out after their file is removed and uploaded again.
- [ ] Once the toast has closed there is no Undo; clicking the cell again changes the value back. With the network off, Undo shows "Couldn’t save. Try again.", and so does "Leave out".
- [ ] `/setup/import/review?check=bogus` shows an empty table with "All checked" and "Show everyone".
- [ ] At 375 px the value popover and "N things to check" fit the screen.
- [ ] A screen reader reads each value with its field and person, such as "Last name for Madonna: Not set".

## Photos

- [ ] A Slack member with an uploaded profile photo shows it in Person; one on Slack's generated placeholder shows initials, as does everyone from the file only.
- [ ] Changing a member's photo in Slack and choosing "Refresh" shows the new photo.
- [ ] With the network to Slack's photo host blocked, reading Slack still succeeds and those people show initials.
- [ ] A workspace of a few hundred people with photos shows every photo right after the read, which takes only a few seconds longer.

## Search, sort and paging

- [ ] Clicking Person, Email or Start date sorts ascending, then descending; people without a start date stay last both ways. Job title and Source are not sortable.
- [ ] Searching part of a first name, last name, full name or email, ignoring case, filters the list and the footer reads "Showing M of N people"; a search without matches shows "No people match “…”" and "Clear search".
- [ ] With over 50 people, "Next page" shows the rest; reload and Back keep the page.
- [ ] `/setup/import/review?sort=bogus&dir=sideways&after=junk` opens the normal list.

## Approve

- [ ] The footer shows "← Back" and "Add N people →", N counting the people neither left out nor with a "Won’t be added" pill; beside it, "L left out.", "M people won’t be added: they are missing a name or work email." and "K values were not checked; the first source’s are used.", each only when it applies.
- [ ] "Back" returns to `/setup/import` with the sources as they were.
- [ ] "Add N people" shows "Adding people…" and lands on `/setup`, headed "Create owner account" in one centred column; `/setup/import/review` now goes there. Above the form, up to 7 of them circle the company's logo, those with a Slack photo first, the others as initials each in its own colour; with more than 7, one face flips to the next every few seconds. With reduced motion the ring stands still. Creating the account lands on Today; `/people` lists exactly those N people, each once, with the values and photos review showed, and no demo people.
- [ ] On `/setup`, "Back" (bottom left) lands on `/setup/import/review` with the same people, values, left-out choices and photos. Leave one more person out and "Add N people" again: the ring and, after the account, `/people` leave them out.
- [ ] On a managed instance, "Add N people" lands on `/setup/ready`, headed "<Company> is ready", with the same ring, "N people" and where they came from, such as "From Slack and 2 files". The sidebar shows "Setup Company", "How to start", "Setup AI" and "Add your people" done and "Ready to start" current, with no "Create your account". `/people` and `/setup/import/review` now go to `/setup/ready`.
- [ ] On `/setup/ready`, "Start using Broccoli" shows "Opening Broccoli…" and lands on Today; `/people` lists exactly those N people; `/setup/ready` then goes to Today.
- [ ] On `/setup/ready`, "Back" lands on `/setup/import/review` with everything as approved; adding a person back and "Add N people" shows the new count on Ready, and "Start using Broccoli" adds exactly those people.
- [ ] With `/setup/ready` open in two tabs, "Back" in one, then "Start using Broccoli" in the other shows "Couldn’t continue. Try again." and adds no one; approving again from the first tab and starting adds each person once.
- [ ] With `/setup/import/review` open in two tabs, "Add N people" in both adds each person once.
- [ ] Opened while a file is still read (by its URL, or after "Retry" in another tab), the button reads "Reading your files…" and is disabled; approving from a tab opened before the Retry shows "Couldn’t add your people. Try again." and adds no one.
- [ ] With only incomplete people (for example a Slack workspace of one-word names), "Add N people" is hidden and the footer reads "No one is ready to add. Fix the highlighted details, or go back to add a source."

## Locations

- [ ] Give the CSV an `Office` column with "Leeds", "leeds " and "York" on three rows. Each row shows its value under Location; a person without one shows "Not set" and is still ready.
- [ ] After Approve, Settings → People → Locations lists "Leeds" with 2 people and "York" with 1, and each person's panel shows their location.

## Managers

Upload a CSV with a manager column: `Employee #,First Name,Last Name,Supervisor,Work Email`, where Delia Hargrove has no supervisor, Marcus Ellery's is `Hargrove, Delia`, Priya Rao's is `Marcus Ellery`, Tomasz Wrobel's is `102` (Marcus's employee number) and Ingrid Solberg's is `Owen Pellew`, who has no row; all on `acme-corp.example`.

- [ ] The Manager column shows Delia Hargrove for Marcus, Marcus Ellery for Priya and Tomasz, "Not set" for Delia, and an amber "Owen Pellew" for Ingrid; "1 thing to check" reads "1 person whose manager matches no one you’re adding" and "Show them" lists Ingrid.
- [ ] Ingrid's cell opens "Manager for Ingrid Solberg", "Owen Pellew matches no one else you’re adding.", and a search without Ingrid herself; picking Marcus Ellery shows him and toasts "Set Marcus Ellery as manager of 1 person".
- [ ] Choosing Marcus as Delia's manager shows "In a loop" for both and the check "2 people whose managers would manage each other"; "Add 5 people" still works, and on `/people` Delia and Marcus have no manager while the others have theirs.
- [ ] Ticking Priya and Tomasz shows "2 selected" with "Set manager"; picking Delia sets both and clears the selection. Choosing "None" there shows "No manager".
- [ ] After "Use the manager from your files" in a chosen person's popover, the cell shows the file's manager again.
- [ ] Priya's history on `/people` lists the manager on her creation line.

## Guards

- [ ] In a second browser profile, `/setup/import/review` goes to `/setup/in-progress`.
- [ ] Before the company is named it goes to `/setup/company`; after setup it goes to Today.

## Layout

- [ ] At 1360 px wide each person's full name shows, "No valid work email" stays on one line and the table fits without scrolling sideways; only a long email is shortened. At 1440 px the emails show in full too. Very long names and job titles shorten with "…", and the table may then scroll sideways.
- [ ] With 50 or more people at 1360 × 800, only the rows scroll: the column names and the pages under the table stay in view. A failed Approve shows its message above the table, and on a phone scrolls up to it.
- [ ] Resize a column by dragging its edge, or focus the edge and press an arrow key: the other columns stay readable. Double-click the edge to put the widths back.
- [ ] At 375 px wide the table scrolls sideways inside its frame with the Person column pinned, without photos or initials, and emails in full; the footer's buttons wrap without scrolling the page.
- [ ] Screenshots of the review (desktop and narrow, with incomplete people) go in the pull request description.

## Changes during review

- [ ] Open review in two tabs. In one, leave someone out; in the other, choose "Add N people": it says "Your people changed while you were reviewing. Check them, then add them again." and reloads, and the next try adds the people shown.

## 2,000 people from a CSV

On managed and on self-hosted. Generate a CSV of 2,000 rows (first name, last name, unique work email, job title, department, start date) with generated demo names on `acme-corp.example`; 10 rows have no email. A CSV brings no photos, so the ring shows initials.

- [ ] Uploading it on `/setup/import` finishes reading without a timeout; the review shows 2,000 people, 10 of them "Won’t be added".
- [ ] The list pages and scrolls smoothly, search finds a person by name and by email, and the "missing" check lists the 10.
- [ ] Leave 3 people out and "Add 1,987 people": it returns within a few seconds; the last step shows "1,987 people" and "From 1 file".
- [ ] "Back", add one person back, "Add 1,988 people": the last step shows 1,988.
- [ ] "Start using Broccoli" / "Create account" finishes within a few seconds; `/people` lists exactly 1,988 people.
- [ ] Double-clicking the finishing button adds each person once.
- [ ] Note the time of Approve and of finishing in the pull request.
