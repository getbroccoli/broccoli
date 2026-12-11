# Release note

The `note` you pass to `sandbox_request_review` is what Studio shows the owner under "What it adds", on the preview card and once the version is live. Write it for a manager who has not seen the code. It fits in 1,000 characters.

```
Tracks IT and office requests as numbered issues, grouped into projects.

## Key pages
- Issues: list with filters › issue (details, history)
- Projects: list › project with its issues
- Settings › Issues: number prefix

## Tables
- Issue: number, title, status, priority, assignee, due date, files
- Project: name, lead, status, target date
```

- **First paragraph:** one or two plain sentences on what the app does.
- **Key pages:** a line per page: where it is and what it holds. No route paths or component names.
- **Tables:** a line per record type with its main fields in plain words.
- **Agent tools:** if the module gives agents tools, one line "Your agent can …", without tool names.
- Leave out the version, package names and ids: the card shows the version.
- What you tested and what is left for the owner to check go in your chat reply to the owner, never in the note.

Studio shows the first paragraph as text, each `## ` line as a group label and each `- ` line as a checked item.
