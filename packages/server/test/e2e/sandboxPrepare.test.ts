// @module-tag slow
import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import pg from "pg";
import {
  test,
  expect,
  testSandboxDatabases,
  tempSandboxFolder,
  createProcessPrepareLauncher,
  sandboxPrepareCommand,
  sandboxRows,
} from "#test/support";

const prepareTest = test.extend<{
  prepared: {
    url: string;
    ownerId: string;
    folder: string;
    envKeys: string[];
    before: Awaited<ReturnType<typeof liveContents>>;
  };
}>({
  prepared: async ({ seed, databaseUrl }, use) => {
    const owner = await seed.owner({ password: "demo-owner-password" });
    const ownerId = owner.user!.userId;
    const id = randomUUID();
    const databases = testSandboxDatabases(databaseUrl);
    await databases.create(id, "demo-password");
    const url = databases.roleUrl(id, "demo-password");
    const before = await liveContents(databaseUrl);
    let envKeys: string[] = [],
      folder = "";
    const launcher = createProcessPrepareLauncher({
      command: sandboxPrepareCommand,
      spawn: new Proxy(spawn, {
        apply(target, thisArg, args) {
          const env = (args[2] as SpawnOptions).env!;
          envKeys = Object.keys(env).sort();
          folder = env.DATA_DIR!;
          return Reflect.apply(target, thisArg, args) as ReturnType<typeof spawn>;
        },
      }),
    });
    expect(await launcher.run({ databaseUrl: url, ownerUserId: ownerId })).toEqual({
      code: 0,
      signal: null,
    });
    await use({ url, ownerId, folder, envKeys, before });
  },
});

prepareTest(
  "prepares with only the sandbox URL, temporary data folder and owner's ID",
  async ({ prepared }) => {
    expect(prepared.envKeys).toEqual(["DATABASE_URL", "DATA_DIR", "PREPARE_OWNER_USER_ID"]);
    await expect(stat(prepared.folder)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

prepareTest(
  "applies the release's core and Time off journals",
  async ({ prepared, databaseUrl }) => {
    for (const table of ["__drizzle_migrations", "__time_off_migrations"]) {
      const query = `select hash,created_at from drizzle.${table} order by created_at`;
      expect(await sandboxRows(prepared.url, query)).toEqual(await sandboxRows(databaseUrl, query));
    }
  },
);

prepareTest(
  "finishes demo setup with the live owner's identity and no credentials",
  async ({ prepared }) => {
    expect(
      await sandboxRows(
        prepared.url,
        "select owner_user_id,setup_step,demo_expires_at from instance",
      ),
    ).toEqual([{ owner_user_id: prepared.ownerId, setup_step: "done", demo_expires_at: null }]);
    expect(
      await sandboxRows(prepared.url, 'select email,name from "user" where id=$1', [
        prepared.ownerId,
      ]),
    ).toEqual([{ email: `${prepared.ownerId}@sandbox.invalid`, name: "Oliver Bennett" }]);
    expect(await sandboxRows(prepared.url, "select id from account")).toEqual([]);
    expect(await sandboxRows(prepared.url, "select id from session")).toEqual([]);
  },
);

prepareTest(
  "links each demo employee to a distinct credentialless sandbox user",
  async ({ prepared }) => {
    const people = await sandboxRows<{ id: string | null; email: string | null; is_demo: boolean }>(
      prepared.url,
      'select e.is_demo, u.id, u.email from employees e left join "user" u on u.id=e.user_id',
    );
    expect(people).toHaveLength(40);
    expect(new Set(people.map((person) => person.id)).size).toBe(40);
    for (const person of people) {
      expect(person.id).toEqual(expect.any(String));
      expect(person).toEqual({
        is_demo: true,
        id: person.id,
        email: `${person.id}@sandbox.invalid`,
      });
    }
    expect(await sandboxRows(prepared.url, "select id from account")).toEqual([]);
  },
);

prepareTest(
  "enables Time off with the demo company's terms and annual leave",
  async ({ prepared }) => {
    expect(
      await sandboxRows(
        prepared.url,
        `select t.name, v.bank_holiday_calendar,v.monday_minutes,v.tuesday_minutes,v.wednesday_minutes,v.thursday_minutes,v.friday_minutes,v.saturday_minutes,v.sunday_minutes
 from terms t join working_pattern_assignments a on a.terms_id=t.id join working_pattern_versions v on v.id=a.working_pattern_version_id where t.key='default_terms' and a.end_date is null`,
      ),
    ).toEqual([
      {
        name: "England and Wales",
        bank_holiday_calendar: "england_and_wales",
        monday_minutes: 450,
        tuesday_minutes: 450,
        wednesday_minutes: 450,
        thursday_minutes: 450,
        friday_minutes: 450,
        saturday_minutes: 0,
        sunday_minutes: 0,
      },
    ]);
    expect(
      await sandboxRows(
        prepared.url,
        `select default_entitlement_days::int as days,default_bank_holidays as bank_holidays from time_off_types where type_key='annual_leave'`,
      ),
    ).toEqual([{ days: 28, bank_holidays: "bank_holidays_included_in_allowance" }]);
  },
);

prepareTest("preparing the sandbox preserves live's data", async ({ prepared, databaseUrl }) => {
  expect(await liveContents(databaseUrl)).toEqual(prepared.before);
});

test.for([
  ["missing", ""],
  ["truncated", '{"startingData":"DEMO_DATA"'],
  ["snapshot", '{"startingData":"FULL_SNAPSHOT"}'],
  ["extra part", '{"startingData":"DEMO_DATA","employees":{}}'],
  ["missing Employees", '{"startingData":"LIVE_SETTINGS_WITH_DEMO_PEOPLE"}'],
  [
    "malformed row",
    JSON.stringify({
      startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
      employees: {
        terms: [null],
        workingPatterns: [],
        workingPatternVersions: [],
        workingPatternAssignments: [],
      },
      timeOff: {},
    }),
  ],
])("prepare refuses %s input on a fresh destination", async ([, input], { databaseUrl }) => {
  const databases = testSandboxDatabases(databaseUrl);
  const id = randomUUID();
  await databases.create(id, "demo-password");
  const url = databases.roleUrl(id, "demo-password");
  const [file, ...args] = sandboxPrepareCommand;
  const child = spawn(file!, args, {
    env: { DATABASE_URL: url, DATA_DIR: await tempSandboxFolder(), PREPARE_OWNER_USER_ID: "owner" },
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 20_000,
  });
  const closed = once(child, "close");
  child.stdin.end(input);
  const [code, signal] = (await closed) as [number | null, NodeJS.Signals | null];
  expect(signal).toBeNull();
  expect(code).toBeGreaterThan(0);
  const [schema] = await sandboxRows(url, "select to_regclass('public.employees') as employees");
  if (schema!.employees) expect(await sandboxRows(url, "select id from employees")).toEqual([]);
});

async function liveContents(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const tables = await client.query<{ name: string }>(
      `select format('%I.%I',schemaname,tablename) as name from pg_tables where schemaname in ('public', 'drizzle', 'pgboss') and tablename not in ('sandboxes','sandbox_runs') order by name`,
    );
    const counts: Record<string, number> = {};
    for (const { name } of tables.rows)
      counts[name] = (
        await client.query<{ n: number }>(`select count(*)::int as n from ${name}`)
      ).rows[0]!.n;
    return {
      counts,
      users: (await client.query('select * from "user" order by id')).rows,
      instance: (await client.query("select * from instance")).rows,
    };
  } finally {
    await client.end();
  }
}
