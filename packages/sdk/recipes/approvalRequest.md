# Ask for approval of a record

Use this when a person's own change needs someone else's decision before it counts, such as a manager approving a cost before the work starts.

```sql
-- drizzle/0002_issue_approval.sql
ALTER TABLE "issues_items" ADD COLUMN "amount" integer;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "needed_by" date;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "requester_id" uuid;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "status" text DEFAULT 'draft' NOT NULL;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "decided_by_id" uuid;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "decided_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "issues_items" ADD COLUMN "decision_comment" text;
```

```ts
// src/issueTable.ts: the issue's request fields, beside the ones numberedRecords.md adds.
import { date, integer, pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

export const issues = pgTable("issues_items", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  prefix: text("prefix").notNull(),
  number: integer("number").notNull().unique(),
  title: text("title").notNull(),
  assigneeId: uuid("assignee_id"),
  priority: text("priority").notNull().default("normal"),
  /** Whole pounds. */
  amount: integer("amount"),
  neededBy: date("needed_by"),
  requesterId: uuid("requester_id"),
  /** draft, pending_approval, approved, rejected or cancelled. */
  status: text("status").notNull().default("draft"),
  decidedById: uuid("decided_by_id"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionComment: text("decision_comment"),
});
```

```ts
// src/askForApproval.ts
import { z } from "zod";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { MANAGER_APPROVAL, type Approvals } from "@getbroccoli/sdk/approvals";
import { eq, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { ISSUE, ISSUE_TYPE, issuesByIds } from "./issueRecordType";
import { issues } from "./issueTable";

const ASK_PARAMS = z.strictObject({
  title: z.string().trim().min(1).max(200),
  amount: z.number().int().positive().max(100_000),
  neededBy: z.string().nullable(),
});

const RESUBMIT_PARAMS = ASK_PARAMS.extend({ issueId: z.uuid() });

const WITHDRAW_PARAMS = z.strictObject({ issueId: z.uuid() });

type AskParams = z.infer<typeof ASK_PARAMS>;
type ResubmitParams = z.infer<typeof RESUBMIT_PARAMS>;
type WithdrawParams = z.infer<typeof WITHDRAW_PARAMS>;

/** A request's page actions: ask for approval of a new issue, ask again once rejected, and withdraw while it waits. */
export function askForApproval({ approvals, records }: { approvals: Approvals; records: Records }) {
  return {
    "acme.issues.askForApproval": {
      params: ASK_PARAMS,
      run: async (ctx, tx, { title, amount, neededBy }: AskParams) => {
        const requester = ctx.user?.employeeId;
        if (!requester) throw new ApplicationError("FORBIDDEN", "Only employees ask for approval.");
        // "request" for someone's own record, "direct" for an admin's: the grant decides which.
        const mode = await records.requireCreate(ctx, ISSUE, requester);
        const [issue] = await ormOf(tx)
          .insert(issues)
          .values({
            title,
            amount,
            neededBy,
            requesterId: requester,
            status: mode === "request" ? "pending_approval" : "approved",
          })
          .returning({ id: issues.id, prefix: issues.prefix, number: issues.number });
        if (mode === "request") {
          await askManager(approvals, tx, { issue: issue!, requester, title, amount, neededBy });
        }
        return { label: `${issue!.prefix}-${issue!.number}` };
      },
    } satisfies PageActionRegistration<AskParams>,
    "acme.issues.resubmitIssue": {
      params: RESUBMIT_PARAMS,
      run: async (ctx, tx, params: ResubmitParams) => {
        const { issue, requester } = await ownIssue(ctx, tx, params.issueId, "rejected");
        await ormOf(tx)
          .update(issues)
          .set({
            title: params.title,
            amount: params.amount,
            neededBy: params.neededBy,
            status: "pending_approval",
            decidedById: null,
            decidedAt: null,
            decisionComment: null,
          })
          .where(eq(issues.id, issue.id));
        // A rejected request's run has ended, so asking again starts a new one.
        await askManager(approvals, tx, { issue, requester, ...params });
      },
    } satisfies PageActionRegistration<ResubmitParams>,
    "acme.issues.withdrawIssue": {
      params: WITHDRAW_PARAMS,
      run: async (ctx, tx, { issueId }: WithdrawParams) => {
        const { issue } = await ownIssue(ctx, tx, issueId, "pending_approval");
        await ormOf(tx).update(issues).set({ status: "cancelled" }).where(eq(issues.id, issue.id));
        // Cancels the approver's task and the run; the handler finds the request no longer waiting.
        await approvals.trusted(tx).cancelApproval(ctx, {
          record: { recordType: ISSUE_TYPE, recordId: issue.id },
          reason: "The requester withdrew this request.",
        });
      },
    } satisfies PageActionRegistration<WithdrawParams>,
  };
}

/** Asks the person's manager for a decision, with a task title that says what they are deciding. */
async function askManager(
  approvals: Approvals,
  tx: Tx,
  asked: {
    issue: { id: string; prefix: string; number: number };
    requester: string;
    title: string;
    amount: number;
    neededBy: string | null;
  },
): Promise<void> {
  await approvals.trusted(tx).requestApproval({
    approvalProcessKey: MANAGER_APPROVAL,
    record: { recordType: ISSUE_TYPE, recordId: asked.issue.id },
    requesterEmployeeId: asked.requester,
    title: `Approve £${asked.amount} for ${asked.issue.prefix}-${asked.issue.number}: ${asked.title}`,
    description: asked.neededBy ? `Needed by ${asked.neededBy}.` : null,
  });
}

/** The caller's own request in the given status, with the person who asked for it. */
async function ownIssue(
  ctx: SecurityContext,
  tx: Tx,
  issueId: string,
  status: "pending_approval" | "rejected",
) {
  const [issue] = await issuesByIds(tx, [issueId]);
  const requester = ctx.user?.employeeId;
  if (!issue || !requester || issue.requesterId !== requester) {
    throw new ApplicationError("NOT_FOUND", "You have no such request.");
  }
  if (issue.status !== status) {
    throw invalidInput([
      {
        field: "status",
        code: status === "rejected" ? "not_rejected" : "not_pending",
        message:
          status === "rejected"
            ? "Only a rejected request can be asked for again."
            : "This request isn't waiting for a decision.",
      },
    ]);
  }
  return { issue, requester };
}
```

```ts
// src/finishIssueApproval.ts
import { eq, ormOf, type BeforeCommitHandler, type Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { DomainEvents } from "@getbroccoli/sdk/events";
import type { Records } from "@getbroccoli/sdk/records";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { ISSUE_TYPE, issuesByIds } from "./issueRecordType";
import { issues } from "./issueTable";

const SYSTEM = PrincipalSecurityContext.system();

/** Writes the manager's decision onto the issue, in the transaction that decided it. */
export function finishIssueApproval({
  employees,
  records,
}: {
  employees: Employees;
  records: Records;
}): BeforeCommitHandler {
  return async (tx, events) => {
    for (const event of events) {
      if (event.type !== "approvals.approval_finished") continue;
      if (event.payload.recordType !== ISSUE_TYPE) continue;
      await recordDecision({ employees, records }, tx, event.payload);
    }
  };
}

/** The decision and its own history line, whose cause names the run; nothing for an issue no longer waiting. */
async function recordDecision(
  { employees, records }: { employees: Employees; records: Records },
  tx: Tx,
  finished: DomainEvents["approvals.approval_finished"],
): Promise<void> {
  if (finished.endedWithoutOutcome === "replaced") return;
  const [issue] = await issuesByIds(tx, [finished.recordId]);
  if (issue?.status !== "pending_approval") return;
  const status = !finished.outcome
    ? "cancelled"
    : finished.outcome.code === "approved"
      ? "approved"
      : "rejected";
  const decidedBy = finished.outcome?.byEmployeeId ?? null;
  const comment = finished.outcome?.comment ?? null;
  await ormOf(tx)
    .update(issues)
    .set({ status, decidedById: decidedBy, decidedAt: new Date(), decisionComment: comment })
    .where(eq(issues.id, issue.id));
  const person = decidedBy ? (await employees.trusted(tx).read([decidedBy])).get(decidedBy) : null;
  await records.trusted(tx).appendHistory(SYSTEM, {
    recordType: ISSUE_TYPE,
    operation: "UPDATED",
    cause: { kind: "acme.issues.approval_decided", ref: finished.runId },
    records: [
      {
        recordId: issue.id,
        changes: [
          { field: "status", oldValue: issue.status, newValue: status },
          {
            field: "decidedBy",
            oldValue: null,
            newValue: decidedBy,
            newLabel: person ? `${person.firstName} ${person.lastName}` : null,
          },
          { field: "decisionComment", oldValue: issue.decisionComment, newValue: comment },
        ],
      },
    ],
  });
}
```

```ts
// src/issueRecordType.ts: what approvals and its processes read about an issue, beside the port.
export function issueRecordType(orm: Orm): RecordTypeRegistration {
  return {
    // ...the port and the rest as the template declares them...
    // What a request is about is the person who asked: whose manager MANAGER_APPROVAL asks.
    subjectsOf: async (ids, tx) =>
      new Map(
        (await issuesByIds(tx ?? orm, ids)).map(({ id, requesterId }) => [
          id,
          requesterId ?? "public",
        ]),
      ),
    processes: {
      readSubjects: async (tx, ids) =>
        new Map(
          (await issuesByIds(tx, ids)).map(({ id, requesterId }) => [id, requesterId ?? null]),
        ),
      employeeFields: ["requester", "assignee"],
      readEmployees: async (tx, id) => {
        const [issue] = await issuesByIds(tx, [id]);
        return issue ? { requester: issue.requesterId, assignee: issue.assigneeId } : null;
      },
    },
  };
}
```

```ts
// src/index.ts: the grants, the actions, the handler and the cause's label.
const approvalGrants = [
  {
    profile: "EMPLOYEE",
    key: "acme.issues.issue.request.self",
    object: ISSUE,
    actions: ["create", "read", "update"],
    scope: "self",
    fields: ["title", "amount", "neededBy", "status"],
  },
  {
    profile: "EMPLOYEE",
    key: "acme.issues.issue.read.direct_reports",
    object: ISSUE,
    actions: ["read"],
    scope: "direct_reports",
  },
  {
    profile: "ADMIN",
    key: "acme.issues.issue.read.all",
    object: ISSUE,
    actions: ["read"],
    scope: "all",
  },
] satisfies readonly ModuleGrant[];

// In create's return:
//   grants: approvalGrants,
//   pageActions: { ...askForApproval({ approvals, records }) },
//   eventsBeforeCommit: finishIssueApproval({ employees, records }),
//   historyCauses: { "acme.issues.approval_decided": "Decision recorded" },
```

- A person's own grant writes their record by request, so the page's save stores the issue and asks in one transaction; anyone whose grant reaches everyone saves it directly, and no approval is asked.
- `subjectsOf` names the person each issue is about, here its requester: that is whose manager `MANAGER_APPROVAL` asks, so a manager's `direct_reports` grant reads their reports' requests too.
- The decision's cause is the module's own lowercase namespaced id, `acme.issues.approval_decided`, with its words in `create`'s `historyCauses`: History shows "Decision recorded" instead of the bare id. A build that no longer runs the module keeps its words in the web entry's `historyCauses`, which History reads whether the module runs or not.

- The handler runs before the commit: if it throws, the decision rolls back and the task stays to do, so check again there what may still be approved.
- `endedWithoutOutcome` is `run_cancelled` when the requester withdraws or the daily check cancels a run whose approver is gone, and `no_approver` when the decision step had nobody: both cancel the request.
- A request whose approval process is off fails the save with a conflict, and nothing is written: the page saves the issue and asks in one transaction.
- The requester's own words show in the approver's task, under the record's description: `description` holds them, and leaving it out or passing `null` shows the record's description alone. Give the issue's record type a `describe` hook (`^0.1.16`) when its fields need more than Broccoli's fallback, such as the amount and the date it is needed by; the hook must read only what this approver may read.
- The approver decides on the task in Today, not on the module's page; a `RecordList` filtered on `status` is where the manager reads the queue and the requester reads their own. The task shows the requester, the record's Markdown description and its attachments, and links to the page that addresses the issue by id when the module declares exactly one such page.
- `amount` is a whole number of pounds here, and its field label says so; to adopt exact money (SDK `^0.1.38`), migrate existing amounts to a bigint minor-units column and an ISO currency column (multiply pounds by 100 and fill `GBP`). Map both in `storage.money`, set the field to `kind: "money"`, and update action params, saves and reads to use MoneyJson. To keep the field GBP-only, set `currency: "GBP"` and enforce that currency in the save action. A choice field's `tone` arrived in SDK `^0.1.9` and web SDK `^0.1.19`.

## Items, replacing a request and deciding for someone

- Pass `items` (1 to 100 distinct records, each `{ record: { recordType, recordId } }`) and `requireRejectReason` to ask for one decision per item. The approver's task lists the items; the decision approves, rejects or partly approves them, and `approvals.approval_finished` carries `items` in request order and the overall `outcome.code` (`approved`, `rejected` or `partly_approved`).
- To replace a waiting request, use the same transaction for `approvals.trusted(tx).cancelApproval` with reason `"replaced"` and the successor `approvals.trusted(tx).requestApproval`. Call `requestApproval` only if cancellation returns a run ID. Cancellation closes the old task with "Replaced by a newer request" and emits `endedWithoutOutcome: "replaced"`. The handler leaves the subject waiting. If creating the successor fails, the transaction rolls back the cancellation. Other cancellation reasons end with `"run_cancelled"`.
- Use `tasks.markDone` for an explicit choice or individual item answers. `tasks.approve` approves every item on each of up to 50 open approval tasks and returns task-level receipts.
- To decide for an assignee, pass `forAssignee: true` and a nonblank comment. Delegation requires `APPROVE_FOR_OTHERS`. Admin and Owner hold that operation by default. This operation grants no task or record reads. Assignees making their own decisions omit `forAssignee`. The assignee keeps the task and receives a `task_decided_for` email. The outcome names the decider in `byEmployeeId` and the assignee in `onBehalfOfEmployeeId`. Requesters cannot use this operation on their own requests.
