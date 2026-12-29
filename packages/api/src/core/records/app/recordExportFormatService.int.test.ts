import type { Orm } from "@getbroccoli/sdk/db";
import type { RecordExportRegistration, RecordTypeRegistration } from "@getbroccoli/sdk/records";

import {
  ADMIN,
  clearWorkspace,
  createLogger,
  expect,
  OWNER,
  test,
  testTransactor,
} from "#test/support";
import { createRecordExportFormatService, type RecordExportFormatService } from ".";

const FORMAT = "acme.fleet.csv";

/** Writes one row per record. */
const JOBS_CSV: RecordExportRegistration = {
  label: "Fleet CSV",
  recordType: "example",
  summary: "one row per job",
  write: (_ctx, recordIds) => Promise.resolve({ rows: recordIds.map((id) => ({ Job: id })) }),
};

test("shows what an export would hold without remembering its records", async ({ orm }) => {
  const missing = { message: "job-2 has no driver.", recordIds: ["job-2"], blocks: true };
  const exports = service(orm, {
    write: () =>
      Promise.resolve({
        rows: [
          { Job: "job-1", Driver: "Sam" },
          { Job: "job-2", Driver: null },
        ],
        problems: [missing],
      }),
  });
  const preview = await exports.preview(OWNER, JOBS);

  expect(preview).toEqual({
    recordIds: ["job-1", "job-2"],
    recordCount: 2,
    exportedCount: 0,
    headers: ["Job", "Driver"],
    rows: [
      ["job-1", "Sam"],
      ["job-2", null],
    ],
    rowCount: 2,
    emptyColumns: [{ header: "Driver", rowCount: 1 }],
    problems: [missing],
    facts: [],
  });
  expect(await exports.preview(OWNER, JOBS)).toMatchObject({ exportedCount: 0 });
});

test("downloads the format's rows as a CSV file named after it", async ({ orm }) => {
  const file = await service(orm).download(OWNER, JOBS);

  expect(file).toMatchObject({ name: "fleet-csv.csv", text: "\uFEFFJob\r\njob-1\r\njob-2\r\n" });
});

test("leaves out records exported before in the same format", async ({ orm }) => {
  const exports = service(orm);
  await exports.download(OWNER, { format: FORMAT, recordIds: ["job-1"] });

  expect(await exports.preview(OWNER, JOBS)).toMatchObject({
    recordIds: ["job-2"],
    exportedCount: 1,
    rows: [["job-2"]],
  });
  expect(await exports.preview(OWNER, { ...JOBS, includeExported: true })).toMatchObject({
    recordCount: 2,
  });
  await exports.download(OWNER, JOBS);
  await expect(exports.download(OWNER, JOBS)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "There is nothing to export.",
  });
});

test("remembers nothing for a plain format", async ({ orm }) => {
  const exports = service(orm, { plain: true });
  await exports.download(OWNER, JOBS);

  expect(await exports.preview(OWNER, JOBS)).toMatchObject({ recordCount: 2, exportedCount: 0 });
});

test("refuses a download in the words of the problem that blocks it", async ({ orm }) => {
  const exports = service(orm, {
    write: (_ctx, recordIds) =>
      Promise.resolve({
        rows: recordIds.map((id) => ({ Job: id })),
        problems: recordIds.includes("job-2")
          ? [{ message: "job-2 is paid.", recordIds: ["job-2"], blocks: true }]
          : [],
      }),
  });

  await expect(exports.download(OWNER, JOBS)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "job-2 is paid.",
  });
  await expect(
    exports.download(OWNER, { ...JOBS, leaveOutRecordIds: ["job-2"] }),
  ).resolves.toMatchObject({ recordCount: 1 });
});

test("refuses records that are gone or that the caller may not read", async ({ orm }) => {
  await expect(
    service(orm).preview(OWNER, { format: FORMAT, recordIds: ["job-1", "job-9"] }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("hides and refuses a format the caller is not allowed", async ({ orm }) => {
  const exports = service(orm, { allowed: (ctx) => Promise.resolve(ctx === OWNER) });
  await exports.download(OWNER, JOBS);

  expect(await exports.readFormats(ADMIN, "example")).toEqual([]);
  expect((await exports.readPastExports(ADMIN, "example", { first: 10 })).edges).toEqual([]);
  await expect(exports.preview(ADMIN, JOBS)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("asks for each input as a date", async ({ orm }) => {
  const exports = service(orm, { inputs: [PAYMENT_DATE] });

  await expect(exports.preview(OWNER, JOBS)).rejects.toMatchObject({
    fieldErrors: [{ field: "paymentDate", code: "required" }],
  });
  await expect(
    exports.preview(OWNER, { ...JOBS, inputsJson: { paymentDate: "31 January" } }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "paymentDate", code: "invalid" }] });
  await expect(exports.preview(OWNER, PAID_JOBS)).resolves.toMatchObject({ recordCount: 2 });
});

test("downloads a past export again without the records that are gone", async ({ orm }) => {
  await service(orm).download(OWNER, JOBS);
  const later = service(orm, {}, ["job-2"]);
  const [past] = (await later.readPastExports(OWNER, "example", { first: 10 })).edges;

  expect(past!.node).toMatchObject({
    format: FORMAT,
    label: "Fleet CSV",
    recordCount: 2,
    createdBy: OWNER.user!.userId,
  });
  expect(await later.downloadAgain(OWNER, past!.node.id)).toMatchObject({
    text: "\uFEFFJob\r\njob-2\r\n",
    missingCount: 1,
  });
});

test("downloads a past export again in the order it was made", async ({ orm }) => {
  const exports = service(orm);
  await exports.download(OWNER, { format: FORMAT, recordIds: ["job-2", "job-1"] });

  const file = await exports.downloadAgain(OWNER, await latestExport(exports));

  expect(file).toMatchObject({ text: "\uFEFFJob\r\njob-2\r\njob-1\r\n" });
});

test("downloads a past export again without an answer its format no longer asks for", async ({
  orm,
}) => {
  await service(orm, { inputs: [PAYMENT_DATE] }).download(OWNER, PAID_JOBS);
  const later = service(orm);

  const file = await later.downloadAgain(OWNER, await latestExport(later));

  expect(file).toMatchObject({ recordCount: 2 });
});

test("refuses to download a past export again when its format asks for more now", async ({
  orm,
}) => {
  await service(orm).download(OWNER, JOBS);
  const later = service(orm, { inputs: [PAYMENT_DATE] });

  await expect(later.downloadAgain(OWNER, await latestExport(later))).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This format asks for more than it did then. Make a new export.",
  });
});

test("forgets past exports when the workspace is cleared", async ({ orm, transact }) => {
  const exports = service(orm);
  await exports.download(OWNER, JOBS);

  await transact((tx) => clearWorkspace(orm)(ADMIN, tx));

  expect((await exports.readPastExports(OWNER, "example", { first: 10 })).edges).toEqual([]);
});

const JOBS = { format: FORMAT, recordIds: ["job-1", "job-2"] };
const PAYMENT_DATE = { name: "paymentDate", label: "Payment date", kind: "date" } as const;
const PAID_JOBS = { ...JOBS, inputsJson: { paymentDate: "2027-01-31" } };

async function latestExport(exports: RecordExportFormatService): Promise<string> {
  const { edges } = await exports.readPastExports(OWNER, "example", { first: 1 });
  return edges[0]!.node.id;
}

/** The export service with one format, over example records of which only `recordIds` exist. */
function service(
  orm: Orm,
  format: Partial<RecordExportRegistration> = {},
  recordIds: readonly string[] = ["job-1", "job-2"],
): RecordExportFormatService {
  const registration: RecordTypeRegistration = {
    graphqlType: "Example",
    canonicalId: (id) => id,
    loadRecords: (ids) =>
      Promise.resolve(
        new Map(ids.filter((id) => recordIds.includes(id)).map((id) => [id, { id }])),
      ),
    readableIds: (_ctx, ids) => Promise.resolve(new Set(ids)),
  };
  return createRecordExportFormatService({
    formats: { [FORMAT]: { ...JOBS_CSV, ...format } },
    registry: { example: registration },
    orm,
    transact: testTransactor(orm),
    logger: createLogger("silent"),
  });
}
