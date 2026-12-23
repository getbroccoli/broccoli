---
sidebar_position: 6
description: Try a module in a preview, have the owner publish it, and release new versions safely.
---

# From preview to live

A module reaches your team in five steps. The agent does the first four, and the owner does the last.

1. **Upload** the package to Broccoli.
2. **Preview** it in a sandbox.
3. **Test** it as different people.
4. **Ask for review**.
5. **Publish** it to everyone.

## The preview

A preview runs in a **sandbox**: a second Broccoli with its own database. You can break things there without touching your company's data, and its emails are never sent.

It starts with one of two sets of data:

- **Demo data**: a made-up company, good for building and testing.
- **A copy of your company's data**: good for the owner's last look. It holds real people, so treat it with the same care as live.

You have one preview at a time. It stops after two hours without use; ask your agent to start the same preview again and keep its test data. After a week unused it's deleted, with its test data.

## Test as different people

What people see depends on their permissions, so look at the module as more than one person. In the demo company you could try:

- **Laura Simmons**, an admin: can she set everything up?
- **Priya Shah**, a manager: does she see what a manager should?
- **Sophie Turner**, an employee: does she see her own things, and nothing she shouldn't?

Your agent can give you a sign-in link for each of them. It can also read the emails the preview kept and the module's logs when something goes wrong. The starter's README checks Parking rules the same way: one allowed read, a refused read, a refused write, and a readback.

## Ask for review

When the module works, the agent asks for review with a short release note. This marks that exact build as ready and gives the owner a task.

If the preview was on demo data, Broccoli restarts it on a fresh copy of your company's data, where it can make one. Your test data doesn't come along, and the preview now holds real people. To go back to the demo company, ask your agent to start the preview on demo data.

The owner opens **Settings › Studio**, reads what the module adds, and presses **Preview**:

<!-- @screenshot {"output":"preview.png","description":"The parking module in the owner's preview, with the Preview banner and its person picker."} -->

![The parking module in a preview, with the Preview banner across the top](img/preview.png)

The banner at the top shows that this is a preview. Its picker lets the owner see the module as someone else.

## Publish

The owner presses **Publish…** in Studio and confirms. Broccoli then:

1. makes a backup;
2. runs the module's migrations on your data;
3. restarts, which takes about a minute.

After that the module is live, and people get it as their access allows. Nothing made in the preview comes along: test spaces and bookings stay behind.

**If publishing fails**, Broccoli goes back to how it was, and the agent can read why. Fix the module, raise its version, build it, update the preview and ask for review again.

**If you change your mind afterwards**, the owner can try **Undo…** in Studio's **Published** tab. It isn't available if Broccoli itself was updated since this publish or the one before it, so don't rely on it. It also loses anything people changed since the publish.

## Release a new version

1. Raise `version` in `broccoli-module.json` and `package.json`.
2. For a new table or column, add a new migration. Never edit one that has already run, and don't drop or rename a table or column that a live version uses.
3. Build it, update the preview, test, and ask for review as before.

An update to the preview keeps its test data and runs only the new migrations. After a publish, or another change to live, the preview starts again on fresh data. If your last review was on a copy of your company's data, that is a new copy; ask your agent for demo data to test with the demo people.

## Move to a newer SDK

Broccoli's SDKs change over time. To move a module to the versions your Broccoli runs:

1. Open `/api/module-guide` on your Broccoli to see those versions.
2. Open `/api/sdk-changelog` there, and follow each "What to change in your module" since the versions you use now.
3. Raise `sdk` and `webSdk` in `broccoli-module.json`, and the same two packages in `package.json`.
4. Run `pnpm install`, then release a new version as above.

A caret that begins `0.1`, such as `^0.1.51`, does not include `0.2.0`. When the SDK's minor changes, the module is incompatible until you rebuild it this way, including the `catalog` on a page that uses a changed part.

For every sandbox tool and rule, see [the module guide](https://github.com/getbroccoli/broccoli/blob/main/packages/sdk/moduleGuide.md).
