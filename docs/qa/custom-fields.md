# QA: Custom fields

A manual check that a module's custom fields show, save and reach history on a person's panel, against a development stack with the example module, which only the test server composes.

## Setup

1. In a disposable checkout, add the example module to the build: in `packages/server/src/modules.ts`, import `exampleFieldsModule` from `../test/support/exampleFieldsModule` and return it after the other modules:

   ```ts
   return [
     ...(enabled.timeOff ? [{ definition: timeOffModule, migrations: timeOffMigrations }] : []),
     exampleFieldsModule(),
   ];
   ```

2. Start the stack on a fresh database with `pnpm dev --drop-db`. On `/setup/ai` choose "Explore the demo" to sign in as the demo's owner, as [QA setup](setup.md) describes; `/readyz` answers ready once the fields loaded.

"Example off" at the end restores the file.

The example module adds Territory (a choice of North, South and an inactive West), Quota (a number), Renewal date, Works remotely (yes or no), Account owner (a person) and Badge name (text) to people.

## Example on

- [ ] A person's Overview shows a Custom fields section after Job, Personal and Access, with the six fields in that order, each empty.
- [ ] Territory offers North and South, not West. Pick North and Save: the panel shows North after a reload.
- [ ] History shows one line for the change, "Territory" from empty to North; the change reason, when given, shows with it.
- [ ] Each other field saves and reads back: a quota of 12.5, a renewal date, Works remotely Yes, an account owner by name, a badge name. Emptying a field saves it empty.
- [ ] Several built-in and custom fields changed together save as one history line.
- [ ] An employee without permission to edit people sees the section read-only, with no pencil.
- [ ] Fields work by keyboard: Tab reaches each and Enter opens it. In a text field, Escape reverts that field; in an open menu, arrows and Enter pick an option and Escape closes the menu, reverting the field. Once a menu is closed, Escape is the panel's and asks to discard unsaved changes.
- [ ] At phone width the section stacks under the others and its values stay readable.

## Wrong values refused

- [ ] A quota of `twelve` is refused with "Enter a number." on Quota; the other edits stay, and nothing saves or reaches History.
- [ ] A badge name longer than 1,000 characters is refused with "This is too long."
- [ ] An account owner removed from the company before Save is refused with "This person was removed. Choose someone else."

## A held inactive option

West can't be picked while it is inactive, so make it active for one run:

1. In `packages/server/test/support/exampleFieldsModule.ts`, remove `active: false` from West and restart the stack with `pnpm dev`, keeping the database.
2. Pick West for a person's Territory and Save.
3. Put `active: false` back and restart again, keeping the database.

- [ ] The panel shows West; the picker offers North, South and Clear value only.

## Example off

Restore `modules.ts` and restart the stack with `pnpm dev`, keeping the database.

- [ ] A person's panel has no Custom fields section.
- [ ] History still shows the earlier lines. Without the module the web app no longer knows the fields, so each change reads by its field id, such as `example.territory`, and its value as stored, such as `true` or `2026-12-15`; a choice and a person keep the name the change stored, such as North or the person's name.
- [ ] Add the example back and restart: the earlier values show again in Custom fields.
- [ ] Finally, restore the file with `git checkout packages/server/src/modules.ts` and restart the stack.
