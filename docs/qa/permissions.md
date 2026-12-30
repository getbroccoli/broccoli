# QA: Permissions

A manual check of permission profiles in Settings, built-in and custom, and of giving them from a person's panel, against a development stack.

## Setup

1. Start the stack and create the owner `owner@example.com`, then add Ana, Priya, Ben and Carl as [QA setup](setup.md) shows under Add employees. On Ben's panel, set his manager to Ana, and on Carl's, set his to Ben, so Carl is in Ana's All reports and not her Direct reports.
2. For the Fields section, declare the example module's sensitive fields as [Custom fields](custom-fields.md) "Sensitive fields" does: in `packages/server/src/modules.ts`, import `EXAMPLE_FIELDS`, `EXAMPLE_SALARY`, `EXAMPLE_NATIONAL_INSURANCE` and `EXAMPLE_GRANTS`, return `exampleFieldsModule([...EXAMPLE_FIELDS, EXAMPLE_SALARY, EXAMPLE_NATIONAL_INSURANCE], EXAMPLE_GRANTS)`, and restart with `pnpm dev`, keeping the database. No grant names the National Insurance number, so only a profile naming it reaches it.
3. Invite Ana and Priya and join as each in its own browser, so the owner stays signed in.
4. In the owner's browser, open `/settings/permissions`.
5. The checks that deactivate a profile do it from its ⋯ menu in Settings › Permissions, not the development database.

## The Profiles list

- [ ] The Settings menu lists Permissions after Workspace, above the Modules label.
- [ ] The page reads "Permissions" over "What each profile lets people do, and who holds it. Everyone has Employee.", with "New profile", and the tabs "Profiles" and "Test permissions".
- [ ] "Profiles" is one table, PROFILE, WHAT IT COVERS and PEOPLE, with the built-in profiles first and then the custom ones. Employee reads "Built-in", "People, Time off" and "Everyone (N)"; Admin reads "Everything, and workspace settings" and 1; Owner reads "Everything, and Reset workspace" and 1. Employee and Admin open; Owner and a module profile do not.
- [ ] A custom profile's row reads "Custom", then the groups its grants reach and its operations, such as "People · Workspace settings", with its description under them; a profile with no grants reads "No permissions".
- [ ] The footnote under the table reads "You can change Employee, Admin and your own profiles. Owner and the profiles that come with modules stay as they are. You can delete your own profiles once nobody has them."
- [ ] At desktop width, Tab reaches each row's "More actions for …" button and Enter opens its menu.
- [ ] At phone width the table scrolls sideways inside its box, and the page itself does not scroll sideways.

## The editor

- [ ] "New profile" opens a page at `/settings/permissions/new` in place of the list, with "‹ Permissions" above it, the name "New profile" beside a "Custom" badge, and Cancel (outline) and "Save changes" (primary) at the top right.
- [ ] The page shows Name and Description ("What this profile is for. Shown where admins give it.") from the start, then "Choose what people with this profile can do, on top of what Employee gives everyone. Each row says whose records they reach."
- [ ] Its tabs read "Permissions" only, because a new profile has no holders; a stored custom profile adds "Who has it N", such as "Who has it 2", and its description shows under the name on one muted line. Its "Rename" button shows the Name and Description inputs and keeps them.
- [ ] "Hide no access" sits above the left list, off by default. The list is grouped WORKSPACE (Workspace settings, Permissions), PEOPLE (People, Employment terms) and TIME OFF (Time off, Working patterns, Time off settings), each item with a dot and a summary such as "Everyone +2", "Allowed" or "No access", and People is selected.
- [ ] With Inventory on, its records sit in an INVENTORY group as Asset, Model, Category and Holding, never as "Inventory.asset"; Test permissions titles their grids "Inventory · Asset".
- [ ] The panel captions its group and titles the selected item, here "People" and "People". Its grid has a CHANGE header over ADD, EDIT and DELETE, then the row WHO, VIEW, ADD, EDIT, DELETE, ACT AS and FIELDS.
- [ ] Each row has a dot, its name and the line under it: "The holder", "Every person in the workspace", "People they manage directly", "Their whole reporting line" and "Their managers, up to the top".
- [ ] Add is enabled on Everyone only; every other row's Add cell stays disabled and empty.
- [ ] Ticking Direct reports › View then All reports › View greys Direct reports › View: it keeps its tick and is disabled; unticking All reports › View enables it again.
- [ ] Ticking Everyone › View greys View on every other row, ticked or not; unticking it enables every other row's View again.
- [ ] Picking another item swaps the panel and keeps the draft; the line under the grid reads "A grey tick is already covered by a wider row in the same column."
- [ ] A stored operation no module offers any more reads "<key>: no longer available" below the list.
- [ ] Ticking Hide no access keeps the selected item in the panel while the list hides it: select Employment terms ("No access"), tick Hide no access, and the panel keeps Employment terms while the list drops it and any group left with no items.
- [ ] At phone width the header wraps with Cancel and "Save changes" on their own line, the tabs fit, the list sits above the panel at most 16rem tall with its own scroll, picking an item scrolls the panel into view, and the grid scrolls sideways inside its box, never the page.

## Saving

- [ ] Saving a new profile with a blank name says "Enter a name." and adds nothing.
- [ ] With the new profile still open, name it "HR", describe it "Hires and manages people.", tick Direct reports › View, Edit and Delete on People, then Everyone › View (which greys Direct reports › View), then "Save changes" toasts "HR added" and returns to the list, where HR sits in the custom rows with "Custom", its description, the coverage "People" and People 1.
- [ ] Reopening HR at `/settings/permissions/custom.<id>` shows Everyone › View ticked and Direct reports › View grey, checked and disabled, so the covered tick was not saved (the History line names only the wider scope), while Direct reports › Edit and Delete stay ticked; the People item in the left list reads "Everyone +1", and the History below the panel reads "You added HR with 1 field: Name".
- [ ] A second profile called "hr" says "There is already a profile called hr."
- [ ] "‹ Permissions" or Cancel after a change asks "Discard N unsaved changes?"; "Keep editing" stays on the page, "Discard" leaves without saving.
- [ ] Editing HR in two tabs, saving the later one, then saving the first says "Someone changed this profile; reload to see their changes" and keeps the later change; so does deactivating a profile in one tab and then saving, deactivating or activating it from the other.
- [ ] Ticking Everyone › Add on HR and saving adds one History line "You changed permissions", with the old and new grants in words; saving again with nothing changed adds no line.
- [ ] At phone width Cancel and "Save changes" stay reachable in the header, and History is reachable below the panel.

## Giving a profile

- [ ] As the owner, Ana's panel shows Permissions in Access as "Employee"; opening it lists Employee checked and disabled with its tooltip "Everyone who works here has this", then Admin, then HR with its description.
- [ ] Ticking HR and saving shows "Employee, HR" and History records "changed permissions Employee → Employee, HR".
- [ ] Reopening the panel keeps "Employee, HR".
- [ ] In Ana's browser, Ben's panel has "Remove Ben Okafor" in its ⋯ menu; Carl's panel has no Remove.
- [ ] At phone width the picker opens within the screen, its menu is reachable and the Save bar fits; Ben's Remove still shows and Carl's does not.

## Who has it

Create a second custom profile "Reviewers" with Everyone › View on People, open it at `/settings/permissions/custom.<id>` and choose "Who has it":

- [ ] A new profile's page has no "Who has it" tab; a saved custom one shows "Permissions" and "Who has it 0", and Rename, Cancel and "Save changes" sit on the Permissions tab only.
- [ ] "Who has it" reads "Nobody has this profile yet.", with the search and the primary "Give to people" above it, and the footnote "Giving or removing a profile writes a line in each person's History, as the Permissions field on their panel does. The owner's profiles never change." below it.
- [ ] "Give to people" opens a person search; picking Ana toasts "Reviewers given to Ana Lopez.", lists her in the table with her job title, "Employee" under OTHER PROFILES and "<today> · You" under GIVEN, and the list shows People 1 when next opened.
- [ ] Giving it the same way to Priya lists both rows; searching "pri" leaves Priya, a search without matches reads "No one matches “…”.", and clearing it brings both back.
- [ ] Picking Carl, who has no invite, toasts "Carl Mendes hasn’t been invited yet, so nothing changed." and lists nobody new.
- [ ] Remove on Priya toasts "Reviewers removed from Priya Nair.", drops her row, and Priya's History reads "changed permissions Employee, Reviewers → Employee".
- [ ] Employee has no Who has it tab. Owner's reads "Only the owner has Owner; it can't be given." and offers no "Give to people" or Remove.
- [ ] At phone width the tabs switch, the table scrolls sideways inside its box, the "Give to people" search fits the screen, and Remove is reachable by touch.

## Duplicating and deleting

- [ ] HR's ⋯ menu offers Duplicate and Delete; Delete is disabled and reads "Remove it from 1 person first", visibly and when reached with the keyboard or a touch.
- [ ] Duplicate on HR adds "HR copy" to the custom rows with 0 People, the coverage "People" and HR's description, and toasts "HR copy added"; opening it shows the same grid as HR, and its History reads "You added HR copy with 1 field: Name".
- [ ] Duplicate on HR again adds "HR copy 2", so a taken copy name gets the next number.
- [ ] Duplicate on Admin adds "Admin copy" to the custom rows with 0 People; its coverage names the groups its grants reach and its operations, whereas Admin's own row reads "Everything, and workspace settings".
- [ ] Built-in rows offer Duplicate but no Delete; Admin also offers Deactivate, while custom rows offer Duplicate, Deactivate and Delete.
- [ ] With two owner tabs, load "HR copy 2" at 0 People in the first and, after reloading the second, give it to Ana there; Delete from the first without reloading, confirmed, says "Remove it from 1 person first", keeps the profile and refreshes its People to 1. Removing it from Ana in the second tab returns it to 0.
- [ ] After reloading the list, Delete on the unused "HR copy 2" asks "Delete HR copy 2?" with "Nobody has this profile. Its permissions are deleted with it. This can’t be undone."; Cancel keeps it, Delete toasts "HR copy 2 deleted", removes it from the list and from the loaded picker.
- [ ] Giving HR to Ben as well, then reloading, makes its People 2 and its Delete read "Remove it from 2 people first"; removing HR from Ben returns it to 1.
- [ ] At desktop width, keyboard focus reaches HR's "More actions for HR" button and Duplicate does not open HR's editor. At phone width the row menu and its disabled reason stay reachable inside the screen, and the table scrolls sideways in its box.

## Renaming and history

- [ ] Renaming HR to "People ops" with Rename in the header and saving toasts "People ops saved"; the list and the picker show People ops, Ana still holds it with People 1, and its URL keeps the same `custom.<id>`.
- [ ] People ops' History shows "You changed name HR → People ops" under Today, and no permissions line.
- [ ] Removing People ops from Ana, then reloading the list, makes its People 0, and Ana's own History records "changed permissions Employee, People ops → Employee".
- [ ] Delete on People ops at 0, confirmed, toasts "People ops deleted" and removes it from the list and the picker; after a reload, Ana's own History reads "changed permissions Employee, Deleted profile → Employee".
- [ ] At desktop width, History sits below the panel; at phone width the header, panel and History are usable.

## Fields

Run this after Renaming and history, where HR is gone, so its name is free. Setup declares the sensitive National Insurance number, which no module grant reaches.

- [ ] New profile "HR" on the object labelled People: ticking All reports › View shows **Fields** reading "View only"; the Time off grid has no Fields button on any row.
- [ ] Opening Fields opens its list inline under that row, headed "FIELD, FOR ALL REPORTS", VIEW and EDIT. Each ordinary employee field has a disabled, ticked View checkbox while the row's View is ticked, and an Edit checkbox, unchecked because the row has no Edit tick yet; National Insurance number and Salary follow with a "Sensitive" badge after their names, each with its own View and Edit.
- [ ] The list ends with "Ordinary fields follow View on this row. A sensitive field opens only when ticked here.", and × at the row's right closes it, as Escape does; opening another row's Fields closes the first.
- [ ] A field made sensitive in Settings shows in the field list with its badge, ticked on the profiles chosen there.
- [ ] Ticking Self › View shows Fields too, but its list leaves out Manager and Work email, which a `"*"` withholds there, and so does the count; Everyone above them does the same. Untick Self › View again.
- [ ] Each checkbox's accessible name names the object, the row, the field and the column, such as "People: All reports, Job title, Edit", and Tab reaches every one.
- [ ] Ticking Job title's Edit ticks the row's Edit with only Job title, so the button reads "1 of N fields", then Location's Edit and National Insurance number's Edit tick too, NI's View ticks itself, and the button reads "2 of N fields + 1 sensitive", N being the ordinary fields listed. Save, reopen HR and Fields: the same ticks and words.
- [ ] Unticking Location's Edit and saving adds a History line naming the ordinary and sensitive fields as `jobTitle` and `example.nationalInsuranceNumber`; ticking Location's Edit again and saving adds another naming `jobTitle, locationId` and the sensitive field.
- [ ] On Everyone, ticking View and then National Insurance number's View under Fields reads "All fields + 1 sensitive", and the list shows the "Sensitive" badge beside the number.
- [ ] Ticking Everyone above them › View and Edit, opening its Fields, unticking every ordinary Edit and ticking National Insurance number's Edit, then saving makes its History value contain "View, Edit employee (managers): no ordinary fields; sensitive: example.nationalInsuranceNumber"; untick Everyone above them › Edit and View again.
- [ ] Ticking Everyone › Edit, then View and Edit on Everyone's National Insurance number, greys All reports › Edit while keeping its tick, because Everyone now reaches every ordinary field and the sensitive field. Unticking Edit on Everyone's National Insurance number makes All reports › Edit a real tick again; opening Everyone's Fields and unticking Edit on every ordinary field but Job title keeps it real, because Everyone does not reach Location. Untick Everyone › Edit and View again, so HR keeps only its All reports row.
- [ ] Giving HR to Ana and opening Carl as her: Job title, Location and National Insurance number are editable; changing Job title and the number saves both, and History shows one line with both.
- [ ] Department, Start date and Work email are read-only for Ana on Carl. First and last name stay editable through Employee's built-in grant on everyone below her, even though HR names no name field: expected while Employee's All reports grant stays as code.
- [ ] As Priya, Carl's panel has no National Insurance number; as Ana, the panel of someone outside her reports, such as the owner or Priya, has none either.
- [ ] Back as the owner, removing the example module from `packages/server/src/modules.ts` and restarting with `pnpm dev`, keeping the database, then reopening HR and its All reports Fields shows "example.nationalInsuranceNumber: no longer available" at the list's end; changing a grid and saving drops the line, and Ana's Carl panel no longer shows the field. Put the example back and restart.
- [ ] At phone width (390 px) the inline list fits the screen under its row, every checkbox is reachable and labelled, the page does not scroll sideways, and "Save changes" stays reachable in the header.

## Built-in profiles

Run this after Fields, where Ana holds HR. Remove it first, so the checks below test Employee alone.

- [ ] On Ana's panel, untick HR and save, so she holds Employee only.
- [ ] As the owner, open Settings › Permissions: Employee and Admin open, while Owner and any module profile the build loads do not.
- [ ] Open Employee: the badge reads "Built-in", there is no Rename and no Name or Description input, and the only tab is Permissions, with no "Who has it"; no row shows "Edited".
- [ ] Untick All reports › Edit on People: All reports shows "Edited" with "Reset to built-in". Save changes, which toasts "Employee saved"; reloading Employee still shows Edited on All reports.
- [ ] As Ana, open Carl and then Ben: Job title and name can't be changed; her own name still can.
- [ ] As the owner, press "Reset to built-in" on All reports and Save changes: Edited is gone, and as Ana Carl's Job title can be changed again.
- [ ] Narrow instead: keep All reports › Edit ticked, open its Fields, untick every ordinary field but Job title, and save. As Ana, Carl's Job title can be changed while his first name can't.
- [ ] Tick HR on Ana's panel again. As Ana, Carl's Job title and National Insurance number can be changed; his first name still can't.
- [ ] As the owner, reset All reports to built-in and save, so Employee is code's again.
- [ ] Employee's History below the panel adds a "You changed permissions" line for every save that changed its grants, with the grants before and after.
- [ ] In two tabs, edit Employee differently in each. Save the later one, then the first: it says "Someone changed this profile; reload to see their changes" and keeps the later change.
- [ ] At phone width (390 px) the grid scrolls sideways in its box, and Edited and Reset to built-in stay reachable on the row.

## Deactivating

Run this after Built-in profiles, where Ana holds HR.

- [ ] On Ana's panel, tick Admin and save; as Ana, Settings › Permissions opens and Carl's Start date is editable.
- [ ] As the owner, Admin's ⋯ menu offers Duplicate, Deactivate and no Delete. Choose Deactivate: it toasts "Admin deactivated." and Admin's row shows "Deactivated" beside "Built-in".
- [ ] Reload as Ana: Settings has no Permissions entry, Carl's Start date is read-only, and her own name stays editable.
- [ ] As the owner on Ben's panel, the profile menu doesn't offer Admin; on Ana's it stays ticked, so it can be removed.
- [ ] As the owner, open Admin: its History adds "You changed active true → false".
- [ ] As the owner, choose Activate on Admin: it toasts "Admin activated." and reloading as Ana brings Settings › Permissions and Carl's Start date back. Its History adds "You changed active false → true".
- [ ] Remove Admin from Ana's panel, so she holds Employee and HR.
- [ ] Deactivate HR from its ⋯ menu: it toasts "HR deactivated." and HR's row shows "Deactivated" with its coverage and People 1. As Ana, Carl's National Insurance number is no longer editable, while Job title is through Employee.
- [ ] A freshly loaded panel doesn't offer HR to Ben; on Ana's panel it stays ticked, so it can be removed. Activate HR: it toasts "HR activated." and the National Insurance number is editable again.
- [ ] Deactivate the unused HR copy: its row shows "Deactivated" with 0 People, and a freshly loaded panel doesn't offer it. Activate it again.
- [ ] Employee's ⋯ menu offers Duplicate but no Deactivate or Delete. Owner's offers only Duplicate.
- [ ] At phone width the row menu, Deactivate and Activate stay reachable inside the screen.

## Allowed

Run this after Deactivating, where Ana holds Employee and HR. Signed in as the owner, open Settings › Permissions.

- [ ] "New profile" called "Time off coordinator", with only Time off settings ticked before saving, toasts "Time off coordinator added" and lands on the list, where its row reads "Custom", 0 People and "Time off settings".
- [ ] Reopening it ticks only Time off settings; its panel captions "Time off" over the title "Time off settings", and its description reads "Set up time off types, policies and bank holidays. Declared by Time off as timeOff.MANAGE_SETTINGS." under the "Allowed" checkbox. Its History shows one line, "You added Time off coordinator with 1 field: Name".
- [ ] The left list's last group, Documents, offers Document categories, whose description reads "Add, rename, reorder and delete document categories, and choose which are sensitive. Declared by Documents as documents.MANAGE_CATEGORIES.", and Admin's Allowed list ticks it.
- [ ] Selecting Permissions under Workspace shows the caption "Workspace" and the description "Edit profiles and give them to people. Holders can give themselves anything, so this asks for confirmation."
- [ ] Giving it to Ana from her panel works as under Giving a profile.
- [ ] Open Admin: every Allowed checkbox is ticked, Permissions included. Untick Permissions: its panel shows **Edited** with **Reset to built-in**. Reset to built-in and Save changes: reopening Admin ticks it again with no **Edited**, and its History shows no operations line.
- [ ] In Settings › Manage modules, turn Time off off and wait for Broccoli to restart. Reopening Time off coordinator lists the Workspace and People items and, below them, "timeOff.MANAGE_SETTINGS: no longer available" with no Time off group and no ticked operation.
- [ ] Signed in as Ana meanwhile, the workspace menu has no Settings, and `/settings` opens Today.
- [ ] Turn Time off on again in Settings › Manage modules: after the restart, Time off coordinator ticks Time off settings again, and Ana's Settings opens Time off.
- [ ] At phone width (390 px) the Allowed rows and their checkboxes stay inside the screen, and "Save changes" stays reachable in the header.

## Access

- [ ] Signed in as Ana, who holds Time off coordinator and does not hold `MANAGE_PERMISSIONS`: Settings has no Permissions entry, and no person's panel offers to edit Permissions.
- [ ] Open `/settings/permissions`, `/settings/permissions/new`, `/settings/permissions/custom.<id>`, `/settings/email`, `/settings/google-maps`, `/settings/terms` and `/settings/locations` by URL: each redirects to Time off.
- [ ] The workspace menu has no Demo section, and Settings › Workspace › General, where Reset setup sits, is not reachable.
- [ ] At desktop and phone width the same holds.

## Risky changes

Run this after Access, as the owner, where Ana holds HR and Reviewers, and HR has its All reports row. Give HR to Priya too, so that two people hold it.

- [ ] Open HR. Tick People › Everyone › Act as and press "Save changes": the dialog "Give HR more than most profiles have?" reads "2 people hold HR. This save lets them:", then "**Act as everyone**: use Broccoli as anyone whose profiles they also have.", the note "Broccoli asks before a profile gets Manage permissions, Act as beyond direct reports, Delete on people or any sensitive field.", Cancel and "Save and give to HR". Press Cancel: the page stays open with the tick, and the network record shows no save request. Discard, then reopen HR: no Act as, and History has no new line.
- [ ] Tick Everyone › Act as again, choose Rename and press Enter in the Name field: the same dialog. Confirm "Save and give to HR": HR saves with its toast and History adds one line. Saving again with nothing changed asks nothing.
- [ ] Untick Everyone › Act as and "Save changes": no dialog.
- [ ] Tick Direct reports › Delete on People and, in All reports' Fields, View on Salary. "Save changes" lists "People: Delete · Direct reports" and "People: Salary (sensitive) · View · All reports". Confirm both.
- [ ] Tick Permissions under Workspace and "Save changes": the dialog lists "Manage permissions: edit every profile and give profiles to anyone, themselves included.". Confirm, then reopen HR, untick it and save, which asks nothing.
- [ ] "New profile" named "Line managers" with Direct reports › Delete on People: Save asks before it is added, opening with "Nobody holds Line managers yet. This save lets its holders:", and confirming adds it.
- [ ] Deactivate HR from its ⋯ menu: the dialog "Deactivate HR?" says "2 people hold HR; they get nothing from it while it is deactivated." Cancel leaves HR active; Deactivate again and confirm shows "Deactivated". Activate asks nothing.
- [ ] Deactivate Admin: the dialog says "Admin's holders get only what Employee gives, without Manage permissions." Cancel leaves it active. Reviewers, held by one person, deactivates without asking; activate it again.
- [ ] In two tabs on HR, tab 2 ticks Everyone › Edit and saves. Tab 1 ticks Everyone › Act as, saves and confirms: it says "Someone changed this profile; reload to see their changes", and tab 2's change is kept.
- [ ] In two tabs on the Profiles list, tab 2 deactivates Line managers. Tab 1 deactivates the same profile: the stale message shows as a toast and the list refreshes.
- [ ] Keyboard: Tab reaches Cancel and "Save and give to HR", Escape cancels, and focus returns to "Save changes"; in a row menu, focus returns to "More actions for …".
- [ ] At desktop width (1440×900) every dialog opens with its list and both buttons visible; at phone width (390×844) it fits the screen, its list scrolls inside it, and Cancel and the confirm button stay reachable.

## Test permissions

Run this after Risky changes, where Ana and Priya hold HR. In HR's Who has it, remove Ana and Priya, then delete HR from its row menu, then create HR as Saving does: on People, Direct reports View, Edit and Delete, then Everyone View, Save, where the dialog lists "People: Delete · Direct reports" and "Save anyway" adds it, and give it to Ana. Set Priya's manager to Ana, so Ana has two direct reports, Ben and Priya. The owner, Ana, Priya, Ben and Carl make five people.

- [ ] Settings → Permissions shows the tabs Profiles and Test permissions; Test permissions opens "Test as" with a "Pick a person" picker, the hint "Pick a person to see what their profiles let them see and do." and no grid.
- [ ] Picking Ana in the picker shows "Ana Lopez" in it, "Employee, HR" beside it, and on the right Act as Ana Lopez enabled, though Ana holds the custom HR and the owner doesn't. Signed in as an admin without HR, it is disabled with "They hold a profile you don’t."
- [ ] The People grid reads "via Employee" under Self, "5 people · via Employee, HR" under Everyone, "2 people · via HR, Employee" under Direct reports and "3 people · via Employee, HR" under All reports.
- [ ] Everyone View is a dark tick through Employee and HR; Direct reports Edit, Delete and Act as are dark ticks, Edit through Employee and HR, Delete through HR and Act as through Employee; Everyone Add, Edit and Delete are empty.
- [ ] Everyone View greys Self View, Direct reports View and Everyone above them View. All reports View is a dark tick reading "via Employee, HR": HR through Everyone View, and Employee because it also reads Salary on All reports.
- [ ] Pointing at the Everyone View tick reads "via Employee, HR"; the same words are in its accessible name, and tapping it on a phone opens them. Pointing at the grey Direct reports View tick also reads "via Employee, HR".
- [ ] Hide no access is on and shows the grids for People, Working patterns and Time off; each grid lists only the rows with a tick. Turning it off adds Terms and Process Run with no ticks and only people counts under their rows, and every grid lists all five rows.
- [ ] The Field limits list under the People grid has a line per row with Edit, such as "Edit · Direct reports (Employee, HR): every field", and "View · All reports (Employee): Salary", with no value.
- [ ] Open HR from Profiles, tick National Insurance number's View under Everyone's Fields and Save: the dialog lists "People: National Insurance number (sensitive) · View · Everyone", and "Save anyway" saves it. Then open Test permissions on Ana: the Field limits list adds "View · Everyone (Employee, HR): National Insurance number", with no value.
- [ ] Picking the owner shows "Profiles: Employee, Owner", Act as disabled with "You can’t act as yourself.", and Operations listing Manage workspace, Manage permissions, Module options, Terms and working weeks, Time off settings, Reset the workspace and Develop modules, each "Allowed via Owner".
- [ ] Picking Ana shows no Operations list, as Employee and HR hold none. Turning Hide no access off lists every catalog operation as "Not allowed", Terms and working weeks and Time off settings included.
- [ ] Picking Ben after Ana keeps the question in the check; until Ben loads, Ana stays in it faded, and Act as is disabled. Clearing the picker, then picking Ben, shows nobody faded in between.
- [ ] Below the grids the footnote reads "A grey tick is already covered by a wider scope. Point at a tick to see the profile that gives it."
- [ ] Picking Ben, who holds Employee only, enables Act as Ben Okafor; it opens Today with the acting banner, and Stop acting as returns to the owner.
- [ ] Inviting Carl with HR from his Work email card, then not accepting it, shows "Employee, HR" beside the picker and "Not joined yet. This is what their invite gives, or only Employee without one that still works." Expire the invite as [Invites](invites.md) shows and reload: the profiles read "Employee", and its link says "This invite link no longer works".
- [ ] Resend Carl's invite with HR, then deactivate HR from its ⋯ menu and open Test permissions on both: Carl reads "Employee", as joining now would leave HR out, and Ana, who holds it, still reads "Employee, HR". Activating HR shows it on Carl again.
- [ ] HR's Who has it: Ana's row shows "Test permissions" beside Remove, and it opens `/settings/permissions?tab=test&person=<Ana's id>` with Ana picked.
- [ ] Reloading `/settings/permissions?tab=test&person=<Ana's id>` shows the same view; a person id that names nobody shows no grid and no error.
- [ ] As Ana, the left nav has no Permissions and `/settings/permissions?tab=test&person=<Ana's id>` opens Today. The same URL opens Today while the owner acts as Ben; Stop acting as returns to the owner.
- [ ] At 390 px wide the card stacks, each grid fits the width with no sideways scroll, tapping a tick shows its profiles, and Act as stays reachable.

## Permission check

Run this after Test permissions, where Ana holds HR, the owner is signed in, and the example module declares the sensitive National Insurance number.

Setup:

1. Open HR from Profiles, untick National Insurance number's View under Everyone, tick it under Direct reports, and save.
2. Open Employee, untick Time off Delete under Self, and save.

Journey at 1440 px:

- [ ] Settings → Permissions → Test permissions, pick Ana: the check below the picker reads "Can Ana", the action "View", the object "People", "Any field", "of", the button "Ana Lopez", "?" and the answer, tinted green for yes and grey for no, each change answering in place.
- [ ] Ask Ana · Edit · People · Job title · of Carl: the answer reads "Yes, via Employee · All reports."
- [ ] Ask Ana · Delete · Time off · of Ana: the answer reads "No. Employee's built-in grant "Cancel their own time off" is switched off in this workspace."
- [ ] Ask Ana · View · People · National Insurance number · of the owner: the answer reads "No. Their grants to view the National Insurance number reach direct reports; the owner reports to nobody.", naming whoever the owner's employee is.
- [ ] Pick the owner in Who to test, then ask the owner · Delete · People · of the owner: the answer reads "No. Nobody can delete the owner."
- [ ] Ask Ana · Add · Time off · of Ana: the answer reads "Yes, as a request that needs approval."
- [ ] Ask Priya · View · People · National Insurance number · of Carl: the answer reads "No: it's sensitive, so only a grant naming it opens it."
- [ ] Ask Ana · Act as · People · of Ana: the answer reads "No. Nobody can act as themselves."
- [ ] No answer shows a field's value.

Journey at 390 px:

- [ ] Repeat the 1440 px questions: the selects stack, the person button spans the width, the answer sits below them and wraps without the page scrolling sideways.
- [ ] Tapping the person button opens the people search inside the screen, and picking someone closes it and answers.
- [ ] The answer changes in place, so a screen reader hears it without leaving the field.

Access checks:

- [ ] As Ana, who holds no Manage permissions, Settings has no Permissions entry, so the check is absent.
- [ ] Calling the `permissionCheck` query as Ana returns null.

Clean-up: in Employee, tick Time off Delete under Self and save, then save Employee with no row Edited, so it is code's again; in HR, tick National Insurance number's View under Everyone again and untick it under Direct reports.
