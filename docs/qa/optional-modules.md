# QA: Broccoli without time off

A manual check that Broccoli sets up and runs with the time off module turned off, against a development stack.

## Setup

1. Start the stack as in [QA setup](setup.md), choose "Demo data", then "Explore the demo".
2. In Settings › Manage modules, turn Time off off and confirm; Broccoli restarts without it. Exit the demo to check setup.
3. Afterwards, turn it on again there.

## Setup and demo

- [ ] Setup runs end to end without the Company defaults page: after Approve, the next step is Who uses Broccoli, and finishing signs the owner in.
- [ ] "Explore the demo" opens the demo; exiting it returns to setup.

## Menus and pages

- [ ] The app menu has no Time off, and the Settings menu has no Time off.
- [ ] `/time-off`, `/settings/time-off` and `/setup/time-off` show not found.

## A person's panel

- [ ] A person's overview shows their details with no time off section.
- [ ] Employment terms shows the terms and working week; moving them to other terms saves, with no own rules to keep.
- [ ] History shows terms changes and reads earlier lines.

## Terms settings

- [ ] Settings › People › Employment terms lists the terms with no Annual leave column.
- [ ] A record shows the working week only; edit it, save and Publish; the list and record show the new week.

## Today and Your agent

- [ ] Today shows Tasks and Coming up, with no Who's out or Your time off.
- [ ] Your agent suggests only the tasks prompt; an agent's Allow page with write access promises no leave requests.
