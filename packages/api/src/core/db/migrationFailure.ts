import pg from "pg";

/** Why a journal stopped start. */
export type MigrationFailureReason =
  | "JOURNAL_APPLY_FAILED"
  | "KNOWN_MIGRATION_NOT_APPLIED"
  /** A recorded migration's hash or time differs from the build's journal entry. */
  | "APPLIED_MIGRATION_DIFFERS";

/** What `MigrationFailed` reports; core's journal has no `moduleId`. */
export interface MigrationFailure {
  journal: string;
  moduleId: string | undefined;
  reason: MigrationFailureReason;
  /** The Postgres SQLSTATE of a failed apply, when the database reported one. */
  sqlState?: string;
  /** The first known entry an incomplete journal has not recorded. */
  missingTag?: string;
  /** Every entry the journal has not recorded; a failed apply records none of them. */
  pendingTags?: readonly string[];
  /** The journals completed before this one, with their counts. */
  journals?: readonly JournalCount[];
}

/** How many migrations a journal table records once its step is done. */
export interface JournalCount {
  journal: string;
  applied: number;
}

/** A journal that failed or stayed incomplete: this start stops without retrying, naming its module. */
export class MigrationFailed extends Error implements MigrationFailure {
  readonly journal: string;
  readonly moduleId: string | undefined;
  readonly reason: MigrationFailureReason;
  readonly sqlState: string | undefined;
  readonly missingTag: string | undefined;
  readonly pendingTags: readonly string[];
  readonly journals: readonly JournalCount[];

  constructor(failure: MigrationFailure, cause?: unknown) {
    super(failureMessage(failure), cause === undefined ? undefined : { cause });
    this.name = "MigrationFailed";
    this.journal = failure.journal;
    this.moduleId = failure.moduleId;
    this.reason = failure.reason;
    this.sqlState = failure.sqlState;
    this.missingTag = failure.missingTag;
    this.pendingTags = failure.pendingTags ?? [];
    this.journals = failure.journals ?? [];
  }
}

/** The SQLSTATE Postgres reported, wherever it sits in the cause chain. */
export function sqlStateOf(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause instanceof pg.DatabaseError) {
      return cause.code;
    }
  }
  return undefined;
}

function failureMessage({ moduleId, reason, missingTag }: MigrationFailure): string {
  const subject = moduleId === undefined ? "Core migrations" : `Migrations of module ${moduleId}`;
  switch (reason) {
    case "JOURNAL_APPLY_FAILED":
      return `${subject} failed`;
    case "KNOWN_MIGRATION_NOT_APPLIED":
      return `${subject} are incomplete; ${missingTag} is not applied`;
    case "APPLIED_MIGRATION_DIFFERS":
      return `${subject} differ from the build's; reset the sandbox`;
  }
}
