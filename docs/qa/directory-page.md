# QA: People directory

A manual check of the People page against a development stack.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md).
2. Setup always leaves people behind. For the empty state "No people yet", delete them with `docker compose exec postgres psql -U broccoli -c 'DELETE FROM employees'`.
3. Add about 60 employees, including Ana, Ben and Carl, leaving some without a job title or start date.
4. Add two departments in Settings › People › Departments, give a few people one on their panels, and give one of them a manager.
5. Add a custom profile HR in Settings › Permissions with Everyone › View on People. Invite Ana and Ben and copy their links, join as Ana in a private window, leave Ben pending and Carl without an invite.

## List and paging

- [ ] `/people` shows 50 people in name order, each with an avatar (initials when there is none), email link, job title, department, manager and start date such as "4 Mar 2024" (regardless of browser language; "—" when missing).
- [ ] The Department column shows the department's name as a chip in that department's colour; "—" without one. The Manager column shows the manager's full name; "—" without one.
- [ ] Scroll near the last row. The next 50 append without moving the first visible row or clearing selections. At the end, Load more disappears.
- [ ] Scrolling leaves the address unchanged. With automatic loading unavailable, reach Load more by Tab and press Enter.
- [ ] With 50 people or fewer the footer is hidden.

## Add person

- [ ] As the owner, "Add person" is right of the title, also when nobody is listed. Someone whose profiles don't let them add people, and the owner while acting as someone, don't see it.
- [ ] It asks for first name, last name, work email, job title and start date (picked from a calendar; the last two optional), and an optional location when Settings › People › Locations has any. Adding opens the new person's panel, and the list shows them.
- [ ] Adding someone at a location with its own employment terms puts them on those terms from their start; without a location they get the default terms.
- [ ] An email another person has says "Another person has this email." under Work email and keeps what was typed, with that field focused; nobody is added or invited.
- [ ] With email set up, "Invite them to sign in" is on, Permissions lists the same choices as the invite dialog, and the button reads "Add and send invite". It adds the person, toasts "Invite sent" and opens their panel, which shows Pending; ticked permissions apply once they join.
- [ ] With "No email" in Settings, the button reads "Add and create link". It shows "Invite link for <name>" with Copy link, reached by keyboard straight away; Done or Close opens their panel.
- [ ] Switching the invite off hides Permissions, makes the work email optional and turns the button into "Add person"; the panel shows Not invited and Send invite. Without a work email the list and the panel show "—" and there is no Send invite until one is saved.
- [ ] When the invite request fails after the person was added, a toast says so (and to choose the permissions again, when any were ticked), their panel opens and Send invite there works; adding them is not repeated.
- [ ] Adding someone whose email already has an account says no invite was created, and that the permissions weren't given when any were ticked.
- [ ] When adding fails, "Couldn’t add this person. Try again." shows above the buttons without scrolling, also at 390px, and keeps what was typed, with the button focused to try again. While it saves, nothing in the form can change.
- [ ] In the sample company, and for someone who may add people but not manage the workspace, there is no invite switch and the button reads "Add person".
- [ ] At 390px wide the names stack and the whole form can be reached.

## Sort and search

- [ ] Clicking Name, Email or Start date sorts ascending, clicking again sorts descending; the caret shows the direction and the URL holds `sort` and `dir`. Job title, Department and Manager are not sortable.
- [ ] Sorting works from the keyboard (Tab to the header, Enter).
- [ ] Open Filter… and search for a property and a department name. Selecting the department adds a chip with its colour. Select a second department in the chip's checklist.
- [ ] Add Start date with an inclusive date bound and a readable custom field. The table shows people matching every chip, alongside any name search and sort, and returns to the first page when a chip changes. Try choosing a manager from the employee search and switching its operator to “is me”.
- [ ] Reload and check that the chips and results come back from the URL. Add a chip for a deleted department or unreadable field to the URL and check that it shows "Not applied", has no effect on the rows, and can be removed.
- [ ] Select a row, then change a chip and check that the selection clears. Clear the chip and confirm the selection stays empty. With a department filter active, select someone and move them to another department in their panel. Confirm the bulk action bar closes when the change saves.
- [ ] Filter to zero rows on the first page, check “Nobody matches these filters”, and use Clear to restore the results for the current text search. Open a filtered link to an empty later page and check “No people on this page”.
- [ ] Open a saved Location filter with its metadata request failing. The list shows a retry. Retry after restoring the metadata request and check the location still applies.
- [ ] Add two Job title chips. Type in the first, then immediately remove it. The second stays empty. Repeat, typing in the second and removing the first. The second keeps the typed value.
- [ ] Type in a new Job title chip, immediately switch to “is empty”, then switch back to “contains”. The discarded text stays empty.
- [ ] The toolbar is one row in the table's card: the "Filter…" pill on the left; Diagram, Sort, Columns and "…" on the right. Column headers are uppercase.
- [ ] Typing in Filter… offers "Find “…” in people" first; picking it filters by first name, last name, full name or email, ignoring case, adds a “…” chip, puts `q` in the URL and goes back to the first page. The chip's remove button and Clear both drop it.
- [ ] Sort shows the sorted column and its direction, such as "Sort · Name ↑"; picking a column and Descending matches the header caret and the URL.
- [ ] "…" has Export CSV and Reset columns. Export CSV downloads everyone the filter, search and order match, with their built-in fields and the custom fields you may read. Reset columns restores hidden and moved columns.
- [ ] A search without matches shows "No people match “…”"; "Clear search" empties the search and the URL.

## Diagram

- [ ] "Diagram" sits at the right of the toolbar, before Sort, and opens "People · Org chart"; it is there for anyone the People data proves may read people, also when the search or chips leaves the table empty.
- [ ] With a search active, the chart ignores it: it reads everyone the caller may read and shows "All people · table search does not apply". The chips stay on the table and the chart ignores them.
- [ ] Closing the chart returns to the same search, chips, sort and page. The chart's checks are in [People org chart](people-org-chart.md).

## Set manager

As an admin with at least three people (outside the demo):

- [ ] Ticking two people shows "Set manager" beside "Invite"; picking a person sets both, toasts "Set … as manager of 2 people", clears the selection, and each panel shows the manager and a "You set manager to …" history line.
- [ ] Choosing "None" removes their manager.
- [ ] Ticking someone and picking a person who reports to them toasts "That person reports to someone you selected, so they can’t be their manager." and changes nothing.

## Give permissions

As an admin holding `MANAGE_PERMISSIONS`, with Ana joined, Ben invited and Carl without an invite:

- [ ] Ticking Ana and Ben shows "Give permissions" beside "Set manager"; it opens "Permissions" with Admin, then HR, each with its description, and "Apply" is disabled until a profile is ticked.
- [ ] Ticking HR and Apply toasts "Permissions given to 2 people.", clears the selection, lists HR on Ana's Permissions with "changed permissions Employee → Employee, HR" in her History, and writes the same change to Ben's open invite.
- [ ] Ben opens the invite link he already had and joins: his Permissions reads Employee, HR, and HR's Who has it lists him with "Given by you on <today>".
- [ ] Giving HR to Ana and Ben again toasts "No permissions changed. 2 people already had them." and changes nothing.
- [ ] Ticking the workspace owner and Carl and giving HR toasts "No permissions changed. The owner keeps their own: <owner>. Not invited yet: Carl." and changes neither.
- [ ] Signed in as Ana, People has no checkboxes and so no Give permissions; the same holds while the admin acts as Ana.
- [ ] Checking a row swaps the toolbar for the bulk bar in the same place: the count, its actions, then Clear at the right.
- [ ] At phone width the bulk bar wraps with Give permissions reachable, and its popover fits the screen.

## Change terms

As an admin, with terms "Scotland" added in Settings › People › Employment terms (the demo works too; it shows no "Invite"):

- [ ] Ticking three people shows "Change terms" beside "Set manager"; it opens "Change terms for 3 people" with Terms, Applies from (today; nothing before 1 January this year) and "Earlier days stay on their terms."
- [ ] Picking Scotland reads "Saving moves 3 people to Scotland from <today>." with Cancel and "Change terms".
- [ ] Picking "No terms" reads "Saving moves 3 people to No terms from <today>."; someone already without terms is listed under "Already on No terms on <date>, so they stay as they are". A booking that would lose its rules refuses the whole change with the server's message, and nobody moves.
- [ ] A person already on Scotland on that date shows "Already on Scotland on <date>, so they stay as they are: <name>." and isn't counted; with only such people, the footer reads "Nobody here moves to Scotland from <date>." and the button is disabled.
- [ ] A person starting after the date shows under "Start after <date>, so they move from their start date: …"; one with a later planned move to other terms under "Have a later change that stays: <name> moves to <terms> on <date>."
- [ ] More than three names in a line end "and N more".
- [ ] Saving from today toasts "3 people are on Scotland from <today>." (a future date: "… move to Scotland on <date>."), clears the selection, and each panel's Employment terms tab and History show the move.

## Robustness

- [ ] `/people?sort=bogus&dir=sideways&after=junk&q=` opens the normal list.
- [ ] With the API failing, the page shows "Couldn’t load people" and "Try again" reloads the list once the API is back.
- [ ] At a narrow canvas the table scrolls sideways inside its frame, the Name column and header row stay pinned, the Department and Manager columns are readable, and the Filter… pill stays reachable and the chips wrap. Below 900 px the toolbar's Diagram, Sort and Columns show icons only, each with its label for a screen reader.

## Reset setup

1. On a finished setup, as the owner, open Settings, then "Workspace", and choose "Reset setup" in "Danger zone", then "Cancel": nothing changes.
2. Choose "Reset setup" again and confirm.

- [ ] The dialog reads "Reset setup?" and says everyone in the directory is deleted and setup starts again.
- [ ] Confirming lands on `/setup/company`, still signed in, with the company name and logo filled in.
- [ ] Finishing setup again with a new import shows only the new people on `/people`.
- [ ] The workspace menu has no "Reset setup".
- [ ] An admin who is not the owner sees no "Workspace" in Settings, and `/settings/workspace` opens Settings' first page.
- [ ] During the self-hosted demo the workspace menu shows "Exit demo", Settings shows no "Workspace", and `/settings/workspace` says to exit the demo from the workspace menu.
