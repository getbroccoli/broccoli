import type { SecurityContext } from "../security";

/** The record types that keep history; a module adds its own by declaration merging (`employee: true`). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging.
export interface RecordTypes {}

export type RecordType = keyof RecordTypes;

/**
 * Why a change happened. Core declares the direct edit and the demo line every record type may
 * have; a module whose action causes a change declares its own kind by declaration merging.
 */
export interface CauseKinds {
  EDITED_DIRECTLY: true;
  /** Broccoli added the record with the demo company's data. */
  ADDED_WITH_DEMO: true;
}

/**
 * A cause's kind: a declared kind's name, or a module's own lowercase namespaced id such as
 * `acme.expenses.submitted`, which needs no declaration.
 */
export type CauseKind = keyof CauseKinds | `${string}.${string}`;

export type RecordOperation = "CREATED" | "UPDATED" | "DELETED";

/** Who made a change, as the security context names them. */
export type AuthorKind =
  | "SIGNED_IN_USER"
  | "CONNECTED_AGENT"
  | "BROCCOLI_ITSELF"
  | "SETUP_HOLDER"
  | "EXTERNAL_AGENT"
  | "PUBLIC_VISITOR";

/** One field's value before and after a change, in its API form; null when empty. */
export interface FieldChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  /** What `oldValue` showed then, for a value that is an id; absent for other fields. */
  oldLabel?: string | null;
  /** What `newValue` showed then, for a value that is an id; absent for other fields. */
  newLabel?: string | null;
}

export interface HistoryAuthor {
  kind: AuthorKind;
  /**
   * The user's id, also when their connected agent made the change; the external agent's session id;
   * the public visitor's id; null for Broccoli itself and the setup holder.
   */
  id: string | null;
  /**
   * The employee linked to the user, for `SIGNED_IN_USER` and `CONNECTED_AGENT`; null for other
   * kinds and for a user without an employee, such as the owner. `Records.readHistory` always sets it.
   */
  employeeId?: string | null;
}

export interface HistoryCause {
  kind: CauseKind;
  /** The id of what caused the change, such as a scheduled change; its kind says what it is. */
  ref: string | null;
}

/** One change to one record: who made it, when, why, and each field's old and new value. */
export interface HistoryLine {
  /** A decimal string; lines of one record are ordered by it. */
  id: string;
  recordType: RecordType;
  recordId: string;
  operation: RecordOperation;
  occurredAt: Date;
  author: HistoryAuthor;
  cause: HistoryCause;
  /** Why, in the author's words. */
  reason: string | null;
  changes: FieldChange[];
}

/** One change of one kind to several records of one type, such as an import. */
export interface HistoryAppend {
  recordType: RecordType;
  operation: RecordOperation;
  cause: { kind: CauseKind; ref?: string | null };
  reason?: string | null;
  /** A record's own `cause` replaces the append's, such as tasks of different runs in one batch. */
  records: { recordId: string; changes: FieldChange[]; cause?: HistoryAppend["cause"] }[];
}

/** The author of a change made with `ctx`. */
export function authorOf(ctx: SecurityContext): HistoryAuthor {
  if (ctx.user) {
    const kind = ctx.agentConnection ? "CONNECTED_AGENT" : "SIGNED_IN_USER";
    return { kind, id: ctx.user.userId };
  }
  if (ctx.isSetupHolder) {
    return { kind: "SETUP_HOLDER", id: null };
  }
  if (ctx.externalAgentSessionId !== null) {
    return { kind: "EXTERNAL_AGENT", id: ctx.externalAgentSessionId };
  }
  if (ctx.publicVisitor) {
    return { kind: "PUBLIC_VISITOR", id: ctx.publicVisitor.visitorId };
  }
  return { kind: "BROCCOLI_ITSELF", id: null };
}
