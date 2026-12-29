import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { NO_SETUP_INVITES } from "../../../core/instance";
import { expect, EMPLOYEE, importServices, test } from "#test/support";

// The external agent's operations admit their own callers; their tests check them. The demo
// start takes no caller: the start it returns checks the caller setup runs it with.
type ImportServices = Omit<
  ReturnType<typeof importServices>,
  "reportAddedPeople" | "sentJobs" | "answeredMapping" | "originalFileReads" | "prepareDemoStart"
> & {
  originalFileReads: Omit<
    ReturnType<typeof importServices>["originalFileReads"],
    "readOriginalBytes" | "addReadPeople"
  >;
};

/** Every use case by name; a service's as `service.name`, so none can be left out below. */
type UseCaseName = {
  [Name in keyof ImportServices]: ImportServices[Name] extends (...args: never[]) => unknown
    ? Name
    : `${Name}.${keyof ImportServices[Name] & string}`;
}[keyof ImportServices];

const calls = {
  "originalFileReads.allowOriginalFileRead": (imports, ctx) =>
    imports.originalFileReads.allowOriginalFileRead(ctx, "missing", "broccoli_ai"),
  "originalFileReads.readOriginalFile": (imports, ctx) =>
    imports.originalFileReads.readOriginalFile(ctx, {
      sourceId: "missing",
      attempt: 0,
      aiSource: null,
    }),
  "files.uploadFile": (imports, ctx) =>
    imports.files.uploadFile(ctx, { name: "staff.csv", bytes: Buffer.from("Name\nAvery Stone") }),
  "files.mapFile": (imports, ctx) =>
    imports.files.mapFile(ctx, { sourceId: "missing", attempt: 0 }),
  "files.markFileFailed": (imports, ctx) =>
    imports.files.markFileFailed(ctx, { sourceId: "missing", attempt: 0 }),
  "files.retryFile": (imports, ctx) => imports.files.retryFile(ctx, "missing"),
  removeSource: (imports, ctx) => imports.removeSource(ctx, "missing"),
  readSlack: (imports, ctx) => imports.readSlack(ctx),
  "reads.listSources": (imports, ctx) => imports.reads.listSources(ctx),
  "reads.readSources": (imports, ctx) => imports.reads.readSources(ctx, []),
  "reads.countEmployees": (imports, ctx) => imports.reads.countEmployees(ctx, []),
  "reads.readProgress": (imports, ctx) => imports.reads.readProgress(ctx),
  "reads.readReview": (imports, ctx) => imports.reads.readReview(ctx),
  "reads.listEmployeeRecords": (imports, ctx) =>
    imports.reads.listEmployeeRecords(ctx, { sourceId: "missing" }),
  "reads.readImportPhoto": (imports, ctx) =>
    imports.reads.readImportPhoto(ctx, "0199f6c4-0000-7000-8000-000000000000"),
  "choices.chooseManager": (imports, ctx) =>
    imports.choices.chooseManager(ctx, { keys: ["missing"], managerKey: null }),
  "choices.chooseEmployeeValue": (imports, ctx) =>
    imports.choices.chooseEmployeeValue(ctx, { key: "missing", field: "jobTitle", choice: null }),
  "choices.chooseSourceForAll": (imports, ctx) =>
    imports.choices.chooseSourceForAll(ctx, { field: "jobTitle", sourceId: "missing" }),
  "choices.setLeftOut": (imports, ctx) =>
    imports.choices.setLeftOut(ctx, { key: "missing", leftOut: true }),
  "choices.leaveOutIncomplete": (imports, ctx) =>
    imports.choices.leaveOutIncomplete(ctx, { reason: "email" }),
  startDemo: (imports, ctx) => imports.startDemo(ctx),
  addApprovedPeople: (imports, ctx, tx) =>
    imports.addApprovedPeople(ctx, tx, {
      ...NO_SETUP_INVITES,
      ownerUserId: "owner",
      ownerAccount: "existing",
      ownerEmail: "owner@example.com",
      linkOrigin: "https://broccoli.example.com",
    }),
  approveImport: (imports, ctx) => imports.approveImport(ctx, "any-version"),
  finishImport: (imports, ctx) => imports.finishImport(ctx),
  deleteFinishedImport: (imports, ctx, tx) => imports.deleteFinishedImport(ctx, tx),
  reopenReview: (imports, ctx) => imports.reopenReview(ctx),
} satisfies Record<UseCaseName, (imports: ImportServices, ctx: SecurityContext, tx: Tx) => unknown>;

test.for(Object.entries(calls))("%s refuses an employee", async ([, call], { orm, transact }) => {
  const imports = importServices(orm);

  await expect(
    Promise.resolve().then(async () => {
      await transact(async (tx) => {
        await call(imports, EMPLOYEE, tx);
      });
    }),
  ).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
    fieldErrors: [],
  });
});
