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

/** What a token allows: reading, or reading and changing things. */
export const AGENT_TOKEN_ACCESS = ["READ_ONLY", "READ_AND_WRITE"] as const;

/** Powers a token may hold beyond its access: PUBLISH releases its preview to live. */
export const AGENT_TOKEN_PERMISSIONS = ["PUBLISH"] as const;

/** Lets an agent publish its preview to live; only an owner's token holds it, never an OAuth grant. */
export const AGENT_PUBLISH_SCOPE = "broccoli:publish";

/** The area of the sandbox tools, which publishing needs. */
export const SANDBOXES_AREA = "sandboxes";

export type AgentTokenAccess = (typeof AGENT_TOKEN_ACCESS)[number];
export type AgentTokenPermission = (typeof AGENT_TOKEN_PERMISSIONS)[number];

/** An area a token may reach, named like the module or core part that offers it. */
export interface AgentTokenArea {
  id: string;
  name: string;
}

/** What a person asks a new token for, as the boundary receives it. */
export interface NewAgentTokenInput {
  name: string;
  modules: readonly string[];
  access: AgentTokenAccess;
  /** None when left out. */
  permissions?: readonly AgentTokenPermission[] | null;
  expiresInDays?: number | null;
}

/** A new token's checked name, areas, access, permissions and lifetime. */
export interface ParsedNewAgentToken {
  name: string;
  modules: string[];
  access: AgentTokenAccess;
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

/** What a call with the token may do, as the security context and MCP checks read it. */
export function scopesOf(token: {
  access: AgentTokenAccess;
  permissions: readonly AgentTokenPermission[];
}): string[] {
  const scopes = token.access === "READ_ONLY" ? [AGENT_SCOPES[0]] : [...AGENT_SCOPES];
  return token.permissions.includes("PUBLISH") ? [...scopes, AGENT_PUBLISH_SCOPE] : scopes;
}

/** Checks a new token's name, areas and lifetime against the areas the server offers. */
export function parseNewAgentToken(
  input: NewAgentTokenInput,
  areaIds: readonly string[],
): ParsedNewAgentToken {
  const name = input.name.trim();
  const modules = [...new Set(input.modules)];
  const permissions = [...new Set(input.permissions ?? [])];
  const expiresInDays = input.expiresInDays ?? AGENT_TOKEN_DEFAULT_DAYS;
  const fieldErrors: FieldError[] = [];
  if (name.length === 0) {
    fieldErrors.push({ field: "name", code: "required" });
  } else if (name.length > AGENT_TOKEN_NAME_MAX_LENGTH) {
    fieldErrors.push({ field: "name", code: "too_long" });
  }
  if (modules.length === 0) {
    fieldErrors.push({ field: "modules", code: "required" });
  } else if (modules.some((id) => !areaIds.includes(id))) {
    fieldErrors.push({ field: "modules", code: "invalid" });
  }
  if (
    !Number.isInteger(expiresInDays) ||
    expiresInDays < 1 ||
    expiresInDays > AGENT_TOKEN_MAX_DAYS
  ) {
    fieldErrors.push({ field: "expiresInDays", code: "invalid" });
  }
  if (permissions.includes("PUBLISH")) fieldErrors.push(...publishRefusals(input.access, modules));
  if (fieldErrors.length > 0) {
    throw invalidInput(fieldErrors);
  }
  return { name, modules, access: input.access, permissions, expiresInDays };
}

/** PUBLISH changes live, so it needs write access and the sandbox tools it publishes with. */
function publishRefusals(access: AgentTokenAccess, modules: readonly string[]): FieldError[] {
  const refusals: FieldError[] = [];
  if (access !== "READ_AND_WRITE") refusals.push({ field: "permissions", code: "needs_write" });
  if (!modules.includes(SANDBOXES_AREA)) {
    refusals.push({ field: "permissions", code: "needs_sandboxes" });
  }
  return refusals;
}
