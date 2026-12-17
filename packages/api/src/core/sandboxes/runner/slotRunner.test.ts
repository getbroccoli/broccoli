/* eslint-disable max-lines -- Keep the runner cases on the shared claim fixture. */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger, startSimpleHttpServer, type ClaimedRun } from "#test/support";
// eslint-disable-next-line boundaries/dependencies -- Exercise the warnings that application startup gives the runner.
import { appMenuWarnings } from "../../appPages";
import { unixSocketReadoutTransport } from "../adapters";
import {
  buildDigest,
  MIGRATION_WITNESS_TTL_MS,
  runnerLogPageSchema,
  SandboxMigrationProofFailed,
} from "../domain";
import type { ControlRequest } from "../http";
import type { ChildExit, ChildLauncher } from "./childLauncher";
import { createLogBuffer } from "./logBuffer";
import { closeRun } from "./runSupervision";
import { recordReleaseStep } from "./releaseStepFile";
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
const demoRun: ClaimedRun = {
  id: runId,
  sandboxId: "sandbox",
  name: "Demo",
  slot: "AGENT",
  purpose: "SERVE",
  appliedPackageJournalsAllowed: false,
  credential,
  ownSite: false,
  origin: null,
  build: { release: "1.0", packages: [] },
  packages: [],
};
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
        false,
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

it("reports combined app menu warnings on a ready run", async () => {
  const expectedWarnings = [
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme.issues", path: "/issues" },
    { code: "APP_MENU_ICON_REPEATED", moduleId: "acme.issues", path: "/issues" },
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme.fleet", path: "/fleet" },
    { code: "APP_MENU_ICON_REPEATED", moduleId: "acme.fleet", path: "/fleet" },
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme.notes", path: "/notes" },
    { code: "APP_MENU_ICON_MISSING", moduleId: "acme.notes", path: "/notes" },
    { code: "APP_MENU_LABEL_REPEATED", moduleId: "acme/expenses", path: "/expenses" },
    { code: "APP_MENU_ICON_MISSING", moduleId: "acme/expenses", path: "/expenses" },
  ];
  const warnings = appMenuWarnings([
    {
      label: " Issues  board ",
      position: 1,
      section: "MAIN",
      moduleId: "acme.issues",
      path: "/issues",
      icon: "receipt",
    },
    {
      label: "issues board",
      position: 2,
      section: "MAIN",
      moduleId: "acme.fleet",
      path: "/fleet",
      icon: "receipt",
    },
    { label: "Notes", position: 3, section: "MAIN", moduleId: "acme.notes", path: "/notes" },
    { label: "Notes", position: 4, section: "MAIN", moduleId: "acme/expenses", path: "/expenses" },
  ]);
  const readyFile = Promise.withResolvers<void>();
  const child = await startSimpleHttpServer((_req, res) => {
    void readyFile.promise.then(() => res.writeHead(200).end());
  });
  onTestFinished(() => child.stop());
  const reports = Promise.withResolvers<unknown>();
  const exited = Promise.withResolvers<ChildExit>();
  const run = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    {
      childPort: Number(new URL(child.url).port),
      child: (_env, folder) => {
        void recordReleaseStep(
          folder,
          Promise.resolve([{ journal: "core", applied: 2 }]),
          createLogger("silent"),
          warnings,
        ).then(readyFile.resolve, readyFile.reject);
        return {
          pid: 1,
          exited: exited.promise,
          stdout: Readable.from([]),
          stderr: Readable.from([]),
        };
      },
      readyReported: reports.resolve,
    },
  );

  try {
    const report = await Promise.race([reports.promise, run.retired]);
    expect(report).toMatchObject({ state: "READY", warnings: expectedWarnings });
    const readout = slotReadout(run.slotFolder);
    const path = `/v1/runs/${runId}/logs`;
    for (const filter of ["minLevel=warn", "module=acme.notes"]) {
      const page = await readout.get(path + "?" + filter);
      expect(page.status).toBe(200);
      const { entries } = runnerLogPageSchema.parse(page.body);
      expect
        .soft(
          entries.some(({ text }) => text.includes("APP_MENU_ICON_MISSING")),
          filter,
        )
        .toBe(true);
    }
  } finally {
    exited.resolve({ code: 0, signal: null });
    await run.retired;
  }
});

it("retains a failed child's readout across a runner restart", async () => {
  const run = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    {
      child: () => ({
        pid: 1,
        exited: Promise.resolve({ code: 1, signal: null }),
        stdout: Readable.from([Buffer.from("startup detail\nfinal partial line")]),
        stderr: Readable.from([]),
      }),
    },
  );
  await run.retired;
  await runClaim(null, { slotFolder: run.slotFolder });
  const readout = slotReadout(run.slotFolder);

  expect(await readout.get(`/v1/runs/${runId}/ended-logs`)).toEqual({
    status: 200,
    body: {
      entries: [
        expect.objectContaining({ text: "startup detail" }),
        expect.objectContaining({ text: "final partial line" }),
      ],
      evicted: 0,
      nextBefore: null,
    },
  });
});

it("keeps the failed start report's menu warning in the retired run's readout", async () => {
  const run = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    {
      child: (_env, folder) => ({
        pid: 1,
        exited: recordReleaseStep(folder, Promise.resolve([]), createLogger("silent"), [
          { code: "APP_MENU_ICON_MISSING", moduleId: "acme.notes", path: "/notes" },
        ]).then(() => ({ code: 1, signal: null })),
        stdout: Readable.from([]),
        stderr: Readable.from([]),
      }),
    },
  );
  await run.retired;
  await runClaim(null, { slotFolder: run.slotFolder });

  const page = await slotReadout(run.slotFolder).get(
    `/v1/runs/${runId}/ended-logs?module=acme.notes`,
  );
  expect(page).toMatchObject({
    status: 200,
    body: { entries: [{ text: expect.stringContaining("APP_MENU_ICON_MISSING") as string }] },
  });
});

it.each(["staging", "serving"])(
  "keeps the package check's diagnostics when %s the same run fails",
  async (phase) => {
    const fields = { ownSite: true, origin: "https://demo.runs.test", packages: [fleet] };
    const check = await runClaim(fields, {
      purpose: "CHECK_PACKAGES",
      child: () => ({
        pid: 1,
        exited: Promise.resolve({ code: 0, signal: null }),
        stdout: Readable.from([Buffer.from("package checked\n")]),
        stderr: Readable.from([]),
      }),
    });
    await check.retired;
    expect(check.requests).toContainEqual({ ...startFailed, body: { state: "PACKAGES_CHECKED" } });

    const serve = await runClaim(fields, {
      slotFolder: check.slotFolder,
      ...(phase === "staging" && { handOver: () => Promise.reject(new Error("Staging failed")) }),
      child: () => ({
        pid: 1,
        exited: Promise.resolve({ code: 1, signal: null }),
        stdout: Readable.from([Buffer.from("serving failed\n")]),
        stderr: Readable.from([]),
      }),
    });
    await serve.retired;
    expect(serve.requests).toContainEqual(startFailed);
    expect(serve.start).toHaveBeenCalledTimes(phase === "staging" ? 0 : 1);

    await runClaim(null, { slotFolder: check.slotFolder });
    expect(await slotReadout(check.slotFolder).get(`/v1/runs/${runId}/ended-logs`)).toMatchObject({
      status: 200,
      body: {
        entries: [
          { seq: 1, text: "package checked" },
          ...(phase === "serving" ? [{ seq: 2, text: "serving failed" }] : []),
        ],
      },
    });
  },
);

it("stops serving an exited run while its output is still draining", async () => {
  const folder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const stdout = new PassThrough();
  stdout.resume();
  const exit = { code: 0, signal: null };
  let serving = true;
  const closing = closeRun(demoRun, {
    end: "exited",
    exit,
    ready: true,
    child: { pid: 1, exited: Promise.resolve(exit), stdout, stderr: stdout },
    logs: createLogBuffer(),
    archiveFolder: folder,
    releaseStep: () => Promise.resolve({}),
    logger: createLogger("silent"),
    send: () => Promise.resolve(null),
    abandoned: () => false,
    stopServing: () => {
      serving = false;
    },
  });

  try {
    expect(serving).toBe(false);
  } finally {
    stdout.end();
    await closing;
  }
});

function slotReadout(slotFolder: string) {
  return unixSocketReadoutTransport(join(slotFolder, "readout.sock"), () =>
    Promise.resolve("slot-credential"),
  );
}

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
  fields: Pick<ClaimedRun, "ownSite" | "origin" | "packages" | "migrationWitness"> | null,
  options: Pick<SlotRunnerOptions, "releaseIdentity" | "proveMigrations"> & {
    slot?: ClaimedRun["slot"];
    purpose?: ClaimedRun["purpose"];
    receipt?: () => Promise<number>;
    heartbeat?: () => Promise<number>;
    handOver?: () => Promise<void>;
    fetchBytes?: () => Promise<{ status: number; bytes: Buffer }>;
    slotFolder?: string;
    childPort?: number;
    child?: ChildLauncher["start"];
    readyReported?: (report: unknown) => void;
  } = {},
) {
  const slotFolder = options.slotFolder ?? (await mkdtemp(join(tmpdir(), "broccoli-runner-")));
  if (!options.slotFolder) onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  let claim: ClaimedRun | null = fields && {
    ...demoRun,
    ...fields,
    slot: options.slot ?? demoRun.slot,
    purpose: options.purpose ?? demoRun.purpose,
    build: {
      release: "1.0",
      releaseIdentity: options.releaseIdentity,
      packages: fields.packages.map((pkg) => pkg.digest),
    },
  };
  let state = "RELEASING";
  const requests: ControlRequest[] = [];
  const fetchBytes = vi.fn(options.fetchBytes ?? (() => Promise.resolve({ status: 200, bytes })));
  const handOver = vi.fn(options.handOver ?? (() => Promise.resolve()));
  const start = vi.fn(
    options.child ??
      (() => ({
        pid: 1,
        exited: Promise.resolve({ code: 1, signal: null }),
        stdout: Readable.from([]),
        stderr: Readable.from([]),
      })),
  );
  const runner = await startSlotRunner({
    slot: "AGENT",
    slotFolder,
    runsFolder: join(slotFolder, "runs"),
    statusFile: join(slotFolder, "status"),
    childPort: options.childPort ?? 9,
    importMapHash: "x",
    logger: createLogger("silent"),
    launcher: { handOver, start },
    releaseIdentity: options.releaseIdentity,
    proveMigrations: options.proveMigrations,
    control: {
      serve: () => Promise.reject(new Error("Runner is a control client")),
      send: async (request) => {
        requests.push({ ...request, signal: undefined });
        if (request.path === "/v1/claim") {
          const body = { run: claim };
          claim = null;
          return { status: 200, body };
        }
        if (request.method === "GET" && request.path === "/v1/run") {
          const status =
            request.credential === credential ? ((await options.heartbeat?.()) ?? 200) : 401;
          return { status, body: status === 200 ? { state } : {} };
        }
        if (request.path === "/v1/run/migration-witness" && options.receipt)
          return { status: await options.receipt(), body: {} };
        if (
          request.path === "/v1/run/state" &&
          (request.body as { state: string }).state === "READY"
        ) {
          state = "READY";
          options.readyReported?.(request.body);
        }
        const body = request.path === "/v1/run/secrets" ? { databaseUrl, sandboxKey: "key" } : {};
        return { status: 200, body };
      },
      fetchBytes,
    },
  });
  onTestFinished(() => runner.stop());
  const folder = join(slotFolder, "runs", runId);
  return { requests, fetchBytes, handOver, start, retired: runner.retired, folder, slotFolder };
}
