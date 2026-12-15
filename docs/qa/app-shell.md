# QA: App frame and menus

A manual check of the left menu, the workspace menu, Settings and the profile menu, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md).
2. Sign in as `owner@example.com`.

## App menu

- [ ] The left menu shows the workspace menu at the top, "Today", "Tasks" with the count of tasks that need you, then "People", "Time off" and "Your agent", and the profile button at the bottom.
- [ ] "Today" is highlighted only on Today, not on other pages.
- [ ] The workspace menu opens with the company's logo and name, then "Settings"; with demo data, "Exit demo" under "Demo". It never shows "Reset setup", which is in Settings, "Workspace".
- [ ] Signed in as a person who holds no `MANAGE_WORKSPACE` but an operation that opens a settings page, such as Time off settings, the workspace menu has "Settings". With demo data and no `RESET_WORKSPACE`, it has no "Demo" section.
- [ ] On a fresh load the workspace menu shows a placeholder bar in place of the company's name, never "Broccoli", and an employee's profile button shows one in place of their name, never an id, until their queries answer; the owner, who has no person record, still shows their initials and email.
- [ ] Dropping the live connection and forming it again leaves the menu, the page and the profile in place: no flash of "Broccoli", an id, missing menu items or empty cards, and a change made while the connection was down shows once it is back.

## Settings

- [ ] "Settings" in the workspace menu opens `/settings/terms`: the left menu slides to the settings menu, the backdrop turns a shade darker and the page card takes a deeper shadow.
- [ ] The settings menu shows "Back to app", "Settings", then "Areas" with "Employment terms", "Time off", "Locations" and "Departments", then "System" with "Email" and "Studio", with the profile button at the bottom; the open section is highlighted.
- [ ] `/settings` opens `/settings/terms`; "Locations" opens `/settings/locations`; "Departments" opens `/settings/departments`; "Time off" opens `/settings/time-off`.
- [ ] "Back to app" slides back and opens Today.
- [ ] With the system's reduce motion setting on, the menus swap without sliding.
- [ ] Tab never reaches the menu that is out of view.
- [ ] Signed in as a person holding only Time off settings, "Settings" opens `/settings/time-off`, and the settings menu reads "Back to app", "Settings", then "Areas" with only "Time off", with no "System" section.
- [ ] Signed in as a person holding only Terms and working weeks, "/settings" opens `/settings/terms`, and the settings menu lists only "Employment terms".
- [ ] Signed in as a person holding only Manage permissions, "/settings" opens `/settings/permissions`, and the settings menu lists only "Permissions"; while they act as someone, the menu drops it and `/settings` opens Today.
- [ ] Signed in as an employee who is not an admin and holds none of those operations, the workspace menu has no "Settings", and `/settings` redirects to Today.

## Profile menu

- [ ] As the owner, the profile button shows initials and the email; the menu opens upward with the email, "My profile" and "Sign out". "My profile" opens People.
- [ ] As an employee, the button shows their photo or initials, name and job title; the menu adds their email under the name, and "My profile" opens their panel.
- [ ] In the demo without an account, the menu has no "Sign out".

## Narrow screens

- [ ] At 390 px wide, the menu sits above the page in one row with the profile button as an avatar only; Settings swaps the row to "Back to app", "Email", "Studio", "Locations", "Departments" and "Time off", which scrolls sideways when it does not fit.

## Tab icon

- [ ] The signed-in browser tab shows the company logo when the company has one, and Broccoli's icon when it has none.
- [ ] With the company logo showing in the tab, signing out lands on `/login` with Broccoli's icon in the same tab.
