import { it, expect } from "vitest";

import {
  checkManualProcesses,
  connectDatabase,
  createLogger,
  employeesHandle,
  exampleModule,
  exampleProcessActions,
  recordsHandle,
} from "#test/support";

it("accepts the example module's pages at start", async () => {
  const database = connectDatabase("postgres://localhost/unused", createLogger("silent"));
  try {
    const { orm } = database;
    const example = exampleModule.create({
      orm,
      employees: employeesHandle(orm),
      records: recordsHandle(orm),
    });
    expect(() =>
      checkManualProcesses(
        [{ ...example, id: exampleModule.id, dependsOn: exampleModule.dependsOn }],
        exampleProcessActions(orm, example),
        example.triggeringEvents,
      ),
    ).not.toThrow();
  } finally {
    await database.close();
  }
});
