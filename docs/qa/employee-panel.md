# QA: A person's panel

A manual check of opening a person from People, their tabs, editing them in place, their history and removing them, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md).
2. Sign in as `owner@example.com` and open `/people`.

## Open and close

- [ ] Clicking anywhere in a row opens that person's panel over the list; the URL becomes `/people/<id>` and keeps the list's search and sort.
- [ ] Tab to a name and press Enter: the same panel opens.
- [ ] The panel shows the avatar, name and job title, then the tabs Overview, Time off, Documents, Employment terms (when the viewer may read it) and History; on Overview: Start date, Tenure ("2 yrs 1 mo", "Starts in 3 days" for a future start), Work email and Details in Job and Personal.
- [ ] Choosing Time off, Documents or History adds `?tab=timeOff`, `?tab=documents` or `?tab=history` to the URL; reloading keeps it open; Overview removes it again. Closing the panel leaves no tab in the People URL.
- [ ] A viewer who may read neither a person's time off nor any of their documents sees neither tab, and at phone width the tab strip scrolls sideways.
- [ ] With the network slowed to 3G, opening a person shows the line under the tabs at once and then all their tabs at the same moment: Time off never appears later and moves the tabs beside it.
- [ ] Close (×), Escape and the browser Back button close the panel and return to the same list.
- [ ] Reloading `/people/<id>` opens the panel again; an unknown id shows "This person doesn’t exist." with Back to People.
- [ ] The Time off tab is checked in [Time off](time-off.md) and the Documents tab in [employee documents](employee-documents.md).

## Edit in place

- [ ] Hovering a value shows a pencil; clicking it (or Enter on it) turns it into a text field, or a date picker for Start date and End date.
- [ ] End date sits under Start date in Job, with "The last day they are employed, including garden leave." Set it to 30 Jun next year and save: History names the End date with its old and new day, and Tenure stops counting on that day once it has passed. "Clear end date" in its picker empties it.
- [ ] An End date before the Start date says "End date can’t be before the start date." under the field, and a Start date after the End date says "Start date can’t be after the end date."
- [ ] A colleague of that person sees neither the End date row nor its history line; the person, the managers above them and whoever may edit it see both.
- [ ] Choosing someone whose End date has passed as a manager says "<name> left on <date>." under Manager, and in the list's Set manager; someone still working their notice can be chosen.
- [ ] The work email is edited in the Work email card at the top, which keeps its sign-in status and Invite button; an employee viewing their own panel sees it without a pencil. Clearing it saves for someone who does not sign in, and says "Enter a value." for someone who does.
- [ ] Editing two fields marks each with a green bar; the bar at the bottom says "2 unsaved changes · <fields in panel order> · saved as one history entry".
- [ ] Changing a field back to its saved value removes its mark; Escape inside a field reverts only that field; Cancel reverts everything and hides the bar.
- [ ] "Add reason" turns into one optional field; Save with a reason adds one history line "updated 2 fields: …" with the reason and no cause label; expanding it shows each old → new value.
- [ ] Save of one field reads "changed job title <old> → <new>"; clearing a job title reads "cleared job title <old>" with the old value struck through.
- [ ] The People row shows the new values after Save.
- [ ] Clearing the first name, or entering an email another person has, keeps the field open with "Enter a value." or "Another person has this email." and saves nothing; typing a correction keeps the field open.

## Photo

- [ ] Signed in as an employee, your own panel shows a camera badge on the photo; a colleague's panel shows the photo alone.
- [ ] Without a photo, clicking the initials opens the file picker; a PNG, JPG or WebP shows at once on the panel, in the People row and in the profile menu.
- [ ] With a photo, clicking it (or Enter on it) offers Change photo and Remove photo; removing it shows the initials again. Focus stays on the photo after either, or on a field you moved to meanwhile.
- [ ] A colleague who reloads sees the new photo.
- [ ] History gets one line, "changed the photo", per change.
- [ ] A text file renamed to `.png`, or an image over 15 MB, shows "Choose a PNG, JPG or WebP image up to 15 MB." and keeps the photo.

## Manager

- [ ] Job shows Manager under Job title: "—" without one, else the manager's name.
- [ ] Clicking it opens a popover with "Find a person…", "None" and up to 8 people with photo and job title, never the person themselves; the current choice has a tick. Typing filters by name or email, hides "None", and Enter picks the first match once results show (a search with no match picks nothing); arrow keys and Enter, or a click, pick one; Escape reverts; a click outside keeps the choice.
- [ ] Save adds "You set manager to <name>", then "changed manager <old> → <new>"; picking "None" and saving reads "cleared manager <old>".
- [ ] Picking someone who reports to them (directly or through others) keeps the field open with "The person you chose already reports to them, so they can’t be their manager." and saves nothing.
- [ ] Removing a manager clears Manager on each of their reports; opening a report (without reloading) shows "cleared manager <name>" with "Manager removed" in their history.

## Location

- [ ] Job shows Location under Job title: "—" without one, else the location's name.
- [ ] As the owner, clicking it opens a menu of the locations Settings lists and "No location"; picking one and saving adds "set location to <name>", then "changed location <old> → <new>"; "No location" reads "cleared location <old>".
- [ ] Renaming the location in Settings shows the new name on the panel; the history lines keep the old name.
- [ ] Signed in as an employee who is not an admin, the location shows on any person's panel but cannot be edited, not even on their reports' panels.

## Department

Add "Engineering" in Settings › People › Departments first; the demo company has none.

- [ ] Job shows Department under Location: "—" without one, else the department's name.
- [ ] As the owner, clicking it opens a menu of the departments Settings lists and "No department"; picking one and saving adds "set department to <name>", then "changed department <old> → <new>"; "No department" reads "cleared department <old>".
- [ ] Renaming the department in Settings shows the new name on the panel; the history lines keep the old name.
- [ ] Signed in as an employee who is not an admin, the department shows on any person's panel but cannot be edited, not even on their reports' panels.

## Permissions

Create a custom profile "HR" in Settings first, as [Permissions](permissions.md) describes.

- [ ] The Access section shows Permissions: "Employee" for someone who joined, or "Employee, HR" once they hold one.
- [ ] As the owner on Ana's panel, opening it shows Employee checked and disabled with its tooltip "Everyone who works here has this", then Admin, then each custom profile with its description.
- [ ] Give Admin to a person, then deactivate Admin as [Permissions](permissions.md) "Deactivating" describes: their panel keeps Admin ticked, so unticking and saving removes it, while someone who doesn't hold it has no Admin in the menu.
- [ ] Ticking HR and saving shows "Employee, HR" in the field and adds "changed permissions Employee → Employee, HR" to History; unticking it and saving removes it.
- [ ] Signed in as an employee without `MANAGE_PERMISSIONS`, the field is text with no menu, not even on their reports' panels.
- [ ] As Ana, who holds the field-limited HR from [Permissions](permissions.md) "Fields", Carl's Job title, Location and the National Insurance number in Custom fields are editable, while Department, Start date and Work email are read-only.
- [ ] Ana still edits Carl's first and last name through Employee's built-in grant on everyone below her, even though HR names no name field: expected while Employee's All reports grant stays as code.
- [ ] The owner's own Permissions cannot be edited.
- [ ] As the owner, Ana's Access section shows "Test Ana's permissions" under Permissions, which opens Settings → Permissions → Test permissions with Ana picked.
- [ ] On the owner's own panel the link shows too, as "Test <owner's first name>'s permissions", though Permissions cannot be edited.
- [ ] As the owner, Ben, who hasn't joined, shows the Access section with only "Test Ben's permissions", with no Permissions field.
- [ ] As Ana, the link is absent, on every panel.
- [ ] At phone width the menu fits on screen and the edit bar wraps.

## Leaving with unsaved changes

- [ ] With unsaved changes, Close, Escape or Back asks "Discard N unsaved changes?"; Keep editing stays, Discard leaves without saving.
- [ ] With unsaved changes, choosing History asks the same; Discard opens History and Overview shows the saved values.
- [ ] Reloading or closing the tab with unsaved changes shows the browser's own leave prompt.

## History

- [ ] The History tab shows the chips All, Employment terms and Details, All chosen, and no "History" label.
- [ ] Lines are newest first, grouped "Today", "Yesterday", "21 Oct 2026"; each has the author (the owner's email, or "Broccoli" for the demo), the tag "Details" (or "Employment terms" for a working week change), the cause and the time.
- [ ] Employment terms adds `changes=employmentTerms` and shows only such lines, or "No changes of this kind yet."; Details shows the other lines. A change saved on Overview shows under Details when History opens.
- [ ] The demo person's first line is "Broccoli added <first name> with 5 fields: …" with "Added with demo".
- [ ] With more than 50 lines, "Show older changes" loads the rest.

## Employment terms

- [ ] Details › Job ends with "Employment terms: England and Wales"; choosing it opens the Employment terms tab (`?tab=terms`).
- [ ] The tab shows "England and Wales" (a link to its settings for the owner) and "since they started"; Working week "Mon–Fri, 7.5 hours" with "England and Wales bank holidays"; each time off type with its icon and rules, such as "28 days a year, public holidays included" or "Recorded, doesn't count"; each row "from England and Wales"; and "Leave years start on 1 January."
- [ ] Planning England and Wales's working week from next year in Settings adds "From 1 Jan <next year>: Mon–Thu, 8 hours" under the person's Working week.
- [ ] Giving the person their own four-day week changes a 20-day Annual leave line to "16 days a year for a 4-day week, public holidays on top"; a five-day week shows the terms' own days.
- [ ] Signed in as an employee, their own panel reads "from your terms" and shows the terms' name without a link; a colleague who is not their report has no Employment terms tab.
- [ ] At phone width each row stacks its name, rules and source.

## Change terms

Add terms "Scotland" in Settings › People › Employment terms first, and a location "Glasgow" that starts people on Scotland.

- [ ] As the owner, "Change terms" on the tab opens the card with a dark border and the form on top: Terms (today's marked "England and Wales (now)"; picking it reads "<first name> is already on England and Wales on <date>." unless a move is planned before that date) and Applies from (today; days before 1 January this year, or before the person's start, can't be picked). The button greys out while the form is open.
- [ ] Picking Scotland from the 1st of next month adds "From 1 <month>: …" under each row that changes, such as "Mon–Fri, 7.5 hours · Scotland bank holidays", and "not offered" for a type Scotland doesn't offer; the hint ends "What changes on 1 <month> is marked below." The footer reads "Saving moves <first name> to Scotland from 1 <month>." with Cancel and Save.
- [ ] Today or a past date adds "<first name>’s allowance is worked out again from that date." to the footer.
- [ ] Save shows "<first name> moves to Scotland on 1 <month>."; the card still shows England and Wales, with "From 1 <month>: Scotland" and "Cancel change" under its name, and each row's planned line. A move from today shows "<first name> is on Scotland from <today>." and the card reads Scotland since today; Details › Job reads "Employment terms: Scotland".
- [ ] History, filtered to Employment terms, shows "You changed terms to Scotland from 1 <month>"; "Last changed by You on <today>" sits under the card.
- [ ] "Cancel change" asks "Cancel this change?" "<first name> stays on England and Wales."; Keep change leaves it; Cancel change shows "Change cancelled.", removes the line and adds "You cancelled the change of terms to Scotland from 1 <month>" to History.
- [ ] With Scotland picked, switching tab or closing the panel asks "Discard 1 unsaved change?"; Discard closes the form. With nothing picked, switching tab just closes it.
- [ ] Terms lists "No terms" first. No terms from 1 January next year marks "From 1 Jan <year>: no working week" and "not offered" under each row that comes from England and Wales, leaves the person's own week and own types unmarked, and the footer reads "Saving takes <first name> off their terms from 1 Jan <year>. Their employment continues." Save toasts "<first name> has no terms from 1 Jan <year>."; the card shows "From 1 Jan <year>: No terms" with "Cancel change", and History "You changed terms to No terms from 1 Jan <year>". Cancel change asks "<first name> stays on England and Wales." and removes the line.
- [ ] No terms over an approved or pending day of a type the terms offer keeps the form open with "<full name> has <type> booked on <dates>."; with the person's own rules for that type it saves. Picking Scotland while Scotland doesn't offer a booked type refuses the same way.
- [ ] A person with no terms today reads "No terms." on the card, "No working week yet." and "Not offered" on each type, with no "Use …’s" buttons; "Edit" on Working week gives them their own week (starting from Mon–Fri, 7.5 hours), "Offer to <first name>" offers any type, and "Change terms" puts them on terms again.
- [ ] Moving Aisha's location to Glasgow on Overview shows "Location saved. <first name> stays on England and Wales; Glasgow’s new people start on Scotland." and her terms stay.
- [ ] Signed in as an employee, the tab has no "Change terms" and no "Cancel change".
- [ ] At phone width the fields stack and the footer wraps its save line above Cancel and Save.

## Own working week

- [ ] As the owner, the Working week row has "Edit"; it opens the week editor in the row (hours each day prefilled, "32 hours a week, over 4 days. Was Mon–Fri, 7.5 hours.", Public holidays, Applies from: Today, 1 Jan <next year>, Other date…). "Change terms" greys out while it is open.
- [ ] Mon–Thu 8 hours from 1 Jan next year: the footer reads "Saving gives <first name> their own working week from 1 Jan <year>."; Save toasts "<first name>’s own working week saved." and the row gains "From 1 Jan <year>: Mon–Thu, 8 hours · England and Wales bank holidays · <first name>’s own" with "Cancel change".
- [ ] From today: the row reads Mon–Thu, 8 hours with the "<first name>’s own" pill, and the footer had added "<first name>’s allowance is worked out again from that date."
- [ ] With an own week, "Use England and Wales’s week" asks only for Applies from with "Earlier days keep <first name>’s working week as it is."; saving toasts "<first name> is back on England and Wales’s week from <date>." and a planned return shows under the row with "Cancel change".
- [ ] "Cancel change" asks "Cancel this change?" "<first name>’s working week stays as it was." and removes the planned line; History shows "You gave them their own working week, …", "You put them back on their terms’ working week from …" and "You cancelled the change to their working week from …".
- [ ] For a person who starts next month, Edit, "Use England and Wales’s week" and "Cancel change" show on the Working week row, and Applies from starts on their start date.
- [ ] An own week stays through a move to other terms: Change terms marks no change on the Working week row and the footer adds "<first name> keeps their own working week."
- [ ] With the week edited, switching tab asks "Discard 1 unsaved change?".

## Own time off rules

- [ ] As the owner, each type row has "Edit"; on Annual leave it opens the rules editor in the row (How it counts, Allowance, Public holidays on top, Leave year, Applies from: 1 Jan <this year>, 1 Jan <next year>, Other date…), prefilled from the terms' rules. "Change terms" and the Working week row's buttons grey out while it is open.
- [ ] 25 days from 1 Jan next year: the footer reads "Saving gives <first name> their own Annual leave rules from 1 Jan <year>."; Save toasts "<first name>’s own Annual leave saved." and the row gains "From 1 Jan <year>: 25 days a year, public holidays on top" with "Cancel change".
- [ ] 25 days from 1 Jan this year: the row shows 25 days with the "<first name>’s own" pill, the footer had added "<first name>’s allowance is worked out again from that date.", and the Time off tab's Annual leave card shows the new allowance.
- [ ] Changing how it counts (Unlimited) with Other date set to a day that is not 1 January shows "How it counts changes only from the start of a leave year." and Save stays disabled.
- [ ] A type the terms don't offer reads "Not offered on England and Wales" and has "Offer to <first name>"; the footer reads "Saving offers Family leave to <first name> from …".
- [ ] With own rules, "Use England and Wales’s rules" asks only for Applies from; the footer reads "Saving puts <first name> back on England and Wales’s Annual leave rules from …", or "Saving takes Family leave away from <first name> from …, as England and Wales doesn’t offer it." for an offered type; saving toasts "<first name> is back on England and Wales’s Annual leave from <date>.".
- [ ] "Cancel change" on a planned own-rules line asks "Cancel this change?" "<first name>’s Annual leave stays as it was." and removes the line; History shows "You gave them their own Annual leave, …", "You put them back on their terms’ Annual leave from …" and "You cancelled the change to their Annual leave from …".
- [ ] With Family leave of their own and a Family leave day booked, "Use England and Wales’s rules" from before that day (England and Wales not offering it) keeps the form open with "Family leave is booked on <dates>."; from the day after, it saves. "Cancel change" on a planned own offer that booked time off depends on shows the same message.
- [ ] Each offered type has "Stop offering to <first name>", which asks only for Applies from; the footer reads "Saving stops offering Family leave to <first name> from 1 Jan <next year>."; saving toasts "Family leave is no longer offered to <first name> from 1 Jan <next year>." and the row gains "From 1 Jan <next year>: Not offered to <first name> · <first name>’s own" with "Cancel change". A colleague on the same terms still has Family leave. History reads "You stopped offering them Family leave from 1 Jan <next year>".
- [ ] A stop from today reads "Not offered to <first name>" with the "<first name>’s own" pill and "Offer to <first name>"; "Use England and Wales’s rules" brings the terms' rules back from its date. A stop over a booked day keeps the form open with "Family leave is booked on <dates>."
- [ ] Own rules stay through a move to other terms: Change terms marks no change on that row and the footer adds "<first name> keeps their own Annual leave."

## Time off

- [ ] A demo person who started before this year shows "Time off · <this year>" on their Time off tab: an Annual leave card with Allowance 28, Public holidays 8, Used 0, Left 20, then Sickness, Family leave and Other, each "0 days recorded".
- [ ] A demo person who started this year shows their pro-rated figures, and allowance − public holidays − used equals left.
- [ ] After Reset setup, a person added without turning time off on shows the Time off tab with "No time off types are assigned." and no Book time off.
- [ ] Invite a person (see [Invites](invites.md)) and sign in as them: their own panel shows the Time off tab; a colleague's panel who is not their report shows no Time off tab; once they manage that colleague (Manager above), it shows.
- [ ] History on the Annual leave card lists "Time off turned on" with "+28 granted, −8 public holidays", "+20" and "20 days left"; after booking 7–9 Dec with a morning on the 9th, "Booked 7–9 Dec <year>", "−2.5", "17.5 days left" sits above it.
- [ ] As the owner, Adjust opens "Adjust <first name>’s Annual leave · <year>"; typing 2 shows "17.5 days left now → 19.5 days left after this" and the button "Add 2 days"; it stays disabled until "Why" has text. Saving toasts "<first name>’s Annual leave adjusted.", the card reads Allowance 30 and Left 19.5 (17.5 after the booking above, plus 2), and History's first row reads "Adjusted by you", the comment, "+2" and "19.5 days left".
- [ ] Typing −1.5 reads "Take away 1.5 days"; 0, 1.234 and 367 keep the button disabled and say why under the field.
- [ ] Signed in as that person, and as their manager: no Adjust; History shows the adjustment with the owner's email and the comment.
- [ ] Adjusting your own balance says "You, your managers and admins see this." under Why.
- [ ] At phone width the Adjust dialog fills the screen and History rows wrap without scrolling sideways.

### Starting balance and carried-over days

Use a person who started before this year, on the 28-day Annual leave rules.

- [ ] ⋯ on the Annual leave card offers "Set carried-over days" and "Set opening balance" to the owner only; both open "Set <first name>’s starting balance · Annual leave", on "Extra days from last year" and "All they have left".
- [ ] Extra days: 5.5 for this leave year with a last day later this year shows the days left before and after, 5.5 apart; "Set balance" stays disabled until "Why" has text. Saving toasts "<first name>’s Annual leave starting balance set."; the card gains "+ Carried over 5.5", its figures add up to Left, and it says how many are still to use and by when.
- [ ] Their Today card and the type menu of the booking dialog count the carried-over days in the total: "25.5 of 33.5 days" with 8 public holidays taken.
- [ ] Setting 3 replaces the 5.5: Left drops by 2.5. Changing only the last day shows in History with its reason and no change in days.
- [ ] A last day that has passed takes the unused days away: Carried over leaves the card, and History reads "Carried-over days expired". A later last day gives them back.
- [ ] Extra days for the next leave year change nothing this year; the card reads "Into the next leave year: 5.5 days, to use by <date>."
- [ ] All they have left: 5.5 on the first day of this leave year makes Left 5.5 minus the leave booked since then; −2 is accepted; 1.234, 367 or a last day outside the leave year is refused beside its field.
- [ ] Booking leave this year for after the last day says how many carried-over days expire before it and how many days that leaves.
- [ ] As that person and as their manager: the figures and History show, and neither action does.
- [ ] At phone width the figures wrap without scrolling sideways and the dialog fits the screen.

## Bank details

Seed as `docs/qa/setup.md` says, with the example module on: Lena holds Finance (`acme.example.FINANCE`), Tom manages Aisha.

- [ ] Signed in as Aisha, her own Overview shows a "Bank details" card with "No bank details", "Add bank details" and "When they change, you get an email."; removing them later asks "Remove your bank details?" with "You get an email that they were removed."
- [ ] Add bank details opens Account holder, Sort code, Account number and Roll number ("Only for some building society accounts"); Save with sort code `20 15 7` shows "Enter a 6-digit sort code." under that field and saves nothing.
- [ ] Saving `Aisha Begum`, `20-15-75`, `31261234` shows Sort code 20-15-75, Account number 31261234, Account holder and Last changed with today; History reads "changed bank details" without numbers, and Aisha's mail has "Your bank details changed" with "You changed your bank details on <day>." and no numbers.
- [ ] As the owner on Aisha's panel: the card shows her details with Edit; Edit → Remove bank details asks "Remove Aisha’s bank details?" with "Aisha gets an email that they were removed."; Remove shows "No bank details" and Aisha's mail names the owner.
- [ ] As Lena (Finance): Aisha's panel shows the card read-only, without Edit or the email note.
- [ ] As Tom (Aisha's manager, not Finance): Aisha's panel shows no Bank details card, and her History shows "changed bank details" without values.
- [ ] Settings → Permissions offers no bank details row for any profile.
- [ ] At phone width the card's rows stack label above value and the form's buttons wrap.

## Remove

- [ ] ⋯ → "Remove <name>" asks "Remove <name>?", says "This deletes <first name>’s record and sign-in, with their time off, expenses and bank details. The log of changes to their record is kept. You can’t undo it." and takes an optional reason; Cancel keeps them.
- [ ] Removing a person who has documents is refused with "Delete this employee's documents first." and the dialog stays open.
- [ ] Remove closes the panel, shows "<name> removed" and the person leaves People; browser Back then shows "This person doesn’t exist."
- [ ] Pressing Back while a removal is still pending and opening another person keeps that person's panel open when the removal ends.

## Keyboard and narrow screens

- [ ] The whole flow works with the keyboard alone: open, edit, Add reason, Save, ⋯, Remove, Close.
- [ ] At phone width the panel fills the screen, the Details sections stack, the Department picker stacks with the other Job fields and the edit bar wraps.
