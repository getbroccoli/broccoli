import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type {
  ModuleDependencies,
  ModuleOptionDeclarations,
  ModuleOptionsContribution,
  ModuleOptionsReader,
} from "@getbroccoli/sdk/module";

import { createLogger } from "../../src/core/logger";
import { createRecordHistoryReaderService } from "../../src/core/records";
import { createOptionalModules, type OptionalModuleDependencies } from "../../src/modules";
import { testTransactor } from "./testTransactor";

const DECLARED = {
  keyPrefix: {
    kind: "text",
    label: "Key prefix",
    description: "2 to 5 capital letters.",
    pattern: "[A-Z]{2,5}",
    maxLength: 5,
    default: "ISS",
  },
  startNumber: { kind: "integer", label: "Start number", min: 1, default: 1 },
} as const satisfies ModuleOptionDeclarations;

/** A test module's options: a key prefix, and a start number that never goes lower. */
export const EXAMPLE_OPTIONS = {
  label: "Example",
  declared: DECLARED,
  changedBy: ["example.COORDINATOR"],
  refuseChange: (_tx, { previous, next }) =>
    Promise.resolve(
      next.startNumber < previous.startNumber
        ? `The start number can't go lower than ${previous.startNumber}.`
        : null,
    ),
} satisfies ModuleOptionsContribution<typeof DECLARED>;

/**
 * The options service over these modules, created as at start: each module gets its reader from
 * `create`, declares the profiles its options name, and has its row; with the history reader.
 */
export async function moduleOptionsService(
  orm: Orm,
  {
    modules = [{ id: "example", options: EXAMPLE_OPTIONS }],
    transact = testTransactor(orm),
  }: {
    modules?: readonly { id: string; options: ModuleOptionsContribution }[];
    transact?: Transact;
  } = {},
) {
  const readers = new Map<string, ModuleOptionsReader>();
  const ordered = modules.map(({ id, options }) => ({
    definition: {
      id,
      version: "0.1.0",
      sdkRange: "*",
      dependsOn: [],
      create: (dependencies: OptionalModuleDependencies) => {
        readers.set(id, dependencies.options);
        const profiles = (options.changedBy ?? []).map((key) => ({
          key,
          label: key,
          description: key,
          grants: [],
        }));
        return { name: id, options, permissions: { profiles } };
      },
    },
  }));
  const core = { orm, transact, logger: createLogger("silent") } as ModuleDependencies;
  // The test modules take nothing beyond their reader.
  const shared = core as unknown as Omit<OptionalModuleDependencies, "options">;
  const { moduleOptions: service } = createOptionalModules(core, ordered, shared);
  await service.createMissingRows();
  const history = createRecordHistoryReaderService(orm, {
    module_options: service.recordType,
  });
  /** The reader the module got from `create`. */
  const readerOf = (id: string) => readers.get(id)!;
  return { service, history, readerOf };
}
