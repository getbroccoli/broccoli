import { approveReviewedImport, expect, test, TEST_OWNER } from "#test/support";

const OWNER_NAME = { firstName: "First", lastName: "Last" };

test("a fresh company finishes with the owner as its only employee and refuses a missing name", async ({
  env,
}) => {
  const browser = env.browser();
  expect((await browser.post("/api/auth/setup/start", undefined)).status).toBe(200);
  const named = await browser.graphql(
    `mutation { company { update(input: { name: "Acme Corp" }) { company { id } error { __typename ... on Error { message } } } } }`,
  );
  expect(await named.json()).toEqual({
    data: { company: { update: { company: { id: "company" }, error: null } } },
  });
  const approved = await approveReviewedImport(browser);
  expect(await approved.json()).toEqual({
    data: { imports: { approve: { import: { id: "import" }, error: null } } },
  });

  // The same finish without the owner's name is refused and creates nothing.
  const refused = await browser.post("/api/auth/setup", TEST_OWNER);
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "ownerName", code: "required" }],
  });
  expect(await (await browser.graphql("query { setup { id step } }")).json()).toEqual({
    data: { setup: { id: "instance", step: "OWNER" } },
  });

  // Finishing with the owner's name adds the owner as the only employee, linked to their user.
  const finished = await browser.post("/api/auth/setup", {
    ...TEST_OWNER,
    ownerName: OWNER_NAME,
  });
  expect(finished.status).toBe(200);
  expect(
    await (await browser.graphql("query { me { employee { firstName lastName email } } }")).json(),
  ).toEqual({
    data: {
      me: { employee: { firstName: "First", lastName: "Last", email: TEST_OWNER.email } },
    },
  });
  const directory = await browser.graphql(
    "query { employees { edges { node { firstName lastName email } } } }",
  );
  expect(await directory.json()).toEqual({
    data: {
      employees: {
        edges: [{ node: { firstName: "First", lastName: "Last", email: TEST_OWNER.email } }],
      },
    },
  });
});
