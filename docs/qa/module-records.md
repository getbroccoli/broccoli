# QA: a module's records through the record port

A manual check that screens' generic record queries list and read a module's records as its permission rules allow, using the example fleet module against a development stack.

## Setup

1. In `packages/server/src/modules.ts`, add the fleet to the list `optionalModules` returns: `{ definition: fleetModule, migrations: fleetMigrations }`, imported from `@broccoli/module-fleet`.
2. Start the stack on a fresh database (`pnpm dev --drop-db`) and explore the demo as in [QA setup](setup.md), so you are the demo's owner with seeded people.
3. Pick two seeded people, Sam and Ben, and note their employee ids (the People page's panel URL holds them). Add sample trucks and jobs in the development database (`docker exec <dev postgres container> psql -U broccoli -d broccoli`):

   ```sql
   insert into fleet_trucks (plate) values ('ACME 1') returning id;
   insert into fleet_jobs (reference, truck_id, driver_id, date, status) values
     ('J-1', '<truck id>', '<Sam>', '2026-12-04', 'planned'),
     ('J-2', null, '<Ben>', '2026-12-04', 'driving'),
     ('J-3', null, null, '2026-12-05', 'planned');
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

5. Afterwards, undo the change to `packages/server/src/modules.ts` and restart the stack with `pnpm dev --drop-db`.

## As the owner

- [ ] `{ recordTypes { recordType module label labelPlural titleField fields { name kind options { id label } to } } }` lists `acme.fleet.Job` and `acme.fleet.Truck`, module `acme.fleet`; Job's `truck` field links to `acme.fleet.Truck`, `status` has the options Planned, Driving and Done.
- [ ] `{ records(recordType: "acme.fleet.Job") { edges { node { id title valuesJson } } pageInfo { hasNextPage endCursor } } }` returns J-1, J-2 and J-3 in that order, each value in its stored form (`date` as `2026-12-04`, `driver` an employee id, `truck` the truck's id or null).
- [ ] `first: 2` returns J-1 and J-2 with `hasNextPage: true`; passing its `endCursor` as `after` returns J-3 only.
- [ ] `fields: ["status"]` limits `valuesJson` to `status`; `fields: ["nope"]` and `first: 101` are refused as invalid input naming the argument.
- [ ] `recordsByIds(recordType: "acme.fleet.Job", ids: [...])` with J-3's, J-1's, a made-up uuid and `"x"` returns J-3 then J-1.
- [ ] `{ recordsByIds(recordType: "acme.fleet.Truck", ids: ["<truck id>"]) { title access { canUpdate canDelete editableFields } } }` returns ACME 1, read-only.
- [ ] `recordHistory(recordType: "acme.fleet.Job", recordId: "<J-1>")` returns an empty page; `"acme.fleet.job"` and `"CONSTRUCTOR"` are refused as forbidden.
- [ ] `recordHistory(recordType: "EMPLOYEE", recordId: "<Sam>")` still returns Sam's history, and a person's History tab in the app still shows it.

## As Sam

Act as Sam from the People page ([Acting as](act-as.md)), then:

- [ ] `recordTypes` lists only `acme.fleet.Job`.
- [ ] `records(recordType: "acme.fleet.Job")` returns J-1 (his) and J-3 (no driver), not J-2.
- [ ] `recordsByIds` with all three job ids returns J-1 and J-3.
- [ ] `records(recordType: "acme.fleet.Truck")` is refused as forbidden.

## Without the fleet

- [ ] After undoing the setup change and restarting with `pnpm dev --drop-db`, `recordTypes` returns an empty list for the owner, and the app's People, Tasks and Time off pages work as before.
