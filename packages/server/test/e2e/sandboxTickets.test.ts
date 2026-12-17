// @module-tag slow
import { randomUUID } from "node:crypto";
import {
  expect,
  preparedSandboxTest as test,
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
  expect(url).not.toBeNull();
  const link = new URL(url!);
  expect(link.origin + link.pathname + link.search).toBe("https://hr.example.com:8082/sign-in");
  const response = await sandboxSignIn(host.url, link.hash.slice(1));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/");
  const cookie = sessionCookie(response, prepared.runId);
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
  expect(
    await sandboxGraphql(
      host.url,
      "{ me { id isOwner } }",
      sessionCookie(response, prepared.runId),
    ),
  ).toEqual({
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

test("the HTTPS run cookie signs in the owner and is restricted to that host", async ({
  live,
  prepared,
}) => {
  const publicUrl = `https://${prepared.runId}.pages.dev`;
  const host = await sandboxHost(live, prepared, { publicUrl });
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  const response = await sandboxSignIn(host.url, ticket, publicUrl);
  expect(response.status).toBe(303);
  const name = `__Host-broccoli-sandbox-agent-${prepared.runId}.session_token`;
  const cookies = response.headers.getSetCookie().filter((value) => value.startsWith(name + "="));
  expect(cookies).toHaveLength(1);
  const [cookie, ...attributes] = cookies[0]!.split(/;\s*/);
  expect(attributes.map((value) => value.toLowerCase())).toEqual(
    expect.arrayContaining(["secure", "httponly", "samesite=strict", "path=/"]),
  );
  expect(attributes.some((value) => /^domain=/i.test(value))).toBe(false);
  expect(await sandboxGraphql(host.url, "{ me { id } }", cookie)).toEqual({
    data: { me: { id: live.owner.user!.userId } },
  });
});

test.for([
  ["Daniel", "Okafor"],
  ["Sophie", "Turner"],
])("a sample name signs in as %s %s", async ([firstName, lastName], { prepared, live }) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    {
      sandboxId: prepared.sandboxId,
      runId: prepared.runId,
      personName: `${firstName} ${lastName}`,
    },
    host.sandboxKey,
    new Date(),
  );
  const response = await sandboxSignIn(host.url, ticket);
  expect(response.status).toBe(303);
  expect(
    await sandboxGraphql(
      host.url,
      "{ me { isOwner employee { firstName lastName } } }",
      sessionCookie(response, prepared.runId),
    ),
  ).toEqual({
    data: { me: { isOwner: false, employee: { firstName, lastName } } },
  });
});

test.for(["Missing Person", "sophie turner", "Oliver Bennett"])(
  "refuses the sample name %s as nobody's, with the name it was given",
  async (personName, { prepared, live }) => {
    const host = await sandboxHost(live, prepared);
    const ticket = signSandboxTicket(
      { sandboxId: prepared.sandboxId, runId: prepared.runId, personName },
      host.sandboxKey,
      new Date(),
    );
    const sessions = () => sandboxRows(host.databaseUrl, "select id from session order by id");
    const before = await sessions();
    const response = await sandboxSignIn(host.url, ticket);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ reason: "UNKNOWN_PERSON", personName });
    expect(await sessions()).toEqual(before);
  },
);

test("refuses a sample name that became ambiguous before redemption", async ({
  prepared,
  live,
}) => {
  const host = await sandboxHost(live, prepared);
  const personName = "Daniel Okafor";
  const ticket = signSandboxTicket(
    { sandboxId: prepared.sandboxId, runId: prepared.runId, personName },
    host.sandboxKey,
    new Date(),
  );
  const renamed = await sandboxRows(
    host.databaseUrl,
    'update "user" set name = $1 where name = $2 returning name',
    [personName, "Sophie Turner"],
  );
  expect(renamed).toEqual([{ name: personName }]);
  const response = await sandboxSignIn(host.url, ticket);
  expect(await response.json()).toEqual({ reason: "AMBIGUOUS_PERSON", personName });
});

test("uses a ticket it refused for its sample name", async ({ prepared, live }) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { sandboxId: prepared.sandboxId, runId: prepared.runId, personName: "Missing Person" },
    host.sandboxKey,
    new Date(),
  );
  expect((await sandboxSignIn(host.url, ticket)).status).toBe(422);
  await expectRefusal(host, ticket);
});

test("refuses an expired ticket naming a sample person as an expired link", async ({
  prepared,
  live,
}) => {
  const issued = new Date("2026-01-10T10:00:00Z");
  let now = issued;
  const host = await sandboxHost(live, prepared, { clock: () => now });
  const ticket = signSandboxTicket(
    { sandboxId: prepared.sandboxId, runId: prepared.runId, personName: "Missing Person" },
    host.sandboxKey,
    issued,
  );
  now = new Date("2026-01-10T10:02:01Z");
  await expectRefusal(host, ticket);
});

function sessionCookie(response: Response, runId: string) {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`broccoli-sandbox-agent-${runId}.session_token=`));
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
