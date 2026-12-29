// @module-tag slow
import { onTestFinished } from "vitest";
import {
  connectDatabase,
  createJobRunner,
  createLogger,
  createSecretBox,
  demoSandbox,
  expect,
  preparedSandboxTest as test,
  sandboxGraphql,
  sandboxHost,
  sandboxRows,
  sandboxSignIn,
  sessionCookieOf,
  signSandboxTicket,
  startFakeResend,
  TestSeed,
  testTransactor,
} from "#test/support";

test("disables password sign-in, invite acceptance and the setup routes", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  for (const path of [
    "/api/auth/sign-in/email",
    "/api/auth/invite/accept",
    "/api/auth/setup",
    "/api/auth/setup/start",
    "/api/auth/setup/demo",
    "/api/auth/setup/demo/reset",
    "/api/setup/start",
  ]) {
    const response = await fetch(new URL(path, host.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: host.url },
      body: JSON.stringify({ email: "owner@example.com", password: "demo-owner-password" }),
    });
    expect(response.status, path).toBe(404);
  }
});

test("reports the sandbox name and release in setup", async ({ live, prepared }) => {
  const host = await sandboxHost(live, prepared);
  expect(await sandboxGraphql(host.url, "{ setup { mode sandbox { name release } } }")).toEqual({
    data: {
      setup: {
        mode: "SANDBOX",
        sandbox: { name: demoSandbox.name, release: live.dependencies.release },
      },
    },
  });
});

test("the sandbox owner sees no AI configuration", async ({ live, prepared }) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  const signIn = await sandboxSignIn(host.url, ticket);
  expect(signIn.status).toBe(303);
  const cookie = signIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  expect(await sandboxGraphql(host.url, "{ setup { id ai { id source } } }", cookie)).toEqual({
    data: { setup: { id: "instance", ai: null } },
  });
});

test("captures a queued password-reset email and sends none", async ({ live, prepared }) => {
  const mail = await startFakeResend();
  onTestFinished(() => mail.stop());
  const host = await sandboxHost(live, prepared, { resendApiUrl: mail.url });
  const logger = createLogger("silent");
  const db = connectDatabase(host.databaseUrl, logger);
  onTestFinished(() => db.close());
  const user = await new TestSeed(db.orm).user({
    email: "person@sandbox.invalid",
    password: "demo-person-password",
  });
  const box = createSecretBox(host.sandboxKey);
  await sandboxRows(
    host.databaseUrl,
    "update instance set mail_source='resend_api',mail_from='broccoli@example.com',encrypted_mail_secret=$1,mail_link_origin=$2",
    [box.encrypt("test-mail-key"), host.url],
  );
  const runner = createJobRunner(host.databaseUrl, logger);
  onTestFinished(() => runner.stop());
  await runner.start([]);
  await testTransactor(db.orm)((tx) =>
    runner.queue.send(tx, "instance.sendPasswordResetEmail", {
      userId: user.id,
      encryptedToken: box.encrypt("reset-token"),
    }),
  );
  await expect
    .poll(
      () =>
        sandboxRows(
          host.databaseUrl,
          "select state from pgboss.job where name='instance.sendPasswordResetEmail' and data->>'userId'=$1",
          [user.id],
        ),
      { timeout: 15_000 },
    )
    .toEqual([{ state: "completed" }]);
  expect(
    await sandboxRows(
      host.databaseUrl,
      'select run_id, template, "to", subject from sandbox_captured_mail where "to"=$1',
      [user.email],
    ),
  ).toEqual([
    {
      run_id: prepared.runId,
      template: "password_reset",
      to: user.email,
      subject: "Reset your Broccoli password",
    },
  ]);
  expect(mail.emails).toHaveLength(0);
});

test("captures a task notification with its literal title on the job path", async ({
  live,
  prepared,
}) => {
  const resend = await startFakeResend();
  onTestFinished(() => resend.stop());
  const host = await sandboxHost(live, prepared, { resendApiUrl: resend.url });
  const logger = createLogger("silent");
  const db = connectDatabase(host.databaseUrl, logger);
  onTestFinished(() => db.close());
  const seed = new TestSeed(db.orm);
  const user = await seed.user({ email: "approver@example.com" });
  const person = await seed.employee({
    firstName: "Tess",
    lastName: "Green",
    userId: user.id,
    email: user.email,
  });
  const task = await seed.task({ title: "<b>Bold</b> trip", assigneeEmployeeId: person.id });
  const key = createSecretBox(host.sandboxKey).encrypt("test-mail-key");
  await sandboxRows(
    host.databaseUrl,
    "update instance set mail_source='resend_api',mail_from='broccoli@example.com',encrypted_mail_secret=$1",
    [key],
  );
  const jobs = createJobRunner(host.databaseUrl, logger);
  onTestFinished(() => jobs.stop());
  await jobs.start([]);

  await testTransactor(db.orm)((tx) =>
    jobs.queue.send(tx, "notifications.send", {
      key: task.id,
      recipient: { employeeId: person.id },
      record: { recordId: task.id, recordType: "task" },
      emailTemplateKey: "tasks.task_assigned",
    }),
  );

  await expect
    .poll(
      () =>
        sandboxRows(
          host.databaseUrl,
          "select state from pgboss.job where name='notifications.send' and data->>'key'=$1",
          [task.id],
        ),
      { timeout: 15_000 },
    )
    .toEqual([{ state: "completed" }]);
  expect(
    await sandboxRows(
      host.databaseUrl,
      'select run_id, template, "to", subject from sandbox_captured_mail where run_id=$1 and "to"=$2',
      [prepared.runId, person.email],
    ),
  ).toEqual([
    {
      run_id: prepared.runId,
      template: "task_assigned",
      to: person.email,
      subject: "Tess Green asked you: <b>Bold</b> trip",
    },
  ]);
  expect(resend.emails).toEqual([]);
});

test("the child pages all 50 maximum-sized mails without exceeding the wire limit", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  const ids = await sandboxRows<{ id: string }>(
    host.databaseUrl,
    `with seeded as (insert into sandbox_captured_mail(id,run_id,idempotency_key,template,"to",from_name,subject,text,truncated,captured_at)
     select gen_random_uuid(), $1, i::text, 'task_done', repeat(chr(34),320), repeat(chr(34),320),
       repeat(chr(34),1024), repeat(chr(9),65536), false, timestamptz '2026-01-15' + i * interval '1 second'
     from generate_series(1,50) i returning id,captured_at) select id from seeded order by captured_at desc`,
    [prepared.runId],
  );
  let before: string | null = null;
  const received: string[] = [];
  do {
    const cursor: string = before === null ? "" : "&before=" + encodeURIComponent(before);
    const response = await fetch(host.url + "/sandbox-readout/v1/mail?limit=50" + cursor, {
      headers: { authorization: "Bearer " + host.readoutToken },
    });
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.length).toBeLessThanOrEqual(1024 * 1024);
    const page = JSON.parse(bytes.toString()) as {
      mail: { id: string; text: string; subject: string; to: string; fromName: string }[];
      nextBefore: string | null;
    };
    expect(page.mail.length).toBeGreaterThan(0);
    for (const mail of page.mail) {
      expect(mail.text.length).toBe(65536);
      expect(mail.subject.length).toBe(1024);
      expect(mail.to.length).toBe(320);
      expect(mail.fromName.length).toBe(320);
    }
    received.push(...page.mail.map((mail) => mail.id));
    expect(received.length).toBeLessThanOrEqual(50);
    before = page.nextBefore;
  } while (before !== null);
  expect(received).toEqual(ids.map((row) => row.id));
});

test("serves 30 concurrent employee details requests within the sandbox role's connection limit", async ({
  live,
  prepared,
}) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  const signedIn = await sandboxSignIn(host.url, ticket);
  expect(signedIn.status).toBe(303);
  const cookie = sessionCookieOf(signedIn);
  expect(cookie).toBeDefined();
  const [employee] = await sandboxRows<{
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  }>(
    host.databaseUrl,
    'select id, first_name as "firstName", last_name as "lastName", email from employees where is_demo order by id limit 1',
  );
  expect(employee).toBeDefined();
  const query = `{ employee(id:"${employee!.id}") {
    id firstName lastName email jobTitle startDate managerId avatarUrl permissionProfiles canActAs
    manager { id firstName lastName } location { id name }
    signInStatus { state isWorkspaceOwner expiresAt notSent emailHasAccount canBeInvited }
    access { canDelete editableFields }
    fields { field { id label type options { id label active } } valueJson }
    employmentTerms { periods { termsId termsName startDate endDate } }
  } }`;
  const answers = await Promise.all(
    Array.from({ length: 30 }, () => sandboxGraphql(host.url, query, cookie)),
  );
  for (const answer of answers) {
    expect(answer).toEqual({ data: { employee: expect.objectContaining(employee!) as unknown } });
  }
});
