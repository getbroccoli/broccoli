# QA: Permissions

A manual check of custom permission profiles in Settings and of giving them from a person's panel, against a development stack.

## Setup

1. Start the stack and create the owner `owner@example.com`, then add Ana, Priya, Ben and Carl as [QA setup](setup.md) shows under Add employees. On Ben's panel, set his manager to Ana.
2. Invite Ana and Priya and join as each in its own browser, so the owner stays signed in.
3. In the owner's browser, open `/settings/permissions`.
4. For the Deactivated check, open the development database as [Departments](departments.md) shows. The check switches a custom profile off and back on there.

## The Profiles list

- [ ] The Settings menu lists Permissions under Areas, after Locations, not under System.
- [ ] The page reads "Profiles" and "What people can see and change. Give a profile to someone from their panel.", with "New profile".
- [ ] Built-in lists Employee, Admin and Owner under "These come with Broccoli and cannot be changed here."; each row shows "Built-in", a What it covers line and People, with "Everyone (N)" for Employee and 1 for Owner; its rows do not open.
- [ ] Custom reads "No custom profiles yet. Add one with New profile."
- [ ] At desktop width, Tab reaches each row's "More actions for …" button and Enter opens its menu.
- [ ] At phone width the table scrolls sideways inside its box, and the page itself does not scroll sideways.

## The editor

- [ ] "New profile" opens the stack "New profile" over the list at `/settings/permissions/new`, with Name, Description ("What this profile is for. Shown where admins give it.") and a grid for each object, starting with Profiles.
- [ ] Each grid has the rows Self, Everyone, Direct reports, All reports and Everyone above them, and the columns View, Add, Edit and Delete; Profiles also has Act as.
- [ ] On Profiles, ticking Direct reports › View then All reports › View greys Direct reports › View: it keeps its tick and is disabled; unticking All reports › View enables it again.
- [ ] Ticking Everyone › View greys View on every other row, ticked or not; unticking it enables every other row's View again.
- [ ] At phone width the stack fills the screen, each grid scrolls sideways in its box and the Save bar stays at the bottom.

## Saving

- [ ] Saving a new profile with a blank name says "Enter a name." and adds nothing.
- [ ] With the new profile still open, name it "HR", describe it "Hires and manages people.", tick Direct reports › View, Edit and Delete on Profiles, then Everyone › View (which greys Direct reports › View), then Save toasts "HR added.", closes the stack and lists HR under Custom with "Custom", 0 People, the coverage "Profiles: Delete, Edit (Direct reports); View (Everyone)" and its description.
- [ ] Reopening HR at `/settings/permissions/custom.<id>` shows Everyone › View ticked and Direct reports › View grey and empty, so the covered tick was not saved, while Direct reports › Edit and Delete stay ticked; History below the grids reads "You added HR with 1 field: Name".
- [ ] A second profile called "hr" says "There is already a profile called hr."
- [ ] Closing with ×, Cancel or Escape after a change asks "Discard N unsaved changes?"; "Keep editing" stays, "Discard" closes without saving.
- [ ] Editing HR in two tabs, saving the later one, then saving the first says "Someone changed this profile; reload to see their changes" and keeps the later change.
- [ ] Ticking Everyone › Add on HR and saving adds one History line "You changed permissions", with the old and new grants in words; saving again with nothing changed adds no line.
- [ ] At phone width the stack fills the screen, the Save bar stays at the bottom and History is reachable below the grids.

## Giving a profile

- [ ] As the owner, Ana's panel shows Permissions in Access as "Employee"; opening it lists Employee checked and disabled with its tooltip "Everyone who works here has this", then Admin, then HR with its description.
- [ ] Ticking HR and saving shows "Employee, HR" and History records "changed permissions Employee → Employee, HR".
- [ ] Reopening the panel keeps "Employee, HR".
- [ ] In Ana's browser, Ben's panel has "Remove Ben" in its ⋯ menu; Carl's panel has no Remove.
- [ ] At phone width the picker opens within the screen, its menu is reachable and the Save bar fits; Ben's Remove still shows and Carl's does not.

## Who has it

Create a second custom profile "Reviewers" with Everyone › View on People, open it at `/settings/permissions/custom.<id>` and choose "Who has it":

- [ ] The "New profile" stack has no "Who has it" tab; a saved one shows "Permissions" and "Who has it", and the Save bar belongs to Permissions only.
- [ ] "Who has it" reads "Nobody has this profile yet." with the search and "Give to people" above it.
- [ ] "Give to people" opens a person search; picking Ana toasts "Reviewers given to Ana.", lists her with "Given by you on <today>" and, after closing the stack, the People column shows 1.
- [ ] Giving it the same way to Priya lists both and the People column shows 2; searching "pri" leaves Priya, a search without matches reads "No one matches “…”.", and clearing it brings both back.
- [ ] Picking Carl, who has no invite, toasts "Carl hasn’t been invited yet, so nothing changed." and lists nobody new.
- [ ] Remove on Priya toasts "Reviewers removed from Priya.", drops her row, the People column shows 1 and Priya's History reads "changed permissions Employee, Reviewers → Employee".
- [ ] Employee's Who has it reads "Everyone has Employee." and Owner's reads "Only the owner has Owner; it can't be given."; neither offers "Give to people" or Remove.
- [ ] At phone width the tabs switch, each row shows its name, giver and date without overflow, the "Give to people" search fits the screen, and Remove is reachable by touch.

## Duplicating and deleting

- [ ] HR's ⋯ menu offers Duplicate and Delete; Delete is disabled and reads "Remove it from 1 person first", visibly and when reached with the keyboard or a touch.
- [ ] Duplicate on HR adds "HR copy" under Custom with 0 People and HR's coverage, and toasts "HR copy added."; opening it shows the same grid as HR, and its History reads "You added HR copy with 1 field: Name".
- [ ] Duplicate on HR again adds "HR copy 2", so a taken copy name gets the next number.
- [ ] Duplicate on Admin adds "Admin copy" under Custom with 0 People; its coverage shows Admin's record grants but no "Also …" operations.
- [ ] Built-in rows offer Duplicate but no Delete; custom rows offer both.
- [ ] With two owner tabs, load "HR copy 2" at 0 People in the first and, after reloading the second, give it to Ana there; Delete from the first without reloading says "Remove it from 1 person first", keeps the profile and refreshes its People to 1. Removing it from Ana in the second tab returns it to 0.
- [ ] After reloading the list, Delete on the unused "HR copy 2" toasts "HR copy 2 deleted.", removes it from the list and from the loaded picker.
- [ ] Giving HR to Ben as well, then reloading, makes its People 2 and its Delete read "Remove it from 2 people first"; removing HR from Ben returns it to 1.
- [ ] Switching "HR copy" off in the development database with `update permission_profiles set active = false where label = 'HR copy';` and reloading keeps its row with "Deactivated", its coverage and 0 People, and a freshly loaded picker does not offer it; switching it back on and reloading removes the status.
- [ ] At desktop width, keyboard focus reaches HR's "More actions for HR" button and Duplicate does not open HR's editor. At phone width the row menu and its disabled reason stay reachable inside the screen, and the table scrolls sideways in its box.

## Renaming and history

- [ ] Renaming HR to "People ops" and saving toasts "People ops saved."; the list and the picker show People ops, Ana still holds it with People 1, and its URL keeps the same `custom.<id>`.
- [ ] People ops' History shows "You changed name HR → People ops" under Today, and no permissions line.
- [ ] Removing People ops from Ana, then reloading the list, makes its People 0, and Ana's own History records "changed permissions Employee, People ops → Employee".
- [ ] Delete on People ops at 0 toasts "People ops deleted." and removes it from the list and the picker.
- [ ] At desktop width, History sits below the last grid; at phone width the editor, bottom Save bar and History are usable.

## Access

- [ ] Signed in as Ana, who does not hold `MANAGE_PERMISSIONS`, Settings has no Permissions entry, `/settings/permissions`, `/settings/permissions/new` and `/settings/permissions/custom.<id>` open Today, and no person's panel offers to edit Permissions.
- [ ] At desktop and phone width the same holds.
