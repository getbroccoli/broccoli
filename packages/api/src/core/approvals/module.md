# Approvals

Approvals let a feature ask for approval of one of its records and hear how it ended. The feature names an approval process; processes runs it, giving the approver a task with Approve and Reject, and approvals tells the feature the outcome in the transaction that decided it. Approvals owns no tables and no workflow of its own.

## Example

1. Sam asks for leave. In the transaction that saves the request, the time off feature asks for approval of it; its record type must have registered process capabilities (who it is about):

   ```ts
   await approvals.requestApproval(ctx, tx, {
     approvalProcessKey: "manager_approval",
     record: { recordType: "time_off_request", recordId: "r1" },
     requesterEmployeeId: "sam",
     title: "Sam's leave, 2–4 Dec",
     description: "Annual leave, 2.5 days.",
   });
   ```

   It publishes `approvals.approval_requested` with the same values, its record flattened into `recordType` and `recordId`, `items` (flattened into `recordType` and `recordId` in request order, empty when none) and `requireRejectReason`. `items` names 1 to 100 distinct records whose titles and pages a decider reads live with their own rights; an item the decider cannot open blocks the decision.

2. Before the commit, the built-in Manager approval starts one run on the request. Mia, the manager of Sam, whom the request is about, gets the task, asked by Sam:

   ```json
   // process_runs
   { "id": "run1", "record_type": "time_off_request", "record_id": "r1", "subject_employee_id": "sam", "status": "in_progress" }
   // tasks
   { "id": "t1", "type": "process_step_to_do", "title": "Sam's leave, 2–4 Dec",
     "assignee_employee_id": "mia", "asked_by_employee_id": "sam",
     "result_form": { "kind": "choice", "display": "buttons", "options": [
       { "code": "approved", "label": "Approve" },
       { "code": "rejected", "label": "Reject", "commentRequired": true } ] } }
   ```

   If no run started (Manager approval is off, or the request already has one in progress), the change fails with "The approval could not start: its process is off or this record already has an approval in progress."

3. Mia rejects with "Clashes with the release week." The step and the run finish, processes publishes `processes.run_ended`, and before the commit approvals publishes:

   ```json
   {
     "type": "approvals.approval_finished",
     "payload": {
       "approvalProcessKey": "manager_approval",
       "recordType": "time_off_request",
       "recordId": "r1",
       "runId": "run1",
       "outcome": {
         "code": "rejected",
         "comment": "Clashes with the release week.",
         "byEmployeeId": "mia",
         "onBehalfOfEmployeeId": null
       },
       "items": [],
       "endedWithoutOutcome": null
     }
   }
   ```

   The feature handles it before the commit, so its record and the decision commit together; its failure rolls the decision back. Sam sees the outcome on the task, and gets the done email with the result.

4. Had Sam withdrawn the request instead, time off would call `approvals.cancelApproval(ctx, tx, { record, reason: "Sam withdrew this request." })` in the transaction that cancels it: the run is cancelled (`cancelled_because_record_was_withdrawn`), Mia's open task too with that reason, and `approvals.approval_finished` arrives with `endedWithoutOutcome: "run_cancelled"`. A request replaced by a newer one uses the reserved reason `"replaced"`: the task and run read "Replaced by a newer request", the run cancels with `cancelled_because_request_was_replaced`, and the event arrives with `endedWithoutOutcome: "replaced"`.

5. Had Mia stopped being Sam's manager while the request waited, a feature that wants its approvals to follow would call `approvals.trusted(tx).moveApproval({ fromEmployeeId: "mia", reason: "Sam has a new manager.", request })` when it hears `employees.manager_changed`. It replaces the run only while Mia, or nobody, holds its open task, and answers whether it did. Approvals never moves one by itself: Expenses asks for it, Time off does not.

## Rules

- A feature names an approval process by key; only the processes approvals seeds are approval processes: `manager_approval` (the manager of the person the request is about, or else the owner) and `owner_approval` (the owner, with no fallback). An unknown key is refused when asked.
- A request that started its run ends with exactly one `approvals.approval_finished`, and one that started none fails its change and publishes nothing. It comes with an outcome, or `endedWithoutOutcome` `no_approver`, `run_cancelled` (the feature withdrew the record, or the daily check cancelled it, such as when the approver was removed) or `replaced` (the feature replaced it). `items` lists each item's `{recordType, recordId, code, comment?}` in request order for a finished approval; it is empty without items or an outcome.
- An approval step skips the requester: `manager_approval` tries manager, owner, another admin (the earliest-created employee who has not left and whose user holds ADMIN, ids breaking ties), then the requester; `owner_approval` tries owner, another admin, then the requester, never a manager. The assignee note records the fallback. A requester assigned because nobody else can approve may decide their own request as its assignee.
- `APPROVE_FOR_OTHERS` (Admin and Owner) lets a holder decide an open built-in approval task for its assignee and requires a comment; it never decides the holder's own request and creates no task or inbox item. `approval_finished.outcome` sets `onBehalfOfEmployeeId` to the assignee when the decider differs from the assignee.
- A request starts its run in the requesting transaction. Approvals checks it in the next before-commit round, where processes' `processes.runs_started_on_event` arrives, whatever order the handlers run in.
- Only the assignee decides, or a holder of `APPROVE_FOR_OTHERS` deciding for the assignee; asking gives the requester no right to finish or delete the task.
