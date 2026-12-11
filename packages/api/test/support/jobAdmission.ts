import { randomUUID } from "node:crypto";
import pg from "pg";
import { getConstructionPlans, PgBoss, type TestClock } from "pg-boss";
import { vi } from "vitest";
import { sql, type Orm } from "@getbroccoli/sdk/db";

import { buildDigest } from "../../src/core/sandboxes";
import { EXAMPLE_JOB } from "./exampleJob";
import { demoSandbox } from "./sandboxes";
import { OWNER } from "./testSecurityContext";

export async function seedReleaseAttempt(
  orm: Orm,
  activationOrder = 2n ** 53n + 1n,
  phase: "RELEASE_ACTIVATED" | "RELEASED" = "RELEASE_ACTIVATED",
) {
  const build = {
    release: "1.0",
    releaseIdentity: "sha256:" + "1".repeat(64),
    packages: ["sha256:" + "2".repeat(64)],
  };
  const id = randomUUID();
  const releaseId = randomUUID();
  const digest = buildDigest(build);
  const date = new Date("2026-01-02T00:00:00Z");
  const userId = OWNER.user!.userId;
  await orm.execute(sql`
    insert into module_builds (id, release_id, build, build_digest, base_build_digest,
      tested_in_run, sandbox_name, starting_data, started_by_agent, approved_by, approved_at,
      release_requested_by, release_requested_at, phase, activation_order, released_at,
      module, version)
    values (${id}, ${releaseId}, ${JSON.stringify(build)}::jsonb, ${digest},
      ${buildDigest({ ...build, packages: [] })}, ${randomUUID()}, ${demoSandbox.name},
      ${demoSandbox.startingData}, true, ${userId}, ${date}, ${userId}, ${date},
      ${phase}, ${activationOrder.toString()}::bigint, ${phase === "RELEASED" ? date : null},
      'acme.example', '0.1.0')`);
  return { approvedBuildId: id, releaseId, activationOrder, buildDigest: digest };
}

export async function observeJobAdmissions(orm: Orm) {
  await orm.execute(sql`
    create table admissions (lane text, owns_lock boolean, pid integer default pg_backend_pid());
    create function observe_admission() returns trigger language plpgsql as $$
    begin
      insert into admissions (lane, owns_lock) values (tg_argv[0], exists (
        select from pg_locks where pid=pg_backend_pid() and granted and locktype='advisory'
          and classid=0x42524F and objid=0x4C4956 and objsubid=2
      ));
      return new;
    end $$;
    create trigger worker after update of state on pgboss.job for each row
      when (new.name='example.ran' and new.state='active') execute function observe_admission('worker');
    create trigger settlement after update of state on pgboss.job for each row
      when (new.name='example.ran' and old.state='active' and new.state='completed') execute function observe_admission('settlement');
    create trigger scheduled_send after insert on pgboss.job for each row
      when (new.name='__pgboss__send-it') execute function observe_admission('scheduled send');
    create trigger cron after update of cron_on on pgboss.version for each row execute function observe_admission('cron');
    create trigger flow after update of flow_on on pgboss.version for each row execute function observe_admission('flow');
    create trigger bam after update of bam_on on pgboss.version for each row execute function observe_admission('bam');
    create trigger maintain after update of maintain_on on pgboss.queue for each row
      when (new.name='example.ran') execute function observe_admission('maintenance');
  `);
}

export async function jobAdmissionState(orm: Orm) {
  const result = await orm.execute(sql`
    select (select phase from module_builds where activation_order is not null) as phase,
      (select count(*)::int from pgboss.schedule where name='example.ran') as schedules,
      (select jsonb_agg(jsonb_build_array(id,state,retry_count,started_on) order by id) from pgboss.job) as jobs,
      (select jsonb_agg(jsonb_build_array(name, monitor_claim_on, monitor_on, maintain_on) order by name)
        from pgboss.queue) as maintenance,
      cron_on, flow_on, bam_on from pgboss.version`);
  return result.rows[0];
}

export async function queueExampleJob(orm: Orm, databaseUrl: string, clock?: TestClock) {
  await orm.execute(sql.raw(getConstructionPlans()));
  const producer = new PgBoss({
    connectionString: databaseUrl,
    migrate: false,
    clock,
    schedule: false,
    supervise: false,
  });
  // Dropping the test's database with force may end its still-closing connection, which pg-boss
  // would otherwise rethrow as an uncaught error; its own calls still reject on failure.
  producer.on("error", () => {});
  try {
    await producer.start();
    await producer.createQueue("example.ran");
    await producer.send("example.ran", EXAMPLE_JOB);
  } finally {
    await producer.stop();
  }
}

export function pauseJobWrite(client: pg.Client, statement: RegExp) {
  let matches = 0;
  const reached = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  // The owner uses the driver's promise overload. All SQL still goes to its real backend.
  const driver: { query(text: string, values?: unknown[]): Promise<pg.QueryResult> } = client;
  const query = driver.query.bind(driver);
  vi.spyOn(driver, "query").mockImplementation(async (text, values) => {
    if (!statement.test(text)) return query(text, values);
    matches++;
    reached.resolve();
    await resume.promise;
    try {
      return query(text, values);
    } finally {
      client.connection.stream.resume();
    }
  });
  return { reached: reached.promise, release: resume.resolve, matches: () => matches };
}
