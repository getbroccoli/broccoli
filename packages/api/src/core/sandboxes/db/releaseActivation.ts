import type { Db } from "pg-boss";
import { z } from "zod";

import {
  backupIdentity,
  buildDigest,
  completedBackup,
  type CompletedBackup,
  RELEASE_IDENTITY,
  sameBackupIdentity,
} from "../domain";
import {
  type JobAdmissionRelease,
  jobAdmissionRelease,
  lockReleasesOnWriter,
  sameRelease,
  storedJobAdmissionRelease,
} from "./jobAdmissionRelease";

const MAX_ACTIVATION_ORDER = 9_223_372_036_854_775_807n;
const digest = z.string().regex(RELEASE_IDENTITY);
const image = z.strictObject({ release: z.string().min(1), releaseIdentity: digest });
const manifest = image.extend({ packages: z.array(digest) });
const releasedAtUtc = z.iso.datetime({ precision: 6 });
const predecessor = jobAdmissionRelease.extend({ releasedAtUtc });
const activationSelection = z.strictObject({
  request: backupIdentity,
  previous: predecessor.nullable(),
  image,
  historyCutoff: z.bigint(),
});

export type ReleaseActivationSelection = z.infer<typeof activationSelection>;

/** The transaction reserves the already-held native writer through its COMMIT acknowledgement. */
export interface ReleaseActivationWriter {
  readonly lost: AbortSignal;
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
}

const snapshot = z.strictObject({
  ownsWriter: z.boolean(),
  requested: backupIdentity.extend({ build: manifest }).nullable(),
  highest: storedJobAdmissionRelease
    .extend({
      build: manifest,
      phase: z.string(),
      releasedAtUtc: releasedAtUtc.nullable(),
    })
    .nullable(),
});
const snapshotRow = z.strictObject({ snapshot });
const activationResult = storedJobAdmissionRelease.extend({
  phase: z.literal("RELEASE_ACTIVATED"),
  releasedAtUtc: z.null(),
});

/** Activates the exact backed-up request. A rejected or unknown commit yields no admission receipt. */
export async function activateRequestedRelease(
  owner: ReleaseActivationWriter,
  selection: ReleaseActivationSelection,
  backup: CompletedBackup,
): Promise<JobAdmissionRelease> {
  const selected = activationSelection.parse(selection);
  const { request, previous } = selected;
  if (!sameBackupIdentity(request, completedBackup.parse(backup))) {
    throw new Error("Release backup does not match request");
  }
  owner.lost.throwIfAborted();

  const receipt = await owner.transaction(async (tx) => {
    const { requested, highest } = await verifyActivationSnapshot(tx, selected);
    const activationOrder = (previous?.activationOrder ?? 0n) + 1n;
    if (activationOrder > MAX_ACTIVATION_ORDER)
      throw new Error("Release activation order is exhausted");
    const { releaseId, approvedBuildId, buildDigest: digest } = request;
    const expected = { releaseId, approvedBuildId, buildDigest: digest, activationOrder };
    const updated = await tx.executeSql(activateRequested, [
      JSON.stringify(request),
      previous
        ? JSON.stringify({ ...previous, activationOrder: previous.activationOrder.toString() })
        : null,
      activationOrder.toString(),
      JSON.stringify(requested.build),
      highest ? JSON.stringify(highest.build) : null,
      selected.historyCutoff.toString(),
    ]);
    const result = activationResult.safeParse(updated.rows[0]);
    if (updated.rows.length !== 1 || !result.success || !sameRelease(result.data, expected)) {
      throw requestChanged();
    }
    return expected;
  });
  owner.lost.throwIfAborted();
  return receipt;
}

async function verifyActivationSnapshot(
  tx: Db,
  { request, previous, image: pinnedImage }: ReleaseActivationSelection,
) {
  await lockReleasesOnWriter(tx);
  const { rows } = await tx.executeSql(readActivation, [request.approvedBuildId]);
  const row = snapshotRow.safeParse(rows[0]);
  if (!row.success) throw requestChanged();
  const { requested, highest, ownsWriter } = row.data.snapshot;
  if (!ownsWriter) throw new Error("Release activation requires the held PostgreSQL writer lock");
  if (
    !requested ||
    !sameBackupIdentity(request, requested) ||
    requested.build.release !== pinnedImage.release ||
    requested.build.releaseIdentity !== pinnedImage.releaseIdentity ||
    buildDigest(requested.build) !== request.buildDigest ||
    !matchesPredecessor(previous, highest)
  ) {
    throw requestChanged();
  }
  if (
    request.baseReleasedBuildId !== (previous?.approvedBuildId ?? null) ||
    request.baseBuildDigest !==
      buildDigest({ ...pinnedImage, packages: highest?.build.packages ?? [] })
  ) {
    throw new Error("Release base changed during backup");
  }
  return { requested, highest };
}

function matchesPredecessor(
  expected: ReleaseActivationSelection["previous"],
  current: z.infer<typeof snapshot>["highest"],
) {
  if (!expected) return current === null;
  return (
    current !== null &&
    current.phase === "RELEASED" &&
    current.releasedAtUtc === expected.releasedAtUtc &&
    sameRelease(current, expected) &&
    buildDigest(current.build) === current.buildDigest
  );
}

function requestChanged() {
  return new Error("Release request changed during backup");
}

const readActivation = `
  select pg_catalog.json_build_object(
    'ownsWriter', exists (
      select 1 from pg_catalog.pg_locks
      where pid=pg_catalog.pg_backend_pid() and locktype='advisory'
        and classid=0x42524f and objid=0x4c4956 and objsubid=2
        and mode='ExclusiveLock' and granted
    ),
    'requested', (select pg_catalog.json_build_object(
      'releaseId', release_id, 'approvedBuildId', id, 'buildDigest', build_digest,
      'baseReleasedBuildId', base_released_build_id, 'baseBuildDigest', base_build_digest,
      'build', build)
      from public.module_builds
      where id=$1::uuid and phase='RELEASE_REQUESTED'
        and activation_order is null and released_at is null),
    'highest', (select pg_catalog.json_build_object(
      'releaseId', release_id, 'approvedBuildId', id, 'buildDigest', build_digest,
      'activationOrder', activation_order::text, 'build', build, 'phase', phase,
      'releasedAtUtc', pg_catalog.to_char(released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
      from public.module_builds where activation_order is not null
      order by activation_order desc limit 1)
  ) as snapshot`;

const activateRequested = `
  update public.module_builds m
  set phase='RELEASE_ACTIVATED', activation_order=$3::bigint, failure=null,
    history_cutoff=$6::bigint
  where m.id=($1::jsonb->>'approvedBuildId')::uuid
    and m.release_id=($1::jsonb->>'releaseId')::uuid
    and m.build_digest=($1::jsonb->>'buildDigest')
    and m.base_released_build_id is not distinct from ($1::jsonb->>'baseReleasedBuildId')::uuid
    and m.base_build_digest=($1::jsonb->>'baseBuildDigest')
    and m.build=$4::jsonb
    and m.phase='RELEASE_REQUESTED' and m.activation_order is null and m.released_at is null
    and (select coalesce(max(id), 0) from public.record_history) = $6::bigint
    and (select activation_order from public.module_builds where activation_order is not null
      order by activation_order desc limit 1)
      is not distinct from ($2::jsonb->>'activationOrder')::bigint
    and ($2::jsonb is null or exists (
      select 1 from public.module_builds p
      where p.activation_order=($2::jsonb->>'activationOrder')::bigint
        and p.id=($2::jsonb->>'approvedBuildId')::uuid
        and p.release_id=($2::jsonb->>'releaseId')::uuid
        and p.build_digest=($2::jsonb->>'buildDigest')
        and p.released_at=($2::jsonb->>'releasedAtUtc')::timestamptz
        and p.build=$5::jsonb and p.phase='RELEASED'
    ))
  returning m.release_id as "releaseId", m.id as "approvedBuildId", m.build_digest as "buildDigest",
    m.activation_order::text as "activationOrder", m.phase as phase, m.released_at as "releasedAtUtc"`;
