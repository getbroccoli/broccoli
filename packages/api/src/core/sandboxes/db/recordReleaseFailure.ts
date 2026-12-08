import { type RecordedReleaseFailure, failedMigration, RELEASE_FAILURES } from "../domain";
import {
  type JobAdmissionRelease,
  jobAdmissionRelease,
  lockReleasesOnWriter,
} from "./jobAdmissionRelease";
import type { ReleaseActivationWriter } from "./releaseActivation";

/** Marks this start's activation failed while the writer still holds it; false when it changed or was confirmed. */
export async function recordReleaseFailure(
  owner: ReleaseActivationWriter,
  release: JobAdmissionRelease,
  { failure, failedMigration: migration }: RecordedReleaseFailure,
): Promise<boolean> {
  const activated = jobAdmissionRelease.parse(release);
  if (!RELEASE_FAILURES.includes(failure)) throw new Error("Unknown release failure");
  const detail = migration && JSON.stringify(failedMigration.parse(migration));
  return owner.transaction(async (tx) => {
    await lockReleasesOnWriter(tx);
    const { rows } = await tx.executeSql(markFailed, [
      activated.approvedBuildId,
      activated.releaseId,
      activated.activationOrder.toString(),
      activated.buildDigest,
      failure,
      detail,
    ]);
    return rows.length === 1;
  });
}

const markFailed = `
  update public.module_builds
  set phase='RELEASE_FAILED', failure=$5::text, failed_migration=$6::jsonb
  where id=$1::uuid and release_id=$2::uuid and activation_order=$3::bigint and build_digest=$4::text
    and phase='RELEASE_ACTIVATED' and released_at is null
    and exists (
      select 1 from pg_catalog.pg_locks
      where pid=pg_catalog.pg_backend_pid() and locktype='advisory'
        and classid=0x42524f and objid=0x4c4956 and objsubid=2
        and mode='ExclusiveLock' and granted
    )
  returning id`;
