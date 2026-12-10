# QA: an employee's documents

A manual check that an admin adds, opens, renames, moves and deletes an employee's documents and the company's, that a person reads their own and the company's, that a manager reads only the categories their grants name, that a file over 10 MB and a refused type come back as a field error, and that nobody reaches a document their grants do not name. It runs on an employee's panel and on the Documents page. Check at 1280 px, repeat the page and panel steps at 390 px, and save evidence for both.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md), then add Ana Silva, Ben Okafor, Priya Shah and Chris Lee under Add employees.
2. On Ana's panel, set her manager to Ben; on Priya's, give her the Admin profile; Chris has no manager. Invite all four as [Invites](invites.md) shows, and sign in as each in a browser of their own.
3. Create the sample files in an empty folder, as [sample files](#sample-files) shows.
4. For the paging check, add 51 small files to Chris's Other in Priya's browser console, with Chris's id from his panel URL:

   ```js
   const body = new TextEncoder().encode("%PDF-1.7\n");
   // The server takes 30 uploads per person per minute, so this pauses after each batch of 30.
   for (let i = 1; i <= 51; i += 1) {
     const query = new URLSearchParams({
       employeeId: "<Chris id>",
       category: "other",
       fileName: `note ${i}.pdf`,
     });
     const response = await fetch(`/api/documents?${query}`, { method: "POST", body });
     if (!response.ok) throw new Error(`note ${i}: ${response.status}`);
     if (i % 30 === 0) await new Promise((resolve) => setTimeout(resolve, 60_000));
   }
   ```

## Sample files

```sh
# plan.pdf: a small one-page PDF.
python3 - <<'PY'
from pathlib import Path

stream = b"BT /F1 18 Tf 20 100 Td (Document test) Tj ET"
objects = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
]
out = bytearray(b"%PDF-1.4\n")
offsets = []
for number, body in enumerate(objects, 1):
    offsets.append(len(out))
    out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
xref = len(out)
out += b"xref\n0 " + str(len(objects) + 1).encode() + b"\n0000000000 65535 f \n"
for offset in offsets:
    out += f"{offset:010d} 00000 n \n".encode()
out += b"trailer\n<< /Size " + str(len(objects) + 1).encode() + b" /Root 1 0 R >>\nstartxref\n" + str(xref).encode() + b"\n%%EOF\n"
Path("plan.pdf").write_bytes(out)
PY

# Ana Silva contract.pdf: a copy of plan.pdf.
cp plan.pdf "Ana Silva contract.pdf"

# diagram.png: a 1x1 PNG.
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lZc9WQAAAABJRU5ErkJggg==' | base64 -d > diagram.png

# large.pdf: 12 MB, over the 10 MB limit.
head -c 12582912 /dev/zero > large.pdf

# scan.pdf: a PNG with a PDF name.
cp diagram.png scan.pdf

# tool.exe: a type documents do not take.
printf 'MZ' > tool.exe

# notes.docx: a DOCX; a ZIP header alone passes the content check.
printf 'PK\003\004' > notes.docx

# photo.heic: any HEIC photo, such as one from an iPhone, saved as photo.heic.
```

## As Priya, an admin

- [ ] Ana's panel Overview shows "Documents" with "Add document" and every employee category, each "None".
- [ ] Add document: drop `Ana Silva contract.pdf`; Name fills with "Ana Silva contract.pdf"; choose Contract; Add. Toast "Document added."; it lists under Contract with size and date.
- [ ] Clicking the row opens the preview sheet; the PDF shows inline; below it "Contract" and "Added by Priya Shah on <today>".
- [ ] DevTools Network: the PDF response has `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'self'`, `Content-Disposition: inline; …`.
- [ ] Add `large.pdf`: a field error "This file is larger than 10 MB." under File, before upload; nothing listed.
- [ ] Add `tool.exe`: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file." under File.
- [ ] Add `scan.pdf`: the server's "The file content does not match its type." under File.
- [ ] Add `diagram.png` to Other; it shows inline in the preview.
- [ ] Add `notes.docx`; the preview shows "This type cannot be shown here. Download it to open it." and a Download button that saves `notes.docx`.
- [ ] Rename the contract to "Contract 2026"; the row and preview update; Download of it saves "Contract 2026.pdf".
- [ ] Move it to Other; it lists under Other.
- [ ] Delete it; the confirmation names it and Ana; toast "Document deleted."; it is gone.
- [ ] Ana's History tab: lines "set Document … Document category …", "changed Document", "changed Document category", and the delete line keep "Contract 2026", "Other" and Priya as author.
- [ ] Opening the deleted document's old URL in a new tab answers 404.
- [ ] Removing Ana while she has `diagram.png` shows "Delete this employee's documents first." and keeps her.

Add one document to each of Ana's Contract, Payslips, Fit notes, Performance review and Disciplinary and grievance, naming them `contract.pdf`, `payslip.pdf`, `fit note.pdf`, `review.pdf` and `warning.pdf`, and the same five to Chris's, each from `plan.pdf`.

## As Ana, whose grants read her own file

- [ ] Every user sees **Documents** in the sidebar, after People.
- [ ] `/documents` shows only **My documents**. It lists Contract, Payslips, Fit notes, Performance review and Other with her files, and Certificates and training with "None". No Disciplinary and grievance, Right to work or Identity category shows, and there is no Add document.
- [ ] `/documents?tab=people` falls back to Company, the first tab: she has no People tab.
- [ ] Previewing her payslip shows it; her rows have no menu, because she may not change a document.
- [ ] Her own panel's Overview shows the same Documents section, with no Add document and no row menu.

## As Ben, Ana's manager

- [ ] `/documents` shows My documents, empty, and People.
- [ ] People lists Ana's performance review and nothing of Chris. The Category filter offers only Certificates and training and Performance review, no Fit notes.
- [ ] Searching "payslip" lists nothing.
- [ ] Previewing Ana's performance review opens it; its row has no menu, because Ben may not change a document.
- [ ] On Ana's panel, Documents shows Certificates and training ("None") and Performance review only. Chris's panel has no Documents section.
- [ ] Ana's History tab shows the Fit notes and Disciplinary and grievance lines with Hidden values, and the Performance review line with its name.

## As Priya, the People tab

- [ ] People lists every document, Fit notes and Disciplinary and grievance included; filtering by Fit notes and searching "contract" narrow the list.
- [ ] Next page and First page page through Chris's 51 notes.
- [ ] Previewing, renaming, moving and deleting from People work: rename Chris's performance review, move it to Other and delete one of his notes; the list updates each time.

## As Priya, the Company tab

- [ ] Documents shows **Company** first, with Policies and Handbook, both "None", and Add document.
- [ ] Add document: drop `Employee handbook.pdf`; Name fills with "Employee handbook.pdf"; choose Handbook; Add. Toast "Document added."; it lists at the top of Handbook with size and date.
- [ ] Previewing it shows the PDF inline, with "Handbook" and "Added by Priya Shah on <today>".
- [ ] DevTools Network: the file's response has `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` and `Content-Disposition: inline; …`.

## As Ana, the Company tab

- [ ] `/documents` shows **Company** first, then My documents. Handbook lists "Employee handbook.pdf"; Policies is empty.
- [ ] There is no Add document and no row menu, because she may only read it.
- [ ] Clicking the row opens the preview; the PDF shows inline. Download saves "Employee handbook.pdf".
- [ ] Her own panel's Documents section has no handbook.

## As Priya, the company document

- [ ] Rename it "Handbook 2027"; move it to Policies, then back to Handbook; each change shows without a reload.
- [ ] Open its history from the preview, if offered: added, renamed, moved, moved.
- [ ] Ana's panel Overview has no handbook; Documents → People lists no handbook, with and without a search or the category filter; Ana's History tab has no handbook line.
- [ ] Delete it; the confirmation names no employee; toast "Document deleted."; Ana's Company tab is empty after a reload, and its old URL answers 404.

## At 390 px

- [ ] The Documents page's tabs, filters and table fit without sideways scrolling, and the preview sheet is full width.
- [ ] On an employee's panel at 390 px, the Documents section, its row menu and Add document fit without sideways scrolling.
- [ ] The dialog's file picker opens the system picker; Category and Name fit; field errors wrap.
- [ ] The preview sheet fills the width; the PDF shows (iOS Safari may show the first page only: note it) and Download is reachable.
- [ ] Repeat the Company tab's add, open and delete at 390 px: the tabs fit or scroll and the category cards stack.
- [ ] On the Company tab at 390 px, Add document and the row menu stay reachable, and the preview opens full width.

## Boundary checks over HTTP

Copy each document's id from the Network tab and each browser's cookie from its DevTools; `$URL` is the address `pnpm dev` printed, and `not-a-document` stands for a malformed id.

- [ ] `curl -i -b <Ana cookie> "$URL/api/documents/<Ana payslip id>"` answers 200.
- [ ] `curl -i -b <Ana cookie> "$URL/api/documents/<Ana warning id>"` answers 404 `not_found`.
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/<Ana review id>"` answers 200.
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/<Ana payslip id>"` answers 404, with the same body.
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/<Ana fit note id>"` answers 404, with the same body.
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/<Chris contract id>"` answers 404, with the same body.
- [ ] `curl -i "$URL/api/documents/<Ana review id>"` (no cookie) answers 401.
- [ ] `curl -i -H "Authorization: Bearer <agent token>" "$URL/api/documents/<Ana review id>"`, with a token from Settings → Agent tokens, answers 401.
- [ ] Ben acts as Ana (Act as), then `curl -i -b <Ben cookie> "$URL/api/documents/<Ana payslip id>"` answers 404.
- [ ] `curl -i -b <Ana cookie> -X POST --data-binary @plan.pdf "$URL/api/documents?employeeId=<Ana id>&category=fit_notes&fileName=a.pdf"` answers 403 before the upload finishes (Ana has no create grant).
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/not-a-document"` answers 404, with the same body.
- [ ] `curl -i -b <Priya cookie> "$URL/api/documents/<Ana payslip id>?employeeId=<Chris id>"` answers the same document; the query is ignored.
- [ ] As Priya, `employeeId=<Ana id>&category=policies` answers 400 `unknown_category`; `employeeId=<random uuid>&category=contract` answers 404.
- [ ] `curl -i -b <Ana cookie> -X POST --data-binary @plan.pdf "$URL/api/documents?category=handbook&fileName=a.pdf"` answers 403 before the upload finishes (Ana has no create grant).
- [ ] `curl -i -b <Priya cookie> -X POST --data-binary @plan.pdf "$URL/api/documents?category=contract&fileName=a.pdf"` (no `employeeId`) answers 400 `unknown_category`.
- [ ] `curl -i -b <Priya cookie> -X POST --data-binary @plan.pdf "$URL/api/documents?employeeId=<Ana id>&category=handbook&fileName=a.pdf"` answers 400 `unknown_category`.
- [ ] `curl -i -b <Ana cookie> "$URL/api/documents/<handbook id>"` answers 200; with no cookie 401; with Ben acting as Ana 404; with an agent-token bearer 401.
- [ ] As Priya, `fileName=a%22%3B%20filename%3Devil.pdf` uploads; the download's `Content-Disposition` is one well-formed header.

## Boundary checks over GraphQL

Post each query to `/api/graphql` with a cookie, as [QA setup](setup.md#name-the-company) does on the app's tab.

- [ ] As Ben, `{ documentList { categories { key } documents(first: 1) { edges { node { id category { key } } } pageInfo { hasNextPage } } } }` holds only `certificates` and `performance_review` keys; paging with `after` never shows a payslip.
- [ ] As Ana, `{ documentList { categories { key } } }` answers `{ "data": { "documentList": null } }`.
- [ ] As Ben, `{ documentList { documents(filter: { category: "fit_notes" }) { edges { node { id } } } } }` has no edges.
- [ ] As Ben, `{ employee(id: "<Ana id>") { history(first: 50) { edges { node { changes { field oldHidden newHidden } } } } } }`: the fit note's `document` and `documentCategory` changes are hidden, the performance review's are not.
- [ ] As Ben, `{ recordHistory(recordType: "DOCUMENT", recordId: "<Ana fit note id>") { edges { node { id } } } }` answers `FORBIDDEN`.
- [ ] As Ben, `{ employee(id: "<Ana id>") { documents { categories { documents { name access { canUpdate canDelete } } } } } }` gives the performance review `canUpdate: false` and `canDelete: false`.
- [ ] As Ana, `mutation { documents { renameDocument(input: { id: "<handbook id>", name: "x" }) { document { id } } } }` answers a top-level `FORBIDDEN`; `moveDocument(input: { id: "<handbook id>", category: "policies" })` and `deleteDocument(input: { id: "<handbook id>" })` answer it too.
- [ ] As Ana, `{ companyDocuments { canAdd categories { category { key name } documents { name employee { id } access { canUpdate canDelete } } } } }` gives `canAdd: false`, categories `policies` and `handbook`, and the handbook with `employee: null`, `canUpdate: false` and `canDelete: false`.
