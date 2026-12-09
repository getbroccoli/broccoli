import type { z } from "zod";

import type { Tx } from "../db";
import type { CauseKind } from "../records";
import type { SecurityContext } from "../security";

/** Actions an action step may name, by name, with their params; modules add theirs by declaration merging. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging, like Jobs.
export interface ProcessActions {}

/** The run an action's step belongs to, as the action reads it. */
export interface ProcessActionRun {
  id: string;
  /** The record the run is about. */
  recordType: string;
  recordId: string;
  /** The employee the run is about; null for a record about nobody. */
  subjectEmployeeId: string | null;
  /** The event that started the run; null for a run started otherwise. */
  triggerEvent: { id: string; type: string; payload: unknown } | null;
}

/** What an action is given when its step completes. */
export interface ProcessActionContext<Params> {
  /** The run, with its record, subject and the event that started it. */
  run: ProcessActionRun;
  step: { key: string };
  params: Params;
  /**
   * The person whose page result led here, or Broccoli itself otherwise: history names them as the
   * change's author, and an action checks their permissions against this, not `ctx`.
   */
  author: SecurityContext;
  /** The history cause of the change: the run, or the run's step visit for a manual process. */
  cause: { kind: CauseKind; ref: string };
}

/** What an action that created a record returns, so later steps and the run's subject can use it. */
export interface ProcessActionResult {
  createdRecord: { recordType: string; recordId: string };
}

/** An action a module registers: the schema its step's params must match, and what it does. */
export interface ProcessActionRegistration<Params> {
  params: z.ZodType<Params>;
  /** The record type whose new record's id `run` returns, if it creates one. */
  creates?: string;
  /**
   * Throws the action's refusal of an author who may not run it, from their grants alone: a person's
   * step runs it before any read or lock, so a refused person waits on nothing. `run` still checks.
   */
  authorize?(author: SecurityContext): void;
  /**
   * Trusted, as `ctx`, Broccoli's system context, in the transaction the step completes in: writes in `tx` and jobs queued
   * in it only, never another transaction or outside I/O. Throwing rolls the transaction back.
   */
  run(
    ctx: SecurityContext,
    tx: Tx,
    context: ProcessActionContext<Params>,
  ): Promise<void | ProcessActionResult>;
  /**
   * The record's employee fields these stored params name, such as a recipient's: checked against
   * the process's record type and kept active while a process uses them; none when absent. Reads
   * the params as stored, unparsed, before custom fields load.
   */
  employeeFieldsOf?(params: unknown): string[];
  /** The custom fields these stored params give values of, kept active while a process uses them; none when absent. */
  customFieldsOf?(params: unknown): string[];
}

/** Registrations by action name, as a module or the composition root hands them to processes. */
export type ProcessActionRegistrations = {
  [Name in keyof ProcessActions]?: ProcessActionRegistration<ProcessActions[Name]>;
};
