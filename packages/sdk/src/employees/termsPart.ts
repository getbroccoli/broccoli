import type { CalendarDate } from "../dates";
import type { Orm, Tx } from "../db";
import type { SecurityContext } from "../security";

import type { AssignmentOwner } from "./assignment";
import type { TermsMovePreview } from "./employeesHandle";

/** Another module's part of a set of terms, such as time off rules: locked, copied and published with them; that module fills it. */
export interface TermsPartPort {
  /** Holds back changes to the part until the transaction ends, before a terms change writes. */
  lockForWrites(ctx: SecurityContext, tx: Tx): Promise<void>;
  /** Keeps the part from changing until the transaction ends, for a consistent read of what publishing would do. */
  lockForReads(tx: Tx): Promise<void>;
  /** Gives a clone unpublished drafts of what the source has in effect today; planned changes stay behind. */
  copy(
    ctx: SecurityContext,
    tx: Tx,
    input: { fromTermsId: string; toTermsId: string },
  ): Promise<void>;
  /** The terms among `termsIds` with an unpublished draft of this part. */
  readUnpublishedTermsIds(db: Orm | Tx, termsIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** Each owner publishing from `from` would reach, with the version it gets and whom it reaches. */
  readPublishSuggestions(
    tx: Tx,
    input: { termsId: string; from: CalendarDate },
  ): Promise<PartReach[]>;
  /** What publishing the terms from `from` would do with this part. */
  planPublish(tx: Tx, input: { termsId: string; from: CalendarDate }): Promise<TermsPartPublish>;
}

/** An owner publishing would give one of a part's versions to, and the people it would reach. */
export interface PartReach {
  owner: AssignmentOwner;
  versionId: string;
  reachedIds: string[];
}

/** A part's unpublished versions of a set of terms, ready to publish. */
export interface TermsPartPublish {
  /** The versions, as Publish takes them. */
  versions: { id: string; revision: number }[];
  /** Every owner a version would reach, the terms among them when they use it. */
  owners: AssignmentOwner[];
  /** Refuses giving the versions to `owners` when the part's own rules forbid it. */
  refuse(owners: readonly AssignmentOwner[]): Promise<void>;
  /**
   * Publishes the versions, stops among them, to the selected `owners` from `from`, and keeps
   * whatever depends on the week of `weekEmployeeIds`, whose working week publishing changed;
   * returns counts for the publish log.
   */
  apply(
    ctx: SecurityContext,
    tx: Tx,
    input: { owners: readonly AssignmentOwner[]; from: CalendarDate; weekEmployeeIds: string[] },
  ): Promise<Record<string, number>>;
}

/** What another module's fields on a set of terms read from it. */
export interface TermsBase {
  id: string;
}

/** What another module's fields on a person's employment terms read from them. */
export interface EmploymentTermsBase {
  employeeId: string;
  /** Set on a preview: the move the terms are read as if after, which every module's fields follow. */
  move?: TermsMovePreview;
  /** Set on a preview: the date versions are read from, for the current and the moved terms alike. */
  from?: CalendarDate;
}
