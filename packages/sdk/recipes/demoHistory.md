# Demo rows with history

Use this so a fresh sandbox's `History` element shows how each demo record began, instead of nothing.

```ts
// src/demo.ts
import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { takeIssueNumber } from "./createIssue";
import { ISSUE_TYPE } from "./issueRecordType";
import { issues } from "./issueTable";

const DEMO_TITLES = ["Printer on floor 2 jams", "Badge reader fails", "Kitchen tap leaks"];

/** The demo company's issues, each with the history line of its creation. */
export function issuesDemo(records: Records) {
  return {
    fill: async (ctx: SecurityContext, tx: Tx, people: readonly Employee[]) => {
      const created = [];
      for (const [index, title] of DEMO_TITLES.entries()) {
        const assignee = people[index];
        const [issue] = await ormOf(tx)
          .insert(issues)
          // The prefix option's default: a fresh sandbox has no other.
          .values({
            prefix: "ISSUE",
            number: await takeIssueNumber(tx),
            title,
            assigneeId: assignee?.id,
          })
          .returning();
        created.push({
          recordId: issue!.id,
          changes: [
            { field: "title", oldValue: null, newValue: title },
            {
              field: "assignee",
              oldValue: null,
              newValue: assignee?.id ?? null,
              newLabel: assignee ? `${assignee.firstName} ${assignee.lastName}` : null,
            },
          ],
        });
      }
      // `ctx` runs as Broccoli, so each line's author is Broccoli.
      await records.trusted(tx).appendHistory(ctx, {
        recordType: ISSUE_TYPE,
        operation: "CREATED",
        cause: { kind: "ADDED_WITH_DEMO" },
        records: created,
      });
    },
  };
}

// In `create`, which takes `records: Records`: parts: { demo: issuesDemo(records) }
```

- `operation` is `CREATED`, `UPDATED` or `DELETED`. A created line has `oldValue: null` for each field it sets.
- `cause: { kind: "ADDED_WITH_DEMO" }` makes `History` show the line as "Added with demo", on a module's record and on an employee alike.
- `ISSUE_TYPE` must be in `RecordTypes`; the lines follow "Keeping history".
- Pass the fill's own `ctx`; the fill follows "Demo data". `appendHistory` still publishes `records.changed` for its lines.
