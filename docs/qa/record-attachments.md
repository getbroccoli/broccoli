# QA: record attachments

A manual check that on a module record, someone who may change it attaches and deletes files, someone who may only read it previews PDFs and Markdown, someone who may not read the record gets nothing, and the record's history shows each add and delete. It runs through the example module's Item page, which keeps the default right-hand Sheet; the side panel check runs on a page whose `Attachments` element sets `preview: "side"`, such as the issue tracker module's issue Files tab, with files attached there as for the Item page. Check at 1440 px, repeat the steps at 390 px, and save evidence for both.

## Setup

1. Follow steps 1 to 3 of [module records](module-records.md#setup) on a fresh stack: hold setup, explore the demo data, create the owner, load the example package, and seed the items. Use today's London date for I-1, Samuel Adeyemi's item, and I-2, Ben Foster's, as [manual processes](manual-processes.md#setup) step 2 does.
2. Give Ana Coordinator as in [module records](module-records.md#module-profiles): add her as an employee, invite her, accept the invitation in a private window, and tick Coordinator in her Permissions. Use her session for the checks below.
3. Invite Samuel Adeyemi and Ben Foster from People and accept each invitation in a window of its own, as [invites](invites.md) does, so the Samuel and Ben checks run as each person.
4. Create the sample files in an empty folder, as [sample files](#sample-files) shows.

## Sample files

```sh
# plan.pdf: one small page. review.pdf: six pages, each a picture with a red ring and small text.
python3 - <<'PY'
import zlib
from pathlib import Path

FONT = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
CATALOG = b"<< /Type /Catalog /Pages 2 0 R >>"

def stream(body, entries=b""):
    return b"<< %s/Length %d >>\nstream\n%s\nendstream" % (entries, len(body), body)

def write_pdf(name, objects):
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    for offset in offsets:
        out += b"%010d 00000 n \n" % offset
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    Path(name).write_bytes(out)

write_pdf("plan.pdf", [
    CATALOG,
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    stream(b"BT /F1 18 Tf 20 100 Td (Attachment test) Tj ET"),
    FONT,
])

WIDTH, HEIGHT, PAGES = 960, 540, 6

def pixel(page, x, y):
    if 3600 <= (x - 600) ** 2 + (y - 300) ** 2 < 4100: return (220, 30, 30)
    if y < 40: return (40, 44, 52)
    if x < 180: return (225, 230, 238)
    if (x // 60 + y // 45 + page) % 2: return (250, 250, 250)
    return (page * 40, 140, 200 - page * 20)

pages = []
for page in range(1, PAGES + 1):
    picture = bytes(part for y in range(HEIGHT) for x in range(WIDTH) for part in pixel(page, x, y))
    text = b"q 960 0 0 540 40 60 cm /Im Do Q BT /F1 22 Tf 40 625 Td (Synthetic review, page %d of %d) Tj ET BT /F1 9 Tf 660 260 Td (Annotation %d: small text) Tj ET" % (page, PAGES, page)
    first = 3 * page + 1
    pages += [
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1040 660] /Resources << /Font << /F1 3 0 R >> /XObject << /Im %d 0 R >> >> /Contents %d 0 R >>" % (first + 2, first + 1),
        stream(text),
        stream(zlib.compress(picture), b"/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode " % (WIDTH, HEIGHT)),
    ]
kids = b" ".join(b"%d 0 R" % (3 * page + 1) for page in range(1, PAGES + 1))
write_pdf("review.pdf", [CATALOG, b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, PAGES), FONT, *pages])
PY

# diagram.png: a 1x1 PNG.
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC' | base64 -d > diagram.png

# large.pdf: 12 MB, over the 10 MB limit.
head -c 12582912 /dev/zero > large.pdf

# diagram.svg: a type the list refuses.
printf '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>\n' > diagram.svg

# scan.pdf: a PNG with a PDF name.
cp diagram.png scan.pdf

# notes.md: Markdown with a heading, list, table, safe and unsafe links, raw HTML and an external image.
cat > notes.md <<'EOF'
# Attachment notes

- First point
- **Second point**

| Name | Value |
| --- | --- |
| Row | 1 |

[Safe link](https://example.com) and [unsafe link](javascript:alert(1))

<script>alert("raw HTML")</script>

![External image](https://example.com/pixel.png)
EOF

# large.md: over the 256 KiB Markdown preview cap.
python3 - <<'PY'
from pathlib import Path

Path("large.md").write_text("# Large\n\n" + "a" * (256 * 1024 + 1))
PY
```

## As Ana, a coordinator

- [ ] Items lists I-1 and I-2. Picking I-1 opens the Item page, whose Attachments section below the item's details shows "No attachments yet" and **Add file**.
- [ ] **Add file**, choose `plan.pdf`: while it uploads, its row shows a file mark, the name, "Uploading <n>%", × to cancel and a thin bar along the bottom. Then the toast "File added" shows at the top centre, and the row shows the name over "<size> · Added by her email address on today".
- [ ] `recordHistory(recordType: "acme.example.Item", recordId: "<I-1 id>")` has one new line: operation `UPDATED`, cause `EDITED_DIRECTLY`, change `attachments` from null to `plan.pdf`, author Ana.
- [ ] **Add file**, choose `large.pdf`: the toast reads "This file is larger than 10 MB."; the list still shows only `plan.pdf`.
- [ ] **Add file**, choose `diagram.svg`: the toast reads "This file type is not accepted."; nothing is added.
- [ ] **Add file**, choose `scan.pdf`: the toast reads "The file content does not match its type."; nothing is added.
- [ ] **Add file**, choose `notes.md`, `large.md` and `diagram.png`: all three rows appear with their size and who added them.
- [ ] Picking `diagram.png` opens its preview; copy its id from the Download link's path, `/api/record-attachments/<id>`.
- [ ] Create `linked.md` with `![Diagram](attachment:<id>)` using that id and `![Unknown](attachment:00000000-0000-4000-8000-000000000000)`, then upload it: its row appears too.

## As Samuel, who may read I-1

- [ ] Items → I-1 → its Item page lists `plan.pdf`, `notes.md`, `diagram.png`, `large.md` and `linked.md` with their sizes, and no **Add file** or **Delete**.
- [ ] Clicking `plan.pdf` opens the right Sheet titled `plan.pdf` with Download and Close in its header, the PDF in a frame, and its size and who added it in the footer. Escape and Close dismiss it.
- [ ] Pressing Download saves `plan.pdf`; opening the downloaded file shows the PDF.
- [ ] In devtools, the download response's headers are `Content-Type: application/pdf`, `Content-Disposition: inline; filename="plan.pdf"`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'self'` and `Cross-Origin-Resource-Policy: same-origin`; the Download link's `download` attribute saves the file.
- [ ] The downloaded file is byte for byte `plan.pdf`: `shasum -a 256` prints the same digest for both.
- [ ] Copy the download URL for step 4.
- [ ] Clicking `notes.md` opens the Sheet with the formatted Markdown: an h2 heading, bullet list, table, and the safe link opening in a new tab with `rel="noopener noreferrer"`.
- [ ] The `javascript:` link has no `href`, the `<script>` text shows literally and no alert runs, and the external image shows as its alt text or a link with no request to `example.com` in devtools.
- [ ] With throttling on, opening `notes.md` shows "Loading preview…" while it reads, then the formatted text. Opening `large.md` shows "This Markdown file cannot be shown here. Download it to open it." with Download, and makes no request for its body.
- [ ] With the request for `notes.md` blocked in devtools, opening it shows the same unavailable message and Download.
- [ ] Clicking `linked.md` previews the record's `diagram.png` as an image; its unknown `attachment:` id shows the alt text, not an image, and the external image remains unloaded.

## As Ben, who may not read I-1

- [ ] Items lists his I-2 and never I-1.
- [ ] Opening the copied download URL answers 404, with the same body as an unknown attachment id in the same path.
- [ ] From the browser's GraphQL console request, `recordAttachments(recordType: "acme.example.Item", recordId: "<I-1 id>")` is refused as a top-level `FORBIDDEN` with "You cannot read these attachments."
- [ ] Picking I-2 shows his Item page's Attachments section with "No attachments yet" and no **Add file** or **Delete**.

## Deleting, as Ana

- [ ] On I-1's Item page, **Delete** `plan.pdf`, confirm **Delete** in the dialog: `plan.pdf` leaves the list and the other attachments stay.
- [ ] With network throttling on, start deleting one attachment and, while its request is pending, open **Delete** on another: the first completion does not dismiss the second dialog.
- [ ] With more attachments than one page holds, load more and open a file on the later page, then delete a different file: the loaded pages stay and the later-page file's preview stays open.
- [ ] Samuel's copied URL now answers 404.
- [ ] `recordHistory` for I-1 has one more line: `attachments` from `plan.pdf` to null, author Ana.

## An attachment image in Markdown, as Ana

- [ ] Opening I-1's Item page sends one `RecordAttachments` request, shared by its Notes and Attachments sections.
- [ ] Use the id of `diagram.png` already attached in Ana's checks (open its preview and copy the Download link's path, `/api/record-attachments/<id>`).
- [ ] Set I-1's notes in the Compose database to `![diagram](attachment:<id>)` with that id, as [manual processes](manual-processes.md#notes-in-markdown-as-ben) seeds notes, and reload I-1: the Notes section shows the picture.
- [ ] Change the reference to an external image, `![pixel](https://example.com/p.png)`, and reload: "pixel" shows as a link, not a picture, and devtools has no request to `example.com`.
- [ ] Put the attachment reference back, then **Delete** `diagram.png` under Attachments: the picture leaves the Notes section without reloading the page, as both read one shared query.

## Uploading an inline image in the editor

- [ ] As Ana, open Items → I-1 → Edit notes. Pick a PNG, paste a JPEG and drop a PNG into the text. Under a slow connection, each shows an uploading chip at its insertion point. Move the caret and type while a file uploads. The chip turns into the file name at its original place in the text.
- [ ] Save and reopen the item. The Notes view shows the pictures and the Attachments section lists the files. Remove one image from the text and save. Its file still appears in Attachments.
- [ ] Drop `plan.pdf` and check for the type refusal under Notes. Block the upload request and repeat with a PNG. The uploading chip leaves, the field shows the upload failure and the text stays the same.
- [ ] Check that an item without update access, a type with attachments off and a create form have no image button. Pasting an image changes none of them.

## The agent attaches a file, as Ana

- [ ] Connect an agent with write access as Ana, as [connect your agent](connect-your-agent.md) does.
- [ ] `example_attach_file` for I-1 and `plan.pdf` answers `uploadUrl`, `expiresAt` and a `command` that sends the ticket on standard input.
- [ ] Run the command from the folder that holds `plan.pdf`: it answers with the attachment.
- [ ] Back and picking I-1 again shows `plan.pdf`; `recordHistory` for I-1 names the connected agent as the change author on the add line.
- [ ] Running the command again answers 401 "This upload link has expired or was already used.", and no second file appears.
- [ ] "Attach plan.pdf to I-1" and "Download plan.pdf from I-1", asked without naming a tool, use `recordAttachments.add` and `recordAttachments.download`; an SVG is refused with "The input is invalid. file: unsupported_file".

## Acting as Samuel

- [ ] As the owner, act as Samuel from People, as [acting as](act-as.md) does. Items → I-1 shows `plan.pdf`, with no **Add file**; stop acting.

## Side preview panel

On a page whose `Attachments` element sets `preview: "side"` (the issue tracker module's issue Files tab sets this prop), add `notes.md` and `large.md` there as above, then:

- [ ] At 1440 px, with the Attachments section at least 42rem wide, the Attachments header and **Add file** stay above the list; the list is on the left and a bordered, rounded preview panel is on the right. With no file picked the panel says "Select a file to preview." in muted text.
- [ ] Picking `notes.md` updates the panel in place with its name, Download and Close, the formatted Markdown, and its size and who added it in the footer; there is no backdrop or focus trap and the page stays interactive.
- [ ] Picking `large.md` switches the panel in place and shows the unavailable message with Download; Close clears the selection and brings back the prompt. When there is another page, Show more stays under the list.
- [ ] In a 20rem page side column at 1440 px (narrower than 42rem), the inline preview stacks below the list without clipping and the file and action buttons stay reachable.
- [ ] Deleting the selected file clears the selection; changing to another record resets the selection.
- [ ] With a Markdown attachment that names an image on an unloaded page, opening it shows the image without loading the page that holds it.
- [ ] With throttling on, resizing across 64rem with a CSV or Markdown preview open keeps the preview and makes no second request for the file.
- [ ] At 390 px, picking a file opens the right Sheet with the same header, preview and footer instead, with Escape and Close dismissing it and Download reachable.

### Full screen

Add `review.pdf` and `diagram.png` there too. A browser's own Escape needs a visible browser and a real key press: a headless browser sends a simulated Escape to the page instead. The checks marked Chrome describe its PDF viewer on a computer with a mouse; another browser's viewer may fit and zoom pages its own way.

- [ ] At 1440 px, picking `review.pdf` shows **Full screen** before Download. Pressing it fills the screen with the same PDF, with **Exit full screen** and Download in the header and no Close, no download and no second request for the file. Pages 1 and 6 are readable.
- [ ] Chrome: the page is as wide as the viewer, in the panel and in full screen.
- [ ] Scroll to page 3, then **Exit full screen**: the same tab, file and page show in the panel, and focus is on **Full screen**.
- [ ] Chrome: zoom in with the PDF viewer's own button, then open and leave full screen: the zoom you chose stays.
- [ ] Open full screen again and press Escape, once with focus on the header and once after a click inside the PDF: each time one Escape leaves full screen and the file stays open.
- [ ] In a window where `matchMedia("(min-width: 64rem)").matches` is false, on a screen where it turns true in full screen, scroll to page 3 and press **Full screen** in the Sheet: full screen stays on. **Exit full screen**, and on a second try a real Escape, return to the same Sheet at page 3 with no new request for the file. The next Escape closes the Sheet.
- [ ] `diagram.png`, `notes.md` and a CSV show no **Full screen**.
- [ ] With browser full screen disabled (add `Permissions-Policy: fullscreen=()` to the page's response and reload, so `document.fullscreenEnabled` is false), **Full screen** fills the page area instead, with one more request to the same URL. **Exit full screen**, and Escape while focus is outside the PDF, return to the panel with the same file and focus on **Full screen**. After a click inside the PDF, the viewer may keep Escape to itself; **Exit full screen** stays visible and leaves.
- [ ] Still disabled, from the panel: scroll its PDF to page 2, press **Full screen**, scroll to page 3 and narrow the window below 64rem. The PDF keeps filling the page at page 3 with no new request. **Exit full screen** returns to the panel at page 2. Close it and pick the file again: it opens in the Sheet.
- [ ] Still disabled, from the Sheet: press **Full screen**, scroll to page 3 and widen the window past 64rem. The PDF keeps filling the page at page 3 with no new request. **Exit full screen** returns to the Sheet at page 3. Close it and pick the file again: it opens in the panel.

## At 390 px

- [ ] The Attachments list wraps without overflow, and a long name truncates with its full name readable.
- [ ] **Add file** opens the phone's file picker; cancelling changes nothing.
- [ ] **Delete** opens a dialog that fits the screen, its buttons are reachable by touch, and **Keep file** cancels.
- [ ] Adding `diagram.svg` shows its refusal as a toast.
- [ ] Picking `notes.md` opens the Sheet with its formatted Markdown; picking `large.md` shows the unavailable message with Download.
- [ ] Attach `review.pdf` to the item, remove any `Permissions-Policy` override, reload, and check that `document.fullscreenEnabled` is true. Picking the file shows a **Full screen** icon button and a readable file name in the Sheet. Pressing it fills the screen, **Exit full screen** stays visible, and leaving returns to the Sheet with the same file and page, with no second request for the file.
- [ ] Chrome, in that full screen: the page fits the width, and Ctrl + wheel makes small text readable. Chrome hides its zoom buttons this narrow.
- [ ] Disable browser full screen again as above and reload: **Full screen** grows the Sheet to the whole viewport and **Exit full screen** shrinks it back to the same file and page, with no second request for the file.

## Afterwards

- [ ] The API log has "Record attachment added", "Record attachment added by upload link" and "Record attachment deleted" with attachment, record type and record id, and no file name, download URL or ticket.
