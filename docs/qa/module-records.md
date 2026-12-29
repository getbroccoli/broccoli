# QA: a module's records through the record port

A manual check that screens' generic record queries list and read a module's records as its permission rules allow, using the example module on the composed app. The Item page's [record attachments](record-attachments.md) have their own check.

## Setup

1. Start the Compose services in [An ordinary Broccoli](module-packages.md#an-ordinary-broccoli) on a fresh database. Set `URL` to the published address. Use one terminal cookie jar to [hold setup](setup.md#hold-setup), [name the company](setup.md#name-the-company), [import the demo data](setup.md#skip-the-import) with `imports.startDemo`, and [create the owner](setup.md#create-the-owner).
2. Keep the same database and [load the example package](module-packages.md#run-a-package-on-the-stock-image). Sign in as the owner at the test server's address.
3. Pick two seeded people, Samuel Adeyemi and Ben Foster, and note their employee ids (the People page's panel URL holds them). Add sample assets and items in the Compose database (`docker compose -p package-qa exec postgres psql -U broccoli -d broccoli`):

   ```sql
   insert into example_assets (name) values ('Asset 1') returning id;
   insert into example_items (reference, asset_id, assignee_id, date, status) values
     ('I-1', '<asset id>', '<Samuel>', '2026-12-04', 'planned'),
     ('I-2', null, '<Ben>', '2026-12-04', 'active'),
     ('I-3', null, null, '2026-12-05', 'planned'),
     ('I-4', null, '<Ben>', '2026-12-04', 'done'),
     ('I-5', null, null, null, 'planned');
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

- [ ] `{ recordTypes { recordType module label labelPlural titleField fields { name kind options { id label } to filterable sortable searchable } } }` lists `acme.example.Item` and `acme.example.Asset`, module `acme.example`; Item's `asset` field links to `acme.example.Asset`, `status` has the options Planned, Active and Done, `notes` has kind `MARKDOWN` and `searchable: true`, and every other field has `searchable: false`.
- [ ] `{ records(recordType: "acme.example.Item") { edges { node { id title valuesJson } } pageInfo { hasNextPage endCursor } } }` returns I-1 to I-5 in that order, each value in its stored form (`date` as `2026-12-04`, `assignee` an employee id, `asset` the asset's id or null, `notes` null).
- [ ] `first: 2` returns I-1 and I-2 with `hasNextPage: true`; passing its `endCursor` as `after` returns I-3 and I-4.
- [ ] `{ records(recordType: "acme.example.Item", first: 1) { edges { node { id } } totalCount } }` returns one edge and `totalCount: 5`: the total counts every readable record matching the conditions, not just the page. Adding `filter: [{field: "status", inJson: ["planned", "active"]}]`, `titleContains: "i-2"`, `search: "…"` or a label filter lowers `totalCount` to the same records the list pages through; custom-field filters count as the list does.
- [ ] `{ records(recordType: "acme.example.Asset") { edges { node { id } } totalCount } }` returns `totalCount: null`: Asset offers no port count. `{ records(recordType: "acme.example.Item") { a: totalCount b: totalCount } }` returns the same number for both aliases; the end-to-end test `packages/server/test/e2e/moduleRecordsCount.test.ts` checks that an unselected total runs no count and aliases run one count.
- [ ] Item's fields include `notes` (Markdown), `points` (number), `done` (boolean) and `members` (people). Every Item field except `notes`, `done` and `members` is filterable. Only `date` is sortable. Asset's fields are `name` (filterable) and the numbers `pointsDone` and `pointsTotal`.
- [ ] `filter: [{field: "status", inJson: ["planned", "active"]}, {field: "date", fromJson: "2026-12-04", toJson: "2026-12-04"}], order: {field: "date", direction: ASC}, first: 1` returns I-1; the same query with `after` set to its `endCursor` returns I-2 with `hasNextPage: false`. I-4 (done), I-3 (another day) and I-5 (no date) never appear.
- [ ] `order: {field: "date", direction: ASC}, first: 2`, repeated with only `after` changed to each `endCursor` until `hasNextPage` is false, pages I-1, I-2, I-4, I-3, I-5: I-5, without a date, comes last. The same from the start with `direction: DESC`: I-3, then I-1, I-2, I-4, and I-5 still last.
- [ ] `titleContains: "i-2"` returns I-2; `filter: [{field: "reference", contains: "%"}]` returns nothing; `filter: [{field: "date", isEmpty: true}]` returns I-5; `filter: [{field: "status", inJson: "done"}]` returns I-4.
- [ ] `filter: [{field: "nope", isEmpty: true}]` is refused as invalid input with the field error `filter.nope` `not_filterable`; `order: {field: "status", direction: ASC}` with `order.status` `not_sortable`; `filter: [{field: "date", equalsJson: "2026-02-30"}]` and `filter: [{field: "status", contains: "p"}]` with `filter.date` and `filter.status` `invalid`. `filter: [{field: "notes", isEmpty: true}]` and `order: {field: "notes", direction: ASC}` are refused with `filter.notes` `not_filterable` and `order.notes` `not_sortable`.
- [ ] Set Item notes in the database: `update example_items set notes = 'Dynamic modules load without restart; see issue 12' where reference = 'I-1'`, `update example_items set notes = 'Issue 12 for Ben' where reference = 'I-2'` and `update example_items set notes = 'One module only' where reference = 'I-3'`. `records(recordType: "acme.example.Item", search: "dynamic modules")` returns I-1; `search: "module"` includes I-1 (`modules`) and I-3 (`module`), while `search: "modules"` excludes I-3; `search: "issue 12"` returns I-1 and I-2 for the owner; `%`, `_` and `\` match literally. A blank or whitespace-only search returns the normal page. Search combines with `filter`, `titleContains`, `order` and paging; `search: "dynamic"` counts only searched rows in `totalCount` and group counts. An 11-word search, a 1001-character search or one with NUL is refused with the field error `search` `invalid`, also on `recordGroups`. Custom field values never match search, and fields not marked `searchable` are not read.
- [ ] `fields: ["status"]` limits `valuesJson` to `status`; `fields: ["nope"]` and `first: 101` are refused as invalid input naming the argument.
- [ ] `recordsByIds(recordType: "acme.example.Item", ids: [...])` with I-3's, I-1's, a made-up uuid and `"x"` returns I-3 then I-1.
- [ ] `{ recordsByIds(recordType: "acme.example.Asset", ids: ["<asset id>"]) { title access { canUpdate canDelete editableFields } } }` returns Asset 1 with `canUpdate: false` and `canDelete: true`: the owner holds every action on the example module's objects, though nothing offers a delete.
- [ ] `recordHistory(recordType: "acme.example.Item", recordId: "<I-1>")` returns an empty page; `"acme.example.item"` and `"CONSTRUCTOR"` are refused as forbidden.
- [ ] `recordHistory(recordType: "EMPLOYEE", recordId: "<Samuel>")` still returns Samuel's history, and a person's History tab in the app still shows it.
- [ ] The owner's connected agent, as in [connect your agent](connect-your-agent.md#files), imports a CSV into Items with `recordImports.readFile`, `recordImports.review` and `recordImports.create`, and `recordExports.download` saves the same rows as Export in the app.

## As Samuel

Act as Samuel from the People page ([Acting as](act-as.md)), then:

- [ ] `recordTypes` lists only `acme.example.Item`.
- [ ] `records(recordType: "acme.example.Item")` returns I-1 (his), I-3 and I-5 (no assignee), not I-2 or I-4.
- [ ] With notes seeded above, `records(recordType: "acme.example.Item", search: "issue 12")` returns I-1 only, never Ben's I-2; a search on `acme.example.Asset` is still refused as forbidden.
- [ ] `{ records(recordType: "acme.example.Item") { totalCount } }` returns `totalCount: 3` for Samuel: unreadable items are never counted.
- [ ] `filter: [{field: "assignee", isMe: true}]` returns I-1 only; `isMe: false` is refused as invalid input naming `filter.assignee`.
- [ ] `recordsByIds` with I-1, I-2 and I-3's ids returns I-1 and I-3.
- [ ] `records(recordType: "acme.example.Asset")` is refused as forbidden.

## Module profiles

As the owner, create Ana as a new employee, then invite her and accept the invitation in a private browser profile. Use her joined account for the Coordinator checks.

- [ ] `{ moduleProfiles { id label description } }` returns `acme.example.COORDINATOR`, Coordinator, "Coordinates all items.", then `acme.example.ASSET_MANAGER`, Asset manager, "Adds and renames assets."
- [ ] Ana's Permissions in her panel offers Admin, then Coordinator and Asset manager with their descriptions; ticking Coordinator and saving shows "Employee, Coordinator" and adds a history line from "Employee" to "Employee, Coordinator".
- [ ] Signed in as Ana in a private window, `records(recordType: "acme.example.Item")` returns I-1 to I-5, and `records(recordType: "acme.example.Asset")` returns Asset 1; her own profile still changes her name and photo.
- [ ] The owner then shares the Item their agent imported: `mutation { appPages { call(input: { action: "acme.example.shareItem", valuesJson: { itemId: "<id>" } }) { error { __typename } } } }` returns `error: null`, and Ana, as Coordinator, can open the Item. The agent's `recordExports.download` with `fields: ["reference", "createdBy"]` names its creator "<owner's name> through their agent", as its History does for Ana; the owner's own History says "You, through your agent".
- [ ] Inviting a person who hasn't joined with Coordinator ticked in the invite dialog's Permissions, copying the link and joining through it in a private window gives them `EMPLOYEE` and `acme.example.COORDINATOR` in `me { permissionProfiles }`.
- [ ] A manager without Coordinator is not offered Act as on a direct report holding it; the owner is.

## Without the example module

After the checks above, stop the test server and start the ordinary server as in [module packages](module-packages.md#a-web-sdk-range-the-server-lacks), keeping the database.

- [ ] Ana's Permissions show only Employee, `moduleProfiles` is empty, neither her Permissions nor the invite dialog offers Coordinator, and she reads no example record.
- [ ] Giving Ana Admin and saving, then removing it, keeps her stored Coordinator: after starting the server with the example package again, her Permissions show Employee, Coordinator again. Start the ordinary server again.
- [ ] On a fresh ordinary stack, `recordTypes` returns an empty list for the owner, and the app's People, Tasks and Time off pages work as before.
