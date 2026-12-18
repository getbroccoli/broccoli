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

test("refuses listing locations to a caller who reads no people and reads none", async ({
  orm,
  seed,
}) => {
  const location = await seed.location("London office");
  const nobody = signedIn(orm, { employeeId: null, grants: [] });
  const { port } = locationRecordType(orm);

  await expect(port!.list(nobody, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(await port!.read(nobody, [location.id])).toEqual(new Map());
});
