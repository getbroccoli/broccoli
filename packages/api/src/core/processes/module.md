# Processes

A process gives people tasks when something happens to a record, and follows each run of it to its end. Two are ready-made: **Welcome a new starter**, which on a person's start date gives their manager "Have a welcome 1:1" and the person "Have coffee calls with 3 colleagues"; and the **Onboarding example**, whose last step, "Check that your accounts work", waits until the owner has provisioned the person's accounts, then asks the person whether everything works; on No the owner gets "Fix their accounts", and either way the manager then gets "Take them to lunch". Three more are built in (`built_in`) and on in every fresh workspace: **Tell the assignee about a new task** and **Tell the asker a task is done** (`notifications.task_created`, `notifications.task_done`), each a single `notifications.notify` action step, and **Manager approval** and **Owner approval** (`manager_approval`, `owner_approval`), which approvals runs when a feature asks for approval; a reset turns built-in processes back on and every other one off.

## How a run works

Ids are shortened; columns are shown as rows are stored.

### From a change: a person is added

1. A process version's definition listens to the employees module's event:

   ```json
   {
     "subject": { "recordType": "employee" },
     "trigger": {
       "kind": "on_event",
       "event": "employees.added",
       "run": "in_same_transaction",
       "faultMode": "rollback_transaction"
     },
     "steps": [
       {
         "key": "order_laptop",
         "kind": "task",
         "task": {
           "assignee": { "kind": "subjects_manager", "otherwise": { "kind": "workspace_owner" } },
           "title": "Order a laptop for {firstName}",
           "description": null,
           "due": { "amount": 3, "unit": "business_days" }
         }
       }
     ]
   }
   ```

2. Adding Ada publishes, inside the transaction that adds her:

   ```json
   { "id": "ev1", "type": "employees.added", "payload": { "employeeIds": ["ada"] } }
   ```

3. Before that transaction commits, `startRunsOnEvents` starts one run per added person. Ada has no manager, so the owner gets the task with a note:

   ```json
   // process_runs
   { "id": "run1", "record_type": "employee", "record_id": "ada", "subject_employee_id": "ada",
     "start_cause": "started_on_event", "start_key": "on_event:ev1:ada", "start_day": "2026-11-16",
     "trigger_event": { "id": "ev1", "type": "employees.added", "payload": { "employeeIds": ["ada"] } },
     "status": "in_progress" }
   // process_run_step_progress
   { "run_id": "run1", "step_key": "order_laptop", "status": "step_awaiting_task_completion",
     "task_id": "t1", "assignee_note": "assignee_is_owner_because_subject_has_no_manager" }
   // tasks
   { "id": "t1", "type": "process_step_to_do", "status": "to_do", "title": "Order a laptop for Ada",
     "assignee_employee_id": "owner", "subject_employee_id": "ada",
     "record_type": "employee", "record_id": "ada", "due_date": "2026-11-19" }
   ```

4. The owner marks `t1` done with the ordinary task command, which publishes:

   ```json
   {
     "type": "tasks.task_status_changed",
     "payload": {
       "taskId": "t1",
       "type": "process_step_to_do",
       "from": "to_do",
       "to": "done",
       "byEmployeeId": "owner",
       "result": null
     }
   }
   ```

5. In the same transaction, processes completes the step and, with no step left open, finishes the run:

   ```json
   // process_run_step_progress
   { "run_id": "run1", "step_key": "order_laptop", "status": "step_completed", "finished_at": "…" }
   // process_runs
   { "id": "run1", "status": "finished" }
   ```

If starting the run fails, adding Ada fails too: the run and the change commit together or not at all.

### From a date: Welcome a new starter

The daily job finds people whose `startDate` is today, or up to `maxDaysLate` (7) days ago, without a run of this process, and starts one per person in its own transaction:

```json
// process_runs
{ "id": "run2", "record_type": "employee", "record_id": "ben", "subject_employee_id": "ben",
  "start_cause": "started_on_record_date", "trigger_date": "2026-11-16",
  "start_key": "on_record_date:employee:ben:2026-11-16", "start_day": "2026-11-16",
  "status": "in_progress" }
// process_run_step_progress: one row per step, each with its task
{ "run_id": "run2", "step_key": "welcome_one_to_one", "status": "step_awaiting_task_completion", "task_id": "t2" }
{ "run_id": "run2", "step_key": "coffee_calls", "status": "step_awaiting_task_completion", "task_id": "t3" }
```

Ben's manager's task is due the same day, and Ben's own task five of his working days later. From there the run finishes as in steps 4 and 5. The unique `start_key` keeps a second pass from starting it again.

### A step that waits: the Onboarding example

A step lists the steps it waits for in `after`; with none, it starts with the run:

```json
{ "key": "ensure_provision", "kind": "task", "after": ["provision_accounts"], "task": { … } }
```

The run stores it waiting, without a task, beside the three steps that started:

```json
// process_run_step_progress
{ "run_id": "run3", "step_key": "provision_accounts", "status": "step_awaiting_task_completion", "task_id": "t6" }
{ "run_id": "run3", "step_key": "ensure_provision", "status": "step_waiting_to_start", "task_id": null }
```

When the owner marks `t6` done, the same transaction completes that step and starts the waiting one with its task:

```json
{ "run_id": "run3", "step_key": "provision_accounts", "status": "step_completed" }
{ "run_id": "run3", "step_key": "ensure_provision", "status": "step_awaiting_task_completion", "task_id": "t7" }
```

### A step that asks for a result

A step's task may carry a result form, which its task copies; `ensure_provision` asks Yes or No, No with a comment:

```json
"resultForm": { "kind": "choice", "display": "buttons", "options": [
  { "code": "yes", "label": "Yes" }, { "code": "no", "label": "No", "commentRequired": true } ] }
```

Ada answers with the ordinary mark done (`result: { "code": "no", "comment": "VPN login fails" }`); the status event carries the result, and the step keeps its own copy, which stays when her task goes with her:

```json
{
  "run_id": "run3",
  "step_key": "ensure_provision",
  "status": "step_completed",
  "result_code": "no",
  "result_comment": "VPN login fails"
}
```

### Steps that branch on a result

An `after` entry may name a result of its step; `join` `any` lets a step start once one entry is met, so the branches meet again:

```json
{ "key": "fix_accounts", "after": [{ "step": "ensure_provision", "when": { "result": "no" } }], "task": { … } }
{ "key": "welcome_lunch", "join": "any",
  "after": ["fix_accounts", { "step": "ensure_provision", "when": { "result": "yes" } }], "task": { … } }
```

Ada answers Yes, and in the same transaction the No branch is never reached and the lunch starts:

```json
// process_run_step_progress
{ "run_id": "run3", "step_key": "ensure_provision", "status": "step_completed", "result_code": "yes" }
{ "run_id": "run3", "step_key": "fix_accounts", "status": "step_not_reached", "task_id": null }
{ "run_id": "run3", "step_key": "welcome_lunch", "status": "step_awaiting_task_completion", "task_id": "t8" }
```

### A step that runs an action

Every step has `key`, `after` and `join`; its kind adds its own settings under its name. Besides `task`, a step may be an `action`: Broccoli does something itself, by naming an action a module registered and its params:

```json
{ "key": "tell_owner", "kind": "action", "after": ["provision_accounts"],
  "action": { "name": "notifications.notify", "params": { … } } }
```

When it is ready, the step completes, without a task, in the transaction that made it ready, and its action runs there after the steps are saved:

```json
{ "run_id": "run4", "step_key": "tell_owner", "status": "step_completed", "task_id": null }
```

### Opened by a person: a manual process

A module declares a manual process and its pages in its code (`processes` and `pages` beside its record types). The example module's Items process starts with two page steps: the board, whose result `open` returns the picked item's id as `itemId`, and the item, whose `back` leads to the board again:

```json
{
  "key": "items",
  "trigger": {
    "kind": "manual",
    "visibility": ["in_app"],
    "menu": { "label": "Items", "position": 10 }
  },
  "subject": { "recordType": "acme.example.Item" },
  "steps": [
    {
      "key": "board",
      "kind": "page",
      "page": "board",
      "after": [{ "step": "item", "when": { "result": "back" } }],
      "results": ["open"],
      "values": { "itemId": "/selected/itemId" }
    },
    {
      "key": "item",
      "kind": "page",
      "page": "item",
      "after": [{ "step": "board", "when": { "result": "open" } }],
      "results": ["back"]
    }
  ]
}
```

The board's list writes the picked row's id to `/selected/itemId` and gives `open`:

```json
"items": { "type": "RecordList",
  "props": { "recordType": "acme.example.Item", "columns": ["asset", "assignee", "status"],
             "filter": [{ "field": "date", "from": "$today", "to": "$today" }],
             "selection": { "$bindState": "/selected/itemId" } },
  "on": { "select": { "action": "result", "params": { "code": "open" } } } }
```

Ana opens Items from the menu (`processes.startScreenRun`, `{ "moduleId": "acme.example", "processKey": "items" }`). The server keeps a screen run in memory and returns its first visit's page, `$today` filled in, with the state the page starts with; nothing is stored:

```json
{
  "screenRun": {
    "id": "00000000-0000-4000-8000-000000000010",
    "process": { "id": "acme.example/items" },
    "page": {
      "visit": 1,
      "stepKey": "board",
      "title": "Items today",
      "specJson": { "…": "…" },
      "stateJson": { "run": { "subject": null }, "me": "ana", "steps": {} }
    }
  }
}
```

The list reads `records` as Ana. She picks I-1, and the page sends its result with its state (`processes.submitScreenRunResult`):

```json
{
  "screenRunId": "00000000-0000-4000-8000-000000000010",
  "visit": 1,
  "result": "open",
  "stateJson": { "selected": { "itemId": "00000000-0000-4000-8000-000000000001" }, "…": "…" }
}
```

The server checks the visit is the run's open one and Ana's, that the board offers `open`, and that `itemId` has the form of an item id, which it stores in its canonical form; whether the item exists and Ana may read it is up to the next page, whose components read it as her. It keeps the visit's result and values and opens visit 2 at the item page, whose components read `/steps/board/values/itemId`:

```json
{
  "screenRun": {
    "id": "00000000-0000-4000-8000-000000000010",
    "page": {
      "visit": 2,
      "stepKey": "item",
      "title": "Item",
      "stateJson": {
        "run": { "subject": null },
        "me": "ana",
        "steps": { "board": { "values": { "itemId": "00000000-0000-4000-8000-000000000001" } } }
      }
    }
  },
  "endedScreenRunId": null
}
```

`back` opens visit 3 at the board; picking I-2 there opens visit 4, whose state holds I-2’s ID. Leaving the page closes the run (`processes.closeScreenRun`); a run idle for a day is dropped, and so is a person's least recently used one beyond their 20.

Items goes on to reassign an item. The item page's `reassign` shows a page with a `RecordForm` for the item's assignee, whose `save` leads to an action step that runs the example module's `acme.example.reassignItem`, after which the board shows again:

```json
{ "key": "reassign", "kind": "page", "page": "reassign",
  "after": [{ "step": "item", "when": { "result": "reassign" } }],
  "results": ["save", "back"], "values": { "assignee": "/form/assignee" } },
{ "key": "save", "kind": "action",
  "after": [{ "step": "reassign", "when": { "result": "save" } }],
  "action": { "name": "acme.example.reassignItem",
              "params": { "itemId": { "$step": "board.values.itemId" },
                          "assigneeId": { "$step": "reassign.values.assignee" } } } }
```

Ana picks I-1, chooses Reassign, picks Sam and saves. That result is the run's first change: in one transaction the server stores the run (`start_cause` `started_by_person`) with every visit so far, re-reads each list selection the action reads as Ana, runs the action as Broccoli with Ana as the history's author and the visit as its cause, stores the action's visit, and opens the board's visit:

```json
{ "visit": 3, "step_key": "reassign", "result": "save", "values": { "assignee": "sam" } }
{ "visit": 4, "step_key": "save", "result": null, "values": {} }
{ "visit": 5, "step_key": "board", "result": null, "values": {} }
```

The item's history line reads `{ "author": { "kind": "SIGNED_IN_USER", "id": "ana" }, "cause": { "kind": "PROCESS_RUN_STEP", "ref": "00000000-0000-4000-8000-000000000010/4" } }`, and `manualProcessRun(id: "00000000-0000-4000-8000-000000000010")` gives Ana, and those who read every run, its visits in order.

Its **Edit notes** button shows a page whose `RecordForm` edits the item's `notes`, a field of kind `markdown`; `save` runs `acme.example.setItemNotes`, and the step's value returns the text as given.

### Written by an admin: a request with a form

Admins write processes in Settings → Processes, with no code. A new one is a draft with no start and no steps. `processes.saveProcessDraft` stores whatever is on the screen, and `publishProcess` refuses a draft with problems, each naming its step, and otherwise makes it the next published version. Runs in progress stay on the version they started with. A built-in or module process is shown but never changed here.

An access request: the person asks, their manager decides, IT does the work by hand, and the person says whether it works. No sends it back to IT, and the check is asked again:

```json
{
  "subject": { "recordType": "employee" },
  "trigger": { "kind": "on_form", "about": "person_starting", "fields": [
    { "key": "app", "label": "App", "kind": "text", "required": true },
    { "key": "until", "label": "Needed until", "kind": "date", "required": true } ] },
  "roles": [{ "key": "it", "name": "IT", "employeeId": "ben" }],
  "steps": [
    { "key": "decide", "after": [], "task": {
      "assignee": { "kind": "subjects_manager", "otherwise": { "kind": "workspace_owner" } },
      "title": "Give {firstName} access to {event.app}?", "resultForm": { … } } },
    { "key": "fulfil", "after": [{ "step": "decide", "when": { "result": "approved" } }], "task": {
      "assignee": { "kind": "process_role", "role": "it" }, "remindWhenOverdue": true, … } },
    { "key": "verify", "after": ["fulfil", { "step": "repair", "when": null, "again": true }],
      "task": { "assignee": { "kind": "subject" }, "resultForm": { … } } },
    { "key": "repair", "after": [{ "step": "verify", "when": { "result": "no" } }], "task": { … } }
  ]
}
```

People find it under Requests once it is on. Sending the form (`processes.sendProcessStartForm`) stores the answers as the run's trigger event, so a title, a description and a condition read them as `event.<key>`:

```json
{
  "start_cause": "started_from_form",
  "trigger_event": {
    "type": "processes.form_submitted",
    "payload": { "app": "Design tool", "until": "2027-06-30" }
  }
}
```

What such a definition may say, all optional:

- **`roles`**: a person per responsibility. A step names the role (`process_role`), so changing who is IT is one edit and a new version.
- **`onlyWhen`** on a step: conditions on `event` fields (`in`, `notIn`, or `withinDays` for a date) that must all hold when the step would start. Otherwise it is skipped with `condition_not_met`, and the steps after it go on.
- **`startOn`** on a step: `{ "amount": 0, "unit": "calendar_days", "from": { "recordDate": "startDate" } }`. Once the steps before it let it start, it still waits for that day; the daily job starts it. While the record has no such date, the step keeps waiting. A task's `due` counts from the process's start, a record's date or the day its step starts (`step_start`), in calendar or business days.
- **`again`** on an `after` entry: when that step ends so, this step and every step after it wait again, with new tasks. The entry counts for neither `join` nor the cycle check. The earlier task keeps its answer; the run's progress shows the latest one.
- **`approval`**: `{ "steps": ["a", "b", "c"], "needed": 2, "approvedBy": "approved" }`, or `needed` `"all"`. Once enough approved, or too few are left who could, it is decided: the deciding steps still open are skipped with `approval_already_decided` and their tasks cancelled. Another step's `after` names the approval as a whole with the reserved key `$approval`: `{ "step": "$approval", "when": { "result": "approved" } }` (or `"rejected"`); without `when` it starts once the approval is decided either way. When the deciders' `onlyWhen` conditions leave nobody to ask, it is approved. When an `again` entry sends one decider of a decided approval back, every other decider who did not approve decides again too; an approval already given stands.
- **`remindWhenOverdue`** on a task: the daily job emails its assignee once when it is overdue. The task stays open.

An open task keeps its due date when the record's date moves. An admin reads what would change (`processRunDeadlineChanges`) and confirms it (`processes.changeProcessRunDeadlines`); finished tasks stay as they are, and a step not started yet follows the record's current date by itself:

```json
{
  "taskId": "t9",
  "stepKey": "equipment",
  "title": "Get the equipment back from Aisha",
  "from": "2027-01-01",
  "to": "2027-01-08"
}
```

`processPreview` runs a definition, saved or not, for a made-up person through the same domain rules in memory: who gets each task, on which day, by which rule and after what; which steps were skipped or still wait, and why; and where the approval stands. It assumes Monday to Friday and tasks finished on their due date. It reads the names of the people the definition names, and stores, queues and sends nothing.

### A page for someone else: a task

A page step may name an `assignee`, with the same rules as a task step's. Its page then reaches that person as a task (`process_page_to_do`, titled with the page's title, about the run's record), and they give it a result from that page. A module may also declare a process that an event starts (`trigger.kind` `on_event`); every page step of such a process needs an assignee, as nobody runs it. The example module gives the item's assignee a review task:

```json
{
  "key": "review-item",
  "trigger": {
    "kind": "on_event",
    "event": "acme.example.item_updated",
    "when": { "field": "fields", "in": ["assignee"] },
    "layout": "full_screen"
  },
  "subject": { "recordType": "acme.example.Item" },
  "steps": [
    {
      "key": "review",
      "kind": "page",
      "page": "review",
      "assignee": { "kind": "record_employee", "field": "assignee" },
      "results": ["finished", "problem"]
    },
    {
      "key": "finish",
      "kind": "action",
      "after": [{ "step": "review", "when": { "result": "finished" } }],
      "action": {
        "name": "acme.example.setItemStatus",
        "params": { "itemId": { "$run": "subject" }, "status": "done" }
      }
    },
    {
      "key": "email_coordinator",
      "kind": "action",
      "after": [{ "step": "review", "when": { "result": "problem" } }],
      "action": {
        "name": "notifications.notify",
        "params": {
          "recipient": { "kind": "record_employee", "field": "coordinator" },
          "emailTemplateKey": "acme.example.item_problem"
        }
      }
    }
  ]
}
```

Ana reassigns I-1 to Sam in Items. The module's action publishes `acme.example.item_updated` with `{ "itemId": "00000000-0000-4000-8000-000000000001", "fields": ["assignee"] }`; a declared process's `when` on a list field matches when any of its items is listed. Before the change commits, processes stores the run (`start_cause` `started_on_event`) with its first visit open and Sam's task on it:

```json
{ "visit": 1, "step_key": "review", "result": null, "values": {}, "task_id": "t1" }
```

Sam opens the task's page (`taskPage(taskId: "t1")`, with `stateJson` `{ "run": { "subject": "00000000-0000-4000-8000-000000000001" }, "me": "sam", "steps": {} }`) and presses Finished (`processes.submitTaskPageResult`, `{ "taskId": "t1", "visit": 1, "result": "finished", "stateJson": {} }`). In one transaction the task is marked done, the visit answered, and `setItemStatus` runs as Broccoli with Sam as the history's author and cause `PROCESS_RUN_STEP` `<run>/2`; no step follows, so the run finishes:

```json
{ "task": { "id": "t1", "status": "DONE" }, "nextTaskId": null }
```

Reassigning I-1 to Ben while Sam's task is open cancels Sam's task and gives Ben a new one on the same visit; taking the assignee away cancels the task and the run (`cancelled_because_step_assignee_was_removed`).

- An automatic process, and one an admin wrote, is off until an admin turns it on (`MANAGE_WORKSPACE`); publishing never turns one on, and publishing again keeps it on or off; turning it on or off appends a history line for record type `process`, which only those who manage the workspace read. Turning it on starts today's due runs at once, and never anyone whose date was before that day.
- What a process does lives in its published version's definition (JSON, read by `parseProcessDefinition` for the `definition_schema_version` it was written in). A published version never changes; a new release ships a new version. The trigger fires on a record's date plus an offset (`on_record_date`, a date field its record type registered, such as an employee's `startDate` or a custom date field), or on a domain event (`on_event`); schedule triggers are refused. A definition naming a record type, date field or event nobody registered is refused.
- An `on_event` trigger names an event its publishing module registered as triggering (`employees.added`, and `tasks.task_created` and `tasks.task_status_changed`, which processes registers for tasks), with an optional `when`: one condition on a payload field (its value `in` a list, or `notIn` one; a missing field is null) or a list of them that must all hold, and a `run` mode. `in_same_transaction` (with `faultMode` `rollback_transaction`): before the change commits, `startRunsOnEvents` starts one run per event and record the event is about, batched per process, skipping a record whose run is in progress or that is gone; a run that cannot start fails the change. `after_commit` (no `faultMode`): before the change commits, it queues one `processes.startRunsAfterCommit` job per process and matching event, carrying the process's version; after the commit, the job locks the process and starts those runs in its own transaction, with the version it carries, unless the process was turned off, the record is gone, has a run in progress or already has this event's run (`start_key`, so a retry or a second delivery starts nothing). A job is tried three times; a last failure is logged. Jobs run in no particular order. Each job counts its hop (`tx.hop`): one queued from a job's transaction is one hop further, and none is queued past 10 hops, so processes that trigger each other stop. A process an admin made never starts on events about tasks a process gave (`process_step_to_do`, `process_page_to_do`), so it cannot start itself. Either way the run keeps the event (`trigger_event`).
- The daily job (`processes.startDueRuns`, 06:00 London) starts a run for each record whose trigger date is today or up to the trigger's `maxDaysLate` days ago, if it never had a run of that process, one transaction each. It also cancels runs that can no longer run.
- An admin starts a run by hand for a record of the process's record type (`create` on `process_run` for its subject), whether the process is on or off, unless one is in progress for it. Before the subject's start date, the run counts from their start date.
- A step waits (`step_waiting_to_start`) without a task until its `after` lets it start; with an empty `after` it starts with the run. An entry naming a step alone is met once that step is completed or skipped; one with `when` only once it is completed with that result code. With `join` `all` (the default) the step starts once every entry is met; with `any`, once one is. A step whose entries can no longer be met (another result, a skipped step that gave none, a step itself not reached) is not reached (`step_not_reached`): it never gets a task, and the steps after it may be not reached in turn. A run branches on the codes of its own version. A definition naming an unknown step, a step itself, a step twice, a cycle without `again`, or a result its step does not offer is refused. A step's task goes to its assignee rule's person on the day the step starts (never before the run's start day), else its fallback, with a note when the owner covers a missing manager; with nobody, the step is skipped, and the steps waiting for it start. A rule may name one of the run's record's employee fields (`{ "kind": "record_employee", "field": "example.accountOwner", "otherwise": { "kind": "workspace_owner" } }`), read in the step's transaction; empty, or naming someone who is gone, it falls back. A definition naming an employee field its record type does not list is refused. Due dates count from the run's start day. Due dates count calendar days, or business days by the person's own working weeks and bank holidays, refusing a year with no known bank holidays.
- A module registers an action with `ProcessActionRegistration`: a zod schema for its params and `run(ctx, tx, { run, step, params })`, and declares its name and params by merging into `ProcessActions`; `modules/index.ts` collects the registrations. A definition naming an unregistered action, params its schema refuses, a `when` on an action step (actions give no result), or a step kind not built yet (`wait`, `subprocess`, `agent`, `end`) is refused. A ready action step completes at once, and its action runs as Broccoli in that transaction once the steps are saved: at a run's start, or in the mark done that made it ready. So an action writes in `tx` and queues jobs only, never another transaction or outside I/O, and needs a lock-order review if it locks records it did not create, since the run's lock is held. If it throws, the whole transaction rolls back: the mark done or in-same-transaction run fails, and an after-commit job retries with every run it starts. An action with nothing to do returns; the step completes. A step not reached runs no action. Run id plus step key is an action's key for idempotency.
- A step's task (`process_step_to_do`) is marked done with the ordinary task command. Before the commit, processes completes the step from `tasks.task_status_changed`, starts the steps that waited for it or marks them not reached, and finishes the run when every step is completed, skipped or not reached. Steps start under the run's lock, so two people finishing the last two steps a step waits for start it once. It locks the run after the task, never the process; every transaction that locks both takes the task first.
- Built-in approvals run their self-approval chain in `stepStarter`: `manager_approval` tries manager, owner, another admin (earliest-created employee holding ADMIN who has not left, id tie-break), then the requester; `owner_approval` tries owner, another admin, then the requester, never a manager. A fallback sets the step's assignee note. A request with `items` stores them on `process_run_items` from its trigger, gives the deciding task the `items` form, and its one completion service validates every position, reads items live as the decider, stores `process_step_item_results` and marks the task done with the overall outcome (`approved`, `rejected` or `partly_approved`). Bulk approves up to 50 open approval tasks in their own transactions; deciding for the assignee needs `APPROVE_FOR_OTHERS` and a comment.
- The daily job cancels a run whose subject was removed, or whose step still awaiting its task lost it with its assignee, cancelling its waiting steps too, locking the run's open tasks before the run. A task marked done meanwhile stays done. Assignees read "This process was cancelled."; the cause stays on the run for admins. A feature withdrawing its record (`cancelRunOfRecord`, trusted, through approvals) cancels its run in progress the same way, in the feature's own transaction, locking the run's open tasks before the run, with cause `cancelled_because_record_was_withdrawn` and a reason the assignees read. A run that ended or went meanwhile leaves nothing to cancel; one whose open tasks changed while locking is refused.
- A replaced request cancels its run with cause `cancelled_because_request_was_replaced` and reason "Replaced by a newer request"; `processes.run_ended` carries the cancel cause, the outcome's `onBehalfOfEmployeeId` (derived from the task's decider differing from its assignee) and the outcome step's item results in position order.
- A record type's active custom date and person fields join its date and employee fields once custom fields load. A custom field named by a process's active version, by the version of a run in progress or of a queued start, as its trigger's date field or in any `{ "kind": "record_employee", "field" }` (an assignee, a fallback, a notify step's recipient), or by a module process's page assignee or its action params, must stay active, and one no module declares is refused too: the load names the process, and the server stays unready. A module process's dotted `record_employee` field is checked at load, so a field that is undeclared, inactive, sensitive or not offered by its record type refuses the load.
- Processes reads people, managers, the owner and working days through `PeoplePort` and `WorkingCalendarsPort` in `ports/`, which the employees module fills from its `adapters/`, and the records it runs on through their record types' registered process capabilities. It imports no module.
- Runs are read through `process_run` permissions: admins and the owner read and change every run; others read none. A task's readers see its run's progress as counts, never the other steps, and the run's outcome only on the outcome step's own task.
- A definition may name an outcome step (`"outcome": { "step": "decide", "labels": { "rejected": "Rejected" } }`), a task step asking for a result; its result is the run's outcome, read as its label. When a run finishes or is cancelled, processes publishes `processes.run_ended` before the commit, with the outcome and who gave it.
- A task step may name who asked for its task from the trigger event (`"askedBy": { "kind": "event_employee", "field": "requesterEmployeeId" }`), and its title and description may name the event's fields (`{event.title}`). A process whose subject is `from_event` runs on the record each event names, for an event whose registration names the payload field holding the record type, such as `approvals.approval_requested`'s `recordType`; it starts only from its event. It may name employee fields only when its `when` lists record types (`in` on that field) that all list them.
- A manual process starts when a signed-in person opens it; any signed-in person may. Startup refuses, naming the module and its process, page or element, a process whose key is not lowercase letters, digits and hyphens, that is visible neither `in_app` nor `public`, has a menu position GraphQL's `Int` cannot carry, has no steps, or shows a page its module does not declare; a page whose catalog range excludes the web SDK's, or whose spec the page catalog refuses (unknown components, invalid props, missing children or one named twice by a parent, `watch`, `$computed`, more than 100 elements declared or shown, or more than 8 levels), or whose `Page` heading differs from its title; and a subject, `RecordList` or `History` naming a record type with no port in the module or a module it depends on, a field the port does not describe, a condition the port's list parsing refuses, `$today` on a field that is not a date, an `order` on a field the port does not mark sortable, or a `checkField` that is not a boolean field; a condition's `equals` may read the page's state, which the port checks on each read. A link naming a record the person cannot read, a missing or malformed one, a process the build does not run, or a record for a process without a subject record type is not found. Opening, reading and leaving store no run, history line or task until a result leads through an action step.
- A manual process visible `in_app` opens for a signed-in person at `/apps/<module id>/<key>`, with its menu entry if it has one; one visible `public` also opens at `/f/<module id>/<key>`, always as a public visitor, never with the signed-in person's identity. Startup refuses public link settings on a process that is not public, an `embedFrom` entry that is not an HTTPS origin, a limit that is not a whole number from 1 to Broccoli's (30 requests a minute per address, 300 per process); and on a public process, a page step with an assignee, a page element that reads records (an `InputForm`, copy and buttons read none), a result code over 100 characters, or a page whose shown inputs, at their longest, do not fit one 32 KiB request, naming the page. A visitor's page sends back only its shown inputs, and holds no subject and no record id, only what their inputs took. Starting and sending count against the link's limits, the logo apart; past those counts, at most 5 public requests' work goes at once over every public process, 3 for one, and more answer unavailable; addresses beyond 10,000 live ones a process counts share one count. A public process keeps 1,000 open runs: a new start drops the least recently used one never stored and with no save on its way, so a stored visitor's form outlasts others' starts, but a visitor's unsaved first page can give way; when none may, the start is unavailable. A result given again while its save is on its way is unavailable, to be tried again.
- A page step's `after` entries name the steps whose results show it, any one entry sufficing; an entry may name a later step, looping back, and the first step shows when the run opens anyway. Startup also refuses two steps with one key, a step neither a page nor an action step (a loop of action steps first, as "loop without a page step"), an entry naming a step the process does not have or a result its step does not offer, a result two steps follow, a page giving a result its step does not offer, and a value whose state path no list or form the step's page shows fills, or lists of two record types do. A result no step follows ends the run. Pages may run only `result` and json-render's state actions (`setState`, `pushState`, `removeState`, `validateForm`), on the events their components give (a `Button`'s `press`, a `RecordList`'s `select`), and may not write `/run`, `/me` or `/steps`, which the server fills; `visible` and `repeat` read the page's state. A `RecordDetail`, `Field`, `Status`, `Markdown` or `Progress` names a record type and fields its port describes, a `Status` a choice field, a `Markdown` a field of kind `markdown`, a `Progress` number fields, a `History` only a record type its port describes.
- A page step's result may lead through action steps, each naming a registered action and its params: literals, `{ "$step": "<step>.values.<name>" }` (a page step's value, or `recordId` of an action whose registration `creates` a record) or `{ "$run": "subject" }`. A param may be a plain object whose entries are references one level down, so a page's value fills one custom field in the `values` of core's `records.setFields` action. Startup refuses an unregistered action, a param it does not take, a literal its schema refuses, a reference to a value its step does not return, a loop of action steps, an action step followed by two steps, and a process that opens on an action step. A `RecordForm` names a record type and its person and Markdown fields, writing `<state>/<field>`, a Markdown field's value returning as text of at most `MAX_MARKDOWN_LENGTH` characters, to that step's action and never to a viewer of the page or the run's visits; an `InputForm` names text, email, long text and date inputs, writing `<state>/<name>`, which a step's values return as text, a date as `YYYY-MM-DD`; startup refuses two shown inputs on one path, an input whose path lies inside another's, and a required input that a `visible` condition or a `repeat` above it may hide; a `Button` may require update access to a record, showing only to those who have it.
- The first result that leads through an action step stores the run, its definition and its pages' value bindings kept as a published version of a process keyed `<moduleId>/<key>` with no active version (a page changed without its declaration is a new version), which legacy lists and readers leave out. That result and every later one are stored in one transaction with the actions they run: each action runs as Broccoli with the person as author and cause `PROCESS_RUN_STEP` `<run>/<visit>`, after its list selections are re-read as the person and its params checked against its schema. An action's refusal, a selection the person cannot read, values its schema refuses, a form value a saving result's state omits, or that an action reads from an earlier visit whose form had not loaded (other results leave such a value out, never null), or created ids that would make the run keep more than 128 KiB store nothing and leave the visit open. The run's subject is its link's record, else the first record an action created, else the person. A result no step follows finishes it; closing it, or its eviction, cancels it as left (`cancelled_because_person_left`) with its visits kept, and the daily `processes.cancelIdleManualRuns` (06:30 London) cancels those whose latest visit is a day old, leaving unlocked those a task still to do holds and re-checking the rest under their lock. A stored run is read from its stored definition, also after its module is turned off. A run opened without a record is about the person who started it, and its pages show no subject.
- A page step with an `assignee` reaches that person as a task (`process_page_to_do`) instead of showing in the screen run. A result leading to it, or a process whose first page has one, stores the run (with every visit so far) and the open visit with its task in one transaction; the screen run ends there, and `nextTaskId` names the task when it is the person's own. Nobody to take it is a conflict ("Nobody can take the next step."), and nothing is stored. Only the task's assignee reads its page (`taskPage`) and answers it (`submitTaskPageResult`), while it is to do: the answer marks the task done first, then stores the result as a screen run's result is stored, with the assignee as the actions' author. After a task's answer, a page without an assignee goes back to the person who started the run, as a task for their employee, or, for a person without one, as an open visit they resume from the run's link (`resumeScreenRun`, theirs only); a run waiting for someone else's task resumes as `waiting`. The ordinary Mark done refuses a page task ("Open this task's page to finish it."). A run waiting for a task still to do is never cancelled as left or idle; one whose task went with its assignee is. Every page the API returns, and a stored run's history, shows only the selections, and the run's subject, the viewer can read now, the others empty; history reads them by the bindings its version kept, and shows no values for a version kept without them. A stored run whose process the build declares or binds differently is not resumed, also while it waits for a task, and its task page neither shows nor takes an answer ("This process has changed since this page was given."). Resuming takes the process the link names, and is unavailable while that run's save is still going. A task's answer and a first page handed off count among the person's saves on their way. Startup refuses a page that has an assignee or follows one when it has no results, or its page gives none of them, as nothing could finish its task.
- A module's event process starts on an event its module registered as triggering (`triggeringEvents` beside its processes), about the record the registration names, in the event's transaction: one run per record. A run first runs, as Broccoli, the action steps its process opens on, if any, such as a `notifications.notify` step; then its first page becomes a task for its assignee, or, with no page after them, the run finishes. A page whose rule names nobody, read before those actions, means no run and no action. A record whose run of that process is in progress gets no second run: its open page goes to whoever the step's rule names now, cancelling the task of the one it named before, and cancelling the run when it names nobody; the run's subject employee follows the record. A run of a version the build no longer declares is cancelled with its task (`cancelled_because_process_changed`) and a run of the current one starts. A transaction's events about one process take its definition and locks once. Its page's actions see the event that started it. Startup refuses an event process whose event is not registered, whose subject differs from the event's record type, whose `when` gives both `in` and `notIn` or neither, or a value that is not a list of strings or nulls, or with a page step without an assignee; and any assignee rule of an unknown shape, or naming an employee field its subject's record type does not list, or a record's field in a process naming no subject.
- A task answer holds its process (shared), then the employees, then its task, the run and what its actions lock; an event moving a page first locks, in id order, every event-started process, as its own or a later start's actions may move them, then its process, the employees, the task and the run; a change that runs actions first locks, in id order, the event-started processes their events may move, with its own process on a first save or a task's answer, so such changes take turns on them. So a workspace reset, which takes processes before tasks and employees, and an employee's deletion, which takes the employees before their tasks, wait for both or go first; an event and the answers of its process take turns. A change through a screen run's transaction that Postgres rolls back to break a deadlock goes again once, its checks first; so does a save of one record field (`saveField`, `saveFieldOfMany`), which locks its record before the processes its event moves.
- Only the person who opened a screen run gives its results, only to its open visit: another person's run, or a closed or dropped one, is not found; a visit already answered, a result that would open a 1,001st visit, or values that would make the run keep more than 128 KiB of record ids, is a conflict; a result the step does not offer, or a value that is not an id of its record type, is invalid input. A refused result changes nothing. Each visit keeps its result and values; a step's values on later pages are those of its latest visit. A result keeps the run from going idle.

## Data model

- **`processes`:** `key`, `name`, `description`, `active_version_id` (one of its own published versions), `turned_on_at` (null while off).
- **`process_versions`:** `version`, `status` (`draft` or `published`, one draft per process), `definition_schema_version`, `definition`, `value_bindings` (a manual process's page values by step key and value name; null for others).
- **`process_runs`:** the version it started with, the record it is about (`record_type`, `record_id`: a record type with process capabilities, today an employee or a task) and its subject (`subject_employee_id`, no foreign key so a removal is noticed; a task's subject, which may be null), how it started, `trigger_date` or `trigger_event` (for `started_from_form`, the form's answers) and `start_key` (unique per process, so a trigger starts once), `start_day`, `status` (`in_progress`, `finished`, `cancelled`) with its columns. One run in progress per process and record, except runs a person started (`started_by_person`, with `started_by_user_id`, or `started_from_form`), any number of which may be about one record.
- **`process_run_items`:** an approval request's items, keyed by run and `position` from 1 in request order, once per `(run, record_type, record_id)`; one index on `(record_type, record_id)` reads an item's whole decision trail. Its foreign key to the run does not cascade, as results outlive things.
- **`process_step_item_results`:** each item's answer in a run's outcome step, keyed by run, step and position; `code` is `approved` or `rejected`, with an optional comment and the deciding and on-behalf-of employees as plain uuids.
- **`process_run_visits`:** a module process's run's visits, keyed by run and `visit` number: `step_key`, `result` (null for an action step or the open page), `values` (record ids by value name; `recordId` for an action that created a record), `visited_at`, `task_id` (unique, no foreign key: the task giving an open page to its assignee). A run keeps visits or step progress, never both: readers of step progress leave out runs with visits.
- **`process_run_step_progress`:** a run's progress on each step of its version's definition (the steps themselves live in `process_versions.definition`): one row per step from the run's start: `status`, `task_id` (null while the step waits, set null when the task goes with its assignee), `assignee_note`, `skip_reason`, `finished_at`, `overdue_reminded_at` (when its assignee was reminded of the overdue task), `result_code` and `result_comment` (the task's result, once completed).
