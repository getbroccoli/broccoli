# QA: Broccoli without time off

A manual check that a build without the time off module sets up and runs, against a development stack.

## Setup

1. In `packages/api/src/modules/enabledModules.ts`, set `timeOff: false`.
2. Start the stack on a fresh database as in [QA setup](setup.md) (`pnpm dev --drop-db`); turning a module off is for fresh databases.
3. Afterwards, set `timeOff` back to `true`.

## Setup and demo

- [ ] Setup runs end to end without the Company defaults page: after Approve, the next step is Who uses Broccoli, and finishing signs the owner in.
- [ ] "Explore the demo" opens the demo; exiting it returns to setup.

## Menus and pages

- [ ] The app menu has no Time off, and Settings' Areas menu has no Time off.
- [ ] `/time-off`, `/settings/time-off` and `/setup/time-off` show not found.

## A person's panel

- [ ] A person's overview shows their details with no time off section.
- [ ] Employment terms shows the terms and working week; moving them to other terms saves, with no own rules to keep.
- [ ] History shows terms changes and reads earlier lines.

## Terms settings

- [ ] Settings › Employment terms lists the terms with no Annual leave column.
- [ ] A record shows the working week only; edit it, save and Publish; the list and record show the new week.

## Today and Your agent

- [ ] Today shows Tasks and Coming up, with no Who's out or Your time off.
- [ ] Your agent suggests only the tasks prompt; an agent's Allow page with write access promises no leave requests.
