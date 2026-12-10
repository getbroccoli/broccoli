import { randomUUID } from "node:crypto";
import { sql, type Orm, type Transact } from "@getbroccoli/sdk/db";
import pg from "pg";
import { onTestFinished, vi } from "vitest";

import {
  acquireJobOwner,
  demoSandbox,
  expect,
  EXAMPLE_RECORD,
  OWNER,
  recordHistory,
  seedReleaseAttempt,
  test,
} from "#test/support";
import { buildDigest } from "../domain";
import { moduleBuilds } from "./moduleBuildsTable";
import { moduleBuildsRepository } from "./moduleBuildsRepository";
import { activateRequestedRelease } from "./releaseActivation";

const image = { release: "2.0", releaseIdentity: "sha256:" + "3".repeat(64) };
const releasedAtUtc = "2026-01-02T00:00:00.123456Z";

test.for([null, 2n ** 53n])(
  "activates exactly the selected build after order %s",
  async (order, { databaseUrl, orm }) => {
    const { selection, backup } = await requestRelease(orm, order);
    const writer = await openWriter(databaseUrl);
    const { releaseId, approvedBuildId, buildDigest } = selection.request;
    const activationOrder = (order ?? 0n) + 1n;

    expect(await activateRequestedRelease(writer, selection, backup)).toEqual({
      releaseId,
      approvedBuildId,
      buildDigest,
      activationOrder,
    });
    expect(await readActivation(orm, approvedBuildId)).toEqual([
      {
        releaseId,
        approvedBuildId,
        buildDigest,
        activationOrder: activationOrder.toString(),
        phase: "RELEASE_ACTIVATED",
        releasedAt: null,
      },
    ]);
  },
);

test("stores the history cutoff read before the backup", async ({ databaseUrl, orm, transact }) => {
  await appendHistory(transact);
  const historyCutoff = await recordHistory.readWatermark(orm);
  const { selection, backup } = await requestRelease(orm, null);
  const writer = await openWriter(databaseUrl);

  await activateRequestedRelease(writer, { ...selection, historyCutoff }, backup);

  expect(
    await moduleBuildsRepository(orm).findApproval(selection.request.approvedBuildId),
  ).toMatchObject({ phase: "RELEASE_ACTIVATED", historyCutoff });
});

test("refuses activation when history was recorded during backup", async ({
  databaseUrl,
  orm,
  transact,
}) => {
  const saved = await requestRelease(orm, null);
  await appendHistory(transact);

  await expectRefusal({ databaseUrl, orm }, saved, "Release request changed during backup");
});

test.for(["attempt", "base"] as const)(
  "refuses a completed backup from another %s",
  async (mismatch, { databaseUrl, orm }) => {
    const { selection, backup } = await requestRelease(orm, null);
    const different =
      mismatch === "attempt" ? { releaseId: randomUUID() } : { baseReleasedBuildId: randomUUID() };
    await expectRefusal(
      { databaseUrl, orm },
      { selection, backup: { ...backup, ...different } },
      "Release backup does not match request",
    );
  },
);

test.for([
  [
    "withdrawn request",
    sql`update module_builds set phase='RELEASE_REFUSED' where phase='RELEASE_REQUESTED'`,
  ],
  [
    "changed candidate packages",
    sql`update module_builds set build=jsonb_set(build,'{packages}','[]') where phase='RELEASE_REQUESTED'`,
  ],
  [
    "one microsecond of predecessor time",
    sql`update module_builds set released_at=released_at+interval '1 microsecond' where phase='RELEASED'`,
  ],
  [
    "predecessor build with a stale digest",
    sql`update module_builds set build=jsonb_set(build,'{releaseIdentity}',to_jsonb(${image.releaseIdentity}::text)) where phase='RELEASED'`,
  ],
  [
    "failed predecessor",
    sql`update module_builds set phase='RELEASE_FAILED' where phase='RELEASED'`,
  ],
] as const)(
  "refuses activation after a %s change during backup",
  async ([, change], { databaseUrl, orm }) => {
    const saved = await requestRelease(orm, 1n);
    await orm.execute(change);
    await expectRefusal({ databaseUrl, orm }, saved, "Release request changed during backup");
  },
);

test("refuses a request pinned to a different image", async ({ databaseUrl, orm }) => {
  const saved = await requestRelease(orm, null);
  const selection = {
    ...saved.selection,
    image: { ...image, releaseIdentity: "sha256:" + "5".repeat(64) },
  };
  await expectRefusal(
    { databaseUrl, orm },
    { ...saved, selection },
    "Release request changed during backup",
  );
});

test("refuses a matching backup and request whose base digest omits the predecessor packages", async ({
  databaseUrl,
  orm,
}) => {
  const { selection, backup } = await requestRelease(orm, 1n);
  const baseBuildDigest = buildDigest({ ...image, packages: [] });
  const request = { ...selection.request, baseBuildDigest };
  await orm.execute(
    sql`update module_builds set base_build_digest=${baseBuildDigest} where id=${request.approvedBuildId}`,
  );
  await expectRefusal(
    { databaseUrl, orm },
    { selection: { ...selection, request }, backup: { ...backup, baseBuildDigest } },
    "Release base changed during backup",
  );
});

test("refuses allocation after the highest PostgreSQL bigint order", async ({
  databaseUrl,
  orm,
}) => {
  const saved = await requestRelease(orm, 2n ** 63n - 1n);
  await expectRefusal({ databaseUrl, orm }, saved, "Release activation order is exhausted");
});

test.for(["before", "after"] as const)(
  "loss %s COMMIT returns no activation receipt and retires the writer",
  async (loss, { databaseUrl, orm }) => {
    const { selection, backup } = await requestRelease(orm, null);
    using connects = vi.spyOn(pg.Client.prototype, "connect");
    const writer = await openWriter(databaseUrl);
    const [client] = connects.mock.contexts;
    if (
      !(client instanceof pg.Client) ||
      !("processID" in client) ||
      typeof client.processID !== "number"
    ) {
      throw new Error("Missing native writer session");
    }
    const driver: { query: (text: string, values?: unknown[]) => Promise<pg.QueryResult> } = client;
    const query = driver.query.bind(driver);
    const atCommit = Promise.withResolvers<void>();
    const disconnected = Promise.withResolvers<void>();
    using queries = vi.spyOn(driver, "query").mockImplementation(async (text, values) => {
      if (text !== "COMMIT") return query(text, values);
      if (loss === "after") await query(text, values);
      atCommit.resolve();
      await disconnected.promise;
      throw Object.assign(new Error("Connection terminated"), { code: "08006" });
    });
    const activation = activateRequestedRelease(writer, selection, backup);
    try {
      await Promise.race([
        atCommit.promise,
        activation.then(() => {
          throw new Error("Received activation before COMMIT");
        }),
      ]);
      const killed = await orm.execute(
        sql`select pg_terminate_backend(${client.processID}, 5000) as disconnected`,
      );
      expect(killed.rows).toEqual([{ disconnected: true }]);
      disconnected.resolve();
      await expect(activation).rejects.toThrow(/owner session lost/i);
      const { releaseId, approvedBuildId, buildDigest } = selection.request;
      expect(await readActivation(orm, approvedBuildId)).toEqual([
        {
          releaseId,
          approvedBuildId,
          buildDigest,
          activationOrder: loss === "after" ? "1" : null,
          phase: loss === "after" ? "RELEASE_ACTIVATED" : "RELEASE_REQUESTED",
          releasedAt: null,
        },
      ]);
      expect(writer.lost.aborted).toBe(true);
      await expect(activateRequestedRelease(writer, selection, backup)).rejects.toThrow(
        /owner session lost/i,
      );
      expect(queries.mock.calls.filter(([text]) => text === "COMMIT")).toHaveLength(1);
    } finally {
      disconnected.resolve();
    }
  },
);

async function expectRefusal(
  { databaseUrl, orm }: { databaseUrl: string; orm: Orm },
  { selection, backup }: Awaited<ReturnType<typeof requestRelease>>,
  message: string,
) {
  const writer = await openWriter(databaseUrl);
  const before = await ledger(orm);
  await expect(activateRequestedRelease(writer, selection, backup)).rejects.toMatchObject({
    message,
  });
  expect(await ledger(orm)).toEqual(before);
}

async function requestRelease(orm: Orm, order: bigint | null) {
  const previous = order === null ? null : await previousRelease(orm, order);
  const build = { ...image, packages: ["sha256:" + "4".repeat(64)] };
  const request = {
    approvedBuildId: randomUUID(),
    releaseId: randomUUID(),
    buildDigest: buildDigest(build),
    baseReleasedBuildId: previous?.receipt.approvedBuildId ?? null,
    baseBuildDigest: buildDigest({ ...image, packages: previous?.packages ?? [] }),
  };
  const date = new Date("2026-01-03T00:00:00Z");
  await orm.insert(moduleBuilds).values({
    id: request.approvedBuildId,
    releaseId: request.releaseId,
    build,
    buildDigest: request.buildDigest,
    baseReleasedBuildId: request.baseReleasedBuildId,
    baseBuildDigest: request.baseBuildDigest,
    testedInRun: randomUUID(),
    sandboxName: demoSandbox.name,
    startingData: demoSandbox.startingData,
    startedByAgent: true,
    approvedBy: OWNER.user!.userId,
    approvedAt: date,
    releaseRequestedBy: OWNER.user!.userId,
    releaseRequestedAt: date,
    phase: "RELEASE_REQUESTED",
    module: "acme.example",
    version: "0.1.0",
  });
  return {
    selection: { request, previous: previous?.receipt ?? null, image, historyCutoff: 0n },
    backup: {
      ...request,
      formatVersion: 1 as const,
      archiveBytes: 123,
      archiveDigest: "sha256:" + "a".repeat(64),
    },
  };
}

async function previousRelease(orm: Orm, order: bigint) {
  const previous = await seedReleaseAttempt(orm, order, "RELEASED");
  const { rows } = await orm.execute<{ released: string; packages: string[] }>(sql`
    update module_builds set released_at=${releasedAtUtc}::timestamptz where id=${previous.approvedBuildId}
    returning pg_catalog.to_char(released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as released,
      build->'packages' as packages`);
  expect(rows[0]?.released).toBe(releasedAtUtc);
  return {
    receipt: { ...previous, releasedAtUtc: rows[0]!.released },
    packages: rows[0]!.packages,
  };
}

function appendHistory(transact: Transact) {
  return transact((tx) =>
    recordHistory.append(OWNER, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
}

async function openWriter(databaseUrl: string) {
  const writer = await acquireJobOwner(databaseUrl);
  onTestFinished(() => writer.close());
  return writer;
}

async function readActivation(orm: Orm, id: string) {
  const { rows } = await orm.execute(sql`
    select id as "approvedBuildId", release_id as "releaseId", build_digest as "buildDigest",
      activation_order::text as "activationOrder", phase, released_at as "releasedAt"
    from module_builds where id=${id}`);
  return rows;
}

async function ledger(orm: Orm) {
  return (await orm.execute(sql`select to_jsonb(b)::text as row from module_builds b order by id`))
    .rows;
}
