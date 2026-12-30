---
sidebar_position: 8
description: Every import path of the Broccoli server and web SDKs, what it is for, and where to read its exact types.
---

# SDK reference

Broccoli has two npm packages for modules:

- `@getbroccoli/sdk` for code on the server. Every module uses it.
- `@getbroccoli/web-sdk` for React screens. Every module names it in `web/index.ts`, but you only need the rest of it for screens of your own.

Each import path below links to its **API report**: a list of everything you can import from it, with its types. The two without a report link to their code.

The reports follow the newest Broccoli. For the exact types of the version you installed, look in your project's `node_modules/@getbroccoli/sdk/src` and `node_modules/@getbroccoli/web-sdk/src`.

## Server SDK

### Start here

- [`@getbroccoli/sdk/module`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.module.api.md): define a module: `defineModule`, `ModuleCreateDependencies`, `ModuleContribution`, app pages, page actions, options and demo data.
- [`@getbroccoli/sdk`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.api.md): the errors people see, such as `ApplicationError` and `invalidInput`, and `parseUuid`.

### Records and data

- [`@getbroccoli/sdk/records`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.records.api.md): record types, their fields, lists, history, labels and attachments.
- [`@getbroccoli/sdk/db`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.db.api.md): tables, queries, transactions and paging.
- [`@getbroccoli/sdk/customFields`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.customFields.api.md): fields that admins add to records.
- [`@getbroccoli/sdk/files`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.files.api.md): read the details of a receipt from its file.
- [`@getbroccoli/sdk/csv`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.csv.api.md): write CSV files a spreadsheet opens safely.
- [`@getbroccoli/sdk/dates`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.dates.api.md): calendar dates and working days.
- [`@getbroccoli/sdk/money`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.money.api.md): amounts and currencies, without rounding surprises.
- [`@getbroccoli/sdk/exchangeRates`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.exchangeRates.api.md): the European Central Bank's daily exchange rates, and exact conversion with a rate.
- [`@getbroccoli/sdk/drivingDistances`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.drivingDistances.api.md): Google Maps driving distances between two addresses, to show and never to store.

### People and permissions

- [`@getbroccoli/sdk/employees`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.employees.api.md): look up employees, where they work and their terms.
- [`@getbroccoli/sdk/security`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.security.api.md): who is asking, and what they may see and change.
- [`@getbroccoli/sdk/bankHolidays`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.bankHolidays.api.md): public holidays by country or region.
- [`@getbroccoli/sdk/bankAccounts`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.bankAccounts.api.md): people's saved UK bank details, for paying them.

### Processes, tasks and email

- [`@getbroccoli/sdk/events`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.events.api.md): domain events: publish your own and handle others.
- [`@getbroccoli/sdk/processes`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.processes.api.md): processes, their steps and the pages they show.
- [`@getbroccoli/sdk/tasks`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.tasks.api.md): people's tasks and their results.
- [`@getbroccoli/sdk/approvals`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.approvals.api.md): ask a manager or the owner to approve something.
- [`@getbroccoli/sdk/notifications`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.notifications.api.md): email templates and sending.
- [`@getbroccoli/sdk/jobs`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.jobs.api.md): work that runs in the background.

### Agents and AI

- [`@getbroccoli/sdk/agents`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.agents.api.md): tools for people's own agents.
- [`@getbroccoli/sdk/ai`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.ai.api.md): ask an AI model multiple-choice questions about some data, with personal details hidden from it.

### GraphQL and tests

- [`@getbroccoli/sdk/graphql`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.graphql.api.md): your own GraphQL fields, for React screens that need them.
- [`@getbroccoli/sdk/testing`](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/reports/sdk.testing.api.md): count database queries in a test.

## Web SDK

### Start here

- [`@getbroccoli/web-sdk/module`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.module.api.md): define what the module adds to the app: `defineWebModule`.
- [`@getbroccoli/web-sdk/ui`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.ui.api.md): buttons, dialogs, tables and other parts that look like Broccoli.
- [`@getbroccoli/web-sdk/router`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.router.api.md): links, addresses and moving between pages.
- [`@getbroccoli/web-sdk/data`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.data.api.md): read and change data through GraphQL, and save a file.
- [`@getbroccoli/web-sdk/graphql`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.graphql.api.md): types from Broccoli's own GraphQL API.

### Showing things

- [`@getbroccoli/web-sdk/format`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.format.api.md): dates, money and numbers as text, and exact conversion with an exchange rate.
- [`@getbroccoli/web-sdk/i18n`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.i18n.api.md): keep your screens' words in one place.
- [`@getbroccoli/web-sdk/markdown`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.markdown.api.md): show and edit formatted text.
- [`@getbroccoli/web-sdk/people`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.people.api.md): avatars, a person on one line, who is signed in, and tabs on a person.
- [`@getbroccoli/web-sdk/records`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.records.api.md): a record's files and history.
- [`@getbroccoli/web-sdk/styles.css`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/src/styles.css): Broccoli's colours and spacing, used when you build your own styles.

### Adding to Broccoli's own screens

- [`@getbroccoli/web-sdk/today`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.today.api.md): cards on the Today page.
- [`@getbroccoli/web-sdk/tasks`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.tasks.api.md): show a task and let people answer it.
- [`@getbroccoli/web-sdk/terms`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.terms.api.md): add your own terms to a person's employment and to Settings.
- [`@getbroccoli/web-sdk/setup`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.setup.api.md): a step in Broccoli's setup.
- [`@getbroccoli/web-sdk/agents`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.agents.api.md): what the Your agent page and the Allow page say about your module: what an agent may change, and how each tool call reads in the activity.

### Checks and builds

- [`@getbroccoli/web-sdk/pages`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.pages.api.md): the page catalog: every part a page made of data can use, and a check that a page is valid. The [page reference](page-reference.md) explains them.
- [`@getbroccoli/web-sdk/codegen`](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/reports/web-sdk.codegen.api.md): settings for an author's GraphQL Code Generator config. Import `documentsOutput`, `schemaTypesOutput` and `cacheOutputs` from `@getbroccoli/web-sdk/codegen`.

## Recipes

Short, working answers to common needs:

- [Ask a manager to approve a record](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/approvalRequest.md)
- [Email someone when a record changes](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/emailOnEvent.md)
- [Number records, such as ISSUE-42](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/numberedRecords.md)
- [Keep records private until shared](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/privateRecords.md)
- [Use shared labels](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/labels.md)
- [Export records in a new format](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/recordExport.md)
- [Give demo records a history](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/recipes/demoHistory.md)

## What changed

- [Server SDK changelog](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/CHANGELOG.md)
- [Web SDK changelog](https://github.com/getbroccoli/broccoli/blob/main/packages/web-sdk/CHANGELOG.md)

## The module guide

Every rule and option, for people and agents. Open `/api/module-guide` on your own Broccoli for the copy that matches it, or read the [newest one on GitHub](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/moduleGuide.md).
