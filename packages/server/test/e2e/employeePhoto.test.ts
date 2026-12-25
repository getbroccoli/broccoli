import { expect, PNG, test } from "#test/support";

test("uploads, serves and removes an employee's photo", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { id } = await env.seed.employee();

  const uploaded = await browser.put(`/api/employees/${id}/avatar`, PNG);

  expect(uploaded.status).toBe(200);
  const { avatarUrl } = (await uploaded.json()) as { avatarUrl: string };
  const image = await browser.get(avatarUrl);
  expect(image.status).toBe(200);
  expect(image.headers.get("content-type")).toBe("image/webp");

  const removed = await browser.graphql(
    `mutation ($input: EmployeeRemoveAvatarInput!) {
      employees { removeAvatar(input: $input) { employee { id avatarUrl } error { __typename } } }
    }`,
    { input: { id } },
  );
  expect(await removed.json()).toEqual({
    data: { employees: { removeAvatar: { employee: { id, avatarUrl: null }, error: null } } },
  });
  expect((await browser.get(avatarUrl)).status).toBe(404);
});

test("refuses oversized and anonymous photo uploads", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  const { id } = await env.seed.employee();

  const oversized = await browser.put(
    `/api/employees/${id}/avatar`,
    Buffer.alloc(15 * 1024 * 1024 + 1),
  );
  const anonymous = await env.browser().put(`/api/employees/${id}/avatar`, PNG);

  expect(oversized.status).toBe(413);
  expect(anonymous.status).toBe(401);
});
