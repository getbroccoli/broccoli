import type { BetterAuthPlugin } from "better-auth";
import type express from "express";
import type { ModuleManifest } from "@broccoli/sdk/module";
import type { EmployeeDirectory } from "@broccoli/sdk/security";
import type { RecordTypeRegistry } from "@broccoli/sdk/records";

import type { AgentSecurityResolver } from "./agentAccess";
import type { MigrationJournal } from "./db";
import type { Resolvers } from "./graphql";
import type { AddApprovedPeople, PasswordResetEmailService, SetupDemo } from "./instance";
import type { SecurityResolver } from "./security";

/**
 * A module built into the API: what any module contributes, and what only the API's own modules
 * add as well.
 */
export interface BuiltInModuleManifest extends ModuleManifest {
  /** Checked against the whole schema's generated resolver types. */
  resolvers?: Resolvers;
  /** The record types the module owns that keep history: who may read it and how to load them. */
  recordTypes?: RecordTypeRegistry;
  /**
   * HTTP routes under `/api/` that GraphQL cannot serve, such as images; `publicOrigin` is the
   * origin browsers reach the instance at, and `resolveAgentSecurity` checks the token of a
   * person's own agent.
   */
  router?: (
    resolveSecurity: SecurityResolver,
    publicOrigin: (request: express.Request) => Promise<string>,
    resolveAgentSecurity: AgentSecurityResolver,
  ) => express.Router;
  /** Endpoints under `/api/auth/` that sign people in, on both modes; the module's router mounts first. */
  authPlugin?: BetterAuthPlugin;
}

/** Every module of the API, and what self-hosted setup and sign-in need from them. */
export interface Modules {
  manifests: readonly BuiltInModuleManifest[];
  setupDemo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  /** What permission checks read about people. */
  employeeDirectory: EmployeeDirectory;
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
  /** The optional modules' own migrations, applied after core's. */
  migrations: readonly MigrationJournal[];
}
