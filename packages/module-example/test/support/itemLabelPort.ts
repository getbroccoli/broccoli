import type { Orm } from "@getbroccoli/sdk/db";
import {
  createRecordPortService,
  employeesHandle,
  recordsHandle,
  withLabels,
} from "@getbroccoli/api/testing";

import { exampleModule } from "../../src";

export function itemLabelPort(orm: Orm) {
  const { recordTypes } = exampleModule.create({
    orm,
    employees: employeesHandle(orm),
    records: recordsHandle(orm),
  });
  return createRecordPortService(withLabels(recordTypes, orm));
}
