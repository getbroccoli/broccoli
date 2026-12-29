// Commit only after the suffix removes the guard row; checks the attempt row and writer, then
// drops every schema the failed start may have changed and recreates `public` as PostgreSQL 18 has it.
export const RESTORE_PREFIX = String.raw`
set client_connection_check_interval = '1s';
-- Only the prefix drops objects others could hold; the archive's own SET does not reach it.
set lock_timeout = '30s';
create temporary table restore_guard_key (id int primary key);
create temporary table restore_guard (
  id int references pg_temp.restore_guard_key deferrable initially deferred
);
insert into pg_temp.restore_guard values (1);
create temporary table restore_attempt as select
  :'attempt_kind'::text as attempt_kind,
  :'attempt_id'::uuid as attempt_id,
  nullif(:'release_id', '')::uuid as release_id,
  nullif(:'approved_build_id', '')::uuid as approved_build_id,
  nullif(:'build_digest', '')::text as build_digest,
  nullif(:'base_released_build_id', '')::uuid as base_released_build_id,
  nullif(:'base_build_digest', '')::text as base_build_digest,
  nullif(:'phase', '')::text as phase,
  nullif(:'activation_order', '')::bigint as activation_order,
  nullif(:'failure', '')::text as failure,
  nullif(:'failed_migration', '')::jsonb as failed_migration,
  nullif(:'revert', '')::jsonb as revert,
  nullif(:'from_release', '')::text as from_release,
  nullif(:'to_release', '')::text as to_release,
  nullif(:'backup_identity', '')::jsonb as backup_identity,
  null::timestamptz as started_at,
  :'writer_pid'::int as writer_pid;
select pg_catalog.pg_advisory_xact_lock(4346447, 5391692);
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_tables
    where schemaname = 'public' and tablename = 'broccoli_updates'
  ) then
    update pg_temp.restore_attempt set started_at = u.started_at
    from public.broccoli_updates u
    where restore_attempt.attempt_kind = 'BROCCOLI_UPDATE'
      and u.id = restore_attempt.attempt_id
      and u.status = 'UPDATE_STARTED';
  end if;
end $$;
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.restore_attempt;
  if exists (select 1 from pg_catalog.pg_event_trigger) then
    raise exception 'An event trigger would run during the restore' using errcode = '55000';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session does not hold the writer lock' using errcode = 'BR001';
  end if;
  if expected.attempt_kind = 'MODULE_RELEASE' then
    if not exists (
      select 1 from public.module_builds
      where id = expected.approved_build_id and release_id = expected.release_id
        and phase = expected.phase and activation_order = expected.activation_order
        and (
          (expected.phase = 'RELEASED' and released_at is not null
            and expected.revert is not null
            and revert is not null
            and revert->>'requestedAt' = expected.revert->>'requestedAt'
            and revert->>'evidence' = expected.revert->>'evidence')
          or (expected.phase <> 'RELEASED' and released_at is null)
        )
    ) then
      raise exception 'The release changed before the restore' using errcode = '40001';
    end if;
  elsif expected.attempt_kind = 'BROCCOLI_UPDATE' then
    if not exists (
      select 1 from public.broccoli_updates
      where id = expected.attempt_id
        and from_release = expected.from_release
        and to_release = expected.to_release
        and backup_identity = expected.backup_identity
        and status = 'UPDATE_STARTED'
    ) then
      raise exception 'The update changed before the restore' using errcode = '40001';
    end if;
  else
    raise exception 'Unknown backup attempt' using errcode = '22023';
  end if;
end $$;
do $$
declare schema_name name;
begin
  for schema_name in
    select nspname from pg_catalog.pg_namespace
    where nspname <> 'information_schema' and nspname !~ '^pg_'
  loop
    execute pg_catalog.format('drop schema %I cascade', schema_name);
  end loop;
end $$;
create schema public authorization pg_database_owner;
grant usage on schema public to public;
comment on schema public is 'standard public schema';
`;

// The archive's script empties search_path, so everything here is schema-qualified.
export const RECONCILE_FAILED_RELEASE = String.raw`
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.restore_attempt;
  update public.module_builds
  set phase = 'RELEASE_FAILED', failure = expected.failure,
    failed_migration = expected.failed_migration
  where id = expected.approved_build_id and release_id = expected.release_id
    and build_digest = expected.build_digest
    and base_released_build_id is not distinct from expected.base_released_build_id
    and base_build_digest = expected.base_build_digest
    and phase = 'RELEASE_REQUESTED' and activation_order is null and released_at is null;
  if not found then
    raise exception 'The backup does not hold the requested release' using errcode = 'P0002';
  end if;
  delete from pg_temp.restore_guard;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session lost the writer lock' using errcode = 'BR001';
  end if;
end $$;
`;

// The revert's release row and undone effects: everyone signs in again, runs lose authority, jobs never run.
export const RECONCILE_REVERTED_RELEASE = String.raw`
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.restore_attempt;
  update public.module_builds
  set phase = 'RELEASE_REVERTED', revert = expected.revert
  where id = expected.approved_build_id and release_id = expected.release_id
    and build_digest = expected.build_digest
    and base_released_build_id is not distinct from expected.base_released_build_id
    and base_build_digest = expected.base_build_digest
    and phase = 'RELEASE_REQUESTED' and activation_order is null and released_at is null;
  if not found then
    raise exception 'The backup does not hold the requested release' using errcode = 'P0002';
  end if;
  delete from public.oauth_access_token;
  delete from public.oauth_refresh_token;
  delete from public.session; delete from public.oauth_consent;
  update public.agent_tokens set revoked_at = now() where revoked_at is null;
  update public.sandbox_runs
  set state = 'ENDED', end_reason = 'LIVE_REVERTED', ended_at = now(), credential_hash = null where ended_at is null;
  update public.sandboxes set ready_digest = null, ready_note = null, ready_at = null where ready_digest = expected.build_digest;
  if pg_catalog.to_regclass('pgboss.job') is not null then
    update pgboss.job
    set state = 'cancelled', completed_on = now()
    where state < 'completed';
  end if;
  delete from pg_temp.restore_guard;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session lost the writer lock' using errcode = 'BR001';
  end if;
end $$;
`;

// The backup predates the update row, so the restored database gets the rolled-back row.
export const RECONCILE_ROLLED_BACK_UPDATE = String.raw`
do $$
declare expected record;
begin
  select * into strict expected from pg_temp.restore_attempt;
  update public.broccoli_updates
  set status = 'UPDATE_ROLLED_BACK', rolled_back_at = now()
  where id = expected.attempt_id
    and from_release = expected.from_release
    and to_release = expected.to_release
    and backup_identity = expected.backup_identity
    and status = 'UPDATE_STARTED';
  if not found then
    insert into public.broccoli_updates
      (id, from_release, to_release, backup_identity, status, started_at, rolled_back_at)
    values
      (expected.attempt_id, expected.from_release, expected.to_release,
       expected.backup_identity, 'UPDATE_ROLLED_BACK', expected.started_at, now());
  end if;
  delete from pg_temp.restore_guard;
  if not exists (
    select 1 from pg_catalog.pg_locks
    where pid = expected.writer_pid and locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database())
      and classid = 4346447 and objid = 4999510 and objsubid = 2
      and mode = 'ExclusiveLock' and granted
  ) then
    raise exception 'The writer session lost the writer lock' using errcode = 'BR001';
  end if;
end $$;
`;
