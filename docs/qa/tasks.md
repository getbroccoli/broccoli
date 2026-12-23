# QA: Tasks

A manual check of My tasks, against a development stack.

## Setup

1. Start the stack and choose "Explore the demo" as in [QA setup](setup.md). The demo's owner is Oliver Bennett, who holds the demo's tasks; the profile menu shows his name.
2. Open Tasks from the menu.

## The page

- [ ] Tasks follows Today in the menu, above People, with a count of 3.
- [ ] An owner with an account (see "Create the owner" in [QA setup](setup.md)) lands on Today (`/`) after signing in; "Tasks" in the menu opens `/tasks`.
- [ ] One table with Task, Type, From and Due. Needs you lists "Sign James Whitfield's new contract" (Due in amber, "Late, was …") then "Approve the hiring plan for next quarter", each from Priya Shah, then "Choose the venue for the summer party" from James Whitfield, each with Mark done.
- [ ] Waiting on others lists "Agree the updated expenses policy" ("With James Whitfield", from You) and "Check the laptop budget for new starters" ("With Priya Shah", from You).
- [ ] An owner who is no employee, such as one created after the demo started from a terminal, sees "You're all caught up" with a check in the table's card, no column headers, and no count. With completed tasks, a folded "Completed" with their number sits under it and opens their table.
- [ ] At phone width the table scrolls sideways in its box.

## Mark done

- [ ] Mark done on a row turns it to Done ("Done by you · <today>"), the count goes down by one and a toast says "Marked done", with no Undo. After a reload the done task sits under Completed.

## A task

- [ ] Clicking a row opens the task at `/tasks/<id>`: the asker's avatar, the title, the status, "What Priya asks" with the description and due date, "If you mark it done: Priya sees it as done in Tasks." and "Asked by Priya Shah on …".
- [ ] History lists "Broccoli asked for “…”" for a demo task; Mark done adds "You marked it done" at the top without a reload.
- [ ] A done task you hold has no "…" menu: done is final.
- [ ] On "Check the laptop budget for new starters", which you asked for, "…" offers Delete task. "Delete this task?" names Priya; Keep it leaves it, Delete task closes the panel, says "Task deleted" and the task is gone from Waiting on others.
- [ ] An unknown id, such as `/tasks/00000000-0000-4000-8000-000000000001`, says "This task is not yours to see, or it is gone."
- [ ] At phone width the panel is full screen.

## Task emails

Mailpit catches every email in development; open it from the address `pnpm dev` prints. No screen creates a task for a person who joined yet, so this uses a terminal and the development database (`docker exec <dev postgres container> psql -U broccoli -d broccoli`).

1. Start the demo from a terminal and create the owner, as in [QA setup](setup.md). Link the owner to Oliver Bennett: `update employees set user_id = (select owner_user_id from instance) where email = 'oliver.bennett@example.com'`.
2. Add Avery as "Add employees" in [QA setup](setup.md) shows, invite her from People and join from the invite in Mailpit, in a private window.

- [ ] Starting the demo sends no task email: its tasks email nobody.
- [ ] Add a process that gives the owner a task when a person is added, then add another person: within seconds Oliver gets "New task: Prepare a desk and laptop for …" from Acme Corp, with the description, "Due …", Open task and the task's link.

  ```sql
  insert into processes (key, name, description, turned_on_at) values ('qa_new_person', 'QA: prepare for a new person', 'QA only', now());
  insert into process_versions (process_id, version, status, definition_schema_version, definition)
    select id, 1, 'published', 1, '{"subject": {"recordType": "employee"},
      "trigger": {"kind": "on_event", "event": "employees.added", "run": "after_commit"},
      "steps": [{"key": "prepare_desk", "kind": "task", "task": {"assignee": {"kind": "workspace_owner"},
        "title": "Prepare a desk and laptop for {firstName}",
        "description": "Book a desk near the team and order a laptop before their first day.",
        "due": {"amount": 3, "unit": "business_days"}}}]}'::jsonb
    from processes where key = 'qa_new_person';
  update processes set active_version_id = v.id from process_versions v
    where v.process_id = processes.id and processes.key = 'qa_new_person';
  ```

- [ ] Insert a to-do that Oliver asks of Avery. As Avery, Mark done: Oliver gets "Avery Abbott marked done: …" from "Avery Abbott via Acme Corp", with "Done by Avery Abbott on <today>".

  ```sql
  insert into tasks (type, status, title, description, assignee_employee_id, asked_by_employee_id, due_date)
    select 'manual_to_do', 'to_do', 'Book the team offsite', 'Choose somewhere near the station.', avery.id, oliver.id, current_date + 5
    from employees avery, employees oliver
    where avery.email = 'avery@example.com' and oliver.email = 'oliver.bennett@example.com';
  ```

- [ ] Signed out, the email's link asks Oliver to sign in, then opens the task at `/tasks/<id>`.
- [ ] As Oliver, Mark done the process task: nobody gets an email, since nobody asked for it.

## Approval items, bulk approve and replaced

Create an approval with three items for Sam from a terminal (with the development database's `approvals.approval_requested` payload, or through a module's request action), with `requireRejectReason: true`.

- [ ] As the approver, the task's item list has three rows, each "To decide", with Approve all, the selected item's file and details beside the list, and the footer "0 of 3 decided". Submit decision waits until every item is decided. On a phone, one item shows at a time.
- [ ] Choosing Reject on one row asks for a reason; submitting without it is refused.
- [ ] Submitting "No receipt" as the reason marks the task done. With another approval waiting, the panel shows "Decision sent to …. 2 approved · 1 rejected" and Next request; with none, it closes and a toast says "Partly approved". Reloading before submitting keeps the partial choice (local storage), and after submitting or cancelling the draft is gone.
- [ ] As the requester, the task shows each item's outcome and "Rejected: No receipt", and the email says "Partly approved: 2 of 3" with "No receipt".
- [ ] A one-item request uses the same layout with one row.
- [ ] In Tasks, selection checkboxes appear only on open approval tasks the viewer holds; selecting two and choosing Approve decides both, and a task changed meanwhile reports "This request changed. Reload and try again."
- [ ] Replacing a waiting request with `cancelApproval(..., { reason: "replaced" })` closes its task with "Replaced by a newer request" and a link.
- [ ] Start an owner approval with the owner as requester and an eligible admin in the workspace. The admin receives the task. Repeat in a fixture with no eligible admin. The owner receives the task, and after approving it the history reads "approved by <name>, no other approver".
- [ ] Settings › Permissions lists "Approve for others" with its description and Admin holds it.
