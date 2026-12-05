import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";
import {
  expect,
  createMailSettingsService,
  createCaptureMailer,
  createLogger,
  fakeMail,
  SYSTEM,
  TEST_SECRET_BOX,
  test,
  TestSeed,
  testSandboxDatabases,
  testTransactor,
} from "#test/support";
import { connectDatabase, SANDBOX_JOURNAL } from "../../db";
import { capturedMailRepository } from "./capturedMail";

const mail = {
  idempotencyKey: "approval",
  to: "manager@example.com",
  fromName: "Broccoli",
  template: "task_assigned",
  subject: "New task",
  text: "Approve a day off",
  truncated: false,
};
// Repeatable, poorly compressible input, so the index cannot rely on compressing this key.
const longKey = createHash("shake256", { outputLength: 5000 }).update("approval").digest("hex");

test("overlapping retries return the same captured mail id", async ({ databaseUrl }) => {
  const { store, runId } = await sandboxStore(databaseUrl);
  const [first, retry] = await Promise.all([
    store.capture(runId, mail),
    store.capture(runId, mail),
  ]);
  expect(retry).toBe(first);
  expect(await store.listForRun(runId, { before: null, limit: 50 })).toMatchObject({
    mail: [{ id: first, subject: mail.subject }],
    nextBefore: null,
  });
});

test("retrying a 10,000-character key returns the one captured mail", async ({ databaseUrl }) => {
  const { store, runId } = await sandboxStore(databaseUrl);
  const input = { ...mail, idempotencyKey: longKey };
  const id = await store.capture(runId, input);

  expect(await store.capture(runId, input)).toBe(id);
  expect((await store.listForRun(runId, { before: null, limit: 50 })).mail).toMatchObject([{ id }]);
});

test("long keys that differ only in their last character capture distinct mails", async ({
  databaseUrl,
}) => {
  const { store, runId } = await sandboxStore(databaseUrl);
  const prefix = longKey.slice(0, -1);
  const first = await store.capture(runId, { ...mail, idempotencyKey: prefix + "0" });
  const second = await store.capture(runId, { ...mail, idempotencyKey: prefix + "1" });

  expect(second).not.toBe(first);
  const page = await store.listForRun(runId, { before: null, limit: 50 });
  expect(page.mail.map((row) => row.id).sort()).toEqual([first, second].sort());
});

test("concurrent captures leave exactly the newest 200 mails", async ({ databaseUrl }) => {
  const { store, db, runId } = await sandboxStore(databaseUrl);
  await fillStore(db, runId);
  const ids = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      store.capture(runId, { ...mail, idempotencyKey: "new-" + i }),
    ),
  );
  const { rows } = await db.orm.execute<{ id: string; key: string }>(
    sql`select id, idempotency_key as key from sandbox_captured_mail order by captured_at, id`,
  );
  expect(rows).toHaveLength(200);
  expect(rows[0]?.key).toBe("seed-21");
  expect(
    rows
      .slice(-20)
      .map((row) => row.id)
      .sort(),
  ).toEqual(ids.sort());
});

test("a new capture is the newest retained mail after the database clock steps back", async ({
  databaseUrl,
}) => {
  const { store, db, runId } = await sandboxStore(databaseUrl);
  await fillStore(db, runId);
  await db.orm.execute(
    sql`update sandbox_captured_mail set captured_at = now() + interval '1 day'`,
  );

  const id = await store.capture(runId, mail);

  expect((await store.listForRun(runId, { before: null, limit: 1 })).mail).toMatchObject([{ id }]);
});

test("a retry after eviction captures a new mail", async ({ databaseUrl }) => {
  const { store, db, runId } = await sandboxStore(databaseUrl);
  await fillStore(db, runId);
  const original = await store.capture(runId, mail);
  await db.orm.execute(
    sql`update sandbox_captured_mail set captured_at = '1999-01-01' where id = ${original}`,
  );
  await store.capture(runId, { ...mail, idempotencyKey: "next" });

  const retried = await store.capture(runId, mail);
  expect(retried).not.toBe(original);
  expect((await store.listForRun(runId, { limit: 1, before: null })).mail[0]?.id).toBe(retried);
});

test("stores the rendered mail cut at UTF-8 boundaries and returns its id", async ({
  databaseUrl,
}) => {
  const { store, runId } = await sandboxStore(databaseUrl);
  const mailer = createCaptureMailer((input) => store.capture(runId, input));
  const text = "a".repeat(64 * 1024 - 1);
  const subject = "b".repeat(1023);
  const { messageId } = await mailer.send({
    ...mail,
    to: "x".repeat(325),
    fromName: "y".repeat(325),
    template: {
      name: "day_off",
      render: () => ({
        subject: subject + "é",
        blocks: [{ type: "paragraph", text: text + "é" }],
        footer: "",
      }),
    },
    values: {},
  });
  const page = await store.listForRun(runId, { limit: 1, before: null });
  expect(page.mail).toMatchObject([
    {
      id: messageId,
      text,
      subject,
      to: "x".repeat(320),
      fromName: "y".repeat(320),
      truncated: true,
    },
  ]);
});

test("a sandbox captures mail without constructing a provider or relay transport", async ({
  databaseUrl,
}) => {
  const { db, sandboxId, runId, store } = await sandboxStore(databaseUrl);
  const external = fakeMail();
  const seed = new TestSeed(db.orm);
  await seed.mailSettings({});
  await seed.assignment({ instanceCredential: "test-instance-credential" });
  const settings = createMailSettingsService({
    orm: db.orm,
    transact: testTransactor(db.orm),
    secretBox: TEST_SECRET_BOX,
    logger: createLogger("silent"),
    deployment: {
      mode: "sandbox",
      sandboxId,
      runId,
      name: "Demo",
      release: "1.0",
      readoutToken: "test-readout-token",
      slot: "AGENT",
    },
    mail: external,
    resendApiUrl: "http://127.0.0.1:9",
    captureMail: (input) => store.capture(runId, input),
  });
  const chosen = await settings.readMailer(SYSTEM);
  expect(chosen).toMatchObject({ linkOrigin: "", sendsThroughBroccoli: false });
  const result = await chosen!.mailer.send({
    ...mail,
    template: {
      name: "day_off",
      render: () => ({ subject: "Day off", blocks: [], footer: "Broccoli" }),
    },
    values: {},
  });
  expect((await store.listForRun(runId, { before: null, limit: 1 })).mail).toMatchObject([
    { id: result.messageId, template: "day_off" },
  ]);
  expect(external.transports).toEqual([]);
  expect(external.relayTransports).toEqual([]);
  expect(external.messages).toEqual([]);
});

async function sandboxStore(databaseUrl: string) {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID();
  await databases.create(id, "mail-test");
  const db = connectDatabase(databases.roleUrl(id, "mail-test"), createLogger("silent"));
  onTestFinished(() => db.close());
  await db.migrate([SANDBOX_JOURNAL]);
  return {
    db,
    sandboxId: id,
    runId: randomUUID(),
    store: capturedMailRepository(testTransactor(db.orm)),
  };
}

async function fillStore(db: ReturnType<typeof connectDatabase>, runId: string) {
  await db.orm.execute(sql`insert into sandbox_captured_mail
    (id, run_id, idempotency_key, template, "to", from_name, subject, text, truncated, captured_at)
    select gen_random_uuid(), ${runId}, 'seed-' || i, ${mail.template}, ${mail.to}, ${mail.fromName},
      ${mail.subject}, ${mail.text}, false, timestamptz '2000-01-01' + i * interval '1 second'
    from generate_series(1, 200) i`);
}
