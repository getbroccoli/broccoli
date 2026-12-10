# QA: an employee's documents

A manual check that an admin adds, opens, renames, moves and deletes an employee's documents, that a file over 10 MB and a refused type come back as a field error, and that nobody without the `document` grant sees or opens one. It runs on an employee's panel. Check at 1280 px, repeat the panel steps at 390 px, and save evidence for both.

## Setup

1. Start the stack and create the owner as in [QA setup](setup.md), then add Ana Silva, Ben Okafor and Priya Shah under Add employees.
2. Give Ben the Admin profile on his panel, invite all three as [Invites](invites.md) shows, and sign in as each in a browser of their own.
3. Create the sample files in an empty folder, as [sample files](#sample-files) shows.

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

## As Ben, an admin

- [ ] Ana's panel Overview shows "Documents" with "Add document" and every employee category, each "None".
- [ ] Add document: drop `Ana Silva contract.pdf`; Name fills with "Ana Silva contract.pdf"; choose Contract; Add. Toast "Document added."; it lists under Contract with size and date.
- [ ] Clicking the row opens the preview sheet; the PDF shows inline; below it "Contract" and "Added by Ben Okafor on <today>".
- [ ] DevTools Network: the PDF response has `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'self'`, `Content-Disposition: inline; …`.
- [ ] Add `large.pdf`: a field error "This file is larger than 10 MB." under File, before upload; nothing listed.
- [ ] Add `tool.exe`: "Add a PDF, PNG, JPEG, HEIC, DOCX, XLSX or TXT file." under File.
- [ ] Add `scan.pdf`: the server's "The file content does not match its type." under File.
- [ ] Add `diagram.png` to Other; it shows inline in the preview.
- [ ] Add `notes.docx`; the preview shows "This type cannot be shown here. Download it to open it." and a Download button that saves `notes.docx`.
- [ ] Rename the contract to "Contract 2026"; the row and preview update; Download of it saves "Contract 2026.pdf".
- [ ] Move it to Other; it lists under Other.
- [ ] Delete it; the confirmation names it and Ana; toast "Document deleted."; it is gone.
- [ ] Ana's History tab: lines "set Document … Document category …", "changed Document", "changed Document category", and the delete line keep "Contract 2026", "Other" and Ben as author.
- [ ] Opening the deleted document's old URL in a new tab answers 404.
- [ ] Removing Ana while she has `diagram.png` shows "Delete this employee's documents first." and keeps her.
- [ ] Firefox and Safari: the PDF and PNG preview inline (note any browser that does not).

## As Ben, at 390 px

- [ ] The section, its row menu and Add document fit without sideways scrolling.
- [ ] The dialog's file picker opens the system picker; Category and Name fit; field errors wrap.
- [ ] The preview sheet fills the width; the PDF shows (iOS Safari may show the first page only: note it) and Download is reachable.

## As Ana and Priya, who have no grant

- [ ] Ana's own panel and Priya on Ana's panel show no Documents section.
- [ ] Priya on Ana's History tab sees the document lines with "Hidden" values.

## Boundary checks over HTTP

Copy the document's id from Ben's Network tab and each browser's cookies from its DevTools; `$URL` is the address `pnpm dev` printed.

- [ ] `curl -i -b <Ana cookie> "$URL/api/documents/<id>"` answers 404 `not_found`.
- [ ] `curl -i -b <Priya cookie> "$URL/api/documents/<id>"` answers 404, with the same body.
- [ ] `curl -i "$URL/api/documents/<id>"` (no cookie) answers 401.
- [ ] Ben acts as Ana (Act as), then curl with Ben's cookie answers 404.
- [ ] `curl -i -H "Authorization: Bearer <agent token>" "$URL/api/documents/<id>"`, with a token from Settings → Agent tokens, answers 401.
- [ ] `curl -i -b <Ben cookie> "$URL/api/documents/<id>?employeeId=<Priya id>"` answers the same document; the query is ignored.
- [ ] `curl -i -b <Ana cookie> -X POST --data-binary @large.pdf "$URL/api/documents?employeeId=<Ana id>&category=contract&fileName=a.pdf"` answers 403 before the upload finishes (Ana has no create grant).
- [ ] As Ben, `category=policies` answers 400 `unknown_category`; `employeeId=<random uuid>` answers 404.
- [ ] As Ben, `fileName=a%22%3B%20filename%3Devil.pdf` uploads; the download's `Content-Disposition` is one well-formed header.
