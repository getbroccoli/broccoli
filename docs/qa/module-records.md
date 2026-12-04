# QA: a module's records through the record port

A manual check that screens' generic record queries list and read a module's records as its permission rules allow, using the example fleet module against a development stack.

## Setup

1. In `packages/server/src/modules.ts`, add the fleet to the list `optionalModules` returns: `{ definition: fleetModule, migrations: fleetMigrations }`, imported from `@broccoli/module-fleet`.
2. Start the stack on a fresh database (`pnpm dev --drop-db`) and explore the demo as in [QA setup](setup.md), so you are the demo's owner with seeded people.
3. Pick two seeded people, Samuel Adeyemi and Ben Foster, and note their employee ids (the People page's panel URL holds them). Add sample trucks and jobs in the development database (`docker exec <dev postgres container> psql -U broccoli -d broccoli`):

   ```sql
   insert into fleet_trucks (plate) values ('ACME 1') returning id;
   insert into fleet_jobs (reference, truck_id, driver_id, date, status) values
     ('J-1', '<truck id>', '<Samuel>', '2026-12-04', 'planned'),
     ('J-2', null, '<Ben>', '2026-12-04', 'driving'),
     ('J-3', null, null, '2026-12-05', 'planned'),
     ('J-4', null, '<Ben>', '2026-12-04', 'done'),
     ('J-5', null, null, null, 'planned');
   ```

4. Run the queries below in the browser's devtools console on the app's tab, as in [QA setup](setup.md#name-the-company), with `query` set to each one:

   ```js
   const query = "{ recordTypes { recordType } }";
   await (
     await fetch("/api/graphql", {
       method: "POST",
       headers: { "content-type": "application/json" },
       body: JSON.stringify({ query }),
     })
   ).json();
   ```

## As the owner

- [ ] `{ recordTypes { recordType module label labelPlural titleField fields { name kind options { id label } to filterable sortable } } }` lists `acme.fleet.Job` and `acme.fleet.Truck`, module `acme.fleet`; Job's `truck` field links to `acme.fleet.Truck`, `status` has the options Planned, Driving and Done.
- [ ] `{ records(recordType: "acme.fleet.Job") { edges { node { id title valuesJson } } pageInfo { hasNextPage endCursor } } }` returns J-1 to J-5 in that order, each value in its stored form (`date` as `2026-12-04`, `driver` an employee id, `truck` the truck's id or null).
- [ ] `first: 2` returns J-1 and J-2 with `hasNextPage: true`; passing its `endCursor` as `after` returns J-3 and J-4.
- [ ] It marks every Job field `filterable`, only `date` `sortable`, and Truck's `plate` `filterable`.
- [ ] `filter: [{field: "status", inJson: ["planned", "driving"]}, {field: "date", fromJson: "2026-12-04", toJson: "2026-12-04"}], order: {field: "date", direction: ASC}, first: 1` returns J-1; the same query with `after` set to its `endCursor` returns J-2 with `hasNextPage: false`. J-4 (done), J-3 (another day) and J-5 (no date) never appear.
- [ ] `order: {field: "date", direction: ASC}, first: 2`, repeated with only `after` changed to each `endCursor` until `hasNextPage` is false, pages J-1, J-2, J-4, J-3, J-5: J-5, without a date, comes last. The same from the start with `direction: DESC`: J-3, then J-1, J-2, J-4, and J-5 still last.
- [ ] `titleContains: "j-2"` returns J-2; `filter: [{field: "reference", contains: "%"}]` returns nothing; `filter: [{field: "date", isEmpty: true}]` returns J-5; `filter: [{field: "status", inJson: "done"}]` returns J-4.
- [ ] `filter: [{field: "nope", isEmpty: true}]` is refused as invalid input with the field error `filter.nope` `not_filterable`; `order: {field: "status", direction: ASC}` with `order.status` `not_sortable`; `filter: [{field: "date", equalsJson: "2026-02-30"}]` and `filter: [{field: "status", contains: "p"}]` with `filter.date` and `filter.status` `invalid`.
- [ ] `fields: ["status"]` limits `valuesJson` to `status`; `fields: ["nope"]` and `first: 101` are refused as invalid input naming the argument.
- [ ] `recordsByIds(recordType: "acme.fleet.Job", ids: [...])` with J-3's, J-1's, a made-up uuid and `"x"` returns J-3 then J-1.
- [ ] `{ recordsByIds(recordType: "acme.fleet.Truck", ids: ["<truck id>"]) { title access { canUpdate canDelete editableFields } } }` returns ACME 1 with `canUpdate: false` and `canDelete: true`: the owner holds every action on the fleet's objects, though nothing offers a delete.
- [ ] `recordHistory(recordType: "acme.fleet.Job", recordId: "<J-1>")` returns an empty page; `"acme.fleet.job"` and `"CONSTRUCTOR"` are refused as forbidden.
- [ ] `recordHistory(recordType: "EMPLOYEE", recordId: "<Samuel>")` still returns Samuel's history, and a person's History tab in the app still shows it.

## As Samuel

Act as Samuel from the People page ([Acting as](act-as.md)), then:

- [ ] `recordTypes` lists only `acme.fleet.Job`.
- [ ] `records(recordType: "acme.fleet.Job")` returns J-1 (his), J-3 and J-5 (no driver), not J-2 or J-4.
- [ ] `filter: [{field: "driver", isMe: true}]` returns J-1 only; `isMe: false` is refused as invalid input naming `filter.driver`.
- [ ] `recordsByIds` with J-1, J-2 and J-3's ids returns J-1 and J-3.
- [ ] `records(recordType: "acme.fleet.Truck")` is refused as forbidden.

## Module profiles

As the owner, on a joined person who isn't an admin (Ana; invite and join someone first if nobody has joined):

- [ ] `{ moduleProfiles { id label description } }` returns `acme.fleet.DISPATCHER`, Dispatcher, "Plans every truck's jobs."
- [ ] Ana's Permissions in her panel offers Admin, then Dispatcher with its description; ticking Dispatcher and saving shows "Employee, Dispatcher" and adds a history line from "Employee" to "Employee, Dispatcher".
- [ ] Signed in as Ana in a private window, `records(recordType: "acme.fleet.Job")` returns J-1, J-2 and J-3, and `records(recordType: "acme.fleet.Truck")` returns ACME 1; her own profile still changes her name and photo.
- [ ] Inviting a person who hasn't joined with Dispatcher ticked in the invite dialog's Permissions, copying the link and joining through it in a private window gives them `EMPLOYEE` and `acme.fleet.DISPATCHER` in `me { permissionProfiles }`.
- [ ] A manager without Dispatcher is not offered Act as on a direct report holding it; the owner is.

## Without the fleet

After the checks above, undo the change to `packages/server/src/modules.ts` and restart the stack with `pnpm dev`, keeping the database.

- [ ] Ana's Permissions show only Employee, `moduleProfiles` is empty, neither her Permissions nor the invite dialog offers Dispatcher, and she reads no fleet record.
- [ ] Giving Ana Admin and saving, then removing it, keeps her stored Dispatcher: with the fleet added back and the stack restarted with `pnpm dev`, her Permissions show Employee, Dispatcher again. Undo the change once more.
- [ ] After `pnpm dev --drop-db`, `recordTypes` returns an empty list for the owner, and the app's People, Tasks and Time off pages work as before.
