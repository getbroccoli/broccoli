import { expect, signInEmployee, test, TEST_OWNER } from "#test/support";

const ADDED_BY = `query($id: ID!) {
  employee(id: $id) {
    documents { categories { documents { name addedBy { id } } } }
  }
}`;

test("a manager who reads Ana's documents but not Ben's employee row gets addedBy null on the document Ben added", async ({
  env,
}) => {
  await env.seed.owner();
  const credentials = { email: "ben@example.com", password: TEST_OWNER.password };
  const benUser = await env.seed.user({ ...credentials, permissionProfiles: ["ADMIN"] });
  await env.seed.employee({ firstName: "Ben", lastName: "Okafor", userId: benUser.id });
  const ben = await env.signIn(credentials);
  // Employee alone reads every employee; this build's Employee profile reads none.
  await env.seed.builtInProfile({ key: "EMPLOYEE", removed: ["employee.read.all"] });
  const { key: teamLead } = await env.seed.permissionProfile({
    label: "Team lead",
    grants: [
      { object: "employee", actions: ["read"], scope: "direct_reports" },
      { object: "document", actions: ["read"], scope: "direct_reports" },
    ],
  });
  const mia = await signInEmployee(env, "Mia", [teamLead]);
  const ana = await signInEmployee(env, "Ana");
  await env.seed.manager(ana.id, mia.id);
  const uploadPath = `/api/documents?${new URLSearchParams({
    employeeId: ana.id,
    category: "contract",
    fileName: "contract.pdf",
  }).toString()}`;
  expect((await ben.browser.post(uploadPath, Buffer.from("%PDF-1.7\n"))).status).toBe(201);

  const response = await mia.browser.graphql(ADDED_BY, { id: ana.id });

  const { data } = (await response.json()) as {
    data: { employee: { documents: { categories: { documents: unknown[] }[] } } };
  };
  expect(data.employee.documents.categories.flatMap(({ documents }) => documents)).toEqual([
    { name: "contract.pdf", addedBy: null },
  ]);
});
