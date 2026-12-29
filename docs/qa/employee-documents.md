# QA: an employee's documents

A manual check that an admin adds, opens, renames, moves and deletes an employee's documents and the company's, browses them as folders and makes subfolders, that a person reads their own and the company's, that a manager reads only the categories their grants name, that a file over 10 MB and a refused type come back as a field error, and that nobody reaches a document their grants do not name, and that a profile holding only the categories operation manages document categories. It runs on an employee's panel, on the Documents page and in Settings → Documents. Check at 1280 px, repeat the page and panel steps at 390 px, and save evidence for both.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md), then add Ana Silva, Ben Okafor, Priya Shah and Chris Lee under Add employees.
2. On Ana's panel, set her manager to Ben; on Priya's, give her the Admin profile; Chris has no manager. Invite all four as [Invites](invites.md) shows, and sign in as each in a browser of their own.
3. Create the sample files in an empty folder, as [sample files](#sample-files) shows.
4. Set documents up with every category, as [Setting up](#setting-up) shows.
5. For the paging check, add 51 small files to Chris's Certificates and training in Priya's browser console, with Chris's id from his panel URL:

   ```js
   const body = new TextEncoder().encode("%PDF-1.7\n");
   for (let i = 1; i <= 51; i += 1) {
     const query = new URLSearchParams({
       employeeId: "<Chris id>",
       category: "certificates",
       fileName: `note ${i}.pdf`,
     });
     const response = await fetch(`/api/documents?${query}`, { method: "POST", body });
     if (!response.ok) throw new Error(`note ${i}: ${response.status}`);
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
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC' | base64 -d > diagram.png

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

## Setting up

A new workspace has no document category. The Simple check needs a workspace of its own.

- [ ] As Ana, `/documents` says "Documents aren’t set up yet" and "An admin needs to set them up first."; nothing offers the setup.
- [ ] As Priya, Documents stays selected in the app navigation. Setup opens in the main area with Simple chosen and With categories beside it. Set up later returns to the app, and Documents opens the setup again.
- [ ] With categories, Continue: company and employee categories side by side, none ticked, Set up documents disabled until one is.
- [ ] Edit Contract with the pencil. Check that The employee starts ticked. Tick Their manager and Sensitive, then Save. Contract appears once, ticked, with both readers and the Sensitive label. Reopen it and restore the original settings for the checks below.
- [ ] Edit Fit notes. Sensitive starts ticked. Admin keeps explicit access, so there is no warning about Admin. Save without changes.
- [ ] Edit Policies with the pencil. Untick Everyone in the company, tick Sensitive and check the warning about Admin. Save, go Back and Continue. Policies appears once, ticked and Sensitive. Untick it to omit it, or edit it again and restore Everyone for the checks below.
- [ ] Add your own under employee categories: "Other", HR and the employee; it lists ticked. The same name again says "Another category already has this name.".
- [ ] Add your own "Visas" with Sensitive ticked: "These profiles won’t see it: Admin." shows before Add. Untick it in the list and add "Visas" again: it is listed once. Untick it.
- [ ] Tick every category but Visas and Set up documents: toast "Documents are ready", and Documents opens on the Company tab, which lists the company ones.
- [ ] In a new workspace, choose Simple and Set up documents: one step, no question about access. A person's Documents show their folders at the top with no category; Add document asks for File, Folder, Name and Labels, and says "HR, the employee and their manager" under Who can see it, or "Everyone" for the company's; All documents has no Category or Who can see it column.
- [ ] In that workspace, Settings → Documents: each kind says its files are kept in folders and who can see them, with no category to change until you add one.
- [ ] There, Ana and her manager Ben open a file added to Ana, and Chris does not; everyone opens a company file.
- [ ] There, add the category "Contracts" in Settings → Documents: Ana's folders and files stay, now under Employee files beside Contracts. Open Employee files: the breadcrumb ends with it, Back lists the categories, and a search names it under Folder.
- [ ] There, set one of Ana's files to "Only HR", then delete Contracts: the dialog says why not and what to do first, and Contracts stays. Set the file back and delete it: the folders show at the top again.

## As Priya, who can see a file

- [ ] Add document to Ana's Contract: "Who can see it" starts on "HR and the employee". Choose "Only HR"; the note adds "You changed it for this file.". Ana does not see the file.
- [ ] In that dialog, choose "Only HR" and then a folder in another category: "Only HR" stays chosen. Add labels offers no "Manage labels" there; a record's own labels do.
- [ ] In Ana's Contract, make a folder "Private" and add a file to it as "Only HR". Ana does not see the folder. Set the file to "HR and the employee": she sees both.
- [ ] Its ⋯ menu, Who can see it…: choose "HR, the employee and their manager"; Ana and Ben open it, Chris does not, and Ana's History has a "changed who can see “…” from … to …" line with the document's name and both choices in words.
- [ ] In Settings → Documents, Contract's ⋯ menu, "Who can see new files…": the dialog says files already here keep their access. Change it; the file above keeps its own, and a new one starts with the new choice.
- [ ] Ana's own ⋯ menu has no "Who can see it…", nor does a company document's.

## As Priya, labels

- [ ] Add labels on a row: search, tick one, and create "Probation"; the chips show without a reload and the preview does not open. At 390 px the row's ⋯ menu, Labels…, does the same.
- [ ] Filter… by Labels keeps the rows with it, "is empty" those without one; clearing the filters shows every row. The same works in folders, across All folders.
- [ ] Ana sees the labels of her files and cannot change them.

## As Priya, an admin

- [ ] On Ana's panel, the Documents tab shows "Add document" and every employee category as a folder row, each with 0 documents and "—" for last added; the footer counts the categories.
- [ ] Add document: drop `Ana Silva contract.pdf`; Name fills with "Ana Silva contract.pdf"; choose Contract under Folder; Add. Toast "Document added."; Contract shows 1 document, and opening it lists the file with Added by, Added on and Size.
- [ ] Clicking the row opens the preview sheet; the PDF shows inline; below it "Contract", "Added by Priya Shah on <today>" and "Who can see it: …" with the access the file has; a file left to the permission profiles has no such line.
- [ ] DevTools Network: the PDF response has `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'self'`, `Content-Disposition: inline; …`.
- [ ] Add `large.pdf`: a field error "This file is larger than 10 MB." under File, before upload; nothing listed.
- [ ] Offline in DevTools, at 1280 × 900 and at 390 × 844, choose a file and press Add: the dialog scrolls to "The document could not be added." and the buttons do not cover it.
- [ ] Add `tool.exe`: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file." under File.
- [ ] Add `scan.pdf`: the server's "The file content does not match its type." under File.
- [ ] Add `diagram.png` to Other; it shows inline in the preview.
- [ ] Add `notes.docx`; the preview shows "This type cannot be shown here. Download it to open it." and a Download button that saves `notes.docx`.
- [ ] Rename the contract to "Contract 2026"; the row and preview update; Download of it saves "Contract 2026.pdf".
- [ ] Its ⋯ menu offers Open, Download, Rename, Move to… and Delete. Move to… opens "Move “Contract 2026” to…" with a tree of the categories, Contract marked "Current folder" and the hint "Moving it doesn’t change who can see it."; choose Other; it lists in Other.
- [ ] Delete it; the confirmation names it and Ana; toast "Document deleted"; it is gone.
- [ ] Ana's History tab: as the owner, "added “Ana Silva contract.pdf” to Contract", "renamed “…” to “Contract 2026”", "moved “Contract 2026” from Contract to Other" and "deleted “Contract 2026” from Other", with Priya as author. As Priya, an admin and not the owner, the deleted document has no lines at all.
- [ ] Opening the deleted document's old URL in a new tab answers 404.
- [ ] Removing Ana while she has `diagram.png` shows "Delete this employee's documents first." and keeps her.

Add one document to each of Ana's Contract, Payslips, Fit notes, Performance review and Disciplinary and grievance, naming them `contract.pdf`, `payslip.pdf`, `fit note.pdf`, `review.pdf` and `warning.pdf`, and the same five to Chris's, each from `plan.pdf`.

## As Priya, several files

Run this in Documents → Company › Policies, with "New folder" named "Several" open. Make the files with `for i in $(seq -w 1 12); do cp plan.pdf "policy $i.pdf"; done` in a folder of their own, and delete the folder's documents between checks.

- [ ] Add documents, Choose files: the system picker takes several files at once. Pick the 12 policies: the title reads "Add documents", each file is a card with its size, the list scrolls, there is no Name, Folder reads "Several" and the button reads "Add 12 documents".
- [ ] On Ana's panel, add three files to Contract with "Only HR" and the label Signed: the note ends "You changed it for these files.", and all three show "Only HR" and Signed.
- [ ] Add more files appends to the list, and so does a drop on the dialog, also when one file is chosen. × takes a file off, and the button's count follows.
- [ ] Slow the network down in DevTools, then Add: the cards read Added, Adding… and Waiting, the button counts "Adding 2 of 12…", and Folder is disabled. The dialog closes with the toast "12 documents added", the folder lists all 12, and the Network tab shows the list read once after the last upload.
- [ ] Add again and press Stop: the current file finishes, the rest stay listed and the other button reads Close. Add sends the rest.
- [ ] Add again and close the dialog with Escape while a file is sent: that file is added, no other is sent, and the folder shows the added ones. Going back to another page while files are sent does the same. On Ana's panel, going back from Documents to Overview stops too; opening Documents again lists only the files that were not added, or no dialog when all were.
- [ ] Choose `plan.pdf`, `scan.pdf`, `large.pdf` and `tool.exe`: the last two are red with their reason, and the button reads "Add 2 documents". Add: `plan.pdf` is added, the other three stay with their reasons, and the dialog says "3 of 4 documents were not added.", offers Close and no longer offers to add them. Add `scan.pdf` alone and press Escape while it is sent: a toast says "The document was not added."
- [ ] Hold files over the table: a dashed area reads "Drop files to add them to Several"; at the top level it reads "Drop files to add them". Dropping opens the dialog with the files listed and that folder chosen, and adds nothing yet. Dragging selected text shows nothing, and neither does a file held over a document's open Rename dialog.
- [ ] As Ana, hold a file over the same table: nothing lights up, and dropping it does nothing.
- [ ] With the dialog open, take Priya's right to add company documents away as the owner, then Add several files: "You can’t change company documents." shows under Folder, nothing is added, and every file stays. Give the right back. Delete the open folder in another tab while the dialog is open: Add says "Choose a folder in this category." and adds nothing.
- [ ] More than 120 uploads in a minute: the file that hits the limit says "Too many uploads. Try again later.", no more are sent, and the rest stay listed.

## As Priya, moving and deleting several

Run this in Ana's Contract with three copies of `plan.pdf`, and give Ben one document too.

- [ ] Every document has a checkbox that shows without hovering; folders have none. Ticking one doesn't open the document, and the bar reads "1 selected" with Move and Delete.
- [ ] Tick two, then Move: "Move 2 documents to…" says "Moving them doesn’t change who can see them.", and the tree marks their folder "Current folder"; Move stays disabled until another is picked. Both land in the chosen folder and nothing stays ticked.
- [ ] Tick one of Ana's and one of Ben's, then Delete: the dialog says "These belong to Ana Silva and Ben Okafor. Everyone who can see them loses them at once. This can’t be undone." With more than three people it gives their number; with company documents only, no names. Cancel keeps both, still ticked. Delete removes them with "2 documents deleted".
- [ ] Tick three, delete one of them in another tab, then Delete: "The 3 documents are no longer in your list", as someone else removed one first.
- [ ] Tick three, one of which the server refuses to delete (simulated): the dialog changes to "2 of 3 documents deleted" with "Not deleted:", that document's name and the reason. "Try again" tries only that one; "Close" leaves it ticked.
- [ ] In People, All documents, tick one of Ana's and one of Ben's: Move is disabled with "To move, select one person’s documents."; Delete works.
- [ ] As Ana, who may only read her files and the company's, no row has a checkbox.
- [ ] At 390 px the checkboxes, the bar and both dialogs fit without sideways scrolling.

## As Priya, folders

Run this on Ana's panel after the section above.

- [ ] Open Payslips: the toolbar shows "Filter…", New folder, Add document and Sort, and the breadcrumb "Ana Silva › Payslips" sits on its own row below.
- [ ] New folder: the dialog reads "In Payslips."; name it "2026"; it lists first, before the documents, with "0 docs".
- [ ] New folder named " 2026 " again: "A folder with this name is already here." under Name; nothing is added. A name of 101 characters cannot be typed past 100.
- [ ] Open 2026, make "Q1" inside it, then Add document: Folder reads "Payslips › 2026 › Q1"; add `payslip.pdf` named "January payslip". The breadcrumb reads "Ana Silva › Payslips › 2026 › Q1"; the back arrow goes up one step.
- [ ] Move `payslip.pdf` from Payslips into 2026 with Move to…; the tree shows 2026 and Q1 indented below Payslips.
- [ ] In Payslips, search "payslip": both results list with a Folder column ("Payslips › 2026", "Payslips › 2026 › Q1") and the footer "2 results in Payslips"; the scope switch reads "In Payslips | All folders". Searching "contract" with All folders finds `contract.pdf` in Contract.
- [ ] Searching "2026" from the root lists the folder 2026 above any documents, with "Payslips" under Folder, and opens it on a click; "payslips" lists the category too. With a Labels filter on, only documents list.
- [ ] Searching "zzz" shows "Nothing matches “zzz”." and Clear search.
- [ ] In Documents, search, open a folder from the results and go Back: the search and its scope are there again, as after a reload. Another tab opens without them.
- [ ] Offline in DevTools, rename, move and delete a folder: each dialog stays open and says "The change couldn’t be saved. Try again."
- [ ] 2026's ⋯ menu: Rename to "Year 2026"; Move… shows Payslips's tree with 2026 and Q1 disabled, over the hint "A folder stays in its category."; Delete shows "Can’t delete Year 2026" with "Year 2026 holds 1 folder and 1 document. Move or delete what’s inside first." and OK.
- [ ] Empty Q1 (move January payslip to Payslips), then Delete Q1: "Delete Q1?" confirms and toasts; it is gone.
- [ ] Ana's History tab says "moved “payslip.pdf” from Payslips to 2026" for each move between folders as Priya, and "moved “payslip.pdf” to another folder" as Ana.
- [ ] As Ana, her Payslips folder shows Year 2026 and its document; she has no New folder and no folder menu.

## As Ana, whose grants read her own file

- [ ] Every user sees **Documents** in the sidebar, after People.
- [ ] `/documents` shows only **My documents**. Its folder rows are Contract, Payslips, Fit notes, Performance review and Other with a count of her files, and Certificates and training with 0. No Disciplinary and grievance, Right to work or Identity category shows, and there is no Add document.
- [ ] `/documents?tab=people` falls back to Company, the first tab: she has no People tab.
- [ ] The address Priya copies from a folder of Ana's in People opens that folder in My documents. One copied from Ben's folders does the same for Ben, who has a People tab.
- [ ] Previewing her payslip shows it; her rows' ⋯ menu offers only Open and Download, because she may not change a document.
- [ ] As Priya, Act as Ana: My documents says "Ana’s documents, and any from their team, stay private while you act as them." and lists nothing; Stop acting as.
- [ ] Her own panel's Documents tab shows the same section, with no Add document and only Open and Download in a row's ⋯ menu.

## As Ben, Ana's manager

- [ ] `/documents` shows My documents, empty, and People.
- [ ] People, By person, lists Ana with 1 document and not Chris. All documents lists Ana's performance review and nothing of Chris; its "Filter…" Category offers only Certificates and training and Performance review, no Fit notes.
- [ ] Searching "payslip" lists nothing.
- [ ] Previewing Ana's performance review opens it; its row's ⋯ menu offers only Open and Download, because Ben may not change a document.
- [ ] On Ana's panel, Documents shows the Certificates and training (0) and Performance review folders only. Chris's panel has no Documents tab.
- [ ] Ana's History tab names the performance review and has no line about the Fit notes and Disciplinary and grievance files.

## As Priya, the People tab

- [ ] People opens on By person: Person (avatar and name), Job title, Documents and Last added for Ana and Chris; searching "chris" narrows it. Clicking Ana opens her folders with the breadcrumb "People › Ana Silva" on its own row; the back arrow and "People" return to the list.
- [ ] All documents shows each file's person, category and readers; from 1440 px also Added by and Size. At 1280 px the ⋯ menu is in view without scrolling.
- [ ] All documents lists every document, Fit notes and Disciplinary and grievance included; filtering by Fit notes and searching "contract" narrow the list; searching "zzz" says "Nothing matches “zzz”." with Clear search.
- [ ] Previewing a document from All documents names its person and category below it, such as "Ana Silva · Contract"; without categories, only the person.
- [ ] In All documents, scrolling near the last row appends the 51st note once.
- [ ] Previewing, renaming, moving and deleting from People work: rename Chris's performance review, move it to Other and delete one of his notes; the list updates each time.

## As Priya, the Company tab

- [ ] Documents shows **Company** first, with the Policies and Handbook folders, both 0, and Add documents.
- [ ] Add documents: drop `Employee handbook.pdf`; Name fills with "Employee handbook.pdf"; choose Handbook under Folder; Add. Toast "Document added"; Handbook shows 1 document and lists it with size and date.
- [ ] Previewing it shows the PDF inline, with "Handbook", "Added by Priya Shah on <today>" and "Who can see it: Everyone".
- [ ] DevTools Network: the file's response has `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` and `Content-Disposition: inline; …`.

## As Ana, the Company tab

- [ ] `/documents` shows **Company** first, then My documents. The Handbook folder holds "Employee handbook.pdf"; Policies says "No documents in Policies yet.".
- [ ] There is no Add documents, and a row's ⋯ menu offers only Open and Download, because she may only read it.
- [ ] Clicking the row opens the preview; the PDF shows inline. Download saves "Employee handbook.pdf".
- [ ] Her own panel's Documents tab has no handbook.

## As Priya, the company document

- [ ] Rename it "Handbook 2027"; move it to Policies, then back to Handbook; each change shows without a reload.
- [ ] Open its history from the preview, if offered: added, renamed, moved, moved.
- [ ] Ana's panel Documents tab has no handbook; Documents → People lists no handbook, with and without a search or the category filter; Ana's History tab has no handbook line.
- [ ] Delete it; the confirmation names no employee; toast "Document deleted."; Ana's Company tab is empty after a reload, and its old URL answers 404.

## At 390 px

- [ ] The Documents page's tabs, filters and table fit without sideways scrolling, and the preview sheet is full width.
- [ ] On an employee's panel at 390 px, the tab strip scrolls to reveal Documents, and its categories, row menu and Add document fit without sideways scrolling.
- [ ] The dialog's file picker opens the system picker and takes several files; the list, its progress and both buttons fit; Category and Name fit; field errors wrap.
- [ ] The preview sheet fills the width; the PDF shows (iOS Safari may show the first page only: note it) and Download is reachable.
- [ ] Repeat the Company tab's add, open and delete at 390 px: the tabs fit or scroll, Added on and Size hide, and a line under each name shows them instead.
- [ ] On the Company tab at 390 px, Add documents and the row menu stay reachable, and the preview opens full width.

## Priya's connected agent

- [ ] Connected to read and write, as [connect your agent](connect-your-agent.md#files) does, it uploads `plan.pdf` to Ana's Review and downloads it again; `tool.exe` is refused with "The input is invalid. file: unsupported_file".
- [ ] Ana's connected agent can't download a file Ana can't open: it answers as if the file did not exist.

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
- [ ] As Ben, `{ employee(id: "<Ana id>") { history(first: 50) { edges { node { changes { field oldHidden newHidden } } } } } }`: the performance review's line is there and none is about the fit note; with `first: 1`, paging with `after` never gives an empty page.
- [ ] As Ben, `{ recordHistory(recordType: "DOCUMENT", recordId: "<Ana fit note id>") { edges { node { id } } } }` answers `FORBIDDEN`.
- [ ] As Ben, `{ employee(id: "<Ana id>") { documents { categories { documents { name access { canUpdate canDelete } } } } } }` gives the performance review `canUpdate: false` and `canDelete: false`.
- [ ] As Ana, `mutation { documents { renameDocument(input: { id: "<handbook id>", name: "x" }) { document { id } } } }` answers a top-level `FORBIDDEN`; `moveDocument(input: { id: "<handbook id>", category: "policies" })` and `deleteDocument(input: { id: "<handbook id>" })` answer it too.
- [ ] As Ana, `{ companyDocuments { canAdd categories { category { key name } documents { name employee { id } access { canUpdate canDelete } } } } }` gives `canAdd: false`, categories `policies` and `handbook`, and the handbook with `employee: null`, `canUpdate: false` and `canDelete: false`.

## Settings → Documents

Run this after the boundary checks, where Ana's Contract holds `contract.pdf` and her Payslips holds `payslip.pdf`. Priya is the admin, Ben is Ana's manager, and the owner stays signed in.

Setup:

1. As the owner, Settings › Permissions → New profile "HR", tick only the last group's "Document categories", and Save changes; the list shows HR with the coverage "Document categories".
2. On Chris's panel, tick HR beside Employee under Permissions and save, so Chris holds Employee and HR and no Admin profile.
3. In Chris's browser, open `/settings/documents`.

As Chris, who holds only the categories operation:

- [ ] The workspace menu shows Settings, and Settings shows Documents alone, with no Workspace, Permissions or Modules entries.
- [ ] The page reads "Documents" over "The categories documents belong in, and who can see each one.", with Employee documents and Company documents, a "New category" button each, and "Owner reaches every category." below them.
- [ ] Employee documents lists Contract, Right to work, Identity, Payslips, Fit notes, Certificates and training, Performance review, Disciplinary and grievance and Other. The column reads "Who can see new files" there and "Who can see it" under Company documents.
- [ ] Contract shows 1 document and "Admin · Employee: own"; Right to work shows the Sensitive badge and "Admin"; Certificates and training shows "Admin · Employee: own, all reports"; Company documents lists Policies and Handbook, each "Everyone".
- [ ] New category in Employee documents, named "Visa letters", Only HR: the toast reads "Visa letters added" and it lists last with 0 documents and "Admin".
- [ ] New category named " payslips ": "Another category already has this name." shows under Name, and nothing is added.
- [ ] New category in Employee documents with Sensitive ticked: "These profiles won’t see it: Admin." shows under it, and unticking hides it. Cancel adds nothing.
- [ ] Rename "Visa letters" from its ⋯ menu: the row reads "Visa and residence letters" and keeps its place.
- [ ] Move it up until it sits above Payslips; reloading the page keeps the order.
- [ ] As Priya, Ana's panel lists "Visa and residence letters" above Payslips.
- [ ] Contract's ⋯ menu shows Delete disabled with "Delete or move this category’s documents first.", where an empty category's Delete is enabled.
- [ ] Delete "Visa and residence letters": the dialog "Delete Visa and residence letters?" reads "It has no documents. Any empty folders in it are deleted too. This can’t be undone.", Delete toasts "Visa and residence letters deleted" and the row is gone.
- [ ] Make Payslips sensitive from its ⋯ menu: the dialog "Make Payslips sensitive?" lists "Admin · all" before anything changes; Cancel keeps it ordinary, and confirming toasts "Payslips is now sensitive.", its badge shows, and the profile line for all files reads "Owner only".
- [ ] As Priya, an admin and not the owner, Ana's panel no longer lists Payslips, the payslip's URL copied from its preview sheet answers 404 in a new tab, and Ana's History has no line about the payslip.
- [ ] As the owner, Ana's panel still lists the payslip, and as Ana her own payslip lists.
- [ ] Make Payslips ordinary: the dialog "Make Payslips ordinary?" lists "Admin · all" before anything changes; Cancel keeps it sensitive, and confirming toasts "Payslips is ordinary again." and shows it to Priya again.

At 390 px, as Chris:

- [ ] Both lists scroll sideways inside their frame, never the page, and the move buttons and the ⋯ menu stay reachable.
- [ ] The name, delete, make-sensitive and make-ordinary dialogs fit the screen and wrap their errors.

Boundary checks over GraphQL:

- [ ] Without a cookie, `{ documentCategorySettings { key } }` answers UNAUTHENTICATED.
- [ ] With Ana's cookie, `{ documentCategorySettings { key } }` answers FORBIDDEN, and `mutation { documents { createCategory(input: { name: "Ana category", kind: EMPLOYEE_DOCUMENTS }) { error { __typename } } } }` answers FORBIDDEN with no category added.
- [ ] `curl -i -H "Authorization: Bearer <agent token>" -H "content-type: application/json" "$URL/api/graphql" -d '{"query":"{ documentCategorySettings { key } }"}'`, with a token from Settings → Agent tokens, answers 401.
- [ ] As Priya, Act as Ana, then with Priya's cookie `{ documentCategorySettings { key } }` answers FORBIDDEN and Settings has no Documents entry; Stop acting as brings it back.
- [ ] Make Contract sensitive from its ⋯ menu, then with Chris's cookie `mutation { documents { setCategorySensitive(input: { key: "contract", sensitive: false }) { error { __typename ... on ConflictError { message } } } } }` answers ConflictError, and Contract stays sensitive.
- [ ] With Chris's cookie, `mutation { documents { setCategorySensitive(input: { key: "payslips", sensitive: true }) { error { __typename ... on ConflictError { message } } } } }` answers ConflictError naming Admin, and Payslips stays ordinary.
- [ ] With Chris's cookie, `mutation { documents { deleteCategory(input: { key: "contract" }) { error { __typename } } } }` answers ConflictError, and Contract stays.
- [ ] With Chris's cookie, `reorderCategories` sending every employee category key but `other`, in the order the page shows, answers ConflictError, and reloading the page shows the same order.
- [ ] With Chris's cookie, `renameCategory` with a name of 101 characters answers InvalidInputError on `name` with `too_long`.
