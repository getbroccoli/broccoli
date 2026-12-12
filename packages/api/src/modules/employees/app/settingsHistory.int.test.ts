import { ADMIN, createRecordHistoryService, employeeServices, expect, test } from "#test/support";

test("keeps a location's history, so open tabs learn of its changes", async ({ orm }) => {
  const locations = employeeServices(orm);

  const { id } = await locations.createLocation(ADMIN, { name: "Leeds" });
  await locations.updateLocation(ADMIN, { id, name: "York" });
  await locations.deleteLocation(ADMIN, { id });

  const { edges } = await createRecordHistoryService().read(orm, "location", id, {});
  expect(edges.map(({ node }) => [node.operation, node.changes])).toEqual([
    ["DELETED", [{ field: "name", oldValue: "York", newValue: null }]],
    ["UPDATED", [{ field: "name", oldValue: "Leeds", newValue: "York" }]],
    ["CREATED", [{ field: "name", oldValue: null, newValue: "Leeds" }]],
  ]);
});

test("keeps a department's history, so open tabs learn of its changes", async ({ orm }) => {
  const departments = employeeServices(orm);

  const { id } = await departments.createDepartment(ADMIN, { name: "Sales" });
  await departments.updateDepartment(ADMIN, { id, name: "Growth" });
  await departments.deleteDepartment(ADMIN, { id });

  const { edges } = await createRecordHistoryService().read(orm, "department", id, {});
  expect(edges.map(({ node }) => [node.operation, node.changes])).toEqual([
    ["DELETED", [{ field: "name", oldValue: "Growth", newValue: null }]],
    ["UPDATED", [{ field: "name", oldValue: "Sales", newValue: "Growth" }]],
    ["CREATED", [{ field: "name", oldValue: null, newValue: "Sales" }]],
  ]);
});
