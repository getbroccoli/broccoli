import { spawn } from "node:child_process";
import { z } from "zod";

import { MigrationRun, SANDBOX_JOURNAL } from "./core/db";
import { SANDBOX_CHILD_UID } from "./core/sandboxes";
import { MAX_PACKAGE_BYTES, prepareClaimedPackageMigrations } from "./modules/modulePackages";
import { orderOptionalModules, type OptionalModule } from "./modules/optionalModule";

type Packages = Parameters<typeof prepareClaimedPackageMigrations>[0];

const migrationInput = z.array(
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

/** Proves archive-declared SQL before handover. False selects ordinary legacy browsing. */
export async function proveSandboxMigrations(
  [executable, ...args]: readonly string[],
  packages: Packages,
  databaseUrl: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const declared = prepareClaimedPackageMigrations(packages);
  if (!declared) return false;
  const input = JSON.stringify(declared);
  if (Buffer.byteLength(input) > MAX_PACKAGE_BYTES)
    throw new Error("Sandbox migration input is too large");
  signal.throwIfAborted();
  const child = spawn(executable!, args, {
    uid: SANDBOX_CHILD_UID,
    gid: SANDBOX_CHILD_UID,
    env: { DATABASE_URL: databaseUrl },
    stdio: ["pipe", "ignore", "ignore", "ipc"],
  });
  const cancel = () => {
    if (child.connected) child.send("cancel", () => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await new Promise<void>((resolve, reject) => {
      const failed = () => reject(new Error("Sandbox package migration stopped"));
      child.once("error", failed);
      child.once("close", (code) => (code === 0 ? resolve() : failed()));
      child.stdin?.once("error", failed);
      child.stdin?.end(input);
    });
    signal.throwIfAborted();
    return true;
  } finally {
    if (child.connected) cancel();
    signal.removeEventListener("abort", cancel);
  }
}

/** The trusted sandbox process reads only the parent's bounded, prepared input. */
export async function applySandboxPackageMigrations({
  databaseUrl,
  modules,
  input,
}: {
  databaseUrl: string;
  modules: readonly OptionalModule[];
  input: AsyncIterable<Buffer>;
}): Promise<void> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of input) {
    bytes += chunk.length;
    if (bytes > MAX_PACKAGE_BYTES) throw new Error("Sandbox migration input is too large");
    chunks.push(chunk);
  }
  const declared = migrationInput.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  const ordered = orderOptionalModules([...modules, ...declared]);
  const migrations = ordered.flatMap(({ definition, migrations }) =>
    migrations ? [{ moduleId: definition.id, journal: migrations }] : [],
  );
  await new MigrationRun({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    lock_timeout: 5_000,
    statement_timeout: 20_000,
  }).apply([SANDBOX_JOURNAL, ...migrations], {
    checkLineage: true,
    strictModuleJournals: new Set(declared.map(({ definition }) => definition.id)),
  });
}
