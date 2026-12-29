# Export records in a new format

Use `@getbroccoli/sdk` 0.2.28 or later. Use this when an app outside Broccoli imports a file with its own columns, such as "our payroll provider wants one row per claim". The record type may be another module's.

Broccoli does the rest: the format shows under "Export in another format…" on that type's lists, with a preview, the warnings you return, a download, Past exports and a mark on the records that went out. The records keep their state: exporting a claim does not pay it.

This one adds a format for Expenses claims. The module lists `"expenses"` and `"employees"` in the manifest's `dependsOn`, and types the part of the Expenses handle it uses:

```ts
// src/payrollExport.ts
import type { Employees } from "@getbroccoli/sdk/employees";
import type { RecordExportRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** Another module's record type, named here so `recordType` accepts it. */
    "expenses.Claim": true;
  }
}

interface ClaimLine {
  claimId: string;
  employeeId: string;
  approved: boolean;
  amountMinor: bigint;
}

export interface Expenses {
  /** The lines of these claims the caller may read. */
  readClaimLines(ctx: SecurityContext, claimIds: readonly string[]): Promise<ClaimLine[]>;
}

const WAITING = "Some claims have nothing approved yet. Leave them out.";

/** One row per claim, as our payroll provider imports it. */
export function payrollExport(expenses: Expenses, employees: Employees): RecordExportRegistration {
  return {
    label: "Acme payroll",
    recordType: "expenses.Claim",
    summary: "one row per claim",
    async write(ctx, claimIds) {
      const lines = await expenses.readClaimLines(ctx, claimIds);
      const claims = Map.groupBy(
        lines.filter(({ approved }) => approved),
        ({ claimId }) => claimId,
      );
      const waiting = claimIds.filter((id) => !claims.has(id));
      const people = await employees.read(ctx, [...new Set(lines.map((line) => line.employeeId))]);
      return {
        rows: [...claims.values()].map((own) => ({
          Employee: people.get(own[0]!.employeeId)?.email ?? null,
          Amount: pounds(own.reduce((sum, { amountMinor }) => sum + amountMinor, 0n)),
        })),
        problems:
          waiting.length > 0 ? [{ message: WAITING, recordIds: waiting, blocks: true }] : [],
      };
    },
  };
}

function pounds(minor: bigint): string {
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}
```

Return it from `create`, under your module's id:

```ts
recordExports: { "acme.payroll.claims": payrollExport(expenses, employees) },
```

- `null` in a cell means missing: the preview says "Empty" and counts it. `""` means empty on purpose, such as a column you never fill. Never guess a value: a wrong row is worse than a warning.
- Every row has the same headers in the same order. They are the file's first line.
- A problem with `blocks: true` stops the download. With `recordIds`, people can leave those records out with one press; without them it is about the whole file.
- `write` runs for the preview, the download and every later download, so it only reads. Read other records through handles with `ctx`, never your own SQL on their tables.
- `allowed(ctx)` hides the format from people who should not use it. Without it, everyone who may read the records can.
- `inputs: [{ name: "paymentDate", label: "Payment date", kind: "date" }]` asks for a day first; `write` gets it as `inputs.paymentDate`, `YYYY-MM-DD`.
- For a layout that is not a table with headers, also return `file: { name, text }`. The preview still shows `rows`, so mask in `rows` what people should not see on screen, such as account numbers.

Test the whole file `write` makes for two or three records, not single cells.
