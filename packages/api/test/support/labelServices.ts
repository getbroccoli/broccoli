import type { Orm } from "@getbroccoli/sdk/db";

import { createLabelService } from "../../src/core/labels";
import { createLogger } from "../../src/core/logger";
import { employeeRecordType, securityForWrite } from "../../src/modules/employees";
import { recordsHandle } from "./recordsHandle";

export const LABEL_TEST_RECORD_TYPE = "example";

export function labelServices(orm: Orm) {
  const employee = employeeRecordType(orm);
  const recordTypes = { [LABEL_TEST_RECORD_TYPE]: { ...employee, labels: true }, employee };
  return {
    labels: createLabelService({
      orm,
      logger: createLogger("silent"),
      recordTypes,
      securityForWrite,
    }),
    records: recordsHandle(orm, recordTypes),
  };
}
