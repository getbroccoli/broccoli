import { sql } from "@getbroccoli/sdk/db";

import {
  buildApproval,
  createLogger,
  EXAMPLE_JOB,
  expect,
  queueExampleJob,
  test,
} from "#test/support";
import { acquireJobOwner } from "./jobOwner";
import { createSupervisedJobRunner } from "./supervisedJobRunner";

test("admission sees a release requested while its repeatable-read owner waits for the release lock", async ({
  databaseUrl,
  orm,
  transact,
}) => {
  await queueExampleJob(orm, databaseUrl);
  const owner = await acquireJobOwner(databaseUrl);
  const runner = await createSupervisedJobRunner(owner, createLogger("silent"));
  let starting: Promise<void> | undefined;
  try {
    await owner.db.executeSql("set default_transaction_isolation = 'repeatable read'");
    await orm.transaction(async (lock) => {
      await lock.execute(sql`select pg_advisory_xact_lock(0x42524F, 0x52454C)`);
      starting = runner.start([
        {
          "example.ran": {
            run: () => Promise.resolve(),
            onFailed: () => Promise.resolve(),
            schedule: { cron: "0 0 1 1 *", timeZone: "UTC", payload: EXAMPLE_JOB },
          },
        },
      ]);
      void starting.catch(() => {});
      await expect
        .poll(
          async () =>
            (
              await lock.execute(sql`
        select w.pid from pg_locks w join pg_locks r using (pid, database)
        where w.database=(select oid from pg_database where datname=current_database())
          and w.locktype='advisory' and w.classid=0x42524F and w.objid=0x4C4956 and w.objsubid=2 and w.granted
          and r.locktype='advisory' and r.classid=0x42524F and r.objid=0x52454C and r.objsubid=2 and not r.granted
          and pg_backend_pid()=any(pg_blocking_pids(w.pid))`)
            ).rows,
          { timeout: 8_000 },
        )
        .toHaveLength(1);
      const b = buildApproval();
      await lock.execute(sql`
        insert into module_builds (id, tested_in_run, build, build_digest, base_build_digest,
          sandbox_name, starting_data, started_by_agent, approved_by, approved_at,
          release_id, release_requested_by, release_requested_at, phase, module, version)
        values (${b.id}, ${b.testedInRun}, ${JSON.stringify(b.build)}::jsonb, ${b.buildDigest}, ${b.baseBuildDigest},
          ${b.sandboxName}, ${b.startingData}, ${b.startedByAgent}, ${b.approvedBy}, ${b.approvedAt},
          uuidv7(), ${b.approvedBy}, now(), 'RELEASE_REQUESTED', 'acme.example', '0.1.0')`);
    });
    await expect(starting).rejects.toMatchObject({
      message: "A live release needs recovery before job admission.",
    });
    expect(() => runner.requireHealthy()).toThrow();
    await expect(
      transact((tx) => runner.queue.send(tx, "example.ran", EXAMPLE_JOB)),
    ).rejects.toThrow();
    expect(
      (await orm.execute(sql`select state from pgboss.job where name='example.ran'`)).rows,
    ).toEqual([{ state: "created" }]);
    expect(
      (await orm.execute(sql`select name from pgboss.schedule where name='example.ran'`)).rows,
    ).toEqual([]);
  } finally {
    await starting?.catch(() => {});
    await runner.stop();
  }
});
