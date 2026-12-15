import { copyInvite, expect, startMailTestEnv, test, TEST_OWNER } from "#test/support";

test("an invitee changes their password with their current one and a wrong current password is refused", async () => {
  const { env, owner } = await startMailTestEnv();
  const employee = await env.seed.employee({ email: "invitee@example.com" });
  const token = await copyInvite(owner, employee.id);
  const browser = env.browser();
  expect(
    (
      await browser.post("/api/auth/invite/accept", {
        token,
        password: TEST_OWNER.password,
      })
    ).status,
  ).toBe(200);
  const other = env.browser();
  expect(
    (
      await other.post("/api/auth/sign-in/email", {
        email: employee.email,
        password: TEST_OWNER.password,
      })
    ).status,
  ).toBe(200);
  const newPassword = "a new correct horse battery staple";

  const before = await browser.graphql("{ me { hasPassword } }");
  expect(await before.json()).toEqual({ data: { me: { hasPassword: true } } });

  const refused = await browser.post("/api/auth/change-password", {
    currentPassword: "not the current password",
    newPassword,
  });
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({ code: "INVALID_PASSWORD" });
  expect(
    (
      await env.browser().post("/api/auth/sign-in/email", {
        email: employee.email,
        password: TEST_OWNER.password,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await env.browser().post("/api/auth/sign-in/email", {
        email: employee.email,
        password: newPassword,
      })
    ).status,
  ).toBe(401);

  const changed = await browser.post("/api/auth/change-password", {
    currentPassword: TEST_OWNER.password,
    newPassword,
  });
  expect(changed.status).toBe(200);

  const kept = await browser.graphql("{ me { hasPassword } }");
  expect(await kept.json()).toEqual({ data: { me: { hasPassword: true } } });
  const stillSignedIn = await other.graphql("{ me { email } }");
  expect(await stillSignedIn.json()).toEqual({
    data: { me: { email: "invitee@example.com" } },
  });

  const oldSignIn = await env.browser().post("/api/auth/sign-in/email", {
    email: employee.email,
    password: TEST_OWNER.password,
  });
  expect(oldSignIn.status).toBe(401);
  expect(await oldSignIn.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  expect(
    (
      await env.browser().post("/api/auth/sign-in/email", {
        email: employee.email,
        password: newPassword,
      })
    ).status,
  ).toBe(200);
});
