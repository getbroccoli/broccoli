---
sidebar_position: 1
description: What a Broccoli module is, what you write yourself, and what Broccoli already does for you.
---

# What is a module?

A module adds a feature to Broccoli: parking spaces, expense claims, an issue tracker. It appears in the same menu, uses the same people and follows the same permissions as the rest of the app, so your team doesn't see where Broccoli ends and your module begins.

You can write one yourself, or describe what you need to an AI agent such as Claude and let it do the building.

<!-- @screenshot {"output":"spaces-list.png","description":"The parking starter's Parking spaces page on demo data, with its views and New space button."} -->

![The Parking spaces page, listing spaces A1, A2 and B1 with the people who hold them](img/spaces-list.png)

This page comes from the starter project. It is about 90 lines of data, with no React.

## What Broccoli brings

- **People**: employees, their managers and job titles.
- **Permissions**: who may see and change each kind of record.
- **Lists and forms**: sorting, filters, saved fields and dialogs.
- **History**: who changed what, and when.
- **Tasks and processes**: ask someone to do something, then carry on once they have.
- **Email**: write the words, and Broccoli sends them.
- **Agent access**: let people's own agents use your module, with that person's rights.

## What you bring

- **Records**: the things your feature keeps, such as a parking space, and their fields.
- **Rules**: what may happen to them, and who may do it.
- **Pages**: what people see and press.

## How it runs

- Your server code runs inside Broccoli and talks to it through one npm package, `@getbroccoli/sdk`.
- Most pages are data: you name the parts, such as a list or a button, and Broccoli draws them. [Build a page without React](custom-pages.md) shows how. For a screen those parts can't show, write React with `@getbroccoli/web-sdk`.
- You build the module into one file, a **package**.
- The package first runs in a **preview**, a separate Broccoli with its own database. Nothing there touches your company's data.
- When it's ready, the owner publishes it. The owner is the person who set up Broccoli for your company.

You don't need a copy of Broccoli's own source code for any of this.

## Read next

1. [Build your first module](first-module.md): get one running in a preview.
2. [What's in a module](anatomy.md): the files, and what each one is for.
3. [How the parts work together](concepts.md): follow one parking space from a click to an email.
4. [Build a page without React](custom-pages.md): a list, a dialog and a button that does something.
5. [From preview to live](sandbox-to-live.md): test, review, publish and upgrade.
6. [Page reference](page-reference.md): every part a page can use.
7. [SDK reference](sdk-reference.md): everything you can import.

## The full guide

These pages teach the ideas. The module guide has every rule and option, and your own Broccoli serves it at `/api/module-guide`, written for the SDK versions it runs. If the two disagree, follow the module guide: these pages describe the newest Broccoli, which may be ahead of yours.
