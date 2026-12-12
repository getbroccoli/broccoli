import {
  companyService,
  createRecordHistoryService,
  EMPLOYEE,
  expect,
  instances,
  PNG as logo,
  SETUP_HOLDER,
  test,
} from "#test/support";

test("saves the owner's company name and moves setup on to the import step", async ({
  orm,
  seed,
}) => {
  const ctx = await seed.owner();
  const company = companyService(orm);

  const saved = await company.update(ctx, { name: "  Example Ltd  " });

  expect(saved.name).toBe("Example Ltd");
  expect((await company.getCompany(ctx)).name).toBe("Example Ltd");
  expect((await instances.readInstance(orm)).step).toBe("import");
});

test("renames the company after setup is done", async ({ orm, seed }) => {
  const ctx = await seed.owner();
  const company = companyService(orm);
  await company.update(ctx, { name: "Example Ltd" });
  await seed.setupStep("done");

  const saved = await company.update(ctx, { name: "Example Labs" });

  expect(saved.name).toBe("Example Labs");
  expect((await company.getCompany(ctx)).name).toBe("Example Labs");
  expect((await instances.readInstance(orm)).step).toBe("done");
});

test("refuses an employee without changing the company or setup step", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const company = companyService(orm);
  const before = await company.getCompany(owner);

  await expect(company.update(EMPLOYEE, { name: "Example Ltd" })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
  });

  expect(await company.getCompany(owner)).toEqual(before);
  expect((await instances.readInstance(orm)).step).toBe("company");
});

test("leaves the company step unfinished when the name is invalid", async ({ orm, seed }) => {
  const ctx = await seed.owner();
  const company = companyService(orm);

  await expect(company.update(ctx, { name: "   " })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "name", code: "required" }],
  });

  expect((await company.getCompany(ctx)).name).toBeNull();
  expect((await instances.readInstance(orm)).step).toBe("company");
});

test("the setup holder names the company without an owner and moves setup to import", async ({
  orm,
}) => {
  const company = companyService(orm);

  const saved = await company.update(SETUP_HOLDER, { name: "Acme Corp" });

  expect(saved.name).toBe("Acme Corp");
  expect((await company.getCompany(SETUP_HOLDER)).name).toBe("Acme Corp");
  expect((await instances.readInstance(orm)).step).toBe("import");
});

test("keeps the company's history, so open tabs learn of its changes", async ({ orm, seed }) => {
  const actor = await seed.owner();
  const company = companyService(orm);

  await company.update(actor, { name: "Acme Corp" });
  await company.update(actor, { name: "Acme Corp" });
  const { logoFileId } = await company.saveLogo(actor, logo);
  await company.removeLogo(actor);

  const { edges } = await createRecordHistoryService().read(orm, "company", "company", {});
  expect(edges.map(({ node }) => node.changes)).toEqual([
    [{ field: "logoFileId", oldValue: logoFileId, newValue: null }],
    [{ field: "logoFileId", oldValue: null, newValue: logoFileId }],
    [{ field: "name", oldValue: null, newValue: "Acme Corp" }],
  ]);
});
