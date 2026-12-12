import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, it, onTestFinished } from "vitest";
import {
  createLogger,
  loadSandboxPackages,
  ModuleDefinitionInvalid,
  ModulePackageRefused,
  reportRefusedDefinition,
} from "@getbroccoli/api";
import { sandboxExampleArchive, tempSandboxFolder } from "#test/support";

const sandbox = {
  mode: "sandbox",
  sandboxId: randomUUID(),
  runId: randomUUID(),
  name: "Demo",
  readoutToken: randomUUID(),
  release: "1.0",
  slot: "AGENT",
} as const;
const logger = createLogger("silent");

it.each(["sandbox", "self_hosted", "managed"] as const)(
  "loads only the modules selected for %s mode",
  async (mode) => {
    const dataDir = await tempSandboxFolder();
    const folder = join(dataDir, "packages");
    await mkdir(folder);
    const { entry, bytes } = sandboxExampleArchive();
    const fileId = entry.digest.slice("sha256:".length);
    await writeFile(join(folder, fileId + ".tgz"), bytes);
    await writeFile(join(folder, "selection.json"), JSON.stringify([{ ...entry, fileId }]));
    const deployment =
      mode === "sandbox"
        ? sandbox
        : mode === "self_hosted"
          ? { mode }
          : {
              mode,
              instanceId: randomUUID(),
              accountsOrigin: "https://accounts.example",
              mailRelayUrl: "https://mail.example",
            };

    const loaded = await loadSandboxPackages({ deployment, dataDir, logger });
    onTestFinished(loaded.removeStaging);
    expect(loaded.modules.map(({ definition }) => definition.id)).toEqual(
      mode === "sandbox" ? ["acme.example"] : [],
    );
  },
);

it("an empty selection loads no modules in sandbox mode", async () => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "packages"));
  await writeFile(join(dataDir, "packages", "selection.json"), "[]");
  const loaded = await loadSandboxPackages({ deployment: sandbox, dataDir, logger });
  onTestFinished(loaded.removeStaging);
  expect(loaded.modules).toEqual([]);
});

it.each(["missing", "not an array"] as const)(
  "sandbox startup refuses a selection that is %s",
  async (kind) => {
    const dataDir = await tempSandboxFolder();
    await mkdir(join(dataDir, "packages"));
    if (kind === "not an array") await writeFile(join(dataDir, "packages", "selection.json"), "{}");
    await expect(loadSandboxPackages({ deployment: sandbox, dataDir, logger })).rejects.toThrow();
  },
);

it("a refused package is reported in the sandbox's release-step report", async () => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "packages"));
  const { entry } = sandboxExampleArchive();
  const fileId = entry.digest.slice("sha256:".length);
  await writeFile(
    join(dataDir, "packages", "selection.json"),
    JSON.stringify([{ ...entry, fileId }]),
  );

  await expect(
    loadSandboxPackages({ deployment: sandbox, dataDir, logger }),
  ).rejects.toBeInstanceOf(ModulePackageRefused);

  expect(JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"))).toEqual({
    refusedPackage: { moduleId: "acme.example", reason: "PACKAGE_FILE_MISSING" },
  });
});

it("a selected package's definition the start checks refused is reported with every problem", async () => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "packages"));
  const { entry } = sandboxExampleArchive();
  const fileId = entry.digest.slice("sha256:".length);
  await writeFile(
    join(dataDir, "packages", "selection.json"),
    JSON.stringify([{ ...entry, fileId }]),
  );
  const problems = [
    "Module acme.example: record type acme.example.Job names title date, which is not one of its text fields.",
    "Module acme.example: record type acme.example.Truck has two fields named driver.",
  ];
  const refusal = new ModuleDefinitionInvalid(
    problems.map((message) => ({ moduleId: "acme.example", message })),
  );

  const reported = await reportRefusedDefinition(dataDir, refusal, logger);

  expect(reported).toEqual({ moduleId: "acme.example", reason: "DEFINITION_INVALID" });

  expect(JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"))).toEqual({
    refusedPackage: { moduleId: "acme.example", reason: "DEFINITION_INVALID", problems },
  });
});

it("a refused definition reports its first ten problems", async () => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "packages"));
  const { entry } = sandboxExampleArchive();
  const fileId = entry.digest.slice("sha256:".length);
  await writeFile(
    join(dataDir, "packages", "selection.json"),
    JSON.stringify([{ ...entry, fileId }]),
  );
  const problems = Array.from({ length: 12 }, (_, index) => ({
    moduleId: "acme.example",
    message: `Module acme.example: custom field acme.example.f${index} has an invalid type.`,
  }));

  await reportRefusedDefinition(dataDir, new ModuleDefinitionInvalid(problems), logger);

  const report: unknown = JSON.parse(await readFile(join(dataDir, "release-step.json"), "utf8"));
  expect(report).toHaveProperty(
    ["refusedPackage", "problems"],
    problems.slice(0, 10).map(({ message }) => message),
  );
});

it("a start error naming no selected package reports nothing", async () => {
  const dataDir = await tempSandboxFolder();
  await mkdir(join(dataDir, "packages"));
  const { entry } = sandboxExampleArchive();
  const fileId = entry.digest.slice("sha256:".length);
  await writeFile(
    join(dataDir, "packages", "selection.json"),
    JSON.stringify([{ ...entry, fileId }]),
  );

  await reportRefusedDefinition(
    dataDir,
    new ModuleDefinitionInvalid([
      { moduleId: "acme.other", message: "Module acme.other: fields must be a list." },
    ]),
    logger,
  );

  await expect(readFile(join(dataDir, "release-step.json"), "utf8")).rejects.toThrow("ENOENT");
});
