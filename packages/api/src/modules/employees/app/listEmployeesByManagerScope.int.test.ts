import {
  employeeServices,
  expect,
  READ_REPORTS,
  READ_SELF,
  reportingLine,
  signedIn,
  test,
} from "#test/support";

test.for([
  { action: "includes", isEmpty: true, names: ["Mia"] },
  { action: "excludes", isEmpty: false, names: ["Ann", "Leo"] },
])(
  "$action people whose managers are out of scope when isEmpty is $isEmpty",
  async ({ isEmpty, names }, { orm, seed }) => {
    const { mia } = await reportingLine(seed);
    const ctx = signedIn(orm, { employeeId: mia.id, grants: [READ_SELF, READ_REPORTS] });

    const page = await employeeServices(orm).listEmployees(ctx, {
      filter: { fields: [{ field: "manager", isEmpty }] },
    });

    expect(page.edges.map(({ node }) => node.firstName)).toEqual(names);
  },
);

test("lists nobody when filtering by the ID of a manager out of scope", async ({ orm, seed }) => {
  const { boss, mia } = await reportingLine(seed);
  const ctx = signedIn(orm, { employeeId: mia.id, grants: [READ_SELF, READ_REPORTS] });

  const page = await employeeServices(orm).listEmployees(ctx, {
    filter: { fields: [{ field: "manager", inJson: [boss.id] }] },
  });

  expect(page.edges).toEqual([]);
});
