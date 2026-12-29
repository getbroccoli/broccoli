# Documents

An employee's or the company's documents: the files a company keeps about someone or about everyone, such as their contract or the handbook, in the document categories the company chose, or in folders alone when it chose none. The `document` permission object decides who changes them, each file's visibility who besides HR reads it, and every change is a line in the employee's history or, for a company document, in its own.

## Main flow

Ben, an admin, adds "Ana Silva contract.pdf" to Ana's Contract.

1. He sends the file as the raw body of `POST /api/documents?employeeId=<Ana>&category=contract&fileName=Ana+Silva+contract.pdf`, after the route has checked the session, the create grant, the employee and the category, but before it reads a byte.

2. One transaction stores the bytes and inserts the row, its `added_by_employee_id` the signed-in user's employee:

   ```json
   // documents
   {
     "id": "d1",
     "employee_id": "ana",
     "category": "contract",
     "name": "Ana Silva contract.pdf",
     "file_id": "f1",
     "size_bytes": 8421,
     "mime_type": "application/pdf",
     "status": null,
     "visibility": "VISIBLE_TO_HR_AND_EMPLOYEE",
     "added_by_employee_id": "ben",
     "added_at": "2026-12-10T09:00:00Z",
     "updated_at": "2026-12-10T09:00:00Z"
   }
   ```

3. The same transaction appends one line to Ana's employee history. Both fields hold the document's id as their value and readable text as their label:

   ```json
   // record_history
   {
     "record_type": "employee",
     "record_id": "ana",
     "operation": "UPDATED",
     "cause": { "kind": "EDITED_DIRECTLY" },
     "changes": [
       {
         "field": "document",
         "oldValue": null,
         "oldLabel": null,
         "newValue": "d1",
         "newLabel": "Ana Silva contract.pdf"
       },
       {
         "field": "documentCategory",
         "oldValue": null,
         "oldLabel": null,
         "newValue": "d1",
         "newLabel": "Contract"
       }
     ]
   }
   ```

4. It answers `201` with `{ "document": { "id": "d1", "employeeId": "ana", "category": "contract", "name": "Ana Silva contract.pdf", "sizeBytes": 8421, "mimeType": "application/pdf", "addedAt": "2026-12-10T09:00:00Z" } }`. `Employee.documents` then lists it under Contract, `GET /api/documents/d1` serves its bytes, and `Query.documentList` lists it for whoever reads other employees' documents in that category.

Renaming, moving and deleting each change the row and append one line to the employee's history; a delete drops the row and its bytes together.

## Setting documents up

A new company has no document category, and nobody can add a document before it has one. `Query.documentSetup` says so; a holder of `documents.MANAGE_CATEGORIES` who is not acting as someone sets it up once, either way:

```json
// setUpWithoutCategories: folders and labels only
[
  { "key": "general_company", "name": "Company files", "visibility": "VISIBLE_TO_EVERYONE" },
  {
    "key": "general_employee",
    "name": "Employee files",
    "visibility": "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER"
  }
]
// setUpWithCategories: the suggestions chosen, and the company's own
[
  { "key": "contract", "name": "Contract", "visibility": "VISIBLE_TO_HR_AND_EMPLOYEE" },
  { "key": "custom.0193f5e2-…", "name": "Visa letters", "visibility": "VISIBLE_TO_HR_ONLY" }
]
```

- "Set up" means at least one category exists; there is no setting for it. A second setup answers `CONFLICT`.
- The two general categories are ordinary rows. While a kind holds only its general one, the app hides the category and shows its folders at the top; adding another category in Settings shows both, and until then the general one cannot be deleted.
- Suggestions keep the keys the built-in grants name, such as `contract`. Setup accepts one edit per selected key in `suggestionEdits`. It keeps the original kind and order and checks who loses access when an edit makes it Sensitive.

## Who sees a file

`documents.visibility` holds who reads an employee's file besides HR, which is whoever reads its category on `all`: nobody, the employee, their direct manager, or both.

- **Start**: an upload takes its category's visibility unless `visibility` names another. Changing the category's later leaves its files as they are, and so does moving a file.
- **Change**: `setDocumentVisibility`, for whoever updates the category's documents on `all`. While the company keeps no categories nobody chooses per file, and `canChooseVisibility` is false.
- **Read**: a visibility replaces every read grant narrower than `all`, so `document.read.reports` does not widen a file shared with HR only. Null leaves the file to the grants, as every document added before visibilities has it.
- **Company documents** store none: their category's applies at once, everyone or HR only.
- **Acting as someone** reads no file shared with that person.
- **Sensitive** stays on the category: only a grant naming it is HR there.

## Labels

A document carries core's shared labels. Whoever reads it sees them, whoever may update it changes them, and lists filter by them. A label never changes who reads a file.

## Company documents

A company document is a row with no `employee_id`, in a `COMPANY_DOCUMENTS` category, such as Policies or Handbook. Priya adds "Employee handbook.pdf" as the raw body of `POST /api/documents?category=handbook&fileName=Employee+handbook.pdf`, without `employeeId`; the row's `employee_id` is null, and `Query.companyDocuments` lists it under Handbook for every employee.

- Read: a company document's subject is `"public"`, which every non-empty read scope holds. A read grant reaches one when it reaches its category, whatever its scope; a grant narrowed with `onlyRecords` reaches only the company categories it names. `document.read.self` names Policies and Handbook, `document.read.reports` neither, and Admin's grants reach them. A category with a visibility is read by everyone or by HR only, whatever `self` names.
- Write: no write scope holds `"public"` except `all`, so only a create, update or delete grant on `all` reaching the category adds, renames, moves or deletes one. Acting as someone drops their `self` grants, so an admin acting as Ana reads no company document, while acting as an admin still reads them.
- Kinds never mix: an add or move naming a category of the other kind is `INVALID_INPUT` on `category` with `unknown_category`.
- Never in a person's lists: `Query.documentList` and `Employee.documents` hold no company document, and the People tab's pages and category filter skip it, whatever the caller's grants.
- History: the fields go on the document's own record (`record_type document`, `record_id` its id), the same `document` and `documentCategory` fields, so `Document.history` shows them and no person's history holds them.

## Folders

A category holds folders, and a folder holds documents and other folders, to any depth. Ana's Training folders are hers alone; a company category's folders are shared by everyone.

- **Access**: a folder takes its category's access for its subject, the employee or `"public"`: create to make one, update to rename or move it, delete to delete it. Lists show who may add or update documents there every folder; who only reads sees the folders above the files they may open, because a name such as Disciplinary would give away the private files in it. A folder the caller may not read answers `NOT_FOUND`, as a document does. No permission is new.
- **Names**: 1 to 100 characters, unique among the folders beside it ignoring case and outer spaces (`INVALID_INPUT` on `name`, `taken`).
- **Place**: a parent, a document's folder or a move's target must be a folder of the same category and subject (`INVALID_INPUT` on `parentId` or `folderId`, `invalid_folder`); a folder never moves into itself or below itself.
- **Delete**: only an empty folder; one holding a document or a folder answers `CONFLICT`, the foreign keys the backstop. Deleting a category with only empty folders deletes them with it.
- **Documents**: `documents.folder_id` is null at the category's top level. An upload names its folder with `folderId`, checked before the body; `moveDocument` takes `folderId` with its category.
- **Lists**: each category of `Employee.documents` and `Query.companyDocuments` holds every document and folder the caller sees in it, nested ones too, with the caller's `canAdd`; `DocumentList.people` lists the people whose documents the caller reads, their counts and newest time, those without documents too.

Making, renaming, moving and deleting a folder is one info line with its id, category and employee, and changes no record's history.

## What it owns

- **`document_categories`**: a key, which stays stable because grants name it later; a unique name; `kind`, `EMPLOYEE_DOCUMENTS` or `COMPANY_DOCUMENTS`; `sensitive`; `approval_process_key`, null, `manager_approval` or `owner_approval`; and a `position`. `visibility` is who sees a company category's files or what new employee files start with, null for the grants. The setup adds the first ones; a company that kept documents before it could choose has the eleven an earlier release seeded, without a visibility.
- **`document_folders`**: a category, the employee or nothing for a company folder, a parent or nothing at the top level, a name, and created and updated times. A category's delete cascades to its folders, an employee's to theirs; a parent with children or documents refuses its delete.
- **`documents`**: the employee it is about, nothing for a company document, its category, its folder, its name, its `file_id` into core's `files`, its size and MIME type, its status, its visibility, who added it, and its added and updated times. `employee_id` is null for company documents; `on delete restrict` refuses deleting an employee who still has documents. `name` and `mime_type` stay on the row, so lists never read the bytes.
- **The `document` record type**: its subject is the employee it is about, or `"public"` for a company document; only `name` and `category` are editable.
- **The `document` permission object**: Admin holds `document.manage.all` on every category and `document.manage.sensitive` on the sensitive ones; Employee holds `document.read.self` and `document.read.reports`, each narrowed to the categories it names. It is kept out of the permission catalog, so no custom profile can hold it. Every read and write asks the document's category and its subject together, an employee or `"public"`.
- **The file rules**: PDF, PNG, JPEG, HEIC, DOCX, XLSX and TXT, up to 10 MB, with the extension and, for PDF, PNG and JPEG, the first bytes checked. Only PDF, PNG and JPEG open inline; HEIC and the rest download. Files are stored and read through `core/files`.

## Routes

- `POST /api/documents?employeeId=<uuid>&category=<key>&fileName=<file name>&name=<document name>&folderId=<uuid>&visibility=<visibility>`: signed in, 120 uploads a minute, the create grant in scope of the employee, the employee's existence, an employee category, the folder of that category and employee when named, then the size, the body, the file checks and the name, and one transaction. Without `employeeId` it adds a company document, which must name a company category and passes the create check for `"public"` instead. `name` defaults to the file's own, `visibility` to the category's; naming one needs the right to choose it. Refusals are `{ error, code, field? }`; nothing is cached.
- `GET /api/documents/:documentId`: signed in, read reach for the category and the subject stored on the document, an employee or `"public"`, never an employee id from the URL. A PDF, PNG or JPEG is served `inline` under `default-src 'none'; sandbox; frame-ancestors 'self'`; everything else is an attachment. Every header is `private, no-store`. An unknown, malformed, deleted or unreadable document answers the same 404.

## History

The fields go on the employee's record, or the company document's own record, one line per change, all `UPDATED` and `EDITED_DIRECTLY`:

- add sets `document` and `documentCategory` from null, their labels the name and the category's name;
- rename sets `document`'s labels to the old and new name;
- rename to the same name writes nothing;
- move sets `documentCategory`'s labels to the old and new category when it changes, and `documentFolder`'s to the old and new folder's path in the category (`2026 › Q1`, its own name alone in a sensitive category) when that changes; the top level is named by its category, the old folder is left out after a category change, and a move to another category's top level changes the category alone;
- a change of who sees it sets `documentVisibility`, whose labels hold the visibilities' own values, which the app words;
- a move and a change of who sees it also keep `document` with the document's name on both sides, so the line says which document it is; `records.changed` leaves such an unchanged field out;
- delete clears both, their old labels kept, and the line names the signed-in user as author.

A history page leaves out every line about a document its reader may not read, so nothing says that such a document exists. After a delete nobody but the owner and Broccoli itself reads it, so only they still see its lines, an ordinary document's too. One who may not update every ordinary document of the person's, or of the company's, sees `documentFolder` hidden, since a move may name a folder they do not see, and gets no live message for a move within a category.

## Settings → Documents

The page at `/settings/documents` lists both kinds' categories by position, with the profiles whose read grants reach each one and its document count, and lets a holder of `documents.MANAGE_CATEGORIES` manage them. Admin and the owner hold the operation, and a custom profile gets it from the permission editor. A holder with no other settings operation sees Settings with that page alone, and none of it while acting, when every operation of the page refuses the caller.

- **New category**: at the end of its kind, ordinary or sensitive, with its visibility, under a key `custom.<id>` that never changes. No built-in grant names such a key, so a sensitive one is reached by the owner alone until a profile names it, and creating one, here or in the setup, is refused until the caller confirmed every profile that would have reached it.
- **Who can see it** changes a company category's files at once, and only new files of an employee one.
- **Names** are unique across both kinds ignoring case and outer spaces, NFC, 1 to 100 characters and free of control characters.
- **Reorder** sends every key of the kind in the new order; one left out or added is refused as changed, the kind's rows locked meanwhile.
- **Sensitive** narrows reach at once on every read path, since each request reads the categories, and a category no grant names reaches only the owner; files shared with the employee, their manager or everyone stay shared. Turning a category sensitive asks first: the change is refused until it carries the key of every profile that would lose the category. Turning it ordinary asks first too: the change carries the profile keys the caller saw as gaining it and is refused when they differ.
- **Delete** is refused while the category holds a document in any status, with the row locked inside the transaction and the documents foreign key the backstop. Its folders, empty by then, go with it. The last category beside the general one also stays while the general category, or a file in it, is shared otherwise than without categories, since that access could not be changed afterwards. Grants naming a deleted key reach nothing, and a key is never reused.
- Document counts include every status, whatever the holder's own reach.

Every change is one info line naming the category's key or the kind and how many changed, and every refusal one warn line with its reason; a category's name never reaches a log.

## Later slices

- Approvals plug into `documents.status` and `document_categories.approval_process_key`, which this slice stores and reads nowhere.
- No agent tool reads documents, and no document reaches search, import, demo data or a sandbox seed.
