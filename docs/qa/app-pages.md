# QA: app pages

A manual check that a module's app pages open at their own addresses in the main layout, that a menu entry opens them, that their buttons write only what the viewer may write, and that a phone shows them whole.

## Setup

1. Follow steps 1 and 2 in [module records](module-records.md#setup) to set up the owner and load the example. Add two new employees, Ben Abbott and Samuel Abbott, and invite both, selecting Coordinator in Ben's invite dialog. Accept each invitation in its own private browser profile and stay signed in there for their checks. The owner holds every module grant, so needs no Asset manager profile.
2. Run the seed SQL from step 3 of [module records](module-records.md#setup) once, with Ben Abbott's and Samuel Abbott's employee IDs.

## As the owner, who may do what an asset manager may

- [ ] The app menu shows Assets after the manual processes' entries; it opens `/assets` in the main layout, with the menu on screen.
- [ ] The page's heading is "Assets" with "What we look after." under it, and "New asset" right of the title.
- [ ] The table lists the assets by name; picking Asset 1 opens `/assets/Asset%201`, titled "Asset 1", with its items in the main column and Details in the side column.
- [ ] Picking an item row opens `/items/<reference>`, titled with the reference, showing its date, status and assignee.
- [ ] "New asset" opens `/assets/new`; entering `Truck-12` and Save opens `/assets/Truck-12`, titled "Truck-12".
- [ ] Saving the name of an existing asset shows "An asset with this name already exists." under the page header and changes nothing.
- [ ] Saving an empty name shows "The input is invalid." and changes nothing.
- [ ] Renaming Truck-12 to `Truck-14` opens `/assets/Truck-14`, titled "Truck-14"; `/assets/Truck-12` now shows not found.
- [ ] Pressing Save twice quickly saves once.
- [ ] Typing `/items/<reference>` of an item in the address bar opens it directly, as does reloading any app page; reloading `/assets`, which the server answers at `/assets/`, still shows Assets.
- [ ] An address of no asset, such as `/assets/Nothing`, and an unknown address, such as `/nothing-here`, show not found.
- [ ] Back and forward move between the app pages, with the heading focused after each move.

## As Ben, a coordinator

- [ ] Assets is in the menu; `/assets` shows no "New asset".
- [ ] On an asset's page, Save shows "You can't change assets." and the name is unchanged after a reload.

## As Samuel, an employee

- [ ] `/assets/Asset%201` shows not found, the same as `/assets/Nothing`: he can't read assets.
- [ ] `/items/<reference>` of an item he can read opens it.

## At a phone width (390 px)

- [ ] The menu strip has Assets.
- [ ] On `/assets`, "New asset" sits right of the title, or below it when the title leaves no room.
- [ ] On an asset's page, Details shows above the items.
- [ ] Nothing scrolls sideways.
