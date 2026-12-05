import { randomUUID } from "node:crypto";
import {
  expect,
  preparedSandboxTest as test,
  prepareSandbox,
  sandboxTest,
  sandboxGraphql,
  sandboxHost,
  sandboxRows,
  sandboxSignIn,
  signSandboxTicket,
} from "#test/support";

test("the live owner's link signs in to the sandbox as its owner", async ({ prepared, live }) => {
  const host = await sandboxHost(live, prepared);
  const { url } = await live.service.openTicket(live.owner, { sandboxId: prepared.sandboxId }, () =>
    Promise.resolve("https://hr.example.com/company"),
  );
  const link = new URL(url);
  expect(link.origin + link.pathname + link.search).toBe("https://hr.example.com:8082/sign-in");
  const response = await sandboxSignIn(host.url, link.hash.slice(1));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/");
  const cookie = sessionCookie(response);
  expect(await sandboxGraphql(host.url, "{ me { id isOwner } }", cookie)).toEqual({
    data: { me: { id: live.owner.user!.userId, isOwner: true } },
  });
});

test("a demo person's ticket signs in as that person", async ({ prepared, live }) => {
  const host = await sandboxHost(live, prepared);
  const [person] = await sandboxRows<{ user_id: string }>(
    host.databaseUrl,
    "select user_id from employees where is_demo and user_id <> $1 order by id limit 1",
    [live.owner.user!.userId],
  );
  const ticket = signSandboxTicket(
    { ...prepared, userId: person!.user_id },
    host.sandboxKey,
    new Date(),
  );
  const response = await sandboxSignIn(host.url, ticket);
  expect(response.status).toBe(303);
  expect(await sandboxGraphql(host.url, "{ me { id isOwner } }", sessionCookie(response))).toEqual({
    data: { me: { id: person!.user_id, isOwner: false } },
  });
});

test("refuses a second use of the same ticket", async ({ prepared, live }) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  expect((await sandboxSignIn(host.url, ticket)).status).toBe(303);
  await expectRefusal(host, ticket);
});

test("refuses an expired ticket", async ({ prepared, live }) => {
  const issued = new Date("2026-01-10T10:00:00Z");
  let now = issued;
  const host = await sandboxHost(live, prepared, { clock: () => now });
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    issued,
  );
  now = new Date("2026-01-10T10:02:01Z");
  await expectRefusal(host, ticket);
});

test.for(["another key", "another run", "a missing user", "an oversized ticket"])(
  "refuses a ticket with %s",
  async (reason, { prepared, live }) => {
    const host = await sandboxHost(live, prepared);
    const key =
      reason === "another key" ? Buffer.alloc(32, 2).toString("base64url") : host.sandboxKey;
    const ticket =
      reason === "an oversized ticket"
        ? "a".repeat(2049)
        : signSandboxTicket(
            {
              ...prepared,
              runId: reason === "another run" ? randomUUID() : prepared.runId,
              userId: reason === "a missing user" ? "absent-user" : live.owner.user!.userId,
            },
            key,
            new Date(),
          );
    await expectRefusal(host, ticket);
  },
);

sandboxTest.for([
  ["AGENT", "https://agent.example.com", "__Secure-broccoli-sandbox"],
  ["PEOPLE", "https://people.example.com", "__Secure-broccoli-people-sandbox"],
  ["PEOPLE", undefined, "broccoli-people-sandbox"],
] as const)(
  "signs in on the %s slot with public origin %s",
  async ([slot, publicUrl, prefix], { live }) => {
    const ids = await prepareSandbox(live, slot);
    const host = await sandboxHost(live, ids, { slot, publicUrl });
    const metadata = await fetch(new URL("/.well-known/oauth-protected-resource", host.url));
    expect(await metadata.json()).toMatchObject({
      authorization_servers: [(publicUrl ?? host.url) + "/api/auth"],
    });
    const ticket = signSandboxTicket(
      { ...ids, userId: live.owner.user!.userId },
      host.sandboxKey,
      new Date(),
    );
    const response = await sandboxSignIn(host.url, ticket, publicUrl ?? host.url);
    expect(response.status).toBe(303);
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith(prefix + ".session_token="));
    expect(cookie).toBeDefined();
    if (publicUrl) expect(cookie).toMatch(/;\s*Secure(?:;|$)/i);
  },
);

function sessionCookie(response: Response) {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("broccoli-sandbox.session_token="));
  expect(Boolean(cookie)).toBe(true);
  return cookie!.split(";", 1)[0]!;
}
async function expectRefusal(host: { url: string; databaseUrl: string }, ticket: string) {
  const sessions = () => sandboxRows(host.databaseUrl, "select id from session order by id");
  const before = await sessions();
  const response = await sandboxSignIn(host.url, ticket);
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({
    message: "This sign-in link has expired or was already used.",
  });
  expect(await sessions()).toEqual(before);
}
