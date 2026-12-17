import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import { dateInLondon } from "@getbroccoli/sdk/dates";
import type { Transact } from "@getbroccoli/sdk/db";
import type { PageActionRegistration, PageActionResult } from "@getbroccoli/sdk/module";
import { authorOf, type RecordType } from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import { withToday } from "../../processes";
import { MAX_RECORD_READ_IDS, moduleOfRecordType, type RecordPortService } from "../../records";
import {
  type AppMenuEntry,
  appMenuOf,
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
  /** The app menu entries the caller may see, by position, then path. */
  menu(ctx: SecurityContext): AppMenuEntry[];
  /**
   * The page that opens each of these records at its own address, by record id: the only page whose
   * path has one param that addresses this type by id, when that address opens that page and the
   * checked read confirms the record. Empty for a record type with no such page.
   */
  openRecordPage(
    ctx: SecurityContext,
    recordType: RecordType,
    records: readonly { id: string }[],
  ): Promise<Map<string, OpenedRecordPage>>;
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
  /** The page's declared pattern, such as `projects/:project/items`. */
  path: string;
  spec: PageSpec;
  /** The module's pages above this one, shortest first. */
  trail: { title: string; address: string }[];
  state: { me: string | null; route: Record<string, unknown> };
}

/** A link to one record on its module's page. */
export interface OpenedRecordPage {
  label: string;
  path: string;
}

/** The most bytes a call's values take, serialized. */
const MAX_VALUES_BYTES = 64 * 1024;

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
  const menu = appMenuOf(pages);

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
      const titles: Record<string, string> = {};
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
        if (typeof record === "object") titles[name] = record.title;
      }
      const state = { me: ctx.user?.employeeId ?? null, route };
      return {
        address,
        moduleId: page.moduleId,
        path: page.path,
        spec: withToday(page.spec, dateInLondon(new Date())),
        trail: trailOf(pages, page, values, titles),
        state,
      };
    },
    menu: (ctx) =>
      menu.filter(
        (entry) =>
          !entry.requiresProfile ||
          ctx.user?.permissionProfiles.includes(`${entry.moduleId}.${entry.requiresProfile}`) ===
            true,
      ),
    openRecordPage: async (ctx, recordType, recordsToOpen) => {
      const route = recordPageRoute(pages, recordType);
      if (!route || recordsToOpen.length === 0) return new Map();
      const addresses = recordsToOpen.flatMap(({ id }) => {
        const path = route.page.path.replace(`:${route.paramName}`, encodeURIComponent(id));
        const match = matchAddress(pages, path);
        // Another page taking the address, or another record named, is no link to this one.
        const opens = match?.page === route.page && match.values[route.paramName] === id;
        return opens ? [{ id, path }] : [];
      });
      const links = new Map<string, OpenedRecordPage>();
      const label = openLabelOf(route.label);
      for (let start = 0; start < addresses.length; start += MAX_RECORD_READ_IDS) {
        const batch = addresses.slice(start, start + MAX_RECORD_READ_IDS);
        const found = await readableOrNone(() =>
          records.readRecordsByIds(
            ctx,
            recordType,
            batch.map(({ id }) => id),
            [],
          ),
        );
        const readable = new Set(found.map(({ id }) => id));
        for (const { id, path } of batch) {
          if (readable.has(id)) links.set(id, { label, path });
        }
      }
      return links;
    },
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

/** What a link to a record on its module's page says, such as "Open item" for an Item. */
function openLabelOf(typeLabel: string): string {
  return `Open ${typeLabel.charAt(0).toLowerCase()}${typeLabel.slice(1)}`;
}

/**
 * The only page whose path has one param, addressing a record of this type by its id, with that
 * param's name and the type's label; null when no page or several do.
 */
function recordPageRoute(
  pages: readonly CheckedAppPage[],
  recordType: RecordType,
): { page: CheckedAppPage; paramName: string; label: string } | null {
  const moduleId = moduleOfRecordType(recordType);
  const routes = pages.flatMap((page) => {
    if (page.moduleId !== moduleId) return [];
    const names = page.segments.flatMap((segment) =>
      segment.kind === "param" ? [segment.name] : [],
    );
    const param = names.length === 1 ? page.recordParams[names[0]!] : undefined;
    const byId = param?.recordType === recordType && param.field === null;
    return byId ? [{ page, paramName: names[0]!, label: param.label }] : [];
  });
  return routes.length === 1 ? routes[0]! : null;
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
