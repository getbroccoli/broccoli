import { expect, test } from "#test/support";

test("reads who joined on these dates and how many years ago", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const ada = await env.seed.employee({ startDate: "2024-12-01" });
  await env.seed.employee({ startDate: "2024-12-20" });

  const response = await browser.graphql(`{
    workAnniversaries(from: "2026-11-27", until: "2026-12-10") {
      edges { node { date years employee { id } } }
    }
  }`);

  expect(await response.json()).toEqual({
    data: {
      workAnniversaries: {
        edges: [{ node: { date: "2026-12-01", years: 2, employee: { id: ada.id } } }],
      },
    },
  });
});
