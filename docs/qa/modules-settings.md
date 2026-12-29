# QA: Settings › Manage modules

A manual check that an admin turns optional modules off and on, that a module that stopped working shows why, and that others cannot switch modules, against the Docker image. Under `pnpm dev` a switch stops the API until a source file changes, since `tsx watch` does not restart a process that exits; save any file to start it again.

## Set up

1. Start the image as in [QA setup](setup.md) and choose "Demo data", then "Explore the demo"; you are the demo's owner.
2. Count time off requests with psql, to compare after the switches.

## As the owner, at 1280×800

- [ ] The Settings menu has **Manage modules** under Modules, after the modules' settings. The page lists Time off with a **Built-in** pill, its Needs and an on switch; under the table: "People, Tasks, Documents and Settings are always on."
- [ ] Flip Time off's switch: "Turn off Time off?" with "It disappears for everyone. Its data is kept. Broccoli pauses for about a minute." Cancel leaves it on.
- [ ] Turn it off: the toast "Broccoli is restarting…", and the app answers again within about a minute. The app menu and Settings have no Time off, `/time-off` shows not found, and `{ enabledModules { id } }` has no `timeOff`. The request count is unchanged.
- [ ] Turn it on again: after the restart Time off is back with the same requests.
- [ ] With a module package that needs Time off on live, turn Time off off: "Time off is needed. <Module> needs it. Turn off <Module> first." in the dialog, and nothing restarts.

## A module that stopped working

1. Publish a module with a database migration in Studio, as in [QA: sandboxes](sandboxes.md) "Previewing and publishing in Studio".
2. In psql, empty its migration journal so its migration runs again and fails: `delete from drizzle."__<module>_migrations";` (name the table as `\dt drizzle.*` lists it).
3. `docker compose restart broccoli`.

- [ ] The first start fails and records the module; Compose starts Broccoli again, and it starts without the module.
- [ ] Its row shows **Stopped working** and **See why** instead of a switch.
- [ ] See why: "<Module> stopped working", "Its data update failed.", **Try again** and **Update in Studio**. An admin who is not the owner sees no Update in Studio.
- [ ] Settings › Studio › Published shows **Stopped working** and "An update to its data failed" on that module.
- [ ] Mailpit has one "<Module> stopped working" email to the owner with a link to Settings › Manage modules; a later restart sends no second one.
- [ ] Try again, confirm: Broccoli restarts, tries the module again and shows it stopped working again.

## A module whose screens do not load

1. With a module package that adds a menu entry on live, block its web entry in the browser (`/module-packages/…/index.js`, such as with DevTools' request blocking) and reload.

- [ ] The app opens with every other module's screens, and without this module's menu entry. The console names the module as left out.
- [ ] Settings › Manage modules shows **Some screens didn't load** beside its name, what to do about it below, and its switch still works.
- [ ] The page has no stylesheet of this module left (`link[data-web-module]`).
- [ ] Unblock the entry and reload: its menu entry is back and the pill is gone.

## At 390×844

- [ ] Each row shows its name, its Needs line under it and its switch or See why; the dialogs fit the screen.

## As an employee without the admin profile

- [ ] Settings has no Manage modules, `/settings/modules` shows not found, and `{ optionalModules { moduleId } }` is refused.
