import { expect, signInEmployee, test } from "#test/support";

test("returns each known employee once in the order requested", async ({ env }) => {
  await env.seed.owner();
  const ada = await signInEmployee(env, "Ada");
  const ben = await env.seed.employee({ firstName: "Ben" });

  const response = await ada.browser.graphql(employeesByIds, {
    ids: [ben.id, "00000000-0000-4000-8000-000000000001", "not-an-id", ada.id, ben.id],
  });

  expect(await response.json()).toEqual({
    data: {
      employeesByIds: [
        { id: ben.id, firstName: "Ben" },
        { id: ada.id, firstName: "Ada" },
      ],
    },
  });
});

test("refuses more than 1000 distinct employee ids", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const ids = Array.from(
    { length: 1001 },
    (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );

  const response = await browser.graphql(employeesByIds, { ids });

  expect(await response.json()).toMatchObject({
    data: null,
    errors: [
      { extensions: { code: "INVALID_INPUT", fieldErrors: [{ field: "ids", code: "too_many" }] } },
    ],
  });
});

const employeesByIds = `query EmployeesByIds($ids: [ID!]!) {
  employeesByIds(ids: $ids) { id firstName }
}`;
