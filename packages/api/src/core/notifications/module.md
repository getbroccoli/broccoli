# Notifications

Notifications tell an employee about a record without them opening Broccoli. A process step of kind `action` runs `notifications.notify`. A page action uses `forPageAction` and only a template its own module registered. Email is the only channel, with no settings.

## Example

1. Sam asks Mia to book the team offsite. The task's creation publishes `tasks.task_created` with `{ "taskId": "t1", "assigneeEmployeeId": "mia", "askedByEmployeeId": "sam", "byEmployeeId": "sam" }`, and the built-in `notifications.task_created` (on, `after_commit`) queues its start.
2. Its run on task `t1` reaches the one step:

   ```json
   {
     "key": "notify_assignee",
     "kind": "action",
     "action": {
       "name": "notifications.notify",
       "params": {
         "recipient": { "kind": "record_employee", "field": "assignee" },
         "emailTemplateKey": "tasks.task_assigned"
       }
     }
   }
   ```

3. The task's `assignee` is Mia, not Sam who made the change, so the action queues, in the run's transaction:

   ```json
   {
     "name": "notifications.send",
     "payload": {
       "recipient": { "employeeId": "mia" },
       "emailTemplateKey": "tasks.task_assigned",
       "record": { "recordType": "task", "recordId": "t1" },
       "key": "run1:notify_assignee"
     }
   }
   ```

4. The job reads Mia (joined, `mia@example.com`) and the task as it is now, and sends "Sam Lee asked you: Book the team offsite" from "Sam Lee via Acme Corp", linking `<origin>/tasks/t1`, with `run1:notify_assignee` as the idempotency key. Nothing is stored besides the job.

## Rules

- `notifications.notify` takes a `recipient` and an `emailTemplateKey` a module registered. A `record_employee` recipient (`{ "kind": "record_employee", "field": "assignee" }`) names an employee field the run's record type lists in `employeeFields`, read with `readEmployees` in the run's transaction; a `record_employees` recipient (`{ "kind": "record_employees", "field": "members" }`) names a person-list field it lists in `employeeListFields`, read with `readEmployeeLists` the same way. A definition naming an unlisted field or an unregistered template is refused.
- Nobody is told about their own change: each recipient is compared with the triggering event's `byEmployeeId`, else the step's author (`author.user?.employeeId`), and equal ones get nothing; when neither names anyone (Broccoli itself), everyone is someone else. A record with nobody in the field, or a list with nobody in it, tells nobody. Either way the step completes.
- Otherwise the action queues one `notifications.send` job per person in the run's transaction, keyed by the run id and step key, plus the person for a list, which is the email's idempotency key. A step that would tell more than 200 people other than the change author fails and queues nothing, so the run's transaction and the mail burst stay bounded.
- The job emails the employee's work email if they still exist and joined (have a user). The template's `readValues` reads the record as it is then and returns null when it is gone or the recipient may no longer see it, which drops the email. No mail choice drops it too; nothing is held for later. A refusal that may pass later is retried by the job; one that won't is dropped. Every outcome is logged with ids only.
- A core module registers its templates in `modules/index.ts`: `{ template, readValues(recordId, recipientEmployeeId) }`, the template an `EmailTemplate` of the shared blocks, given `recipientEmail`, `linkOrigin` and `companyName` besides its own values. The sender name is the person `readValues` names, else the company, as for invites. Tasks registers `tasks.task_assigned` and `tasks.task_done`.
- A module the build may leave out registers its templates as `emailTemplates` in its `create`, each key starting with its module id. Its notify steps name only those keys, as literals; a step may not name a core or another module's template, and a template's `recordType` is one of the module's own. Core reads the recipient's own context and checks they may read the record before `readValues` runs, so a template cannot widen it. Core builds the email from the shared blocks, adds the company line, the button and the footer, and keeps links on the instance; the key names the template in captured mail.
- A page action emails with `notifications.forPageAction(ctx, tx).notify`. The notice names a recipient (`employee`, `record_employee` or `record_employees`), an `emailTemplateKey` this module registered for that record's type, the record, and a `key` of 1 to 200 characters. There is no channel. It refuses a signed-out caller with "Sign in to do this." It refuses a template this module does not own, one nobody registered, or one about another record type, with "This email isn't one this module sends." It refuses an empty key, a key over 200 characters, or anything that is not email, with "Email is the only way to tell someone." It refuses a person field the record type does not list with "This record has no such person field.", a record the caller cannot read or that is gone with "There is no such record.", an id that is not an employee with "There is no such person.", and a person who has not joined with "This person has not joined." More than 200 people besides the caller is refused with "An email may go to at most 200 people.", and nothing is queued. An empty field returns `no_recipient_for_step`. Emailing only the caller returns `recipient_made_the_change`. Otherwise it returns `queued` and queues one `notifications.send` per remaining person, keyed by `key`, plus the person for a list. It does not publish `notifications.notify_decided`. The send job is the same one a process step queues.
