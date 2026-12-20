# QA: Demo data

A manual check that the demo company starts from How to start and that Exit demo takes setup back to its start.

## Setup

1. Start the stack with a fresh development database as in [QA setup](setup.md).
2. Save the company step with a name such as "Acme Corp", choose "Demo data" on "How to start", then "Explore the demo".

## Demo mode

- [ ] `/people` opens without asking for an account and shows 40 people, each with a photo avatar, and the green banner "Demo mode · 7 days left" with "Exit demo".
- [ ] You are Oliver Bennett: the profile button shows his photo, name and "CEO", and Tasks shows his demo tasks.
- [ ] The workspace menu shows "Demo" with "Exit demo", and no "Sign out".
- [ ] A reload, a new tab and a restart of the stack keep you in the app; none opens setup.
- [ ] Reading Slack or uploading a file first, then going back to "How to start": "Demo data" is dimmed and cannot be selected, its card reads "Remove the people you added or finish reading the files to use the demo.", and "Import your people" is selected instead.

## Seeded

- [ ] Sorting by start date shows two people starting in the coming weeks.
- [ ] Everyone but Oliver Bennett, the CEO, has a manager on their panel, such as Daniel Okafor for the engineers.
- [ ] The company keeps the name saved in the setup step.
- [ ] The banner shows on every page of the shell, such as `/company`.
- [ ] The demo fills Inventory: about eight models and about thirty assets, some handed out.

## Exit

1. Add a real person with the `employees { create }` mutation (see [QA setup](setup.md)).
2. Choose "Exit demo" on the banner, then "Cancel": nothing changes. Do the same from the workspace menu.
3. Choose "Exit demo" again and confirm.

- [ ] The dialog reads "Exit demo?" and says the demo people and anyone you added are deleted, and setup starts again.
- [ ] While exiting, the button reads "Exiting…" and the dialog cannot be closed.
- [ ] You land on `/setup/company` with the company name filled in; saving it opens "How to start", where "Demo data" and "Explore the demo" are offered again, and Setup AI keeps its choice.
- [ ] `/people` no longer opens, and a demo avatar URL copied before exiting answers 403 (`curl` with this browser's cookies, not the browser cache).
- [ ] Finishing setup with an import and `owner@example.com` ends on Today; `/people` lists only the imported people; the person from step 1 is gone.

## Managed

1. Sign in to a managed instance through the managed flow, save the company step, choose "Demo data" on "How to start", then "Explore the demo".

- [ ] The same 40 people appear, with the banner "You’re looking at demo data." and "Exit demo".
- [ ] "Exit demo" and confirming lands on `/setup/company`, still signed in, with the company name filled in; a demo avatar URL copied before exiting answers 404.

## Image

- [ ] Build and run the image (`HOST_WEB_PORT=0 docker compose up --build`): seeding works, and the container holds the 40 avatars and their `NOTICE` under `/app/server/node_modules/@getbroccoli/api/dist/modules/demo/avatars/`.

## Look

- [ ] One batched screenshot round at desktop and narrow width: the list with avatars and the banner, the exit dialog, the company step after exiting.
- [ ] The Impeccable detector over the changed web files.
