import { it, expect } from "vitest";

import {
  checkAppPages,
  checkManualProcesses,
  checkRecordPorts,
  connectDatabase,
  createLogger,
  employeesHandle,
  exampleModule,
  exampleProcessActions,
  locationRecordType,
  recordsHandle,
} from "#test/support";

it("accepts the example module's pages and record ports at start", async () => {
  const database = connectDatabase("postgres://localhost/unused", createLogger("silent"));
  try {
    const { orm } = database;
    const example = exampleModule.create({
      orm,
      employees: employeesHandle(orm),
      records: recordsHandle(orm),
    });
    const modules = [{ ...example, id: exampleModule.id, dependsOn: exampleModule.dependsOn }];
    expect(() =>
      checkManualProcesses(modules, exampleProcessActions(orm, example), example.triggeringEvents),
    ).not.toThrow();
    expect(() => checkRecordPorts(modules, { location: locationRecordType(orm) })).not.toThrow();
    expect(() => checkAppPages(modules)).not.toThrow();
  } finally {
    await database.close();
  }
});
