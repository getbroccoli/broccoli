import { describe, expect, it } from "vitest";
import type { RecordExportRegistration } from "@getbroccoli/sdk/records";

import { EXAMPLE_REGISTRATION } from "../../../../test/support";
import { checkRecordExports } from "./checkRecordExports";

const RECORD_TYPES = { example: EXAMPLE_REGISTRATION };

const FORMAT: RecordExportRegistration = {
  label: "Fleet CSV",
  recordType: "example",
  summary: "one row per job",
  write: () => Promise.resolve({ rows: [] }),
};

describe("checkRecordExports", () => {
  it("gathers every module's formats by name", () => {
    const formats = checkRecordExports(
      [{ id: "acme.fleet", recordExports: { "acme.fleet.csv": FORMAT } }, { id: "acme.rota" }],
      RECORD_TYPES,
    );
    expect(formats).toEqual({ "acme.fleet.csv": FORMAT });
  });

  it("refuses a name outside its module", () => {
    expect(() =>
      checkRecordExports([{ id: "acme.fleet", recordExports: { csv: FORMAT } }], RECORD_TYPES),
    ).toThrow("record export csv must be named acme.fleet.<name>");
  });

  it("refuses a record type that is not registered", () => {
    const exports = { "acme.fleet.csv": { ...FORMAT, recordType: "other_example" as const } };
    expect(() =>
      checkRecordExports([{ id: "acme.fleet", recordExports: exports }], RECORD_TYPES),
    ).toThrow("record export acme.fleet.csv exports other_example, which is no record type here");
  });
});
