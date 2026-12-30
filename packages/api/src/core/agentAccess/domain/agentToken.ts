import { createHash, randomBytes } from "node:crypto";

import { type FieldError, invalidInput } from "@getbroccoli/sdk";
import { AGENT_SCOPES } from "@getbroccoli/sdk/agents";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** Marks a bearer as an agent token, so a check routes it without asking the OAuth provider. */
export const AGENT_TOKEN_PREFIX = "broccoli_agent_";

/** The client id a token's calls carry, apart from any OAuth client the server registered. */
export const AGENT_TOKEN_CLIENT_ID = "broccoli:agent-token";

/** How long a new token lives when the person picks no lifetime. */
export const AGENT_TOKEN_DEFAULT_DAYS = 90;

/** The longest lifetime a person may pick. */
export const AGENT_TOKEN_MAX_DAYS = 365;

/** The longest name a person may give a token. */
const AGENT_TOKEN_NAME_MAX_LENGTH = 60;

/** Powers a token may hold beyond its access: PUBLISH releases its preview to live. */
export const AGENT_TOKEN_PERMISSIONS = ["PUBLISH"] as const;

/** Lets an agent publish its preview to live; only an owner's token holds it, never an OAuth grant. */
export const AGENT_PUBLISH_SCOPE = "broccoli:publish";

/** The area of the sandbox tools, which publishing is part of. */
export const SANDBOXES_AREA = "sandboxes";

/** What a token allows in one area: reading, or reading and changing things. */
export type AgentTokenAccess = "READ_ONLY" | "READ_AND_WRITE";
export type AgentTokenPermission = (typeof AGENT_TOKEN_PERMISSIONS)[number];

/** An area a token may reach, named like the module or core part that offers it. */
export interface AgentTokenArea {
  id: string;
  name: string;
  /** What a token may be given here, following whether the area's tools read, write or both. */
  accessChoices: readonly AgentTokenAccess[];
}

/** What a person asks a new token for, as the boundary receives it. */
export interface NewAgentTokenInput {
  name: string;
  areas: readonly { id: string; access: AgentTokenAccess }[];
  /** None when left out. */
  permissions?: readonly AgentTokenPermission[] | null;
  expiresInDays?: number | null;
}

/** A new token's checked name, areas, permissions and lifetime. */
export interface ParsedNewAgentToken {
  name: string;
  modules: string[];
  /** The `modules` it may also change things in. */
  writeModules: string[];
  permissions: AgentTokenPermission[];
  expiresInDays: number;
}

/** Another live token of the same person already has this name, ignoring case. */
export class AgentTokenNameTakenError extends Error {
  constructor() {
    super("Another agent token of this person already has this name");
    this.name = "AgentTokenNameTakenError";
  }
}

/** A secret no person has seen: the prefix and 32 random bytes. */
export function newAgentTokenSecret(): string {
  return AGENT_TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** What the table stores of a secret: its sha256 hex. A fast hash is enough for 256 random bits. */
export function hashAgentTokenSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** Whether a bearer is an agent token this server issued, by its prefix. */
export function isAgentTokenSecret(bearer: string): boolean {
  return bearer.startsWith(AGENT_TOKEN_PREFIX);
}

/** The permissions the caller may give a token: PUBLISH only the owner, who alone presses Publish in Studio. */
export function grantablePermissions(ctx: SecurityContext): AgentTokenPermission[] {
  return ctx.user?.isOwner === true ? ["PUBLISH"] : [];
}

/**
 * What the token's call to a tool of `area` may do. A call to no tool, such as a tools list, runs
 * nothing, so it sees all the token's scopes.
 */
export function scopesIn(area: string | undefined, token: TokenPowers): string[] {
  if (area === undefined) return scopesOf(token);
  return scopesOf({
    writeModules: token.writeModules.filter((id) => id === area),
    permissions: area === SANDBOXES_AREA ? token.permissions : [],
  });
}

/**
 * What the token may do in at least one of its areas. Enough for a link one of its calls handed
 * out: that call was checked in its own area, and a token's access never changes.
 */
export function scopesOf({ writeModules, permissions }: TokenPowers): string[] {
  const scopes = writeModules.length === 0 ? [AGENT_SCOPES[0]] : [...AGENT_SCOPES];
  return permissions.includes("PUBLISH") ? [...scopes, AGENT_PUBLISH_SCOPE] : scopes;
}

/** Checks a new token's name, areas and lifetime against the `offered` areas of the server. */
export function parseNewAgentToken(
  input: NewAgentTokenInput,
  offered: readonly AgentTokenArea[],
): ParsedNewAgentToken {
  const name = input.name.trim();
  const modules = input.areas.map(({ id }) => id);
  const writeModules = input.areas
    .filter(({ access }) => access === "READ_AND_WRITE")
    .map(({ id }) => id);
  const permissions = [...new Set(input.permissions ?? [])];
  const expiresInDays = input.expiresInDays ?? AGENT_TOKEN_DEFAULT_DAYS;
  const fieldErrors: FieldError[] = [];
  if (name.length === 0) {
    fieldErrors.push({ field: "name", code: "required" });
  } else if (name.length > AGENT_TOKEN_NAME_MAX_LENGTH) {
    fieldErrors.push({ field: "name", code: "too_long" });
  }
  if (modules.length === 0) {
    fieldErrors.push({ field: "areas", code: "required" });
  } else if (!areOffered(input.areas, offered)) {
    fieldErrors.push({ field: "areas", code: "invalid" });
  }
  if (
    !Number.isInteger(expiresInDays) ||
    expiresInDays < 1 ||
    expiresInDays > AGENT_TOKEN_MAX_DAYS
  ) {
    fieldErrors.push({ field: "expiresInDays", code: "invalid" });
  }
  // Publishing changes live with the sandbox tools, so the token must be able to use them.
  if (permissions.includes("PUBLISH") && !writeModules.includes(SANDBOXES_AREA)) {
    fieldErrors.push({ field: "permissions", code: "needs_sandboxes" });
  }
  if (fieldErrors.length > 0) {
    throw invalidInput(fieldErrors);
  }
  return { name, modules, writeModules, permissions, expiresInDays };
}

/** The parts of a token its scopes come from. */
type TokenPowers = Pick<ParsedNewAgentToken, "writeModules" | "permissions">;

/** Whether each asked area is offered with the asked access, and none is asked twice. */
function areOffered(
  asked: NewAgentTokenInput["areas"],
  offered: readonly AgentTokenArea[],
): boolean {
  return (
    new Set(asked.map(({ id }) => id)).size === asked.length &&
    asked.every(({ id, access }) =>
      offered.some((area) => area.id === id && area.accessChoices.includes(access)),
    )
  );
}
