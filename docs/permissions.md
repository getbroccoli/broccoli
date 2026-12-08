# Permissions

Who may do what in Broccoli. Use cases ask their security context; nothing else decides. The rules live in `packages/sdk/src/security`, and the profiles assigned to users are stored by `packages/api/src/core/security`.

## Primitives

- **Permission profile** (`EMPLOYEE`, `ADMIN`, `OWNER`, and module profiles such as `acme.example.COORDINATOR`): a named list of grants and operations, named by a plain string key everywhere (GraphQL, database, history). Every signed-in user has `EMPLOYEE` and any number of others; their rights are the union.
- **Object** (`employee`, `working_pattern`, `terms`, `process_run`): a kind of record permissions apply to. A working pattern's subject is the person who works it; terms are about nobody; a process run's subject is the person it is about.
- **Action** (`create`, `read`, `update`, `delete`, `act_as`): what can be done to one record of an object; `act_as` uses Broccoli as that employee (see [Acting as](#acting-as)).
- **Subject**: whom a record is about, which scopes are measured against. An employee is their own subject; a time off request's subject is the requester. A record about nobody is **public**: every read grant on its object reaches it, whatever its scope, and only grants on `all` write it. Subjects are employees today; a later kind, such as a legal entity, is fixed in core and resolved where scopes resolve, without changing a contract.
- **Scope** (`self`, `direct_reports`, `all_reports`, `managers`, `all`): which subjects a grant reaches, relative to the caller's employee: the caller, people they manage directly, everyone below them in the reporting line, everyone above them in it, or everyone. Neither report scope includes the caller.
- **Grant** (`{ key, object, actions, scope, fields?, sensitiveFields? }`): actions on one object within one scope. `fields` limits the write actions; `"*"` means every ordinary editable field, but on `self` and `managers` never the reporting line (`managerId`) or the invite address (`email`). `sensitiveFields` names the sensitive custom fields the grant reaches: `read` reads them, `update` writes them; `"*"` never reaches one. `key` is stable, so later stored changes can name a built-in grant.
- **Operation** (`MANAGE_WORKSPACE`, `RESET_WORKSPACE`, `DEVELOP_MODULES`, `MANAGE_PERMISSIONS`): something done outside any record. `MANAGE_PERMISSIONS` edits custom profiles and gives any profile to a person, themselves included.

## Profiles

- `EMPLOYEE`: employee read on `all`; employee update on `self` (first name, last name, photo); employee update on `all_reports` (first name, last name, photo, job title); employee act as on `direct_reports`; working pattern read on `self` and `all_reports`; time off read on `self` and `all_reports`, and create on `self`, which write modes classify as needing approval: employees preview their own time off, request it, and book it straight away only for a type nobody approves (such as Sickness); time off delete on `self`, which time off narrows to what the person asked for or booked themselves: a waiting request at any time, approved time off before its first day. So `RecordAccess.canDelete` is only the grant, and `TimeOff.canCancel` the answer. No operations.
- `ADMIN`: create, read, update and delete on `all` for every object, every ordinary field, and act as on `all` employees; `MANAGE_WORKSPACE`, which also covers working patterns and the working pattern of each set of terms; `MANAGE_PERMISSIONS`, which edits custom profiles and gives them. The start adds every action on `all` (`<object>.manage.all`, every ordinary field) for each object a loaded module owns, so a module never grants Admin its own objects.
- `OWNER`: Admin's grants and operations, shared in code rather than linked, plus `RESET_WORKSPACE` and `DEVELOP_MODULES`, which starts and opens sandboxes. A release that changes Admin's definition changes both; an admin's stored edits to the Admin profile, once the profile editor exists, will not reach the owner.

## Module grants

A module adds grants to the built-in profiles in its manifest, as `permissions.grants` (lists of grants by profile, `{ EMPLOYEE: [...] }`) or as root `grants` (each a grant with the `profile` it joins), and never edits core's. The start reads both as one list. The start assembles the profiles once from the build's modules, so a module left out of the build adds none, and refuses, naming the module and grant:

- a profile that does not exist;
- a key outside the module's `<module id>.` prefix, or one the profile, Admin or the owner already has;
- `fields` or `sensitiveFields` naming anything but the module's own custom fields, `"*"` included;
- `sensitiveFields` with `update` but not `read`, so whoever writes a sensitive field reads it too;
- an action and scope the profile's built-in grants on that object do not already reach (`all` reaches every scope, `all_reports` also `direct_reports`), so a module never gives employees writes on everyone. A module's own objects, named `<module id>.<name>` (`acme.example.item`), are exempt: it owns them, and no built-in grant holds anything on them.

`OWNER` holds the assembled Admin grants plus the grants modules add to `OWNER` itself.

## Module profiles

A module declares its own profiles in `permissions.profiles`: `{ key, label, description, grants }`, such as `acme.example.COORDINATOR`, "Coordinator", "Coordinates all items.". It grants read and update on every item and read on every asset. Admins give them where they give Admin, the person's Permissions and the invite, which list them after Admin with their description; they add up with every other profile held. The start refuses, naming the module and profile:

- a key that is not `<module id>.<NAME>`, `NAME` in capitals, or a key declared twice;
- an `operations` property: only built-in profiles hold operations;
- a label, description or grant of the wrong shape;
- a grant keyed outside the module or twice in the profile, or naming any object but one of the module's own record types' objects: never core's, never another module's.

A module that is off adds no profile: a profile it declared stays stored for whoever holds it or an open invite gives, counts for nothing, shows nowhere, can't be given and stays through edits to the person's other profiles and through a new invite; turning the module back on restores it. Acting as compares only loaded profiles. Switching a module off on a database in use is otherwise [not supported yet](architecture.md#1-shape-of-the-system).

## Custom profiles

- An admin holding `MANAGE_PERMISSIONS` creates one in Settings › Permissions: a label, unique among profiles, a description, and the grants it gives. The same operation gives any profile from a person's panel, themselves included; without it Settings shows no Permissions entry and a person's panel does not edit their Permissions.
- A profile's **Who has it** tab lists the people who hold it, each with who gave it and when, and searches them. **Give to people** gives it to one person at a time from there, and **Remove** takes it from a holder. Employee and Owner show one line instead: everyone has Employee, and only the owner has Owner.
- Giving from People adds the ticked profiles to everyone selected and keeps the profiles each already holds. The owner is skipped. Someone who hasn't joined gets them on their open invite when the invite's address is still their current one; otherwise they are skipped as not invited yet and get them when invited.
- A custom profile is stored in `permission_profiles` under a key `custom.<id>` that never changes; its label and description stay editable. Its grants are its effective grants, and it holds no operations. Its key, like any other profile's, is what the person's `user_permission_profiles` rows store. Renaming changes only the label: the key and the holders stay. A stored profile switched off keeps its grants and holders, shows as **Deactivated** in Settings, gives its holders nothing and cannot be given.
- Every request reads the stored profiles into the build's definitions before the user's profiles are combined, so a holder gains exactly the stored grants and a person without the profile gains nothing.
- Any listed profile is duplicated from its row menu into an active custom copy of its record grants, with no operations, no holders and no link to the source: later saves on either leave the other alone, and an Admin or Owner copy gives no workspace operation. A copy of "HR" is "HR copy", then "HR copy 2" and so on while those names are taken; labels are unique among profiles, ignoring case.
- Delete is offered only for a stored custom profile, and the server refuses a built-in or module key even by a direct call. It locks the profile, counts its holders and deletes it only when the count is zero; giving a profile locks and rechecks the same keys in order, so a screen that showed zero before somebody gave it cannot delete it. A held profile is refused with "Remove it from 1 person first" or "Remove it from 2 people first". An invitation that named a deleted key still accepts, giving its remaining valid profiles and nothing for that key. Duplicating and deleting need the caller's own identity, like creating and saving.
- A profile's own history records who changed it, when and what changed in words: its name, its description or its permissions. Creating, duplicating, renaming, changing grants and deleting append a line; a save that changes nothing, or is refused, appends none. Giving and removing a profile stay in the person's own history. Who gave a profile is read from that history: the newest change that added it names its author and time, and a holder with no such line shows no giver. A deleted profile's history stays readable to an admin holding `MANAGE_PERMISSIONS` acting as themselves, and is purged with the workspace's records on Reset setup or Exit demo.
- An invite gives custom profiles like any other. Setting profiles on a send needs `MANAGE_PERMISSIONS` as well as `MANAGE_WORKSPACE`; only a holder of both sees the invite's Permissions field. A send without profiles keeps the open invite's profiles only while the invite still goes to the person's current address; a resend to a changed address gives none, and the person's history records the drop.
- The editor saves one grant per row and action group: a row's View, Delete and Act as ticks as one grant with no `fields`, naming in `sensitiveFields` the sensitive fields its View reaches. Its Add tick saves as its own grant with `create` and `fields: "*"`. Its Edit tick saves as its own grant with `update`, the ordinary fields its Edit reaches and the sensitive fields its Edit reaches. Rows are Self, Everyone, Direct reports, All reports and Everyone above them; columns are View, Add, Edit, Delete, and Act as where the object has it. A tick another row already covers in the same column shows grey and is not saved: Everyone covers every other row, All reports covers Direct reports. A row covers a cell only when it reaches every field that cell's row does, so Everyone Edit on Job title only leaves All reports Edit on Job title and Location ticked and saved.
- A ticked row whose object has fields shows **Fields**, reading "All fields" when its Edit reaches every ordinary field, or such as "2 of 9 fields", then "+ 1 sensitive" when it reaches a sensitive field. Its list shows the object's ordinary editable fields with an Edit checkbox each and their View as "Same as row", then each sensitive field with its own View and Edit. Ticking a sensitive Edit ticks its View; unticking its View unticks its Edit; ticking either ticks the row's View or Edit, and unticking the row's View or Edit clears that action's sensitive ticks. An object with no editable field, such as time off, shows no Fields button and saves its Edit as `"*"`.
- An Edit grant saves `fields: "*"` when every ordinary field is ticked, so a later ordinary field arrives, and the named list otherwise, possibly empty for a row that edits only sensitive fields. It names `read` too whenever it names a sensitive field, because whoever writes a sensitive field reads it too. An Add grant always saves `"*"`, because Add is not narrowed per field.
- Creating and saving check every grant names a known object, an action that object supports and a scope. `fields` is `"*"` or distinct names among the object's ordinary editable fields; a named list never rides on `create`, and on `self` or `managers` never names `managerId` or `email`. `sensitiveFields` holds distinct names among the object's current sensitive fields, only on a grant listing `read`. `create` is granted only on `all` (nobody is the subject of a record being created), and `act_as` is offered only on employees. A refused save lists a field error for each problem and stores nothing. A save carries the `updated_at` it loaded, and a save after someone else's is refused. Both need the caller's own identity, never while acting as someone else.

## Sensitive custom fields

A sensitive custom field is read only through read grants naming it whose scopes reach the person, or by the person themself; while someone acts as a person, neither that exception nor a `self` grant reaches the field. It is written only through update grants naming it that together reach every person written, each of them a read grant too, so a read grant never makes it editable and a writer never learns from a write what they could not read. Values and history decide per person. List queries ask `readableCustomFields(ctx, recordType, subjects)`: a field shows across many people only when it shows on each of them, and across everyone only through a grant on `all`; a list filter or sort by a hidden field is refused. Where it is hidden, history keeps the line with its values, labels and reason hidden, also a reason given while the field was sent unchanged, and a history filter ignores it.

- The profiles given to a user are stored in `user_permission_profiles` by key (`ADMIN`, module profiles and custom profiles); the application checks a key against the loaded profiles. `EMPLOYEE` is never stored: everyone has it. `OWNER` is never stored either: the instance's owner has it. Employees who never sign in have none.
- Several profiles let an admin combine roles instead of building one per combination; grants only add, so the union never conflicts.
- A manager is not a profile. Having reports gives the report-scoped grants at once; losing them takes the rights away.
- Apart from `OWNER`, which the start gives the assembled Admin grants, profiles do not extend each other: a person who needs two sets of rights holds two profiles. A module therefore adds a grant to `ADMIN` or `OWNER`, never both, as they share keys.
- `EMPLOYEE`, `ADMIN` and `OWNER` are built in: defined in code and changed by releases. Module profiles come with the build's modules.
- A custom profile reaches a sensitive field only through a grant that names it in `sensitiveFields`, chosen in the editor's field list: View reads it, Edit writes it. `"*"` never reaches one, so a field made sensitive later reaches no profile until someone names it there, and a profile saved before the field existed never widens. The list shows each sensitive field's label and name to a holder of `MANAGE_PERMISSIONS`, never its values.

## How a check resolves

For an action on a record, the caller's grants for that object that list the action and whose scope contains the record's subject are combined: allowed if any matches, and the writable fields are the union of their `fields`; on `self` and `managers`, `"*"` leaves out the reporting line and the invite address. An update that sends any other field is refused as a whole, naming each such field. For an operation, the profile holds it or not. Broccoli itself (system) passes every check; the setup holder and the owner's external agent have no profile.

`SecurityContext` answers in one call:

- `require(operation)` / `can(operation)`; `requireSetupAccess(operation)` also lets the setup holder in; `requireSystem()` for Broccoli's own work.
- `recordScope(object, action)`: the subjects the caller's grants reach, as `"none"`, `"all"` or a list; read once per request. It never refuses.
- `requireInScope(object, action, subject)` and `requireWrite(object, subjects, fields, { sensitiveFields?, directory? })`; a `directory` reads the reporting line again, such as after a lock.
- `sensitiveFieldScope(object, action, field)`: the subjects whose sensitive field the caller's grants naming it reach, shaped as `recordScope`.
- `recordAccess(object, subjects)`, which `AnyRecord.access` shows so the web app offers only what the caller may do.
- `requireEveryRecord(object, action)`: creating a record tied to nobody yet, and ids that name no record, such as a deleted one's history.

Every read takes one of three shapes:

- **Page**: the list query adds `inRecordScope(scope, subjectColumn)` before its limit, so search, order, cursor and `hasNextPage` see only records in scope. It refuses a caller with no grant (`"none"`).
- **Batch**: records loaded by id keep those whose subject `isInRecordScope`. A batch about related records, such as each employee's manager, checks both the records asked about and the records returned. Records inside another result are hidden, never refused: so are a history line's values that name a record the reader may not read, which show as hidden (`oldHidden`/`newHidden`) while the line stays.
- **Single**: `requireInScope` on the record's subject.

A write checks its write grant, and its result shows the record only when the caller may also read it; otherwise the record is null and the write still happens.

**Write modes** (`core/records`, `WriteModeService`) say how a caller may write a record: `writeModes(ctx, object, action, subjects)` answers `direct`, `request` or `refused` per subject, in one reporting-line read. Out of the caller's scope → `refused`; in scope, someone else's record → `direct`; their own record → `direct` only when their grants for the action reach everyone, as an admin's do, else `request`; Broccoli itself → `direct`. A create calls `requireCreate`, which refuses `refused` and returns `direct` or `request`, so the feature decides what a request may still do straight away (time off books one's own time off of a type nobody approves); it is only the create check, so updates and deletes keep `requireWrite` and `requireInScope` with their fixed rules. `Employee.canCreate(recordType)` shows the create mode as `ALLOWED`, `ALLOWED_WITH_APPROVAL` or `NOT_ALLOWED`; a built-in record type's permission object has its name (`TIME_OFF`, `time_off`).

**Fixed rules**, applied in the same checks: the owner's profile never changes, and the owner's employee is never deleted. The second is about the `employee` object only: the owner's other records can be deleted.

## Acting as

A signed-in user acts as another employee in their browser session (`POST /api/auth/act-as`, `ActingAsService`): every request then runs with that employee's live profiles, records and tasks, and `ctx.actor` holds the signed-in user. Whom they may act as is one rule, for the profile's menu, the start and every request while acting:

- their `act_as` grant reaches the employee: an admin anyone, a manager a direct report;
- never themselves, and never while acting already or through their connected agent;
- the employee holds no profile the signed-in user lacks, so acting never uses a profile they do not hold: a manager never acts as an admin, an admin never as the owner. Scopes such as `self` are then the employee's, so a manager may request leave as their report. Someone who never joined has only `EMPLOYEE`, so a demo owner acts as any seeded person.

Once the rule fails, such as after a reporting line change, the session stops acting. While acting, `ctx.requireOwnIdentity()` refuses what changes who can sign in or what they may do, even when the employee could: permission profiles, invites, deleting people, the connected agent, and the workspace's mail, AI and Slack credentials. Every `/api/auth` endpoint but `/get-session`, `/sign-out` and `/act-as/stop` refuses too. History names the signed-in user as change author; time off they book or request names the employee as its booker, so its own cancel rules stay the employee's.

## Recipes

- **Add an operation**: add it to `OPERATIONS` in `permissions.ts` and to the `Operation` enum in `core/graphql/schema.graphql`, give it to the profiles that hold it, and add its refusal message to `OPERATION_REFUSALS`. Use cases call `ctx.require("…")`.
- **Add an object**: add it to `PermissionObjects`, give `ADMIN` a grant over every action on `all` (a module's own objects get it at the start), give `EMPLOYEE` only what it needs, and register the record type with `permissions: { object, editableFields }` so `AnyRecord.access` works.
- **Add an action**, such as `approve`: add it to `RecordAction` and list it in the grants that allow it. No declared grant gets a new action by itself; Admin's and the owner's automatic grants on modules' own objects hold every action, the new one too.
- **Add a record type**: register it with `subjectsOf(ids)` (each existing record's subject, or `"public"`), `loadRecords(ids)` and, when a change field holds another record's id, `references` (`{ manager: "employee" }`); core then decides its history, `RecordChange.record` and `AnyRecord.access`. Its list query adds `inRecordScope(await ctx.recordScope(object, "read"), subjectColumn)`; its write results go through the read scope. Creating a record with a subject checks `requireInScope(object, "create", subject)`, or `requireCreate` when one's own record may be asked for with approval instead.
- **Offer a record type to screens**: give its registration a `port` (field descriptions, `list` and `read`); an own-reading type names its permission object on the port. `list` adds `inRecordScope` before its limit, as `listRecords` in `@broccoli/sdk/records` does for one table, and `read` keeps the records in scope. `recordTypes` shows the type to a caller with any read grant on that object, and `records` and `recordsByIds` refuse anyone else. Its person and link fields are its history `references`; startup refuses a declared reference that disagrees.
- **Add a scope**: add it to `Scope` and resolve it in `PrincipalSecurityContext.reachedBy`, the one place lists and single checks share, through `EmployeeDirectory`: the employees module answers who is above and below whom.
