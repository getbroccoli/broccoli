# QA: Setup AI

A manual check of how an owner picks which AI Broccoli uses and what it may read, on a development stack.

## Setup

1. Run `pnpm dev` with a fresh development database and follow [setup](setup.md) up to and including naming the company. Choose "Import your people" on "How to start" and "Continue".
2. For the OpenRouter cases, have an OpenRouter API key. For the environment case, restart with `OPENROUTER_API_KEY` set.

## The page

- [ ] With "Import your people" chosen on "How to start", "Continue" opens `/setup/ai`, titled "Setup AI". The sidebar shows "Setup Company" and "How to start" done, "Setup AI" current, then "Add your people", "Company defaults", "Who uses Broccoli" and "Create your account".
- [ ] Under the title: "Choose which AI Broccoli uses and what it may read." Two sections follow, "Which AI Broccoli uses" and "What AI may read".
- [ ] The options under "Which AI Broccoli uses" read, top to bottom, "Broccoli AI", "Your agent", "OpenRouter".
- [ ] Without `OPENROUTER_API_KEY`, "Broccoli AI" is selected. "Your agent" ("Let Claude Code, Codex or another agent do the setup. You connect it on the next step.") can be selected by mouse and keyboard.
- [ ] "What AI may read" holds one box, "Read receipts with AI", with a text saying that newly attached receipt photos and PDFs are sent to Broccoli’s receipt service and that Settings can change it later.
- [ ] The footer holds "Back" on the left and "Continue" on the right, on desktop and narrow windows.
- [ ] "Back" opens `/setup/start`; with no sources yet, "Fresh company" is selected again. "Back" there opens `/setup/company` with the saved name and logo. Edit the name and choose "Continue", then choose "Import your people" and "Continue": setup returns to AI with the new company name in the sidebar. Saved AI settings and gathered people stay.
- [ ] "Back" remains available while AI settings load or fail to load, and while an empty OpenRouter key disables "Continue". It is disabled while connecting or checking a key.

## Stale generated code (development only)

- [ ] Temporarily rename the `ChooseAiDocument` export in `packages/web/src/__generated__/graphql.ts`, then reload `/setup/ai`. The error card says "Generated GraphQL code is out of date" and asks for `pnpm codegen`.
- [ ] Run `pnpm --filter @getbroccoli/web codegen`, then choose "Reload page". Setup AI loads again.

## Fresh company

- [ ] With "Fresh company" chosen on "How to start", "Continue" opens `/setup/ai` too. It offers "Broccoli AI" and "OpenRouter", not "Your agent". "Continue" opens "Create your account", which asks nothing about receipts.
- [ ] With the relay unreachable, "Fresh company" still gets past Setup AI with "Broccoli AI" selected and "Read receipts with AI" ticked: there is nothing to read yet, so the connection isn’t checked.
- [ ] "Back" there reopens Setup AI with the saved answers; "Back" again opens How to start with "Fresh company" selected.

## Broccoli AI

- [ ] On a fresh database, "Read receipts with AI" is ticked. While "Your agent" or "OpenRouter" is selected it is unticked, can’t be ticked and says "Needs Broccoli AI. Without it, people type in their receipts themselves."; choosing "Broccoli AI" again ticks it. Nothing is on until "Continue".
- [ ] "Continue" with it ticked, then finish setup: Settings › Workspace › AI and Settings › Expenses both show receipt reading on, and an employee’s new receipt is read.
- [ ] Untick it and "Continue": going back shows it unticked, and both settings show it off after setup.
- [ ] After "Reset setup", the box shows what the settings say: turned off there, or never turned on, it stays unticked.
- [ ] After a refused OpenRouter key, choosing "Broccoli AI" hides the error, and it stays hidden while "Continue" shows "Connecting…".
- [ ] "Continue" shows "Connecting…", then opens `/setup/import`; the sidebar shows "Setup AI" done.
- [ ] Upload a staff CSV: it is read ("N people").
- [ ] With the relay unreachable (`BROCCOLI_AI_URL` pointing at a closed local port), "Continue" stays on the page with "Broccoli AI is busy right now. Try again in a few minutes, or use your own OpenRouter key."

- [ ] When the relay refuses a token with `free_period_used`, setup says a trial was already issued for this network and this installation cannot access it; it does not claim the trial expired. The same reason on a file gives the same explanation.
- [ ] After a successful Broccoli AI connection, reset only a throwaway development database with `pnpm dev --drop-db`, keeping `.data`. Set up the company again: Broccoli AI reuses the same trial token. The trial’s expiry and allowance do not reset.

## OpenRouter

- [ ] Selecting "OpenRouter" shows "API key" (a password field, placeholder `sk-or-v1-...`) and "No key yet? Create a key", which opens OpenRouter's keys page in a new tab. "Continue" is disabled while the field is empty.
- [ ] "Continue" shows "Checking your key…". A wrong key shows "OpenRouter didn’t accept this key. Check it and try again." under the field; nothing is saved.
- [ ] A working key opens `/setup/import`; a CSV is read through OpenRouter. Going back to `/setup/ai` shows OpenRouter selected with "Key saved" and "Replace".
- [ ] With `OPENROUTER_API_KEY` set on a fresh instance, OpenRouter is selected with "Using OPENROUTER_API_KEY from your .env file." and "Key found in .env"; "Replace" swaps it for the key field.
- [ ] With `OPENROUTER_API_KEY` set, choosing "Broccoli AI" and "Continue" reads files through Broccoli AI.
- [ ] With an invalid `OPENROUTER_API_KEY`, "Continue" without Replace stays on the page and shows "OpenRouter didn’t accept this key. Check it and try again." under the options.

## File refusals

- [ ] A file Broccoli AI refuses because its free period is over shows "Your free Broccoli AI period is over. Add your own OpenRouter key to keep reading files." and "Use your own key", which opens `/setup/ai`.

## Managed

- [ ] On a managed instance, "Fresh company" and "Import your people" both open `/setup/ai` after "How to start", with "Choose what AI may read in Broccoli." under the title. The page holds only the "Read receipts with AI" box, ticked: no options and no section titles.
- [ ] "Continue" with it ticked turns receipt reading on, and unticked leaves it off, in Settings › Workspace › AI and Settings › Expenses alike.
- [ ] Without the instance’s Broccoli AI credential, the box is unticked, can’t be ticked and says "Receipt reading isn’t available on this workspace yet."; "Continue" still works.
- [ ] A managed workspace that finished setup before keeps receipt reading as it was: off until an admin turns it on.
- [ ] Before setup is done, no setup page (including the managed Ready page) shows the profile menu or a "Password" item.

## Your agent

- [ ] Selecting "Your agent" shows no prompt on this page.
- [ ] "Continue" opens `/setup/import` with "Connect your agent"; nothing is checked. Going back to `/setup/ai` shows "Your agent" selected.
- [ ] Choosing "Broccoli AI" or "OpenRouter" again and "Continue" ends a connected agent: its next call answers 401, and the import page no longer shows its pill.
