import { isUtf8 } from "node:buffer";
import { z } from "zod";

import type { PreparedMigration } from "../../../core/db";

import { MAX_MIGRATION_PLAN_BYTES } from "./modulePackage";
import type { PackageManifest } from "./packageManifest";

const input = z.array(
  z.object({
    definition: z.object({ id: z.string(), sdkRange: z.string(), dependsOn: z.array(z.string()) }),
    migrations: z
      .object({
        table: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/),
        prepared: z.array(
          z.object({
            tag: z.string(),
            when: z.number().int().positive(),
            hash: z.string().regex(/^[a-f0-9]{64}$/),
            breakpoints: z.boolean(),
            sql: z.array(z.string()),
          }),
        ),
      })
      .optional(),
  }),
);

/** The canonical JSON entry for one package, shared by preparation and measurement. */
export function migrationPlanEntry(
  { id, dependsOn, sdk }: PackageManifest,
  migrations?: { table: string; prepared: readonly PreparedMigration[] },
) {
  return { definition: { id, dependsOn, sdkRange: sdk }, migrations };
}

export function encodeMigrationPlan(entries: readonly ReturnType<typeof migrationPlanEntry>[]) {
  const encoded = JSON.stringify(entries);
  requirePlanWithinLimit(Buffer.byteLength(encoded));
  return encoded;
}

export async function readMigrationPlan(inputBytes: AsyncIterable<Buffer>) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of inputBytes) {
    bytes += chunk.length;
    requirePlanWithinLimit(bytes);
    chunks.push(chunk);
  }
  const encoded = Buffer.concat(chunks, bytes);
  if (!isUtf8(encoded)) throw new Error("Sandbox migration input is not UTF-8");
  return input.parse(JSON.parse(encoded.toString("utf8")));
}

function requirePlanWithinLimit(bytes: number) {
  if (bytes > MAX_MIGRATION_PLAN_BYTES) throw new Error("Sandbox migration input is too large");
}
