// @module-tag slow
import { randomBytes, randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import {
  expect,
  expectBlockedBy,
  sandboxRows,
  sandboxTest,
  testSandboxDatabases,
} from "#test/support";
import { LiveCopyFailure } from "../ports";
import { liveDatabaseCopy } from "./liveDatabaseCopy";

const test = sandboxTest.extend<{ targetUrl: string }>({
  targetUrl: async ({ databaseUrl }, use) => {
    const databases = testSandboxDatabases(databaseUrl);
    const id = randomUUID();
    const password = randomBytes(32).toString("base64url");
    await databases.create(id, password);
    await databases.allowLogin(id, password);
    await use(databases.roleUrl(id, password));
  },
});
const expires = "2027-01-01T00:00:00Z";
const journal = "select hash, created_at from drizzle.__drizzle_migrations order by id";

test("a live copy removes authentication, integration, invite, task-link and sandbox rows", async ({
  live,
  seed,
  orm,
  databaseUrl,
  targetUrl,
}) => {
  await live.start();
  const user = live.owner.user!.userId;
  const { id: person } = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  const task = await seed.task({ title: "Review Avery’s record", assigneeEmployeeId: person });
  const connection = live.agent.agentConnection!.id;
  const [consent] = await sandboxRows<{ client_id: string }>(
    databaseUrl,
    "select client_id from oauth_consent where id = $1",
    [connection],
  );
  const client = consent!.client_id;
  await orm.transaction(async (tx) => {
    await tx.execute(
      sql`insert into session (id, token, user_id, updated_at, expires_at) values ('session', 'sample-session', ${user}, now(), ${expires})`,
    );
    await tx.execute(
      sql`insert into account (id, account_id, provider_id, user_id, password, updated_at) values ('account', ${user}, 'credential', ${user}, 'sample-password-hash', now())`,
    );
    await tx.execute(
      sql`insert into verification (id, identifier, value, expires_at) values ('verification', 'avery.stone@example.com', 'sample-verification', ${expires})`,
    );
    await tx.execute(
      sql`update oauth_client set client_secret = 'sample-client-secret' where client_id = ${client}`,
    );
    await tx.execute(
      sql`insert into oauth_refresh_token (id, token, client_id, session_id, user_id, expires_at, created_at, scopes) values ('refresh', 'sample-refresh', ${client}, 'session', ${user}, ${expires}, now(), '{}')`,
    );
    await tx.execute(
      sql`insert into oauth_access_token (id, token, client_id, session_id, refresh_id, expires_at, created_at, scopes) values ('access', 'sample-access', ${client}, 'session', 'refresh', ${expires}, now(), '{}')`,
    );
    await tx.execute(
      sql`insert into oauth_client_assertion (id, expires_at) values ('assertion', ${expires})`,
    );
    await tx.execute(
      sql`insert into oauth_resource (id, identifier, name) values ('resource', 'https://hr.example.com', 'Acme Corp')`,
    );
    await tx.execute(
      sql`insert into oauth_client_resource (id, client_id, resource_id) values ('client-resource', ${client}, 'https://hr.example.com')`,
    );
    await tx.execute(
      sql`insert into agent_tokens (user_id, name, secret_hash, modules, write_modules, expires_at) values (${user}, 'Develop', 'sample-agent', '{}', '{}', ${expires})`,
    );
    await tx.execute(
      sql`insert into external_agent_codes (secret_hash, expires_at) values ('sample-code', ${expires})`,
    );
    await tx.execute(
      sql`insert into external_agent_sessions (token_hash, client, expires_at) values ('sample-external-session', 'CLI', ${expires})`,
    );
    await tx.execute(
      sql`insert into slack_connection (team_id, team_name, encrypted_token) values ('team', 'Acme Corp', 'sample-encrypted-slack')`,
    );
    await tx.execute(
      sql`insert into task_decision_tokens (token_hash, task_id, user_id, agent_connection_id, expires_at) values ('sample-decision', ${task.id}, ${user}, ${connection}, ${expires})`,
    );
    await tx.execute(
      sql`insert into employee_invites (employee_id, email, token_hash, expires_at) values (${person}, 'avery.stone@example.com', 'sample-invite', ${expires})`,
    );
    await tx.execute(
      sql`insert into managed_ticket (jti, expires_at) values ('ticket', ${expires})`,
    );
  });

  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  const tables = [
    "session",
    "account",
    "verification",
    "oauth_client",
    "oauth_access_token",
    "oauth_refresh_token",
    "oauth_consent",
    "oauth_client_assertion",
    "oauth_client_resource",
    "oauth_resource",
    "agent_tokens",
    "external_agent_codes",
    "external_agent_sessions",
    "slack_connection",
    "task_decision_tokens",
    "employee_invites",
    "managed_ticket",
    "sandbox_runs",
    "sandboxes",
  ];
  for (const table of tables) {
    expect(await sandboxRows(databaseUrl, `select 1 from ${table}`), table).toHaveLength(1);
    expect(await sandboxRows(targetUrl, `select 1 from ${table}`), table).toEqual([]);
  }
});

test("a live copy keeps the instance but clears its credentials", async ({
  orm,
  databaseUrl,
  targetUrl,
}) => {
  await orm.execute(sql`
    update instance set setup_token_hash = 'sample-setup', setup_expires_at = ${expires},
      encrypted_instance_credential = 'sample-instance',
      encrypted_broccoli_ai_token = 'sample-broccoli-ai',
      encrypted_openrouter_key = 'sample-openrouter', encrypted_mail_secret = 'sample-mail',
      encrypted_google_maps_key = 'sample-google-maps'
  `);

  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  expect(
    await sandboxRows(
      targetUrl,
      `
    select setup_token_hash, encrypted_instance_credential, encrypted_broccoli_ai_token,
           encrypted_openrouter_key, encrypted_mail_secret, encrypted_google_maps_key
    from instance
  `,
    ),
  ).toEqual([
    {
      setup_token_hash: null,
      encrypted_instance_credential: null,
      encrypted_broccoli_ai_token: null,
      encrypted_openrouter_key: null,
      encrypted_mail_secret: null,
      encrypted_google_maps_key: null,
    },
  ]);
});

test("a live copy keeps employees, history, and a document's file with empty bytes", async ({
  orm,
  seed,
  databaseUrl,
  targetUrl,
}) => {
  const file = await seed.file({
    mimeType: "application/pdf",
    content: Buffer.from("sample document"),
  });
  const person = await seed.employee({ firstName: "Avery", lastName: "Stone" });
  await orm.execute(sql`
    insert into record_history (record_type, record_id, operation, author_kind, cause_kind, changes)
    values ('employee', ${person.id}, 'CREATED', 'SYSTEM', 'ADDED_FROM_IMPORT', '[]')
  `);
  await orm.execute(sql`
    insert into documents (employee_id, category, name, file_id, size_bytes, mime_type, added_at, updated_at)
    values (${person.id}, 'contract', 'Avery’s employment document', ${file}, 15, 'application/pdf', now(), now())
  `);

  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  expect(
    await sandboxRows(
      targetUrl,
      `
    select employees.first_name, employees.last_name, file_id, octet_length(files.content) as bytes
    from documents join files on files.id = documents.file_id
    join employees on employees.id = documents.employee_id where employee_id = $1
  `,
      [person.id],
    ),
  ).toEqual([{ first_name: "Avery", last_name: "Stone", file_id: file, bytes: 0 }]);
  const history = "select * from record_history where record_id = $1";
  const original = await sandboxRows(databaseUrl, history, [person.id]);
  expect(original).toHaveLength(1);
  expect(await sandboxRows(targetUrl, history, [person.id])).toEqual(original);
});

test("a live copy keeps an image's bytes", async ({ seed, databaseUrl, targetUrl }) => {
  const content = Buffer.from("sample avatar");
  const avatar = await seed.file({ mimeType: "image/png", content });
  const person = await seed.employee({
    firstName: "Avery",
    lastName: "Stone",
    avatarFileId: avatar,
  });

  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  expect(
    await sandboxRows(
      targetUrl,
      "select files.content from employees join files on files.id = employees.avatar_file_id where employees.id = $1",
      [person.id],
    ),
  ).toEqual([{ content }]);
});

test("a live copy skips an image too big for its size cap and keeps older ones that fit", async ({
  orm,
  databaseUrl,
  targetUrl,
}) => {
  await orm.execute(sql`
    insert into files (content, mime_type, created_at) values
      ('\\x01020304', 'image/png', '2026-03-01'),
      (decode(repeat('ab', 20), 'hex'), 'image/png', '2026-02-01'),
      ('\\x0102030405', 'image/png', '2026-01-01')
  `);

  const copied = await liveDatabaseCopy(databaseUrl, { imageBytesCap: 10 })!({
    targetUrl,
    signal: new AbortController().signal,
  });

  expect(copied.imagesSkipped).toBe(1);
  expect(
    await sandboxRows(
      targetUrl,
      "select octet_length(content) as bytes from files order by created_at desc",
    ),
  ).toEqual([{ bytes: 4 }, { bytes: 0 }, { bytes: 5 }]);
});

test("a live copy keeps the migration journal", async ({ databaseUrl, targetUrl }) => {
  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  expect(await sandboxRows(targetUrl, journal)).toEqual(await sandboxRows(databaseUrl, journal));
});

test("force-dropping the target during a dump fails the copy without an uncaught error", async ({
  orm,
  databaseUrl,
  targetUrl,
}) => {
  const abort = new AbortController();
  const blocker = new Client({ connectionString: databaseUrl });
  const uncaught: Error[] = [];
  const targetName = blocker.escapeIdentifier(new URL(targetUrl).pathname.slice(1));
  await blocker.connect();
  process.setUncaughtExceptionCaptureCallback((error) => uncaught.push(error));
  try {
    await blocker.query("begin");
    await blocker.query("lock table files in access exclusive mode");
    const { rows } = await blocker.query<{ pid: number }>("select pg_backend_pid() as pid");
    const copy = liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: abort.signal });
    const failure = copy.then(
      () => undefined,
      (error: unknown) => error,
    );
    try {
      // The dump waits on this lock after the copy has connected to its target.
      await expectBlockedBy(orm, rows[0]!.pid);
      await sandboxRows(databaseUrl, `drop database ${targetName} with (force)`);
      await blocker.query("rollback");

      expect(await failure).toBeInstanceOf(LiveCopyFailure);
      expect(uncaught).toEqual([]);
    } finally {
      abort.abort();
      await failure;
    }
  } finally {
    process.setUncaughtExceptionCaptureCallback(null);
    await blocker.end();
  }
});

test("a live copy excludes the job schema", async ({ live, databaseUrl, targetUrl }) => {
  await live.start();

  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  expect(await sandboxRows(targetUrl, "select to_regnamespace('pgboss') as schema")).toEqual([
    { schema: null },
  ]);
});

test("copied tables belong to the bounded target role", async ({ databaseUrl, targetUrl }) => {
  await liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  const owners = await sandboxRows(
    targetUrl,
    `
    select distinct tableowner from pg_tables
    where schemaname not in ('pg_catalog', 'information_schema')
  `,
  );
  expect(owners).toEqual([{ tableowner: new URL(targetUrl).username }]);
});

test("the final scan refuses a populated unlisted secret without returning its value", async ({
  orm,
  databaseUrl,
  targetUrl,
}) => {
  const value = "synthetic-credential-for-avery";
  await orm.execute(sql`alter table instance add column document_secret text`);
  await orm.execute(sql`update instance set document_secret = ${value}`);

  const copy = liveDatabaseCopy(databaseUrl)!({ targetUrl, signal: new AbortController().signal });

  await expect(copy).rejects.toMatchObject({ step: "CHECK" });
  const error: unknown = await copy.catch((failure: unknown) => failure);
  expect(inspect(error)).not.toContain(value);
});
