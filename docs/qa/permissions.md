# QA: Permissions

A manual check of custom permission profiles in Settings and of giving them from a person's panel, against a development stack.

## Setup

1. Start the stack and create the owner `owner@example.com`, then add Ana, Ben and Carl as [QA setup](setup.md) shows under Add employees. On Ben's panel, set his manager to Ana.
2. Invite Ana (see [Invites](invites.md)) and join as her in a second browser, so the owner stays signed in.
3. In the owner's browser, open `/settings/permissions`.

## The Profiles list

- [ ] The Settings menu lists Permissions under Areas, after Locations, not under System.
- [ ] The page reads "Profiles" and "What people can see and change. Give a profile to someone from their panel.", with "New profile".
- [ ] Built-in lists Employee, Admin and Owner under "These come with Broccoli and cannot be changed here."; its rows do not open.
- [ ] Custom reads "No custom profiles yet. Add one with New profile."
- [ ] At phone width the table scrolls sideways in its box.

## The editor

- [ ] "New profile" opens the stack "New profile" over the list at `/settings/permissions/new`, with Name, Description ("What this profile is for. Shown where admins give it.") and a grid for each object, starting with Profiles.
- [ ] Each grid has the rows Self, Everyone, Direct reports, All reports and Everyone above them, and the columns View, Add, Edit and Delete; Profiles also has Act as.
- [ ] On Profiles, ticking Direct reports › View then All reports › View greys Direct reports › View: it keeps its tick and is disabled; unticking All reports › View enables it again.
- [ ] Ticking Everyone › View greys View on every other row, ticked or not; unticking it enables every other row's View again.
- [ ] At phone width the stack fills the screen, each grid scrolls sideways in its box and the Save bar stays at the bottom.

## Saving

- [ ] Saving a new profile with a blank name says "Enter a name." and adds nothing.
- [ ] With the new profile still open, name it "HR", describe it "Hires and manages people.", tick Direct reports › View, Edit and Delete on Profiles, then Everyone › View (which greys Direct reports › View), then Save toasts "HR added.", closes the stack and lists HR under Custom with its description.
- [ ] Reopening HR at `/settings/permissions/custom.<id>` shows Everyone › View ticked and Direct reports › View grey and empty, so the covered tick was not saved, while Direct reports › Edit and Delete stay ticked.
- [ ] A second profile called "hr" says "There is already a profile called hr."
- [ ] Renaming HR to "People ops" and saving toasts "People ops saved." and the list shows the new name.
- [ ] Closing with ×, Cancel or Escape after a change asks "Discard N unsaved changes?"; "Keep editing" stays, "Discard" closes without saving.
- [ ] Editing People ops in two tabs, saving the later one, then saving the first says "Someone else saved this profile. Reload and try again."
- [ ] At phone width the stack fills the screen and the Save bar stays at the bottom.

## Giving a profile

- [ ] As the owner, Ana's panel shows Permissions in Access as "Employee"; opening it lists Employee checked and disabled with its tooltip "Everyone who works here has this", then Admin, then HR with its description.
- [ ] Ticking HR and saving shows "Employee, HR" and History records "changed permissions Employee → Employee, HR".
- [ ] Reopening the panel keeps "Employee, HR".
- [ ] In Ana's browser, Ben's panel has "Remove Ben" in its ⋯ menu; Carl's panel has no Remove.
- [ ] Back as the owner, unticking HR and saving removes it from the field.
- [ ] At phone width the picker opens within the screen, its menu is reachable and the Save bar fits; Ben's Remove still shows and Carl's does not.

## Access

- [ ] Signed in as Ana, who does not hold `MANAGE_PERMISSIONS`, Settings has no Permissions entry, `/settings/permissions` opens Today, and no person's panel offers to edit Permissions.
- [ ] At phone width the same holds.
