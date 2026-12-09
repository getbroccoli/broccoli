import type { Db } from "pg-boss";
import { z } from "zod";

import { RELEASE_IDENTITY } from "../domain";

const identifier = z.uuid().transform((id) => id.toLowerCase());
export const jobAdmissionRelease = z.strictObject({
  releaseId: identifier,
  approvedBuildId: identifier,
  activationOrder: z.bigint().positive(),
  buildDigest: z.string().regex(RELEASE_IDENTITY),
});

export type JobAdmissionRelease = z.infer<typeof jobAdmissionRelease>;

/** Reconciles only the selected activation, in the same transaction as its schedules. */
export async function reconcileReleaseForJobAdmission(
  tx: Db,
  selection?: JobAdmissionRelease,
): Promise<"register schedules" | "keep schedules"> {
  const expected = selection && jobAdmissionRelease.parse(selection);
  await lockReleasesOnWriter(tx);
  const { rows } = await tx.executeSql(readRelease);
  const state = releaseState.parse(rows[0]);
  if (state.otherPending) throw needsRecovery();
  if (!state.latest) {
    if (expected) throw needsRecovery();
    return "register schedules";
  }

  const latest = state.latest;
  if (expected && !sameRelease(latest, expected)) {
    throw new Error("The selected release does not match the latest live activation.");
  }
  if (latest.phase === "RELEASED" && latest.released) return "keep schedules";
  if (!expected || latest.phase !== "RELEASE_ACTIVATED" || latest.released) throw needsRecovery();

  const { rows: updated } = await tx.executeSql(confirmRelease, [
    expected.approvedBuildId,
    expected.releaseId,
    expected.activationOrder.toString(),
    expected.buildDigest,
  ]);
  if (updated.length !== 1) throw needsRecovery();
  return "register schedules";
}

/** Call first so a waiter reads the ledger with a fresh snapshot after locking. */
export async function lockReleasesOnWriter(tx: Db): Promise<void> {
  await tx.executeSql("set transaction isolation level read committed");
  await tx.executeSql(
    "select pg_catalog.pg_advisory_xact_lock($1::int, $2::int)",
    [0x42524f, 0x52454c],
  );
}

export const storedJobAdmissionRelease = jobAdmissionRelease.extend({
  activationOrder: z
    .string()
    .regex(/^[1-9][0-9]{0,18}$/)
    .transform(BigInt),
});
const savedRelease = storedJobAdmissionRelease.extend({
  phase: z.string(),
  released: z.boolean(),
});
const releaseState = z.strictObject({
  latest: savedRelease.nullable(),
  otherPending: z.boolean(),
});
const readRelease = `
  with latest as (
    select * from public.module_builds
    where activation_order is not null
    order by activation_order desc
    limit 1
  )
  select
    (select pg_catalog.json_build_object(
      'approvedBuildId', id, 'releaseId', release_id, 'activationOrder', activation_order::text,
      'buildDigest', build_digest, 'phase', phase, 'released', released_at is not null
    ) from latest) as latest,
    exists (
      select 1 from public.module_builds pending
      where pending.phase in ('RELEASE_REQUESTED', 'RELEASE_ACTIVATED')
        and pending.id is distinct from (select id from latest)
    ) as "otherPending"`;
const confirmRelease = `
  update public.module_builds
  set phase='RELEASED', released_at=pg_catalog.transaction_timestamp()
  where id=$1::uuid and release_id=$2::uuid and activation_order=$3::bigint and build_digest=$4::text
    and phase='RELEASE_ACTIVATED' and released_at is null
  returning id`;

export function sameRelease(left: JobAdmissionRelease, right: JobAdmissionRelease) {
  return (
    left.approvedBuildId === right.approvedBuildId &&
    left.releaseId === right.releaseId &&
    left.activationOrder === right.activationOrder &&
    left.buildDigest === right.buildDigest
  );
}

function needsRecovery() {
  return new Error("A live release needs recovery before job admission.");
}
