import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger, type ClaimedRun } from "#test/support";
import type { ControlRequest } from "../http";
import { startSlotRunner } from "./slotRunner";

vi.mock("node:timers/promises", { spy: true });

const bytes = Buffer.from("Fleet package fixture");
const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
const refusedPackage = { moduleId: "acme.fleet", reason: "DEFINITION_INVALID" };

it.each([
  { outcome: "passes", code: 0, refusal: null, report: { state: "PACKAGES_CHECKED" } },
  {
    outcome: "refuses a package",
    code: 1,
    refusal: refusedPackage,
    report: { state: "FAILED", failure: "START_FAILED", refusedPackage },
  },
  { outcome: "stops without a refusal", code: 1, refusal: null, report: null },
  { outcome: "runs past its deadline", code: null, refusal: null, report: null },
])("reports a package check that $outcome", async ({ code, refusal, report }) => {
  const slotFolder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  let claim: ClaimedRun | null = {
    id: "00000000-0000-4000-8000-000000000001",
    sandboxId: "sandbox",
    name: "Demo",
    slot: "AGENT",
    purpose: "CHECK_PACKAGES",
    appliedPackageJournalsAllowed: false,
    credential: "run-credential",
    ownSite: true,
    origin: "https://demo.runs.test",
    packages: [{ moduleId: "acme.fleet", version: "0.1.0", digest }],
    build: { release: "1.0", packages: [digest] },
  };
  const requests: ControlRequest[] = [];
  const start = vi.fn((_env: NodeJS.ProcessEnv, folder: string) => ({
    pid: 1,
    exited:
      code === null
        ? new Promise<never>(() => {})
        : (refusal
            ? writeFile(
                join(folder, "release-step.json"),
                JSON.stringify({ refusedPackage: refusal }),
              )
            : Promise.resolve()
          ).then(() => ({ code, signal: null })),
    stdout: Readable.from([]),
    stderr: Readable.from([]),
  }));
  if (code === null) {
    // The deadline passes once the check child has started.
    vi.mocked(delay).mockImplementation(async () => {
      await vi.waitFor(() => expect(start).toHaveBeenCalled());
    });
    onTestFinished(() => vi.mocked(delay).mockRestore());
  }
  const runner = await startSlotRunner({
    slot: "AGENT",
    slotFolder,
    runsFolder: join(slotFolder, "runs"),
    statusFile: join(slotFolder, "status"),
    childPort: 9,
    importMapHash: "x",
    logger: createLogger("silent"),
    launcher: { handOver: () => Promise.resolve(), start },
    control: {
      serve: () => Promise.reject(new Error("Runner is a control client")),
      send: (request) => {
        requests.push({ ...request, signal: undefined });
        const body = request.path === "/v1/claim" ? { run: claim } : {};
        if (request.path === "/v1/claim") claim = null;
        return Promise.resolve({ status: 200, body });
      },
      fetchBytes: () => Promise.resolve({ status: 200, bytes }),
    },
  });
  onTestFinished(() => runner.stop());

  await runner.retired;
  expect(start).toHaveBeenCalledOnce();
  expect(start.mock.calls[0]![0].SANDBOX_CHECK_PACKAGES).toBe("1");
  expect(requests.filter((request) => request.path !== "/v1/claim")).toEqual(
    report
      ? [{ method: "POST", path: "/v1/run/state", credential: "run-credential", body: report }]
      : [],
  );
});
