import type { Logger } from "pino";

import type { CustomFieldDeclaration } from "../customFields";
import type { BeforeCommitHandler, Orm, Transact } from "../db";
import type { EventHandlers } from "../events";
import type { Resolvers } from "../graphql";
import type { JobHandlers, JobQueue } from "../jobs";
import type { ModuleGrant, ModulePermissions } from "../security";
import type { ModuleOptionsContribution } from "./moduleOptions";

/**
 * The core's services for the modules. Each module factory takes only the ones it
 * uses (`Pick<ModuleDependencies, "orm">`) plus its own settings.
 */
export interface ModuleDependencies {
  dataDir: string;
  orm: Orm;
  transact: Transact;
  logger: Logger;
  /** Encrypts credentials the database stores, with the instance's encryption key. */
  secretBox: SecretBox;
  /** Queues background jobs inside a transaction. */
  jobs: JobQueue;
}

/** Encrypts credentials that the database stores, such as a Slack token. */
export interface SecretBox {
  /** `plaintext` encrypted and authenticated, as base64url. */
  encrypt(plaintext: string): string;
  /** The plaintext of `encrypt`; throws when `encrypted` was changed or encrypted with another key. */
  decrypt(encrypted: string): string;
}

/**
 * What any module contributes to the API; the core iterates over the list of manifests, so adding a
 * module never means editing core code. Modules built into the API may add more.
 */
export interface ModuleManifest {
  name: string;
  /** The module's GraphQL SDL; a module without an API leaves it and its resolvers out. */
  typeDefs?: string;
  resolvers?: Resolvers;
  /** What the module does when another module's event happens. */
  events?: EventHandlers;
  /** What the module does with a transaction's events inside it, committing with them or not at all. */
  eventsBeforeCommit?: BeforeCommitHandler;
  /** The module's background jobs, run as the system. */
  jobs?: JobHandlers;
  /** The custom fields it adds to records other modules own, each named `<module id>.<name>`. */
  fields?: readonly CustomFieldDeclaration[];
  /** The grants it adds to built-in permission profiles, each keyed `<module id>.<name>` and naming only its own fields. */
  grants?: readonly ModuleGrant[];
  /** The grants it adds to built-in profiles, as `grants` does, and the profiles it declares, whose grants reach only its own objects. */
  permissions?: ModulePermissions;
  /** The options admins choose for it in Settings; only a module a build may leave out has any. */
  options?: ModuleOptionsContribution;
}
