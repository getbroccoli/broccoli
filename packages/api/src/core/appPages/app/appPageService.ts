import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Transact } from "@getbroccoli/sdk/db";
import type { PageActionRegistration, PageActionResult } from "@getbroccoli/sdk/module";
import { authorOf, type RecordType } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import { withToday } from "../../processes";
import type { RecordPortService } from "../../records";
import {
  type CheckedAppPage,
  fieldErrorsOf,
  matchAddress,
  pageActionResultProblem,
  type RecordParam,
  trailOf,
} from "../domain";

/** Opens the app pages of the modules that run, lists their menu entries and runs their page actions. */
export interface AppPageService {
  /**
   * The page at this address with its state: `/me`, the viewer's employee id, and `/route`, each
   * param's text or its record's id and title. Null when no page matches, or a record param finds
   * no record the viewer may read, or two. Stores nothing.
   */
  open(ctx: SecurityContext, address: string): Promise<OpenedAppPage | null>;
  /** The menu entries of app pages, by position, then path. */
  menu(): AppMenuEntry[];
  /**
   * Runs the named page action as the caller in one transaction and returns its result. Refuses
   * with NOT_FOUND an action no running module registers, as INVALID_INPUT values over 64 KB or
   * its schema refuses, and passes on the action's own refusals.
   */
  call(
    ctx: SecurityContext,
    call: { action: string; values: unknown },
  ): Promise<PageActionResult | null>;
}

export interface OpenedAppPage {
  address: string;
  moduleId: string;
  spec: PageSpec;
  /** The module's pages above this one, shortest first. */
  trail: { title: string; address: string }[];
  state: { me: string | null; route: Record<string, unknown> };
}

export interface AppMenuEntry {
  label: string;
  position: number;
  path: string;
}

/** The most bytes a call's values take, serialized. */
const MAX_VALUES_BYTES = 64 * 1024;

/** The pages' menu entries, by position, then path. */
function menuOf(pages: readonly CheckedAppPage[]): AppMenuEntry[] {
  return pages
    .flatMap(({ menu, path }) => (menu ? [{ ...menu, path }] : []))
    .sort((a, b) => a.position - b.position || a.path.localeCompare(b.path));
}

const REFUSAL_CODES = new Set([
  "NOT_FOUND",
  "CONFLICT",
  "INVALID_INPUT",
  "FORBIDDEN",
  "UNAUTHENTICATED",
]);

export function createAppPageService({
  pages,
  actions,
  records,
  transact,
  logger,
}: {
  pages: readonly CheckedAppPage[];
  actions: Readonly<Record<string, PageActionRegistration<unknown>>>;
  records: Pick<RecordPortService, "listRecords" | "readRecordsByIds">;
  transact: Transact;
  logger: Logger;
}): AppPageService {
  const menu = menuOf(pages);

  /** The record a param names, as the viewer reads it; null when none or two. */
  async function routeRecord(
    ctx: SecurityContext,
    page: CheckedAppPage,
    param: RecordParam,
    value: string,
  ) {
    const recordType = param.recordType as RecordType;
    const found = await readableOrNone(() =>
      param.field
        ? records
            .listRecords(ctx, recordType, {
              first: 2,
              fields: [],
              filter: [{ field: param.field, equalsJson: value }],
            })
            .then(({ edges }) => edges.map(({ node }) => node))
        : records.readRecordsByIds(ctx, recordType, [value], []),
    );
    if (found.length > 1) {
      logger.warn(
        {
          moduleId: page.moduleId,
          pattern: page.path,
          recordType,
          outcome: "record_key_not_unique",
        },
        "App page record key not unique",
      );
      return null;
    }
    return found[0] ? { id: found[0].id, title: found[0].title } : null;
  }

  return {
    open: async (ctx, address) => {
      const match = matchAddress(pages, address);
      if (!match) return null;
      const { page, values } = match;
      const route: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(values)) {
        const param = Object.hasOwn(page.recordParams, name) ? page.recordParams[name] : undefined;
        const record = param ? await routeRecord(ctx, page, param, value) : value;
        if (record === null) {
          logger.info(
            { moduleId: page.moduleId, pattern: page.path, outcome: "record_not_found" },
            "App page not found",
          );
          return null;
        }
        route[name] = record;
      }
      const state = { me: ctx.user?.employeeId ?? null, route };
      return {
        address,
        moduleId: page.moduleId,
        spec: withToday(page.spec, dateInLondon(new Date())),
        trail: trailOf(pages, page),
        state,
      };
    },
    menu: () => menu,
    call: async (ctx, { action, values }) => {
      const registration = Object.hasOwn(actions, action) ? actions[action]! : null;
      try {
        // The setup holder is no person, so may call none.
        if (!ctx.user) throw new ApplicationError("UNAUTHENTICATED", "Sign in to do this.");
        if (!registration) throw new ApplicationError("NOT_FOUND", "This action doesn't exist.");
        requireAgentWriteScope(ctx);
        const params = parsedValues(registration, values);
        const result = await transact(async (tx) => {
          const returned = await registration.run(ctx, tx, params);
          // A bad result throws inside the transaction, so a module bug never commits half a call.
          const problem = pageActionResultProblem(returned);
          if (problem) throw new Error(`Page action ${action} returned a result that ${problem}.`);
          return returned ?? null;
        });
        const author = authorOf(ctx);
        logger.info(
          {
            moduleId: action.slice(0, action.lastIndexOf(".")),
            action,
            authorKind: author.kind,
            userId: author.id,
          },
          "Page action saved",
        );
        return result;
      } catch (error) {
        // A name no module registers is the caller's text, so the logs leave it out.
        logUnsaved(logger, registration ? action : null, error);
        throw error;
      }
    },
  };
}

/** Logs why a page action saved nothing: a refusal the caller sees, or a failure. */
function logUnsaved(logger: Logger, action: string | null, error: unknown): void {
  if (error instanceof ApplicationError && REFUSAL_CODES.has(error.code)) {
    logger.info(
      {
        action,
        code: error.code.toLowerCase(),
        fields: error.fieldErrors.map(({ field }) => field),
      },
      "Page action refused",
    );
  } else {
    const errorKind = error instanceof Error ? error.name : typeof error;
    logger.error({ action, errorKind }, "Page action failed");
  }
}

/** The values as the action's schema reads them; refuses as INVALID_INPUT, naming the schema's paths. */
function parsedValues(registration: PageActionRegistration<unknown>, values: unknown): unknown {
  if (Buffer.byteLength(JSON.stringify(values) ?? "") > MAX_VALUES_BYTES) {
    throw invalidInput([{ field: "valuesJson", code: "too_large" }]);
  }
  const parsed = registration.params.safeParse(values);
  if (parsed.success) return parsed.data;
  throw invalidInput(fieldErrorsOf(parsed.error.issues));
}

/** What the read returns, or nothing when the viewer may not read the record type or it refuses the key. */
async function readableOrNone<Row>(read: () => Promise<Row[]>): Promise<Row[]> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ApplicationError && ["FORBIDDEN", "INVALID_INPUT"].includes(error.code))
      return [];
    throw error;
  }
}
