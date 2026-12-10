# Documents

An employee's documents: the files a company keeps about someone, such as their contract, grouped by document category, each with a name the admin may change. The `document` permission object decides who reaches them, and every change is a line in the employee's history.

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

## What it owns

- **`document_categories`**: a key, which stays stable because grants name it later; a unique name; `kind`, `EMPLOYEE_DOCUMENTS` or `COMPANY_DOCUMENTS`; `sensitive`; `approval_process_key`, null, `manager_approval` or `owner_approval`; and a `position`. The migration seeds nine employee categories (`contract` through `other`) and two company ones (`policies`, `handbook`).
- **`documents`**: the employee it is about, its category, its name, its `file_id` into core's `files`, its size and MIME type, its status, who added it, and its added and updated times. `employee_id` is nullable for company documents; `on delete restrict` refuses deleting an employee who still has documents. `name` and `mime_type` stay on the row, so lists never read the bytes.
- **The `document` record type**: its subject is the employee it is about; only `name` and `category` are editable. A document about nobody is public, as a company document will be.
- **The `document` permission object**: Admin holds `document.manage.all` on every category and `document.manage.sensitive` on the sensitive ones; Employee holds `document.read.self` and `document.read.reports`, each narrowed to the categories it names. It is kept out of the permission catalog, so no custom profile can hold it. Every read and write asks the document's category and its employee together.
- **The file rules**: PDF, PNG, JPEG, HEIC, DOCX, XLSX and TXT, up to 10 MB, with the extension and, for PDF, PNG and JPEG, the first bytes checked. Only PDF, PNG and JPEG open inline; HEIC and the rest download. Files are stored and read through `core/files`.

## Routes

- `POST /api/documents?employeeId=<uuid>&category=<key>&fileName=<file name>&name=<document name>`: signed in, 30 uploads a minute, the create grant in scope of the employee, the employee's existence, an employee category, then the size, the body, the file checks and the name, and one transaction. `name` defaults to the file's own. Refusals are `{ error, code, field? }`; nothing is cached.
- `GET /api/documents/:documentId`: signed in, read reach for the category and the employee stored on the document, never an employee id from the URL. A PDF, PNG or JPEG is served `inline` under `default-src 'none'; sandbox; frame-ancestors 'self'`; everything else is an attachment. Every header is `private, no-store`. An unknown, malformed, deleted or unreadable document answers the same 404.

## History

The fields go on the employee's record, one line per change, all `UPDATED` and `EDITED_DIRECTLY`:

- add sets `document` and `documentCategory` from null, their labels the name and the category's name;
- rename sets `document`'s labels to the old and new name;
- move sets `documentCategory`'s labels to the old and new category;
- delete clears both, their old labels kept, and the line names the signed-in user as author.

A reader without read on the document sees the line with both values hidden; after a delete, only a read reaching every document reveals them.

## Later slices

- Settings → Documents plugs into `document_categories` and `DocumentCategory`; a company category takes a `custom.` key.
- Approvals plug into `documents.status` and `document_categories.approval_process_key`, which this slice stores and reads nowhere.
- Company documents plug into the same tables (`employee_id` null) and the same routes; this slice lists, adds and opens only `EMPLOYEE_DOCUMENTS` categories.
- No agent tool reads documents, and no document reaches search, import, demo data or a sandbox seed.
