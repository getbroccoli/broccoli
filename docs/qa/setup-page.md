# QA: Setup before the owner exists

A manual check of a self-hosted setup held by one browser, with the owner account created last, on a development stack.

## Setup

1. Run `pnpm dev --drop-db` to start on a database without an owner.
2. Use two fresh browser profiles, A and B, so no cookie is left over.

## Holding setup

- [ ] In A, `/people?q=a`, `/login` and `/nope` each land on `/setup/company`, without the app's navigation.
- [ ] The sidebar shows "Your workspace", "Setup Company" as the current step, then "How to start", "Setup AI", "Add your people", "Company defaults", "Who uses Broccoli" and "Create your account".
- [ ] In devtools, A has a `broccoli_setup` cookie: HttpOnly, SameSite Lax, expiring in three days.
- [ ] In B, any path lands on `/setup/in-progress`, titled "Setup is in progress on another device", with the `docker compose down --volumes && docker compose up` command. B sees no company name, step or people, and `/setup/company` goes back to it.
- [ ] Closing and reopening A keeps it on its step.

## Owner form, the last step

Name the company and start with just the owner in A ([QA setup](setup.md)): choose "Fresh company" on "How to start" and "Continue", then "Continue" on "Setup AI". A lands on `/setup` with "Setup Company", "How to start" and "Setup AI" done and "Create your account" current; "Company defaults" is not in the list and never comes up.

- [ ] On "How to start", choosing "Fresh company" lists four steps, "Setup Company", "How to start", "Setup AI" and "Create your account"; choosing "Demo data" lists only the first two.
- [ ] "First name" and "Last name" carry no required marker and may be left blank. "Your email" and "Password" each carry a `*`.
- [ ] "Create account" stays disabled until the email and a password of at least 8 characters are filled in; it no longer waits for either name.
- [ ] `bad` as the email with an 8-character password shows "Enter a valid email address." after submitting.
- [ ] `qa_owner@gmail.com` and `qa_owner@googlemail.com`, each in any letter case, add "A work email keeps account access with your company. You can still use Gmail." after "Used to sign in to this workspace." and "Use a work email" under it. `avery..stone@gmail.com`, which the form refuses, `avery@gmail.com.acme-corp.example` and a work address add nothing.
- [ ] "Use a work email" puts the cursor in "Your email" with the address selected and changes nothing else; typing a work address removes the Gmail message and the button, and "Used to sign in to this workspace." stays.
- [ ] "Generate" fills a 20-character password, shows it in clear text and says "Save this password in your password manager."
- [ ] "Hide" hides it; "Copy" shows "Copied"; typing brings back "Use at least 8 characters."

## After setup

- [ ] Submitting `Avery`, `Stone`, `owner@acme-corp.example` and a password ends on Today (`/`) with the app's navigation; the `broccoli_setup` cookie is gone.
- [ ] On another run, leaving both names blank with `avery.stone@acme-corp.example` ends on Today, and `/people` lists the owner as Avery Stone.
- [ ] On another run, submitting `qa_owner@gmail.com` without choosing "Use a work email" ends on Today.
- [ ] With only a first name, such as `Avery`, the owner's employee still takes both names from the email, so `avery.stone@acme-corp.example` gives Avery Stone.
- [ ] Time off is on: the owner has an allowance on England and Wales terms, Mon–Fri 7.5 hours a day, on the "20 days plus bank holidays" policy.
- [ ] `/setup` and `/setup/company` both end on Today.
- [ ] In B, any path now lands on `/login`; signing in as the owner ends on Today.

## Starting over

Start setup in A, then restart the dev stack with `pnpm dev --drop-db`.

- [ ] B, reloaded, now holds setup on "Setup Company", and A lands on `/setup/in-progress`.

## Layout

- [ ] On a narrow window, one bar per step replaces the step list, and nothing scrolls sideways.
- [ ] Screenshots of `/setup` (desktop and narrow; empty, with a generated password, with a field error) and `/setup/in-progress` (desktop and narrow) go in the pull request description.
