import { eq, ormOf, sql } from "@getbroccoli/sdk/db";

import { dispatch, expect, test } from "#test/support";
import { manualRunRepository } from "./manualRunRepository";
import { processes } from "./processesTable";

test("reuses a stored definition while another transaction holds the process row", async ({
  transact,
}) => {
  const stored = await transact((tx) => manualRunRepository(tx).retainDefinition(process));

  await transact(async (holder) => {
    await ormOf(holder)
      .select({ id: processes.id })
      .from(processes)
      .where(eq(processes.id, stored.processId))
      .for("update");
    const same = await transact(async (reader) => {
      await ormOf(reader).execute(sql`set local lock_timeout = '200ms'`);
      return manualRunRepository(reader).retainDefinition(process);
    });
    expect(same).toEqual(stored);
  });
});

test("retains a new version of the same process when its definition changes", async ({
  transact,
}) => {
  const first = await transact((tx) => manualRunRepository(tx).retainDefinition(process));
  const definition = { ...dispatch, trigger: { ...dispatch.trigger, layout: "full_screen" } };
  const next = await transact((tx) =>
    manualRunRepository(tx).retainDefinition({ ...process, definition }),
  );
  expect(next.processId).toBe(first.processId);
  expect(next.versionId).not.toBe(first.versionId);
});

const process = {
  key: "example/dispatch",
  name: "Dispatch",
  definition: dispatch,
  valueBindings: {},
};
