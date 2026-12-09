import { invalidInput, parseUuid, type Logger } from "@broccoli/sdk";
import type { Orm } from "@broccoli/sdk/db";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";
import type {
  PermissionObject,
  ProfileDefinitions,
  RecordAction,
  Scope,
  SecurityContext,
} from "@broccoli/sdk/security";

import type { CustomFields } from "../../../core/customFields";
import type { ActingAsService } from "../../../core/instance";
import { type PermissionCatalog, permissionCatalog } from "../../../core/security";
import {
  explainPermission,
  type PermissionCheckReason,
  type PermissionExplanation,
} from "../domain";
import {
  explanationDisagrees,
  type ParsedPermissionCheck,
  type PermissionQuestion,
  readPermissionCheckFacts,
} from "./permissionCheckFacts";

/** The verdict on what a person may do to another, and the reason behind it. */
export interface PermissionCheck {
  allowed: boolean;
  reason: PermissionCheckReason;
  /** The profile behind the verdict, or null when no one grant explains it. */
  profile: string | null;
  /** The scopes that reach the subject when a grant names the action but misses them. */
  scopes: Scope[];
  /** The built-in grant switched off in this workspace, when that is why it is refused. */
  removedGrant: string | null;
}

/** What the check asks, as it arrives from a transport. */
export interface PermissionCheckInput {
  personId: string;
  action: string;
  object: string;
  field?: string | null;
  subjectId: string;
}

/** The reason a person's access allows or refuses an action on another person. */
export interface PermissionCheckService {
  /**
   * The verdict for what `personId` may do to `subjectId`, and why; null without
   * `MANAGE_PERMISSIONS`, while acting as someone, over an agent connection, or for a person or
   * subject the caller may not read. Refuses unknown objects, actions, fields and ids with
   * `invalidInput`.
   */
  checkPermission: (
    ctx: SecurityContext,
    input: PermissionCheckInput,
  ) => Promise<PermissionCheck | null>;
}

export function createPermissionCheckService({
  orm,
  logger,
  profiles,
  recordTypes,
  actingAs,
}: {
  orm: Orm;
  logger: Logger;
  /** Its fields reach the catalog through `recordTypes`, which already carries them. */
  customFields: CustomFields;
  profiles: ProfileDefinitions;
  recordTypes: () => RecordTypeRegistry;
  actingAs: ActingAsService;
}): PermissionCheckService {
  return {
    async checkPermission(ctx, input) {
      if (ctx.actor !== null || ctx.agentConnection !== null || !ctx.can("MANAGE_PERMISSIONS")) {
        return null;
      }
      const question = parseQuestion(input, permissionCatalog(profiles, recordTypes()));
      const asking = await readPermissionCheckFacts(ctx, orm, profiles, question, actingAs);
      if (!asking) return null;
      const explanation = explainPermission(asking);
      logDisagreement(logger, ctx, question, asking, explanation);
      return {
        allowed: asking.allowed,
        reason: explanation.reason,
        profile: explanation.profile,
        scopes: explanation.scopes,
        removedGrant: explanation.removedGrant,
      };
    },
  };
}

/** Parses the input once, so the rest of the check reads a typed question. */
function parseQuestion(
  input: PermissionCheckInput,
  catalog: PermissionCatalog,
): ParsedPermissionCheck {
  const personId = parseUuid(input.personId);
  const subjectId = parseUuid(input.subjectId);
  if (!personId || !subjectId) {
    throw invalidInput([
      ...(personId ? [] : [{ field: "personId", code: "invalid" }]),
      ...(subjectId ? [] : [{ field: "subjectId", code: "invalid" }]),
    ]);
  }
  const entry = catalog[input.object];
  if (!entry) {
    throw invalidInput([{ field: "object", code: "not_allowed" }]);
  }
  const action = input.action as RecordAction;
  if (!entry.actions.includes(action)) {
    throw invalidInput([{ field: "action", code: "not_allowed" }]);
  }
  const field = input.field ?? null;
  if (field !== null) {
    const known = entry.fields.includes(field) || entry.sensitiveFields.includes(field);
    if (!known || (action !== "read" && action !== "update")) {
      throw invalidInput([{ field: "field", code: "not_allowed" }]);
    }
  }
  return {
    personId,
    subjectId,
    object: input.object as PermissionObject,
    action,
    field,
    sensitive: field !== null && entry.sensitiveFields.includes(field),
    sensitiveFields: entry.sensitiveFields,
  };
}

/** Warns when the explanation and the verdict disagree, naming ids, action, object and reason only. */
function logDisagreement(
  logger: Logger,
  ctx: SecurityContext,
  asked: ParsedPermissionCheck,
  question: PermissionQuestion,
  explanation: PermissionExplanation,
): void {
  if (!explanationDisagrees(question, explanation)) return;
  logger.warn(
    {
      userId: ctx.user?.userId ?? null,
      personId: asked.personId,
      subjectId: asked.subjectId,
      action: question.action,
      object: question.object,
      reason: explanation.reason,
    },
    "Permission check explanation disagreed with its verdict",
  );
}
