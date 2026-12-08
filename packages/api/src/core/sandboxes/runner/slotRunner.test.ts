import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger, type ClaimedRun } from "#test/support";
import { buildDigest, MIGRATION_WITNESS_TTL_MS, SandboxMigrationProofFailed } from "../domain";
import type { ControlRequest } from "../http";
import { startSlotRunner, type SlotRunnerOptions } from "./slotRunner";

vi.mock("node:timers/promises", { spy: true });

const bytes = Buffer.from("Fleet package fixture");
const fleet = {
  moduleId: "acme.fleet",
  version: "0.1.0",
  digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
};
const credential = "run-credential";
const releaseIdentity = "sha256:" + "1".repeat(64);
const databaseUrl = "postgres://sandbox@127.0.0.1/none";
const runId = "00000000-0000-4000-8000-000000000001";
const startFailed = {
  method: "POST",
  path: "/v1/run/state",
  credential,
  body: { state: "FAILED", failure: "START_FAILED" },
};

it.each([
  { ownSite: false, origin: null },
  { ownSite: true, origin: null },
  { ownSite: false, origin: "https://demo.runs.test" },
])(
  "refuses a package claim with ownSite=$ownSite and origin=$origin before requesting secrets",
  async (site) => {
    const { requests, fetchBytes, handOver, start, retired } = await runClaim({
      ...site,
      packages: [fleet],
    });
    await retired;

    expect(requests).toEqual([
      { method: "POST", path: "/v1/claim", credential: "slot-credential" },
      startFailed,
    ]);
    expect(fetchBytes).not.toHaveBeenCalled();
    expect(handOver).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  },
);

it("requests secrets and starts a demo build without its own site", async () => {
  const { requests, start, retired } = await runClaim({
    ownSite: false,
    origin: null,
    packages: [],
  });
  await retired;

  expect(requests).toContainEqual({ method: "GET", path: "/v1/run/secrets", credential });
  expect(start).toHaveBeenCalledTimes(1);
});

it("retires before setting up the slot or claiming a run when already aborted", async () => {
  const { slotFolder, requests, start, retired } = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    { abandon: AbortSignal.abort() },
  );
  await retired;
  expect(await readdir(slotFolder)).toEqual(["slot-credential"]);
  expect(requests).toEqual([]);
  expect(start).not.toHaveBeenCalled();
});

it("refuses a claim for the other slot before launch", async () => {
  const { requests, start, retired } = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    { slot: "PEOPLE" },
  );
  await retired;

  expect(requests).toContainEqual(startFailed);
  expect(start).not.toHaveBeenCalled();
});

it.each([
  { outcome: "acknowledged", verified: true, status: 200, starts: 1 },
  { outcome: "refused", verified: true, status: 401, starts: 0 },
  { outcome: "legacy", verified: false, status: null, starts: 1 },
  { outcome: "incomplete", verified: null, status: null, starts: 0 },
  { outcome: "migration drift", verified: null, status: null, starts: 0 },
])(
  "hands over the run according to its $outcome migration proof",
  async ({ outcome, verified, status, starts }) => {
    const fields = witnessedPackage();
    const proveMigrations = vi.fn(() => {
      if (outcome === "migration drift")
        return Promise.reject(new SandboxMigrationProofFailed("APPLIED_MIGRATION_DIFFERS"));
      return verified === null
        ? Promise.reject(new Error("Fresh package preparation did not finish"))
        : Promise.resolve(verified);
    });
    const received = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<number>();
    const receipt = vi.fn(() => {
      received.resolve();
      return answer.promise;
    });
    const run = await runClaim(fields, { releaseIdentity, proveMigrations, receipt });
    try {
      await Promise.race([received.promise, run.retired]);
      expect(proveMigrations).toHaveBeenCalledExactlyOnceWith(
        [{ ...fleet, bytes }],
        databaseUrl,
        expect.any(AbortSignal),
      );
      if (status !== null) {
        expect(proveMigrations).toHaveBeenCalledBefore(receipt);
        const submission = run.requests.find(({ path }) => path === "/v1/run/migration-witness");
        expect(submission).toMatchObject({
          method: "POST",
          credential,
          body: {
            runId,
            ...fields.migrationWitness,
            releaseIdentity,
            buildDigest: buildDigest({ release: "1.0", releaseIdentity, packages: [fleet.digest] }),
          },
        });
        expect(existsSync(run.folder)).toBe(false);
        expect(run.handOver).not.toHaveBeenCalled();
        expect(run.start).not.toHaveBeenCalled();
      }
      expect(receipt).toHaveBeenCalledTimes(status === null ? 0 : 1);
    } finally {
      answer.resolve(status ?? 401);
      await run.retired;
    }
    expect(run.handOver).toHaveBeenCalledTimes(starts);
    expect(run.start).toHaveBeenCalledTimes(starts);
    if (verified === null) {
      const failure = outcome === "migration drift" ? "APPLIED_MIGRATION_DIFFERS" : "START_FAILED";
      expect(run.requests.filter(({ path }) => path === "/v1/run/state")).toEqual([
        { ...startFailed, body: { state: "FAILED", failure } },
      ]);
    }
  },
);

it("withholds handover when a pending heartbeat reports revocation after a successful receipt", async () => {
  const checking = Promise.withResolvers<void>();
  const revoked = Promise.withResolvers<number>();
  const receipt = vi.fn(() => Promise.resolve(200));
  vi.mocked(delay).mockResolvedValueOnce(undefined);
  const run = await runClaim(witnessedPackage(), {
    releaseIdentity,
    receipt,
    heartbeat: () => {
      checking.resolve();
      return revoked.promise;
    },
    proveMigrations: async (_packages, _databaseUrl, signal) => {
      await checking.promise;
      // Deliver the outstanding live reply when the successful proof begins shutting down.
      signal.addEventListener("abort", () => revoked.resolve(401), { once: true });
      return true;
    },
  });
  onTestFinished(() => revoked.resolve(401));
  await run.retired;
  expect(receipt).toHaveBeenCalledOnce();
  expect(run.handOver).not.toHaveBeenCalled();
  expect(run.start).not.toHaveBeenCalled();
});

it.each(["fetch", "proof", "ACK", "staging expiry", "staging revocation"] as const)(
  "withholds child launch when the live claim is lost during %s",
  async (stage) => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    // Node's native AbortSignal.timeout uses an internal timer outside Vitest's fake clock.
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    onTestFinished(() => timeout.mockRestore());
    const fields = witnessedPackage();
    const remaining = 20_000;
    vi.advanceTimersByTime(MIGRATION_WITNESS_TTL_MS - remaining);
    const proveMigrations = vi.fn(() => {
      if (stage === "proof") vi.advanceTimersByTime(remaining / 2 + 1);
      return Promise.resolve(true);
    });
    const receipt = vi.fn(() => {
      if (stage !== "ACK") return Promise.resolve(200);
      vi.advanceTimersByTime(remaining / 2 + 1);
      return Promise.reject(new Error("Receipt response unavailable"));
    });
    const staged = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    let current = true;
    const heartbeat = vi.fn(() => Promise.resolve(current ? 200 : 401));
    const run = await runClaim(fields, {
      releaseIdentity,
      proveMigrations,
      receipt,
      heartbeat,
      handOver: () => {
        staged.resolve();
        return resume.promise;
      },
      fetchBytes: () => {
        vi.advanceTimersByTime(stage === "fetch" ? remaining + 1 : remaining / 2);
        return Promise.resolve({ status: 200, bytes });
      },
    });
    await Promise.race([staged.promise, run.retired]);
    if (stage === "staging expiry") vi.advanceTimersByTime(remaining / 2);
    if (stage === "staging revocation") current = false;
    resume.resolve();
    await run.retired;
    const staging = stage === "staging expiry" || stage === "staging revocation";
    if (staging) expect(receipt).toHaveBeenCalledBefore(run.handOver);
    expect(proveMigrations).toHaveBeenCalledTimes(stage === "fetch" ? 0 : 1);
    expect(receipt).toHaveBeenCalledTimes(stage === "ACK" || staging ? 1 : 0);
    expect(run.handOver).toHaveBeenCalledTimes(staging ? 1 : 0);
    expect(run.start).not.toHaveBeenCalled();
    if (stage === "staging revocation") expect(heartbeat).toHaveLastResolvedWith(401);
    expect(run.requests).toContainEqual(startFailed);
    expect(existsSync(run.folder)).toBe(false);
  },
);

function witnessedPackage() {
  return {
    ownSite: true,
    origin: "https://demo.runs.test",
    packages: [fleet],
    migrationWitness: {
      preparationGeneration: "00000000-0000-4000-8000-000000000002",
      launchGeneration: "2".repeat(64),
    },
    migrationWitnessExpiresAt: Date.now() + MIGRATION_WITNESS_TTL_MS,
  };
}

async function runClaim(
  fields: Pick<ClaimedRun, "ownSite" | "origin" | "packages" | "migrationWitness">,
  options: Pick<SlotRunnerOptions, "releaseIdentity" | "proveMigrations"> & {
    slot?: ClaimedRun["slot"];
    abandon?: AbortSignal;
    receipt?: () => Promise<number>;
    heartbeat?: () => Promise<number>;
    handOver?: () => Promise<void>;
    fetchBytes?: () => Promise<{ status: number; bytes: Buffer }>;
  } = {},
) {
  const slotFolder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  let claim: ClaimedRun | null = {
    slot: options.slot ?? "AGENT",
    ...fields,
    id: runId,
    sandboxId: "sandbox",
    name: "Demo",
    credential,
    build: {
      release: "1.0",
      releaseIdentity: options.releaseIdentity,
      packages: fields.packages.map((pkg) => pkg.digest),
    },
  };
  const requests: ControlRequest[] = [];
  const fetchBytes = vi.fn(options.fetchBytes ?? (() => Promise.resolve({ status: 200, bytes })));
  const handOver = vi.fn(options.handOver ?? (() => Promise.resolve()));
  const start = vi.fn(() => ({
    pid: 1,
    exited: Promise.resolve({ code: 1, signal: null }),
    stdout: Readable.from([]),
    stderr: Readable.from([]),
  }));
  const runnerOptions: SlotRunnerOptions = {
    slot: "AGENT",
    slotFolder,
    runsFolder: join(slotFolder, "runs"),
    statusFile: join(slotFolder, "status"),
    childPort: 9,
    importMapHash: "x",
    logger: createLogger("silent"),
    launcher: { handOver, start },
    releaseIdentity: options.releaseIdentity,
    proveMigrations: options.proveMigrations,
    control: {
      serve: () => Promise.reject(new Error("Runner is a control client")),
      send: async (request) => {
        const wire = { ...request };
        delete wire.signal;
        requests.push(wire);
        if (request.path === "/v1/claim") {
          const body = { run: claim };
          claim = null;
          return { status: 200, body };
        }
        if (request.method === "GET" && request.path === "/v1/run") {
          const status =
            request.credential === credential ? ((await options.heartbeat?.()) ?? 200) : 401;
          return { status, body: status === 200 ? { state: "RELEASING" } : {} };
        }
        if (request.path === "/v1/run/migration-witness" && options.receipt) {
          return { status: await options.receipt(), body: {} };
        }
        const body = request.path === "/v1/run/secrets" ? { databaseUrl, sandboxKey: "key" } : {};
        return { status: 200, body };
      },
      fetchBytes,
    },
  };
  const runner = await startSlotRunner(runnerOptions, options.abandon);
  onTestFinished(() => runner.stop());
  const folder = join(slotFolder, "runs", runId);
  return { slotFolder, requests, fetchBytes, handOver, start, retired: runner.retired, folder };
}
