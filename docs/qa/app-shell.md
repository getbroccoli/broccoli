# QA: App frame and menus

A manual check of the left menu, the workspace menu, Settings and the profile menu, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md).
2. Sign in as `owner@example.com`.
3. For the Set flow and sandbox check, also use a managed workspace as in [Login and auth gate](login-and-auth-gate.md) and a sandbox as in [sandboxes](sandboxes.md); for acting, use [Act as](act-as.md). For the demo provisional owner, start a fresh self-hosted instance and choose "Demo data" → "Explore the demo". For the pre-setup check, stop a managed setup on Ready before "Start using Broccoli".

## App menu

- [ ] The left menu shows the workspace menu at the top, "Today", "Tasks" with the count of tasks that need you, then "People", "Time off" and "Your agent", and the profile button at the bottom.
- [ ] The menu is one list with no "Management" label, for the owner too. Expenses and Inventory each show once.
- [ ] "Today" is highlighted only on Today, not on other pages.
- [ ] The workspace menu opens with the company's logo and name, then "Settings"; with demo data, "Exit demo" under "Demo". It never shows "Reset setup", which is in Settings, "Workspace", on the General tab.
- [ ] Signed in as a person who holds no `MANAGE_WORKSPACE` but an operation that opens a settings page, such as Time off settings, the workspace menu has "Settings". With demo data and no `RESET_WORKSPACE`, it has no "Demo" section.
- [ ] On a fresh load the workspace menu shows a placeholder bar in place of the company's name, never "Broccoli", and an employee's profile button shows one in place of their name, never an id, until their queries answer; the owner, who has no person record, still shows their initials and email.
- [ ] Dropping the live connection and forming it again leaves the menu, the page and the profile in place: no flash of "Broccoli", an id, missing menu items or empty cards, and a change made while the connection was down shows once it is back.
- [ ] Resting the pointer on a menu item loads its screen without opening it: the browser's network panel shows its files, and choosing the item then loads no more scripts.
- [ ] With the network slowed to 3G, choosing a menu item keeps the page in place and usable, and a thin bar grows along the window's top until the next page shows. A screen reader says "Loading…". On a fast connection no bar shows. The bar shows above the "acting as" banner and, at phone width, above an open panel. With the system's reduce motion setting on, the bar fades in at full width instead.

## Settings

- [ ] "Settings" in the workspace menu opens `/settings/terms`: the left menu slides to the settings menu, the backdrop turns a shade darker and the page card takes a deeper shadow.
- [ ] The settings menu shows "Back to app", "Settings", then "People", "Fields & labels", "Documents", "Workspace" and "Permissions", then the label "Modules" with each module's settings A–Z, "Manage modules" and "Studio", with the profile button at the bottom.
- [ ] `/settings` opens `/settings/terms`; "Time off" opens `/settings/time-off`.
- [ ] "People" opens on the tabs "Employment terms", "Locations" and "Departments" under the heading "People"; "Fields & labels" on "Custom fields" and "Labels"; "Workspace" on "General", "AI", "Email" and, on a self-hosted workspace, "Google Maps". Each tab opens its own address and names itself in the browser's title, such as "Locations · People · Broccoli".
- [ ] The menu keeps "People" highlighted on each of its tabs and with one location open; `/settings/modules` highlights only "Manage modules".
- [ ] "General" opens with "Company": the logo and "Company name", then "Company currency". Saving a new name shows "Company name saved." and changes the workspace menu at once, in other open tabs too; "Save" is disabled until the name changes. An empty name moves focus to the field and shows "Enter your company name." and 101 characters show "Use at most 100 characters."; the saved name stays.
- [ ] Uploading or removing the logo there saves at once, shows "Company logo saved." or "Company logo removed.", and changes the workspace menu and the tab icon; a file it refuses shows "Choose a PNG, JPG or WebP image up to 5 MB." and keeps the logo.
- [ ] "Documents" and "Manage modules" show no tabs; "Permissions" and "Studio" keep their own.
- [ ] "Back to app" slides back and opens Today.
- [ ] With the system's reduce motion setting on, the menus swap without sliding.
- [ ] Tab never reaches the menu that is out of view.
- [ ] Signed in as a person holding only Time off settings, "Settings" opens `/settings/time-off`, and the settings menu reads "Back to app", "Settings", then "Modules" with only "Time off".
- [ ] Signed in as a person holding only Terms and working weeks, "/settings" opens `/settings/terms`, and the settings menu lists only "Employment terms", which is also the page's heading, with no tabs.
- [ ] Signed in as a person holding only Manage permissions, "/settings" opens `/settings/permissions`, and the settings menu lists only "Permissions"; while they act as someone, the menu drops it and `/settings` opens Today.
- [ ] Signed in as an employee who is not an admin and holds none of those operations, the workspace menu has no "Settings", and `/settings` redirects to Today.

## Profile menu

- [ ] As the owner, the profile button shows initials and the email; the menu opens upward with the email, "My profile", "Password" and "Sign out". "My profile" opens People.
- [ ] As an employee, the button shows their photo or initials, name and job title; the menu adds their email under the name, and "My profile" opens their panel.
- [ ] For the demo's provisional owner (fresh self-hosted "Demo data" → "Explore the demo"), the menu has no "Sign out" and no "Password".
- [ ] As an owner with a password, the menu has "Password" between "My profile" and "Sign out"; it opens "Change password" with "Current password" and "New password".
- [ ] In "Change password", a wrong current password shows "Your current password is incorrect.", keeps the dialog open and changes nothing; a right current password shows "Your password is changed." and Done closes the dialog, staying signed in on this browser.
- [ ] After a password change, another browser that was signed in stays signed in, the old password no longer signs in, and the new one does.
- [ ] As a managed owner without a password, "Password" opens "Set a password": it names the owner's own email, sends the link, and shows "Check your email. We sent a link to <email>. It works for one hour."; Done closes without signing out.
- [ ] The link in that email opens `/reset-password`; the page says saving the password signs out every browser and disconnects connected agents and revokes their tokens; saving the first password does so, and the owner then signs in with the password form or the accounts service.
- [ ] When a Set request answers `429`, the dialog shows "Too many attempts. Try again in a moment." and keeps the form; with the network stopped it shows "Couldn’t send the link. Try again."
- [ ] The menu has no "Password" while acting as someone and in a sandbox.
- [ ] During managed setup, stopping on the Ready page before "Start using Broccoli" shows no profile menu, so no "Password" item.
- [ ] While a Set or Change request is pending, the inputs and Show/Copy/Generate controls are disabled, the submit and Cancel buttons are disabled, the corner Close is hidden, Enter does not submit again, and Escape is ignored.
- [ ] On the idle form or after a failure, Escape, Cancel and Close close the dialog; after a successful change, Done closes it; each returns focus to the profile button.
- [ ] A validation error keeps focus in the Change dialog, and a failed Change leaves focus in the dialog for retry.
- [ ] In a window low enough for a dialog to scroll, such as Create token under Agent tokens, scrolling to its end keeps the title, the × and the buttons in place.
- [ ] Opening a record that has its own address, such as New department, keeps focus inside its drawer: Tab moves through the drawer. Following a menu link still focuses the new page's heading.

## Long tables

Use at least 60 people and 60 assets, at 1280 × 650 and at 1600 × 1000.

- [ ] On People, Inventory › Assets and Expenses only the table's rows scroll. The page title, tabs, filters, count and column names stay in view, and the last row can be scrolled fully into view. A shade at the table's bottom edge shows while rows follow, and is gone at the last one.
- [ ] Making the window taller or shorter, switching tabs and back, and leaving the demo resize the table at once, without a second scrollbar or flicker.
- [ ] A record page with a table above other content, such as an asset's Holders, shows the whole table and the page scrolls. With more than 50 rows, Load more adds the next ones only when pressed. Pressed from the keyboard, the focus stays in view on the row above the new ones.
- [ ] Group Inventory › Assets by Status and scroll: the group's heading stays right under the column names, with no row text between them. Tab to "Show 20 more" and wait: nothing loads until Enter, and the button stays in view.
- [ ] At 1280 × 430, scroll People down and make the window taller: the page returns to the top and only the rows scroll.
- [ ] A record page whose side column is taller than the window has one scrollbar, the page's.
- [ ] With filters that wrap the toolbar to several lines, at least three rows stay in view; when they cannot, the page scrolls.
- [ ] At 1280 × 430 and at 390 px the page scrolls and the table has no scroll of its own from top to bottom. Select a row far down: the bar with its actions stays in view under the page title, or at the top of the page in the short window.

## Narrow screens

- [ ] At 390 px wide, the menu sits above the page in one row with the profile button as an avatar only; Settings swaps the row to "Back to app", "People", "Fields & labels", "Documents", "Workspace", "Permissions" and the module entries, which scrolls sideways when it does not fit.
- [ ] At 390 px wide, both password dialogs fit within the viewport with a side margin, and their footer buttons wrap and stay reachable.

## Tab icon

- [ ] The signed-in browser tab shows the company logo when the company has one, and Broccoli's icon when it has none.
- [ ] With the company logo showing in the tab, signing out lands on `/login` with Broccoli's icon in the same tab.
