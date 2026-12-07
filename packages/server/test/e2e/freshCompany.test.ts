import { approveReviewedImport, expect, test, TEST_OWNER } from "#test/support";

const OWNER_EMAIL = "avery.stone@example.com";

test("a fresh company finishes without a name and names the owner's employee from the email", async ({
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

  // Finishing without a name succeeds and derives the owner's employee name from the email.
  const finished = await browser.post("/api/auth/setup", {
    email: OWNER_EMAIL,
    password: TEST_OWNER.password,
  });
  expect(finished.status).toBe(200);
  expect(
    await (await browser.graphql("query { me { employee { firstName lastName email } } }")).json(),
  ).toEqual({
    data: {
      me: { employee: { firstName: "Avery", lastName: "Stone", email: OWNER_EMAIL } },
    },
  });
  const directory = await browser.graphql(
    "query { employees { edges { node { firstName lastName email } } } }",
  );
  expect(await directory.json()).toEqual({
    data: {
      employees: {
        edges: [{ node: { firstName: "Avery", lastName: "Stone", email: OWNER_EMAIL } }],
      },
    },
  });
});
