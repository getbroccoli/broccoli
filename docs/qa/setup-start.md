# QA: How to start

A manual check of choosing how a new company starts, on a development stack: just the owner, an import, or the demo.

## Setup

1. Run `pnpm dev --drop-db` to start on a database without an owner.
2. Open the app in a fresh browser profile; it holds setup and opens `/setup/company`. Save a company name such as "Acme Corp" and choose "Continue".

## The page

- [ ] Saving the company opens `/setup/start`, titled "How do you want to start?", with "Pick one to get started." under it.
- [ ] Three option cards read, top to bottom, "Fresh company" ("Just you for now. You can bring in your team later."), "Import your people" ("Bring in your team from Slack and your files, then review them.") and "Demo data" ("Look around with a sample company. No AI needed.").
- [ ] With no sources in the import, "Fresh company" is selected and the note under the cards reads "You are the only person in Broccoli for now. Time off works for you from the start."
- [ ] Choosing "Import your people", by mouse or with the arrow keys, selects it and replaces the note with "Review your people before they join. Your team hears nothing until you invite them."
- [ ] Choosing "Demo data" selects it and replaces the note with "Exit the demo any time to delete it and start setup again."
- [ ] The footer holds "Back" on the left and "Continue" on the right; with "Demo data" chosen, the primary button reads "Explore the demo".
- [ ] A reload keeps the company and opens How to start again.

## The step list

- [ ] With "Fresh company" selected, the list reads "Setup Company" done, "How to start" current, then "Create your account" later (managed: "Ready to start").
- [ ] With "Import your people" selected, the list reads "Setup Company" done, "How to start" current, then "Setup AI" (self-hosted only), "Add your people", "Company defaults", "Who uses Broccoli" and "Create your account" later.
- [ ] With "Demo data" selected, the list reads only "Setup Company" done and "How to start" current.
- [ ] On managed, the import path has no "Setup AI" and ends on "Ready to start" instead of "Create your account".
- [ ] Below 768px wide, one bar per step replaces the list.

## Fresh company

- [ ] "Continue" approves the empty import and opens `/setup`, headed "Create owner account", with "First name" and "Last name" side by side above "Your email"; no "Company defaults" page comes up, and the list shows "Setup Company" and "How to start" done and "Create your account" current.
- [ ] "First name" and "Last name" carry no required marker and may be left blank. "Your email" and "Password" each carry a `*` and are required.
- [ ] "Create account" stays disabled until the email and a password of at least 8 characters are filled in; it no longer waits for either name. A name of 100 characters fits, and a 101st is not accepted.
- [ ] The ring shows the owner's initials alone as they type, such as "AS" for "Avery Stone". With both names blank it uses the email's first letters, so `avery.stone@acme-corp.example` shows "AS" and `avery@acme-corp.example` shows "A". With the names and the email blank it shows the empty circle. The pill reads "Just you for now" instead of "N people · From N files".
- [ ] Fill in `avery.stone@acme-corp.example` and a password, leave both names blank, then choose "Create account": it signs the owner in and ends on Today (`/`), and `/people` lists the owner as Avery Stone, with "Workspace owner" on their panel.
- [ ] Time off is on afterwards with the defaults: the owner has an allowance on England and Wales terms, Mon–Fri 7.5 hours a day, on the "20 days plus bank holidays" policy.
- [ ] On managed, "Continue" opens "Ready to start" with "Setup Company" and "How to start" done. That page is headed "Acme Corp is ready", asks for no names, shows the owner alone in the ring with the email's initials and "Just you for now", and "Start using Broccoli" works at once.

## Fresh company with an import

- [ ] With people in the import, choose "Fresh company" and "Continue": an alert reads "Your import has people to review. Choose Import your people to review them or remove their sources.", the page stays on How to start with "Fresh company" still selected, and nobody is added.
- [ ] Removing the sources and choosing "Continue" approves the empty import and opens the same last step as above.

## Import your people

- [ ] "Continue" on self-hosted opens `/setup/ai`; on managed it opens `/setup/import`.
- [ ] Adding a file on `/setup/import` and going Back twice, from Add your people and then Setup AI, returns to How to start with "Import your people" selected and the file's people still in the import.
- [ ] With sources in the import, How to start opens with "Import your people" selected, so coming back after adding files keeps that path.
- [ ] "Continue" again leads to the same place: Setup AI on self-hosted, Add your people on managed.

## Demo data

- [ ] With nobody in the import and no file being read, "Demo data" is offered and can be selected.
- [ ] With people in the import, or while a file is being read, "Demo data" is dimmed and cannot be selected, and under its hint the card reads "Remove the people you added or finish reading the files to use the demo." With sources in the import, "Import your people" is selected instead.
- [ ] With "Demo data" selected, "Explore the demo" starts the demo: it opens Today signed in as the demo's owner, without asking for an account, and `/people` lists the 40 demo people.
- [ ] When the demo is refused because people arrived in the meantime, the page shows "Remove the people you added or finish reading the files to use the demo.", then reloads the choice and keeps the owner on How to start.

## Back

- [ ] "Back" opens `/setup/company` with the saved name and logo; choosing "Continue" there returns to How to start.
- [ ] "Back" on Setup AI opens How to start; with no sources yet, "Fresh company" is selected again.
- [ ] On the fresh path, "Back" on Create your account reopens the review and lands on How to start with "Fresh company" selected. "Continue" approves the empty import again and returns to Create your account.
- [ ] On managed's fresh path, "Back" on Ready to start does the same.
- [ ] On managed, "Back" on Add your people opens How to start.

## Layout

- [ ] At 320px wide the cards, notes and footer fit without scrolling sideways.
- [ ] Screenshots of `/setup/start` (each of the three choices; desktop and narrow) go in the pull request description.
