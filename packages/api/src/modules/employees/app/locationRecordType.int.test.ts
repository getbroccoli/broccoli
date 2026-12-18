import {
  ADMIN,
  EMPLOYEE,
  employeeServices,
  expect,
  locationRecordType,
  signedIn,
  test,
} from "#test/support";

test("lists locations by name to anyone who reads people", async ({ orm, seed }) => {
  const york = await seed.location("York");
  const london = await seed.location("London office");

  const page = await locationRecordType(orm).port!.list(EMPLOYEE, {});

  expect(page.edges.map(({ node }) => node)).toEqual([
    { id: london.id, title: "London office", values: { name: "London office" } },
    { id: york.id, title: "York", values: { name: "York" } },
  ]);
});

test("reads a renamed location by its new name", async ({ orm, seed }) => {
  const location = await seed.location("London office");
  await employeeServices(orm).updateLocation(ADMIN, { id: location.id, name: "London HQ" });

  const records = await locationRecordType(orm).port!.read(EMPLOYEE, [location.id]);

  expect(records.get(location.id)?.title).toBe("London HQ");
});

test("refuses listing locations to a caller who reads no people", async ({ orm }) => {
  const nobody = signedIn(orm, { employeeId: null, grants: [] });

  await expect(locationRecordType(orm).port!.list(nobody, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("hides a location's terms in its history from whoever cannot manage Settings", async ({
  orm,
  seed,
}) => {
  const location = await seed.location("London office");
  const { hiddenFields } = locationRecordType(orm);

  expect(await hiddenFields!(EMPLOYEE, [location.id])).toEqual(
    new Map([[location.id, new Set(["termsId"])]]),
  );
  expect(await hiddenFields!(ADMIN, [location.id])).toEqual(new Map());
});
