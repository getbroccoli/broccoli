import type { Orm, Tx } from "@getbroccoli/sdk/db";

import {
  employeeServices,
  expect,
  importServices,
  OWNER,
  SETUP_HOLDER,
  storedFileIds,
  test,
  instances,
} from "#test/support";

import { createImportDemoService } from "./importDemoService";

test("starting the demo completes setup", async ({ orm, seed }) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const imports = importServices(orm);

  await imports.startDemo(owner);

  expect((await instances.readInstance(orm)).step).toBe("done");
});

test("the prepared demo start completes setup and fills the demo company in the caller's transaction", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const filledIn: Tx[] = [];
  const startDemo = await createImportDemoService({
    transact,
    prepareDemoFill: () =>
      Promise.resolve((tx: Tx) => {
        filledIn.push(tx);
        return Promise.resolve();
      }),
  }).prepareDemoStart();

  await transact(async (tx) => {
    await startDemo(owner, tx);
    expect(filledIn).toEqual([tx]);
  });

  expect((await instances.readInstance(orm)).step).toBe("done");
});

test.for(["owner", "company", "done"] as const)(
  "starting the demo does nothing at the %s step",
  async (step, { orm, seed }) => {
    const owner = await seed.owner();
    await seed.setupStep(step);
    const imports = importServices(orm);

    await imports.startDemo(owner);

    expect((await instances.readInstance(orm)).step).toBe(step);
    expect(await hasEmployees(orm)).toBe(false);
  },
);

test("the setup holder starts the demo without an owner and moves setup to owner", async ({
  orm,
  seed,
}) => {
  await seed.setupStep("import");
  const imports = importServices(orm);

  await imports.startDemo(SETUP_HOLDER);

  expect((await instances.readInstance(orm)).step).toBe("owner");
});

test("starting the demo fills the demo company before an owner exists", async ({ orm, seed }) => {
  await seed.setupStep("import");
  const imports = importServices(orm);

  await imports.startDemo(SETUP_HOLDER);

  expect(await hasEmployees(orm)).toBe(true);
});

test("keeps setup at import when the demo fill fails", async ({ orm, seed }) => {
  await seed.setupStep("import");
  const imports = importServices(orm, {
    prepareDemoFill: () => Promise.resolve(() => Promise.reject(new Error("fill failed"))),
  });

  await expect(imports.startDemo(SETUP_HOLDER)).rejects.toThrow("fill failed");

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect(await hasEmployees(orm)).toBe(false);
});

test("refuses starting the demo when the import has an employee record and leaves it", async ({
  orm,
  seed,
}) => {
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com" },
  ]);
  const imports = importServices(orm);

  await expect(imports.startDemo(SETUP_HOLDER)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Remove the people you added or finish reading the files before exploring the demo.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect(await imports.reads.listSources(SETUP_HOLDER)).toMatchObject([{ id: source.id }]);
  expect((await imports.reads.readReview(SETUP_HOLDER)).employeeCount).toBe(1);
});

test("refuses starting the demo while a file is being read", async ({ orm, seed }) => {
  await seed.setupStep("import");
  await seed.fileSource({ content: "Name\nAvery Stone" });
  const imports = importServices(orm);

  await expect(imports.startDemo(SETUP_HOLDER)).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Remove the people you added or finish reading the files before exploring the demo.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
});

test("the prepared demo start refuses when the import has an employee record", async ({
  orm,
  seed,
  transact,
}) => {
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [{}]);
  const startDemo = await createImportDemoService({
    transact,
    prepareDemoFill: () => Promise.resolve(() => Promise.resolve()),
  }).prepareDemoStart();

  await expect(transact((tx) => startDemo(SETUP_HOLDER, tx))).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Remove the people you added or finish reading the files before exploring the demo.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
});

test("starting the demo with only a failed file discards the import and its file", async ({
  orm,
  seed,
}) => {
  await seed.setupStep("import");
  await seed.fileSource({ content: "Name\nAvery Stone", status: "failed", failure: "unavailable" });
  const importFiles = await storedFileIds(orm);
  expect(importFiles).toHaveLength(1);
  const imports = importServices(orm);

  await imports.startDemo(SETUP_HOLDER);

  expect(await imports.reads.listSources(SETUP_HOLDER)).toEqual([]);
  const remainingFiles = await storedFileIds(orm);
  expect(remainingFiles.filter((id) => importFiles.includes(id))).toEqual([]);
});

test("gives the demo company's employees managers", async ({ orm, seed }) => {
  await seed.setupStep("import");

  await importServices(orm).startDemo(SETUP_HOLDER);

  const employees = employeeServices(orm);
  const { edges } = await employees.listEmployees(OWNER, { first: 100 });
  const people = edges.map(({ node }) => node);
  const managers = await employees.readManagers(
    OWNER,
    people.map(({ id }) => id),
  );
  const ceo = people.find(({ jobTitle }) => jobTitle === "CEO")!;
  expect(people).toHaveLength(40);
  expect(managers.get(ceo.id) ?? null).toBeNull();
  expect(
    people
      .filter(({ id }) => id !== ceo.id)
      .every(({ id }) => {
        const manager = managers.get(id);
        return (
          manager != null && manager.id !== id && people.some((person) => person.id === manager.id)
        );
      }),
  ).toBe(true);
});

async function hasEmployees(orm: Orm): Promise<boolean> {
  const { edges } = await employeeServices(orm).listEmployees(OWNER, { first: 1 });
  return edges.length > 0;
}
