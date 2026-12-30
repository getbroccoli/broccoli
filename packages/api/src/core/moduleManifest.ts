import type { BetterAuthPlugin } from "better-auth";
import type express from "express";
import type { GraphQLSchema } from "graphql";
import { satisfies } from "semver";
import { type ModuleDefinition, type ModuleManifest, SDK_VERSION } from "@getbroccoli/sdk/module";
import type { EmployeeDirectory, ProfileDefinitions } from "@getbroccoli/sdk/security";
import type { RecordExportRegistration, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { Tx } from "@getbroccoli/sdk/db";

import type {
  AgentConnectionService,
  AgentSecurityResolver,
  AgentTokenService,
} from "./agentAccess";
import type { FileOperation } from "./files";
import type { StopRequest } from "./liveStop";
import { CORE_JOURNAL_TABLE, type ModuleJournal, postgresName, SANDBOX_JOURNAL_TABLE } from "./db";
import { checkEach, ModuleDefinitionInvalid } from "../utils";
import type { ExecuteGraphql, Resolvers } from "./graphql";
import type { SamplePerson } from "./sandboxes";
import type { AddApprovedPeople, PasswordResetEmailService, SetupDemo } from "./instance";
import type {
  AppMenuWarning,
  ReviewAppMenuPage,
  ReviewPeoplePage,
  ReviewPeopleQuery,
} from "./sandboxes";
import type { ReadInvitedProfiles, SecurityResolver } from "./security";

/**
 * A module built into the API: what any module contributes, and what only the API's own modules
 * add as well.
 */
export interface BuiltInModuleManifest extends ModuleManifest {
  /** Checked against the whole schema's generated resolver types. */
  resolvers?: Resolvers;
  /** The record types the module owns that keep history: who may read it and how to load them. */
  recordTypes?: RecordTypeRegistry;
  /** The formats its records can be exported in, each named `<module name>.<name>`. */
  recordExports?: Readonly<Record<string, RecordExportRegistration>>;
  /**
   * HTTP routes under `/api/` that GraphQL cannot serve, such as images; `publicOrigin` is the
   * origin browsers reach the instance at, `resolveAgentSecurity` resolves a
   * person's own agent from its token or from its connection, `requestStop` stops live
   * so the supervisor applies a newly committed release, and `graphql` runs the whole composed
   * schema as a person.
   */
  router?: (
    resolveSecurity: SecurityResolver,
    publicOrigin: (request: express.Request) => Promise<string>,
    resolveAgentSecurity: AgentSecurityResolver,
    requestStop: (request: StopRequest) => void | Promise<void>,
    graphql: GraphqlRunner,
  ) => express.Router;
  /**
   * What a person does with files here, which their agent runs as operations; read once every
   * module is composed. A new route that takes or gives a file adds one.
   */
  fileOperations?: () => readonly FileOperation[];
  /** Endpoints under `/api/auth/` that sign people in, on both modes; the module's router mounts first. */
  authPlugin?: BetterAuthPlugin;
}

/** The composed schema, and what runs a document on it once the server serves requests. */
export interface GraphqlRunner {
  schema: GraphQLSchema;
  execute: ExecuteGraphql;
}

/** Every module of the API, and what self-hosted setup and sign-in need from them. */
export interface Modules {
  sandboxPeople?: (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage>;
  /** The composition's app menu paths, which a preview's landing page adds to. */
  sandboxAppMenu?: () => ReviewAppMenuPage;
  /** What a sandbox's start reports of the composed app menu, as fixed start warnings. */
  appMenuWarnings: readonly AppMenuWarning[];
  manifests: readonly BuiltInModuleManifest[];
  /** Every record type that keeps history, the modules' own and custom fields' included. */
  recordTypes: RecordTypeRegistry;
  setupDemo: SetupDemo;
  addApprovedPeople: AddApprovedPeople;
  /** The services that resolve a person's agent call, whose areas are the module composition's. */
  agentAccess: {
    connections: AgentConnectionService;
    tokens: AgentTokenService;
  };
  /** What permission checks read about people. */
  employeeDirectory: EmployeeDirectory;
  /** What acting as someone who has not joined reads: the profiles their invite gives. */
  readInvitedProfiles: ReadInvitedProfiles;
  /** The unique credentialless sample account with this display name in the sandbox database, or why there is none. */
  findSandboxSampleUserId?: (tx: Tx, name: string) => Promise<SamplePerson>;
  /** The built-in permission profiles with the grants the build's modules add. */
  profiles: ProfileDefinitions;
  passwordResetEmail: Pick<PasswordResetEmailService, "queue">;
  /** The optional modules' own migrations, applied after core's. */
  migrations: readonly ModuleJournal[];
  /**
   * Once migrated: checks the modules' custom fields against the stored ones, then serves them, and
   * gives each module with options its row.
   */
  loadDeclarations: (signal?: AbortSignal) => Promise<void>;
  /** The public processes' links and routes, for visitors who do not sign in; mounted before the web app. */
  publicProcesses: express.RequestHandler;
  /** The web files of the module packages this start loaded, in composition order. */
  packageWeb: readonly ModulePackageWeb[];
}

/** A module's package web, which the server serves and names in the web app's shell. */
export interface ModulePackageWeb {
  moduleId: string;
  /** The module's version, which its manifest and definition both state. */
  version: string;
  web: PackageWeb;
}

/** A loaded module package's browser side, as its archive held it and the loader staged it. */
export interface PackageWeb {
  /** The package's digest, `sha256:` and its lowercase hex SHA-256. */
  digest: string;
  /** The staged package folder the archive paths are relative to. */
  folder: string;
  /** The web entry's archive path, `web/….js`. */
  entry: string;
  /** `web/styles.css`, when the package has a module stylesheet. */
  stylesheet?: string;
  /** Every file path under `web/` the loader accepted. */
  files: readonly string[];
}

export interface OrderedModule {
  definition: Pick<ModuleDefinition<never, unknown>, "id" | "sdkRange" | "dependsOn">;
  migrations?: { table: string };
}

/**
 * A build's optional modules, each after the modules it depends on; refuses a module whose id is
 * taken, one built for another SDK, one that depends on a module the build does not run, modules
 * in a cycle, and a module whose journal table core or another module uses.
 */
export function startOrder<Module extends OrderedModule>(
  modules: readonly Module[],
  sharedKeys: readonly string[],
  builtInIds: readonly string[],
) {
  const byId = new Map<string, Module>();
  for (const module of modules) {
    const { definition } = module;
    // Its exports reach dependants under its id, so the id must not replace a handle they get.
    if (sharedKeys.includes(definition.id) || byId.has(definition.id)) {
      throw refusal(
        definition.id,
        `Module ${definition.id} has the id of another module or of a handle Broccoli passes to modules.`,
      );
    }
    byId.set(definition.id, module);
  }
  checkEach(modules, ({ definition }) => {
    if (!satisfies(SDK_VERSION, definition.sdkRange)) {
      throw refusal(
        definition.id,
        `Module ${definition.id} was built for SDK ${definition.sdkRange}, but this build has SDK ${SDK_VERSION}.`,
      );
    }
    const missing = definition.dependsOn.find((id) => !byId.has(id) && !builtInIds.includes(id));
    if (missing !== undefined) {
      throw refusal(
        definition.id,
        `Module ${definition.id} depends on ${missing}, which this build does not run.`,
      );
    }
  });
  const ordered = dependencyOrder(modules, byId);
  checkJournalTables(ordered);
  return ordered;
}

/** The modules, each after the modules it depends on; refuses modules in a cycle. */
function dependencyOrder<Module extends OrderedModule>(
  modules: readonly Module[],
  byId: ReadonlyMap<string, Module>,
): Module[] {
  const ordered: Module[] = [];
  const visiting: string[] = [];
  const visit = (module: Module) => {
    const { id, dependsOn } = module.definition;
    if (ordered.includes(module)) return;
    if (visiting.includes(id)) {
      const cycle = [...visiting.slice(visiting.indexOf(id)), id].join(" → ");
      throw new Error(`Modules depend on each other in a cycle: ${cycle}.`);
    }
    visiting.push(id);
    for (const dependency of dependsOn) {
      const provider = byId.get(dependency);
      if (provider) visit(provider);
    }
    visiting.pop();
    ordered.push(module);
  };
  modules.forEach(visit);
  return ordered;
}

/** A module sharing a journal table would share that table's history and skip or rerun migrations. */
function checkJournalTables(
  modules: readonly { definition: { id: string }; migrations?: { table: string } }[],
) {
  // The sandbox journal is reserved in every mode, so no package records into a sandbox's own tables.
  const owners = new Map([
    [postgresName(CORE_JOURNAL_TABLE), "core"],
    [postgresName(SANDBOX_JOURNAL_TABLE), "the sandbox journal, reserved in every mode,"],
  ]);
  checkEach(modules, ({ definition, migrations }) => {
    if (!migrations) return;
    const owner = owners.get(postgresName(migrations.table));
    if (owner !== undefined) {
      throw refusal(
        definition.id,
        `Module ${definition.id} records its migrations in ${migrations.table}, which ${owner} already uses.`,
      );
    }
    owners.set(postgresName(migrations.table), `module ${definition.id}`);
  });
}

/** A start-order problem; its message reads as a sentence about the module, not after its id. */
function refusal(moduleId: string, message: string): ModuleDefinitionInvalid {
  return new ModuleDefinitionInvalid([{ moduleId, message }]);
}
