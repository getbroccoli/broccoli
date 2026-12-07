import { employeeServices, expect, importServices, instances, OWNER, test } from "#test/support";

test("refuses a conditional approval when the review has ready people and keeps setup at import", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const source = await seed.importSource();
  await seed.importEmployees(source.id, [
    { firstName: "Avery", lastName: "Stone", email: "avery@example.com" },
  ]);
  const imports = importServices(orm);

  await expect(
    imports.approveImport(
      owner,
      (await imports.reads.readReview(owner)).version,
      "WITHOUT_READY_PEOPLE",
    ),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "Your import has people to review.",
  });

  expect((await instances.readInstance(orm)).step).toBe("import");
  expect((await employeeServices(orm).listEmployees(OWNER, {})).edges).toEqual([]);
});

test("approves an empty import under the condition that it has no ready people", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  await seed.setupStep("import");
  const imports = importServices(orm);

  await imports.approveImport(
    owner,
    (await imports.reads.readReview(owner)).version,
    "WITHOUT_READY_PEOPLE",
  );

  expect((await instances.readInstance(orm)).step).toBe("ready");
});
