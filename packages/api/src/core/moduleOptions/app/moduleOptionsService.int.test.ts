import { ormOf, sql, type Tx } from "@getbroccoli/sdk/db";

import {
  ADMIN,
  EXAMPLE_OPTIONS,
  expect,
  lockWait,
  moduleOptionsService,
  test,
} from "#test/support";

test("a module reads its defaults until an admin changes them, then the new values", async ({
  orm,
}) => {
  const { service, readerOf } = await moduleOptionsService(orm);
  const reader = readerOf("example");
  const before = await reader.read(orm);

  await service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } });

  expect(before).toEqual({ keyPrefix: "ISS", startNumber: 1 });
  expect(await reader.read(orm)).toEqual({ keyPrefix: "BRO", startNumber: 1 });
});

test("answers the module's options with their new values", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);

  const changed = await service.update(ADMIN, {
    moduleId: "example",
    values: { keyPrefix: "BRO", startNumber: 400 },
  });

  expect(changed).toMatchObject({
    moduleId: "example",
    label: "Example",
    options: [
      { key: "keyPrefix", kind: "text", value: "BRO", default: "ISS", maxLength: 5 },
      { key: "startNumber", kind: "integer", value: 400, default: 1, min: 1 },
    ],
  });
});

test("a module reads only its own options", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm, {
    modules: [
      { id: "example", options: EXAMPLE_OPTIONS },
      { id: "other", options: EXAMPLE_OPTIONS },
    ],
  });

  await service.update(ADMIN, { moduleId: "other", values: { keyPrefix: "OTH" } });

  expect(await service.readerOf("example").read(orm)).toEqual({ keyPrefix: "ISS", startNumber: 1 });
});

test("a stored value the module's declaration no longer allows reads its default", async ({
  orm,
}) => {
  const { service } = await moduleOptionsService(orm);
  await service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } });
  const keyPrefix = { ...EXAMPLE_OPTIONS.declared.keyPrefix, pattern: "[A-Z]{4}", default: "ISSU" };
  const declared = { ...EXAMPLE_OPTIONS.declared, keyPrefix };

  const { service: later } = await moduleOptionsService(orm, {
    modules: [{ id: "example", options: { ...EXAMPLE_OPTIONS, declared } }],
  });

  expect(await later.readerOf("example").read(orm)).toEqual({ keyPrefix: "ISSU", startNumber: 1 });
});

test("an invalid change stores nothing", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);

  await expect(
    service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO", startNumber: 0 } }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "startNumber", code: "too_small" }],
  });
  expect(await service.readerOf("example").read(orm)).toEqual({ keyPrefix: "ISS", startNumber: 1 });
});

test("a change the module refuses carries its reason and stores nothing", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);
  await service.update(ADMIN, { moduleId: "example", values: { startNumber: 400 } });

  await expect(
    service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO", startNumber: 399 } }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "The start number can't go lower than 400.",
  });
  expect(await service.readerOf("example").read(orm)).toEqual({
    keyPrefix: "ISS",
    startNumber: 400,
  });
});

test("cuts a module's reason to 300 characters without control characters", async ({ orm }) => {
  const refuseChange = () => Promise.resolve(`  Not\u0007 now. ${"x".repeat(400)}`);
  const { service } = await moduleOptionsService(orm, {
    modules: [{ id: "example", options: { ...EXAMPLE_OPTIONS, refuseChange } }],
  });

  const refused = service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } });

  await expect(refused).rejects.toMatchObject({
    code: "CONFLICT",
    message: `Not now. ${"x".repeat(291)}`,
  });
});

test("an empty reason still refuses, with a general one", async ({ orm }) => {
  const refuseChange = () => Promise.resolve(" ");
  const { service } = await moduleOptionsService(orm, {
    modules: [{ id: "example", options: { ...EXAMPLE_OPTIONS, refuseChange } }],
  });

  const refused = service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } });

  await expect(refused).rejects.toMatchObject({
    code: "CONFLICT",
    message: "This module refused the change.",
  });
});

test("a change waits for a module write that read the options, then sees what it wrote", async ({
  orm,
  transact,
}) => {
  await orm.execute(sql`create table example_issues (id integer)`);
  const refuseChange = async (tx: Tx) => {
    const { rows } = await ormOf(tx).execute<{ count: number }>(
      sql`select count(*)::int as count from example_issues`,
    );
    return rows[0]!.count > 0 ? "The prefix can't change once issues exist." : null;
  };
  const { service } = await moduleOptionsService(orm, {
    modules: [{ id: "example", options: { ...EXAMPLE_OPTIONS, refuseChange } }],
  });
  const wait = lockWait(orm);
  const writing = transact(async (tx) => {
    await service.readerOf("example").read(tx);
    await ormOf(tx).execute(sql`insert into example_issues values (1)`);
    await wait.hold(tx);
  });

  const [, changed] = await wait.during(writing, () =>
    service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } }),
  );

  expect(changed).toMatchObject({
    status: "rejected",
    reason: { code: "CONFLICT", message: "The prefix can't change once issues exist." },
  });
});

test("a module that changes the values it is shown changes nothing that is saved", async ({
  orm,
}) => {
  const refuseChange = (_tx: Tx, { next }: { next: Record<string, unknown> }) => {
    try {
      next.keyPrefix = "HACK";
    } catch {
      // A frozen value refuses the write.
    }
    return Promise.resolve(null);
  };
  const { service } = await moduleOptionsService(orm, {
    modules: [{ id: "example", options: { ...EXAMPLE_OPTIONS, refuseChange } }],
  });

  await service.update(ADMIN, { moduleId: "example", values: { keyPrefix: "BRO" } });

  expect(await service.readerOf("example").read(orm)).toMatchObject({ keyPrefix: "BRO" });
});

test("a module reads its defaults before the start gives it a row", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm);
  await orm.execute(sql`delete from module_options`);

  expect(await service.readerOf("example").read(orm)).toEqual({ keyPrefix: "ISS", startNumber: 1 });
});

test("lists the modules' options by label", async ({ orm }) => {
  const { service } = await moduleOptionsService(orm, {
    modules: [
      { id: "zeta", options: { ...EXAMPLE_OPTIONS, label: "Zeta" } },
      { id: "alpha", options: { ...EXAMPLE_OPTIONS, label: "Alpha" } },
    ],
  });

  const listed = await service.list(ADMIN);

  expect(listed.map(({ moduleId }) => moduleId)).toEqual(["alpha", "zeta"]);
});
