# QA: module options

A manual check that admins change a module's settings in Settings, that a holder of a profile the module names changes them too, and that a module's refusal shows its reason, using the example module on the composed app. The example module declares a key prefix (2 to 5 capital letters, default `ISS`) and a start number (default 1) that never goes lower.

## Set up

1. Build the example package and [load it on the stock image](module-packages.md#run-a-package-on-the-stock-image) after setup as in [QA setup](setup.md). Sign in as the owner at the test server's address.
2. Add an employee with the Coordinator profile and one without it from People, and set a password for each as in [QA setup](setup.md).

## As the owner, at 1280×800

- [ ] Settings' Areas menu has **Example** after the modules' own entries; it opens `/settings/modules/acme.example` with the heading **Example**, the fields **Key prefix** (`ISS`, with "2 to 5 capital letters." under it) and **Start number** (`1`), and **Save** disabled.
- [ ] Change the key prefix to `BRO` and the start number to `400`: **Save** turns on; Save shows the toast **Settings saved.** and turns off again.
- [ ] Reload: the fields show `BRO` and `400`, and the history below the form shows one change by the owner from `ISS` to `BRO` and from `1` to `400`.
- [ ] Key prefix `bro`, Save: **Enter a value in the format described.** under Key prefix, nothing saved, no history line.
- [ ] Key prefix `BRO`, start number `399`, Save: **The start number can't go lower than 400.** as an alert under the form, nothing saved, no history line.
- [ ] Start number `4.5`, Save: **Enter a whole number.** under Start number.
- [ ] `/settings/modules/acme.other` shows the not-found page.

## At 390×844

- [ ] Scroll the Settings menu strip to **Example**: the page shows the same fields and history, a long reason or description wraps, and the page does not scroll sideways.
- [ ] Changing the key prefix and saving shows the toast and keeps the value after reload.

## As others

- [ ] As the Coordinator, the profile menu leads to Settings, which opens on **Example** with no other Areas entry and no System entries; saving a change works and its history line names the Coordinator. `/settings/terms` sends them back to **Example**.
- [ ] As the employee without the profile, `/settings` and `/settings/modules/acme.example` send them to Today.
- [ ] As the owner, acting as the employee without the profile, `/settings/modules/acme.example` sends them to Today.

## Through a connected agent

Connect an agent as in [QA: connect your agent](connect-your-agent.md).

- [ ] With read access, `list_module_options` answers the example module with both options, their values and rules; `update_module_options` is refused for its scope.
- [ ] With write access, `update_module_options` with `{ "moduleId": "acme.example", "values": { "keyPrefix": "AGT" } }` answers the new value, and Settings' history shows the change made through the owner's agent.
- [ ] A start number lower than the saved one answers the module's reason; Your agent's activity shows the call refused as its own row marked "Not allowed", with no values.

## An ordinary Broccoli

- [ ] On a start without the example package, Settings has no module entry, and `{ moduleOptions { id } }` answers an empty list.
