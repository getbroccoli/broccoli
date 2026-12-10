# Numbered records

Use this when each new record gets a company-wide number people quote, such as `ISSUE-42`.

```sql
-- drizzle/0001_issues.sql
CREATE TABLE "issues_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"prefix" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"assignee_id" uuid,
	"priority" text DEFAULT 'normal' NOT NULL,
	CONSTRAINT "issues_items_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "issues_counter" ("last" integer NOT NULL);
--> statement-breakpoint
INSERT INTO "issues_counter" ("last") VALUES (0);
```

```ts
// src/issueTable.ts
import { integer, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";

/** An issue; its key is its prefix and number, such as ISSUE-42. */
export const issues = pgTable("issues_items", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  prefix: text("prefix").notNull(),
  number: integer("number").notNull().unique(),
  title: text("title").notNull(),
  assigneeId: uuid("assignee_id"),
  priority: text("priority").notNull().default("normal"),
});

/** One row: the last number an issue took. */
export const issueCounter = pgTable("issues_counter", { last: integer("last").notNull() });
```

```ts
// src/createIssue.ts
import { z } from "zod";
import { ormOf, sql, type Tx } from "@getbroccoli/sdk/db";
import type {
  ModuleOptionDeclarations,
  ModuleOptionsReader,
  PageActionRegistration,
} from "@getbroccoli/sdk/module";

import { ISSUE } from "./issueRecordType";
import { issueCounter, issues } from "./issueTable";

/** `create` returns `options: { label: "Issues", declared: ISSUE_OPTIONS }`. */
export const ISSUE_OPTIONS = {
  prefix: { kind: "text", label: "Key prefix", pattern: "[A-Z]{2,10}", default: "ISSUE" },
} as const satisfies ModuleOptionDeclarations;

/** The next number; the update locks the counter row until `tx` ends. */
export async function takeIssueNumber(tx: Tx): Promise<number> {
  const [counter] = await ormOf(tx)
    .update(issueCounter)
    .set({ last: sql`${issueCounter.last} + 1` })
    .returning({ last: issueCounter.last });
  if (!counter) throw new Error("The issues counter row is missing");
  return counter.last;
}

const CREATE_ISSUE_PARAMS = z.strictObject({ title: z.string().trim().min(1).max(200) });

/** The New issue dialog's save: the issue takes the next number and today's prefix. */
export function createIssue(options: ModuleOptionsReader<typeof ISSUE_OPTIONS>) {
  return {
    "acme.issues.createIssue": {
      params: CREATE_ISSUE_PARAMS,
      run: async (ctx, tx, { title }) => {
        ctx.requireEveryRecord(ISSUE, "create");
        // Options before the counter's lock, as "Settings admins change" asks.
        const { prefix } = await options.read(tx);
        const number = await takeIssueNumber(tx);
        await ormOf(tx).insert(issues).values({ prefix, number, title });
        return { key: `${prefix}-${number}` };
      },
    } satisfies PageActionRegistration<z.infer<typeof CREATE_ISSUE_PARAMS>>,
  };
}
```

- Two creates at once never share a number: the second waits on the counter row's lock until the first commits or rolls back. A rolled-back create gives its number back, so only a deleted issue leaves a gap.
- The counter is not a module option: options are values admins change, and an admin who edits a counter can hand out a number twice. The prefix is an option.
- Not a Postgres sequence: `nextval` is never rolled back, so every failed create skips a number. Use a sequence only when the person says gaps are fine.
- Each issue stores its own prefix and number, so a new prefix applies to new issues only and never renumbers old ones.
- `0001_issues.sql` follows the template's `0000_parking.sql`: add its tag to `drizzle/meta/_journal.json` too, or the package leaves it out and the first create finds no counter.
- Append the issue's `CREATED` history line in `run` too, as "Keeping history" shows.
- Only the migration writes the counter row. A demo part takes numbers through `takeIssueNumber` too; see `demoHistory.md`.
