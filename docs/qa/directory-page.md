# QA: People directory

A manual check of the People page against a development stack.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md).
2. Setup always leaves people behind. For the empty state "No people yet", delete them with `docker compose exec postgres psql -U broccoli -c 'DELETE FROM employees'`.
3. Add about 60 employees, including Ana, Ben and Carl, leaving some without a job title or start date.
4. Add two departments in Settings › Departments, give a few people one on their panels, and give one of them a manager.
5. Add a custom profile HR in Settings › Permissions with Everyone › View on People. Invite Ana and Ben and copy their links, join as Ana in a private window, leave Ben pending and Carl without an invite.

## List and paging

- [ ] `/people` shows 50 people in name order, each with an avatar (initials when there is none), email link, job title, department, manager and start date as DD/MM/YYYY ("04/03/2024" regardless of browser language; "—" when missing).
- [ ] The Department column shows the department's name as a chip in that department's colour; "—" without one. The Manager column shows the manager's full name; "—" without one.
- [ ] "Next page" shows the rest; it is disabled on the last page, and "First page" is disabled on the first.
- [ ] Reload keeps the page; the browser Back button returns to the previous page.
- [ ] With 50 people or fewer the footer is hidden.

## Sort and search

- [ ] Clicking Name, Email or Start date sorts ascending, clicking again sorts descending; the caret shows the direction and the URL holds `sort` and `dir`. Job title, Department and Manager are not sortable.
- [ ] Sorting works from the keyboard (Tab to the header, Enter).
- [ ] The Department filter sits beside search with "All departments" and the departments Settings lists; picking one shows only the people in it, puts `department` in the URL and goes back to the first page; the filter's colour matches the picked department's chip. "All departments" clears it and restores the full list.
- [ ] The filter works with the search and sort and applies to every page.
- [ ] Typing in the search filters by first name, last name, full name or email, ignoring case, after a short pause; the URL holds `q` and the list goes back to the first page.
- [ ] A search without matches shows "No people match “…”"; "Clear search" empties the field and the URL.

## Diagram

- [ ] "Diagram" sits beside the search field, before the Department filter, and opens "People · Org chart"; it is there for anyone the People data proves may read people, also when the search or department filter leaves the table empty.
- [ ] With a search active, the chart ignores it: it reads everyone the caller may read and shows "All people · table search does not apply". A department filter also stays on the table and the chart ignores it.
- [ ] Closing the chart returns to the same search, department, sort and page. The chart's checks are in [People org chart](people-org-chart.md).

## Set manager

As an admin with at least three people (outside the demo):

- [ ] Ticking two people shows "Set manager" beside "Invite"; picking a person sets both, toasts "Set … as manager of 2 people", clears the selection, and each panel shows the manager and a "You set manager to …" history line.
- [ ] Choosing "None" removes their manager.
- [ ] Ticking someone and picking a person who reports to them toasts "That person reports to someone you selected, so they can’t be their manager." and changes nothing.

## Give permissions

As an admin holding `MANAGE_PERMISSIONS`, with Ana joined, Ben invited and Carl without an invite:

- [ ] Ticking Ana and Ben shows "Give permissions" beside "Set manager"; it opens "Permissions" with Employee ticked and fixed, then Admin and HR with its description, and "Apply" is disabled until a profile is ticked.
- [ ] Ticking HR and Apply toasts "Permissions given to 2 people.", clears the selection, lists HR on Ana's Permissions with "changed permissions Employee → Employee, HR" in her History, and writes the same change to Ben's open invite.
- [ ] Ben opens the invite link he already had and joins: his Permissions reads Employee, HR, and HR's Who has it lists him with "Given by you on <today>".
- [ ] Giving HR to Ana and Ben again toasts "Permissions given to nobody. 2 people already had them." and changes nothing.
- [ ] Ticking the workspace owner and Carl and giving HR toasts "Permissions given to nobody. The owner keeps their own: <owner>. Not invited yet: Carl." and changes neither.
- [ ] Signed in as Ana, People has no checkboxes and so no Give permissions; the same holds while the admin acts as Ana.
- [ ] At phone width the bulk bar wraps with Give permissions reachable, and its popover fits the screen.

## Change terms

As an admin, with terms "Scotland" added in Settings › Employment terms (the demo works too; it shows no "Invite"):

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
- [ ] At a narrow canvas the table scrolls sideways inside its frame, the Name column and header row stay pinned, the Department and Manager columns are readable, and the Department filter sits beside search.

## Reset setup

1. On a finished setup, as the owner, open Settings, then "Workspace" under System, and choose "Reset setup" in "Danger zone", then "Cancel": nothing changes.
2. Choose "Reset setup" again and confirm.

- [ ] The dialog reads "Reset setup?" and says everyone in the directory is deleted and setup starts again.
- [ ] Confirming lands on `/setup/company`, still signed in, with the company name and logo filled in.
- [ ] Finishing setup again with a new import shows only the new people on `/people`.
- [ ] The workspace menu has no "Reset setup".
- [ ] An admin who is not the owner sees no "Workspace" in Settings, and `/settings/workspace` opens Settings' first page.
- [ ] During the self-hosted demo the workspace menu shows "Exit demo", Settings shows no "Workspace", and `/settings/workspace` says to exit the demo from the workspace menu.
