import { eq, sql } from "drizzle-orm";
import { expect, test, user } from "#test/support";

import { acquireJobOwner } from "./jobOwner";

test("builds a valid index concurrently on the job owner session", async ({ databaseUrl, orm }) => {
  await orm.execute(sql`create table public.job_index_fixture (job_id integer)`);
  const owner = await acquireJobOwner(databaseUrl);
  try {
    await owner.db.executeSql(
      "create index concurrently job_index_fixture_id on public.job_index_fixture (job_id)",
    );
    const index = await orm.execute(sql`
      select indisvalid from pg_catalog.pg_index
      where indrelid = 'public.job_index_fixture'::regclass
        and indexrelid = to_regclass('public.job_index_fixture_id')`);
    expect(index.rows).toEqual([{ indisvalid: true }]);
  } finally {
    await owner.close();
  }
});

test("commits Drizzle writes on the owner backend and refuses the settled transaction", async ({
  databaseUrl,
  orm,
}) => {
  const person = { id: "owner-tx-user", name: "Test User", email: "owner-tx@example.com" };
  const createdAt = new Date("2026-01-02T12:00:00Z");
  const owner = await acquireJobOwner(databaseUrl);
  try {
    const backend = await owner.db.executeSql("select pg_backend_pid() as pid");
    const retained = await owner.ormTransaction(async (tx) => {
      await tx.insert(user).values({ ...person, createdAt });
      const rows = await tx
        .select({ pid: sql<number>`pg_backend_pid()`, id: user.id, createdAt: user.createdAt })
        .from(user)
        .where(eq(user.id, person.id));
      expect(rows).toMatchObject([{ id: person.id, createdAt }]);
      expect(backend.rows).toEqual([{ pid: rows[0]!.pid }]);
      return tx;
    });

    expect(
      await orm
        .select({ id: user.id, name: user.name, email: user.email })
        .from(user)
        .where(eq(user.id, person.id)),
    ).toEqual([person]);
    await expect(
      retained.select({ id: user.id }).from(user).where(eq(user.id, person.id)),
    ).rejects.toMatchObject({
      cause: { message: "Job owner transaction ended." },
    });
  } finally {
    await owner.close();
  }
});
