import {
  ADMIN,
  createRecordHistoryService,
  employeeServices,
  employeeSetup,
  expect,
  expectHistoryReplaysTo,
  OWNER,
  termsService,
  test,
} from "#test/support";

test("imports one location for names differing only in case and spaces, keeping the first spelling", async ({
  orm,
  transact,
}) => {
  await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [
        {
          firstName: "Avery",
          lastName: "Stone",
          email: "avery@example.com",
          locationName: " Leeds ",
        },
        {
          firstName: "Robin",
          lastName: "Reed",
          email: "robin@example.com",
          locationName: "leeds ",
        },
        { firstName: "Sam", lastName: "Vale", email: "sam@example.com", locationName: "York" },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  const employees = employeeServices(orm);
  const locations = await employees.listLocations(OWNER);
  expect(locations).toEqual([
    { id: expect.any(String) as unknown, name: "Leeds", peopleCount: 2, termsId: null },
    { id: expect.any(String) as unknown, name: "York", peopleCount: 1, termsId: null },
  ]);
  const { edges } = await employees.listEmployees(OWNER, {});
  expect(edges.map(({ node }) => ({ email: node.email, locationId: node.locationId }))).toEqual(
    expect.arrayContaining([
      { email: "avery@example.com", locationId: locations[0]!.id },
      { email: "robin@example.com", locationId: locations[0]!.id },
      { email: "sam@example.com", locationId: locations[1]!.id },
    ]),
  );
  expect(edges).toHaveLength(3);
});

test("matches an existing location ignoring case and spaces", async ({ orm, seed, transact }) => {
  const location = await seed.location("Leeds");

  const { idsByEmail } = await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [
        {
          firstName: "Avery",
          lastName: "Stone",
          email: "avery@example.com",
          locationName: " LEEDS ",
        },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  const employees = employeeServices(orm);
  expect(await employees.listLocations(OWNER)).toEqual([
    { ...location, peopleCount: 1, termsId: null },
  ]);
  expect(await employees.readEmployee(OWNER, idsByEmail.get("avery@example.com")!)).toMatchObject({
    locationId: location.id,
  });
});

test("creates no location for an incomplete imported person", async ({ orm, transact }) => {
  const result = await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [{ firstName: "Avery", lastName: "", email: "avery@example.com", locationName: "Leeds" }],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  expect(result).toMatchObject({ created: 0, incomplete: 1 });
  expect(await employeeServices(orm).listLocations(OWNER)).toEqual([]);
});

test.for([undefined, null, "   "])(
  "imports a person without a location for %s",
  async (locationName, { orm, transact }) => {
    const { idsByEmail } = await transact((tx) =>
      employeeSetup.createImportedEmployees(
        OWNER,
        tx,
        [{ firstName: "Avery", lastName: "Stone", email: "avery@example.com", locationName }],
        { kind: "ADDED_FROM_IMPORT" },
      ),
    );

    const employees = employeeServices(orm);
    expect(await employees.listLocations(OWNER)).toEqual([]);
    expect(await employees.readEmployee(OWNER, idsByEmail.get("avery@example.com")!)).toMatchObject(
      { locationId: null },
    );
  },
);

test("records the initial location's id and name on the imported person's creation line", async ({
  orm,
  transact,
}) => {
  const { idsByEmail } = await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [
        {
          firstName: "Avery",
          lastName: "Stone",
          email: "avery@example.com",
          locationName: " Leeds ",
        },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  const employees = employeeServices(orm);
  const employeeId = idsByEmail.get("avery@example.com")!;
  const [location] = await employees.listLocations(OWNER);
  const { edges } = await employees.readEmployeeHistory(OWNER, employeeId, {});
  expect(edges).toHaveLength(1);
  expect(edges[0]!.node).toMatchObject({ operation: "CREATED" });
  expect(edges[0]!.node.changes).toContainEqual({
    field: "location",
    oldValue: null,
    newValue: location!.id,
    oldLabel: null,
    newLabel: "Leeds",
  });
  await expectHistoryReplaysTo(orm, employeeId);
});

test("a location's changed terms apply to new people and leave its existing people on their terms", async ({
  orm,
  seed,
  transact,
}) => {
  const defaultId = await seed.defaultTermsId();
  const scotland = await seed.terms("Scotland");
  const location = await seed.location("Glasgow");
  await transact((tx) =>
    employeeSetup.createImportedEmployees(
      ADMIN,
      tx,
      [
        {
          firstName: "Avery",
          lastName: "Stone",
          email: "avery@example.com",
          locationName: "Glasgow",
        },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  await employeeServices(orm).updateLocation(ADMIN, { id: location.id, termsId: scotland });
  await transact((tx) =>
    employeeSetup.createImportedEmployees(
      ADMIN,
      tx,
      [
        {
          firstName: "Robin",
          lastName: "Reed",
          email: "robin@example.com",
          locationName: "Glasgow",
        },
      ],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  const terms = await termsService(orm, { today: "2026-11-06" }).listTerms(ADMIN);
  expect(terms.map(({ id, peopleCount }) => ({ id, peopleCount }))).toEqual([
    { id: defaultId, peopleCount: 1 },
    { id: scotland, peopleCount: 1 },
  ]);
});

test("records a creation line for a location added by an import", async ({ orm, transact }) => {
  await transact((tx) =>
    employeeSetup.createImportedEmployees(
      OWNER,
      tx,
      [{ firstName: "Sam", lastName: "Vale", email: "sam@example.com", locationName: "York" }],
      { kind: "ADDED_FROM_IMPORT" },
    ),
  );

  const [york] = await employeeServices(orm).listLocations(OWNER);
  const { edges } = await createRecordHistoryService().read(orm, "location", york!.id, {});
  expect(edges.map(({ node }) => [node.operation, node.cause.kind, node.changes])).toEqual([
    ["CREATED", "ADDED_FROM_IMPORT", [{ field: "name", oldValue: null, newValue: "York" }]],
  ]);
});
