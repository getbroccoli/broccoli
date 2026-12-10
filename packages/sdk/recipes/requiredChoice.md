# A choice a person must set

Use this for a choice field that always holds one of its options, such as an issue's priority.

```ts
// src/issuePriority.ts
import { z } from "zod";
import { ApplicationError, invalidInput } from "@getbroccoli/sdk";
import { eq, ormOf } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { FieldDescription, Records } from "@getbroccoli/sdk/records";

import { ISSUE, ISSUE_TYPE } from "./issueRecordType";
import { issues } from "./issueTable";

const PRIORITIES = [
  { id: "low", label: "Low" },
  { id: "normal", label: "Normal" },
  { id: "high", label: "High" },
];

/** In the port's `fields`, and `priority` in `permissions.editableFields`. Forms offer no None. */
export const PRIORITY_FIELD: FieldDescription = {
  name: "priority",
  label: "Priority",
  kind: "choice",
  options: PRIORITIES,
  required: true,
  filterable: true,
};

// Nullish: a form that starts empty sends null or nothing, and `run` names the field.
const SET_PRIORITY_PARAMS = z.strictObject({ issueId: z.uuid(), priority: z.string().nullish() });

/** The issue page's priority field, saved on change; refuses an empty or unknown priority. */
export function setPriority(records: Records) {
  return {
    "acme.issues.setPriority": {
      params: SET_PRIORITY_PARAMS,
      run: async (ctx, tx, { issueId, priority }) => {
        // An issue is about nobody, so its subject is "public".
        await ctx.requireWrite(ISSUE, ["public"], ["priority"]);
        if (!priority) {
          throw new ApplicationError("INVALID_INPUT", "Choose a priority.", [
            { field: "priority", code: "required" },
          ]);
        }
        if (!PRIORITIES.some(({ id }) => id === priority)) {
          throw invalidInput([{ field: "priority", code: "invalid" }]);
        }
        const [issue] = await ormOf(tx)
          .select()
          .from(issues)
          .where(eq(issues.id, issueId))
          .for("update");
        if (!issue) throw new ApplicationError("NOT_FOUND", "There is no such issue.");
        if (issue.priority === priority) return;
        await ormOf(tx).update(issues).set({ priority }).where(eq(issues.id, issueId));
        await records.trusted(tx).appendHistory(ctx, {
          recordType: ISSUE_TYPE,
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [
            {
              recordId: issue.id,
              changes: [{ field: "priority", oldValue: issue.priority, newValue: priority }],
            },
          ],
        });
      },
    } satisfies PageActionRegistration<z.infer<typeof SET_PRIORITY_PARAMS>>,
  };
}
```

- `required` needs `options`: start refuses a required choice field without them.
- `required` only hides None in a form. A form still starts empty on a record with no value yet, such as a new one, and anyone may call the action by name. So every action that saves the field checks it.
- `ApplicationError("INVALID_INPUT", message, fieldErrors)` shows its message on the page and names the field for an agent. `invalidInput(fieldErrors)` does the same with a general message.
- So a record never lacks the value, give the column a default, as `numberedRecords.md`'s `priority` has, or check it in the action that creates the record.
- Bind the field to the action as "Fields that save on change" shows.
