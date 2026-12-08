import type { Orm, Transact } from "@broccoli/sdk/db";
import type { ModuleOptionDeclarations, ModuleOptionsContribution } from "@broccoli/sdk/module";

import { createLogger } from "../../src/core/logger";
import {
  createModuleOptionsService,
  parseModuleOptionDeclarations,
} from "../../src/core/moduleOptions";
import { createRecordHistoryReaderService } from "../../src/core/records";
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
 * The options service over these modules' declarations, each module's row created as at start,
 * and the history reader that serves their history.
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
  const parsed = parseModuleOptionDeclarations(
    // Each module declares the profiles its options name.
    modules.map((module) => ({ ...module, profiles: module.options.changedBy ?? [] })),
  );
  const declarations = () => parsed;
  const service = createModuleOptionsService({
    orm,
    transact,
    logger: createLogger("silent"),
    declarations,
  });
  await service.createMissingRows();
  const history = createRecordHistoryReaderService(orm, {
    module_options: service.recordType,
  });
  return { service, history };
}
