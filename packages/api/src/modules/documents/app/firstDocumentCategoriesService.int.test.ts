import {
  contractDocument,
  documentCategoryService,
  documentReaders,
  documentService,
  expect,
  firstDocumentCategories,
  hrHolder,
  test,
  VISA_CATEGORY_ID,
  VISA_CATEGORY_KEY,
} from "#test/support";

test("is not set up until a category exists, and only HR is offered suggestions", async ({
  orm,
  seed,
}) => {
  const { asAna } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  const first = await firstDocumentCategories(orm);

  expect(await first.readSetup(asAna)).toEqual({
    isSetUp: false,
    canSetUp: false,
    suggestions: [],
  });
  expect(await first.readSetup(hr)).toMatchObject({ isSetUp: false, canSetUp: true });
});

test("without categories, the employee and their manager see a new file and colleagues do not", async ({
  orm,
  seed,
}) => {
  const { ana, asAna, asBen, asPriya, admin } = await documentReaders(orm, seed);
  const first = await firstDocumentCategories(orm);
  await first.setUpWithoutCategories(await hrHolder(orm, seed));
  const documents = documentService(orm);

  const { id } = await documents.add(admin, {
    ...contractDocument(ana),
    category: "general_employee",
  });

  expect(await documents.readDownload(asAna, id)).not.toBeNull();
  expect(await documents.readDownload(asBen, id)).not.toBeNull();
  expect(await documents.readDownload(asPriya, id)).toBeNull();
});

test("without categories, nobody chooses who sees a single file", async ({ orm, seed }) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const first = await firstDocumentCategories(orm);
  await first.setUpWithoutCategories(await hrHolder(orm, seed));

  const adding = documentService(orm).add(admin, {
    ...contractDocument(ana),
    category: "general_employee",
    visibility: "VISIBLE_TO_HR_ONLY",
  });

  await expect(adding).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("creates the chosen suggestions with their access, then the company's own", async ({
  orm,
  seed,
}) => {
  const first = await firstDocumentCategories(orm, () => VISA_CATEGORY_ID);

  const setup = await first.setUpWithCategories(await hrHolder(orm, seed), {
    suggestionKeys: ["payslips", "right_to_work"],
    ownCategories: [
      {
        name: "Visas",
        kind: "EMPLOYEE_DOCUMENTS",
        sensitive: true,
        visibility: "VISIBLE_TO_HR_AND_MANAGER",
        confirmedLosingProfileKeys: ["ADMIN"],
      },
    ],
  });

  expect(setup.isSetUp).toBe(true);
  expect(await documentService(orm).listAllCategories()).toMatchObject([
    { key: "right_to_work", sensitive: true, visibility: "VISIBLE_TO_HR_ONLY" },
    { key: "payslips", sensitive: false, visibility: "VISIBLE_TO_HR_AND_EMPLOYEE" },
    {
      key: VISA_CATEGORY_KEY,
      name: "Visas",
      sensitive: true,
      visibility: "VISIBLE_TO_HR_AND_MANAGER",
    },
  ]);
});

test("refuses a setup with a sensitive category of the company's own until who won't see it is confirmed", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  const first = await firstDocumentCategories(orm);

  const settingUp = first.setUpWithCategories(hr, {
    suggestionKeys: ["payslips"],
    ownCategories: [{ name: "Visas", kind: "EMPLOYEE_DOCUMENTS", sensitive: true }],
  });

  await expect(settingUp).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await first.readSetup(hr)).toMatchObject({ isSetUp: false });
});

test("refuses a setup with no category chosen", async ({ orm, seed }) => {
  const first = await firstDocumentCategories(orm);

  await expect(
    first.setUpWithCategories(await hrHolder(orm, seed), { suggestionKeys: [], ownCategories: [] }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses a second setup", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  const first = await firstDocumentCategories(orm);
  await first.setUpWithoutCategories(hr);

  await expect(first.setUpWithoutCategories(hr)).rejects.toMatchObject({ code: "CONFLICT" });
});

test("refuses a setup by someone who may not manage categories", async ({ orm, seed }) => {
  const { asAna } = await documentReaders(orm, seed);
  const first = await firstDocumentCategories(orm);

  await expect(first.setUpWithoutCategories(asAna)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("refuses a setup naming a suggestion we do not offer", async ({ orm, seed }) => {
  const first = await firstDocumentCategories(orm);

  await expect(
    first.setUpWithCategories(await hrHolder(orm, seed), {
      suggestionKeys: ["payslips", "holiday_photos"],
      ownCategories: [],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "suggestionKeys", code: "invalid" }],
  });
});

test("without categories, the access of employees' files stays as it was set up", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const categories = documentCategoryService(orm);
  const change = { key: "general_employee", visibility: "VISIBLE_TO_HR_ONLY" } as const;

  await expect(categories.setVisibility(hr, change)).rejects.toMatchObject({ code: "CONFLICT" });

  await categories.create(hr, { name: "Visas", kind: "EMPLOYEE_DOCUMENTS" });
  expect(await categories.setVisibility(hr, change)).toMatchObject(change);
});

test("without categories, the place files are kept in cannot be deleted", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const categories = documentCategoryService(orm);

  await expect(categories.delete(hr, "general_company")).rejects.toMatchObject({
    code: "CONFLICT",
  });

  await categories.create(hr, { name: "Policies", kind: "COMPANY_DOCUMENTS" });
  expect(await categories.delete(hr, "general_company")).toBe("general_company");
});

test("the first category goes by its name once there is another, even to who reads only the first", async ({
  orm,
  seed,
}) => {
  const { ana, asAna } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const documents = documentService(orm);
  const categoriesAnaSees = async () =>
    (await documents.listFor(asAna, ana))!.categories.map(({ category }) => category);

  expect(await categoriesAnaSees()).toMatchObject([{ key: "general_employee", general: true }]);

  await documentCategoryService(orm).create(hr, {
    name: "Investigations",
    kind: "EMPLOYEE_DOCUMENTS",
    sensitive: true,
    visibility: "VISIBLE_TO_HR_ONLY",
    confirmedLosingProfileKeys: ["ADMIN"],
  });
  expect(await categoriesAnaSees()).toMatchObject([
    { key: "general_employee", name: "Employee files", general: false },
  ]);
});

test("the last added category stays while a file is shared in a way folders alone cannot change", async ({
  orm,
  seed,
}) => {
  const { ana, admin } = await documentReaders(orm, seed);
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const categories = documentCategoryService(orm);
  const documents = documentService(orm);
  const { key } = await categories.create(hr, { name: "Contracts", kind: "EMPLOYEE_DOCUMENTS" });
  const { id } = await documents.add(admin, {
    ...contractDocument(ana),
    category: "general_employee",
    visibility: "VISIBLE_TO_HR_ONLY",
  });

  await expect(categories.delete(hr, key)).rejects.toMatchObject({ code: "CONFLICT" });

  await documents.delete(admin, id);
  expect(await categories.delete(hr, key)).toBe(key);
});

test("the last added category stays while Employee files starts new files with another access", async ({
  orm,
  seed,
}) => {
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const categories = documentCategoryService(orm);
  const { key } = await categories.create(hr, { name: "Contracts", kind: "EMPLOYEE_DOCUMENTS" });
  await categories.setVisibility(hr, { key: "general_employee", visibility: "VISIBLE_TO_HR_ONLY" });

  await expect(categories.delete(hr, key)).rejects.toMatchObject({ code: "CONFLICT" });

  await categories.setVisibility(hr, {
    key: "general_employee",
    visibility: "VISIBLE_TO_HR_EMPLOYEE_AND_MANAGER",
  });
  expect(await categories.delete(hr, key)).toBe(key);
});

test("without categories, employees' files cannot be made sensitive", async ({ orm, seed }) => {
  const hr = await hrHolder(orm, seed);
  await (await firstDocumentCategories(orm)).setUpWithoutCategories(hr);
  const categories = documentCategoryService(orm);
  const makeSensitive = () =>
    categories.setSensitive(hr, {
      key: "general_employee",
      sensitive: true,
      confirmedLosingProfileKeys: ["ADMIN"],
    });

  await expect(makeSensitive()).rejects.toMatchObject({ code: "CONFLICT" });

  await categories.create(hr, { name: "Contracts", kind: "EMPLOYEE_DOCUMENTS" });
  expect(await makeSensitive()).toMatchObject({ sensitive: true });
});

test("renaming Fit notes keeps Admin's explicit access and the chosen sharing default", async ({
  orm,
  seed,
}) => {
  const { admin, ana, asBen, asAna } = await documentReaders(orm, seed);
  const first = await firstDocumentCategories(orm);
  await first.setUpWithCategories(admin, {
    suggestionKeys: ["fit_notes"],
    suggestionEdits: [
      {
        key: "fit_notes",
        name: "Medical notes",
        sensitive: true,
        visibility: "VISIBLE_TO_HR_AND_MANAGER",
      },
    ],
    ownCategories: [],
  });
  const documents = documentService(orm);
  expect(await documents.listAllCategories()).toMatchObject([
    { key: "fit_notes", name: "Medical notes", sensitive: true },
  ]);
  const { id } = await documents.add(admin, { ...contractDocument(ana), category: "fit_notes" });
  expect(await documents.readDownload(asBen, id)).not.toBeNull();
  expect(await documents.readDownload(asAna, id)).toBeNull();
});

test("making a suggestion sensitive requires confirmation of lost access", async ({
  orm,
  seed,
}) => {
  const first = await firstDocumentCategories(orm);
  const hr = await hrHolder(orm, seed);
  await expect(
    first.setUpWithCategories(hr, {
      suggestionKeys: ["contract"],
      suggestionEdits: [
        { key: "contract", name: "Contract", sensitive: true, visibility: "VISIBLE_TO_HR_ONLY" },
      ],
      ownCategories: [],
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

test.for([
  {
    reason: "a different kind's visibility",
    keys: ["contract"],
    visibility: "VISIBLE_TO_EVERYONE",
  },
  { reason: "an unchosen key", keys: ["handbook"], visibility: "VISIBLE_TO_HR_ONLY" },
  { reason: "a repeated key", keys: ["contract", "contract"], visibility: "VISIBLE_TO_HR_ONLY" },
] as const)(
  "refuses suggestion edits with $reason",
  async ({ keys, visibility }, { orm, seed }) => {
    const first = await firstDocumentCategories(orm);
    const hr = await hrHolder(orm, seed);
    const suggestionEdits = keys.map((key) => ({
      key,
      name: "Contract",
      sensitive: false,
      visibility,
    }));

    await expect(
      first.setUpWithCategories(hr, {
        suggestionKeys: ["contract"],
        suggestionEdits,
        ownCategories: [],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  },
);
