import { randomUUID } from "node:crypto";
import { ApplicationError, type Logger, parseUuid } from "@getbroccoli/sdk";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { processRepository, type StoredProcess } from "../db";
import {
  FORM_RECORD_TYPE,
  FORM_SUBMITTED,
  type FormTrigger,
  type ProcessDefinition,
  readFormAnswers,
} from "../domain";
import type { RunReader } from "./runReader";
import type { DefinitionReader, RunStarter } from "./runStarter";

/** The forms people start processes with, each while its process is on. */
export interface StartFormService {
  /** The forms the caller may send, by name. */
  listForms(ctx: SecurityContext): Promise<StartForm[]>;
  /**
   * Starts a run with the answers. A form about the person starting it is for any employee, about
   * themselves; one about a chosen person is for those who may start processes for that person.
   */
  sendForm(ctx: SecurityContext, input: SentForm): Promise<{ runId: string; processName: string }>;
}

export interface StartForm {
  processKey: string;
  name: string;
  description: string;
  about: FormTrigger["about"];
  fields: FormTrigger["fields"];
}

export interface SentForm {
  processKey: string;
  /** The chosen person; ignored when the form is about the person starting it. */
  employeeId: string | null;
  /** The answers by field key. */
  answers: unknown;
}

interface StartFormDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  starter: RunStarter;
  reader: RunReader;
  definitionOf: DefinitionReader;
  today: () => CalendarDate;
}

export function createStartFormService({
  orm,
  transact,
  logger,
  starter,
  reader,
  definitionOf,
  today,
}: StartFormDependencies): StartFormService {
  return {
    async listForms(ctx) {
      const isEmployee = Boolean(ctx.user?.employeeId);
      const mayChoose = (await ctx.recordScope("process_run", "create")) !== "none";
      const turnedOn = (await processRepository(orm).listProcesses()).filter(startsFromForm);
      return turnedOn.flatMap((process) => {
        const { trigger } = definitionOf(process.activeVersion);
        if (trigger.kind !== "on_form") return [];
        const maySend = trigger.about === "person_starting" ? isEmployee : mayChoose;
        const { key, name, description } = process;
        const { about, fields } = trigger;
        return maySend ? [{ processKey: key, name, description, about, fields }] : [];
      });
    },

    async sendForm(ctx, { processKey, employeeId, answers }) {
      const run = await transact(async (tx) => {
        const { id } = await reader.requireProcess(tx, processKey);
        await processRepository(tx).lockProcess(id);
        // Read again under the lock, so a form just changed or turned off starts nothing.
        const process = await reader.requireProcess(tx, processKey);
        const { definition, trigger } = requireForm(process, definitionOf);
        const aboutId = trigger.about === "person_starting" ? ctx.user?.employeeId : employeeId;
        if (trigger.about === "person_starting" && !aboutId) throw notAnEmployee();
        const recordId = parseUuid(aboutId ?? "");
        const subjects = await starter.readRecordSubjects(
          tx,
          FORM_RECORD_TYPE,
          recordId ? [recordId] : [],
        );
        const subject = recordId ? subjects.get(recordId) : null;
        if (!subject) throw new ApplicationError("NOT_FOUND", "No employee has this id.");
        if (trigger.about === "chosen_person") {
          await ctx.requireInScope("process_run", "create", subject.id);
        }
        const [started] = await starter.startMany(tx, [
          {
            process,
            definition,
            record: { recordType: FORM_RECORD_TYPE, recordId: subject.id },
            subject,
            startCause: "started_from_form",
            startedByEmployeeId: ctx.user?.employeeId ?? null,
            triggerDate: null,
            triggerEvent: {
              id: randomUUID(),
              type: FORM_SUBMITTED,
              payload: readFormAnswers(trigger.fields, answersByField(answers)),
            },
            startKey: null,
            startDay: today(),
          },
        ]);
        return { runId: started!.id, processName: process.name };
      });
      logger.info(
        { runId: run.runId, processKey, startCause: "started_from_form" },
        "Process run started",
      );
      return run;
    },
  };
}

/** Told from the stored definition, so other processes are not parsed to list the forms. */
function startsFromForm({ turnedOnAt, activeVersion }: StoredProcess): boolean {
  const { trigger } = activeVersion.definition as { trigger?: { kind?: unknown } | null };
  return turnedOnAt !== null && trigger?.kind === "on_form";
}

function requireForm(
  process: StoredProcess,
  definitionOf: DefinitionReader,
): { definition: ProcessDefinition; trigger: FormTrigger } {
  if (!startsFromForm(process)) {
    throw new ApplicationError("CONFLICT", `${process.name} cannot be started from a form now.`);
  }
  const definition = definitionOf(process.activeVersion);
  return { definition, trigger: definition.trigger as FormTrigger };
}

/** Anything but an object holds no answers, so each required field is asked for. */
function answersByField(answers: unknown): Record<string, unknown> {
  return typeof answers === "object" && answers !== null ? { ...answers } : {};
}

function notAnEmployee(): ApplicationError {
  return new ApplicationError("FORBIDDEN", "Only an employee can send this form.");
}
