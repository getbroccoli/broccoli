import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger, type ClaimedRun } from "#test/support";
import { buildDigest } from "../domain";
import type { ControlRequest } from "../http";
import { startSlotRunner, type SlotRunnerOptions } from "./slotRunner";

const bytes = Buffer.from("Fleet package fixture");
const fleet = {
  moduleId: "acme.fleet",
  version: "0.1.0",
  digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
};
const credential = "run-credential";
const databaseUrl = "postgres://sandbox@127.0.0.1/none";
const runId = "00000000-0000-4000-8000-000000000001";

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
      {
        method: "POST",
        path: "/v1/run/state",
        credential,
        body: { state: "FAILED", failure: "START_FAILED" },
      },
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

it("refuses a claim for the other slot before launch", async () => {
  const { requests, start, retired } = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    { slot: "PEOPLE" },
  );
  await retired;

  expect(requests).toContainEqual({
    method: "POST",
    path: "/v1/run/state",
    credential,
    body: { state: "FAILED", failure: "START_FAILED" },
  });
  expect(start).not.toHaveBeenCalled();
});

it.each([
  { outcome: "acknowledged", verified: true, status: 200, starts: 1 },
  { outcome: "refused", verified: true, status: 401, starts: 0 },
  { outcome: "legacy", verified: false, status: null, starts: 1 },
  { outcome: "incomplete", verified: null, status: null, starts: 0 },
])(
  "hands over the run according to its $outcome migration proof",
  async ({ verified, status, starts }) => {
    const releaseIdentity = "sha256:" + "1".repeat(64);
    const migrationWitness = {
      preparationGeneration: "00000000-0000-4000-8000-000000000002",
      launchGeneration: "2".repeat(64),
    };
    const proveMigrations = vi.fn(() =>
      verified === null
        ? Promise.reject(new Error("Fresh package preparation did not finish"))
        : Promise.resolve(verified),
    );
    const received = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<number>();
    const receipt = vi.fn(() => {
      received.resolve();
      return answer.promise;
    });
    const run = await runClaim(
      { ownSite: true, origin: "https://demo.runs.test", packages: [fleet], migrationWitness },
      { releaseIdentity, proveMigrations, receipt },
    );
    try {
      await Promise.race([received.promise, run.retired]);
      expect(proveMigrations).toHaveBeenCalledExactlyOnceWith(
        [{ ...fleet, bytes }],
        databaseUrl,
        expect.any(AbortSignal),
      );
      if (status !== null) {
        expect(proveMigrations).toHaveBeenCalledBefore(receipt);
        expect(
          run.requests.filter(({ path }) => path === "/v1/run/migration-witness"),
        ).toMatchObject([
          {
            method: "POST",
            path: "/v1/run/migration-witness",
            credential,
            body: {
              runId,
              ...migrationWitness,
              releaseIdentity,
              buildDigest: buildDigest({
                release: "1.0",
                releaseIdentity,
                packages: [fleet.digest],
              }),
            },
          },
        ]);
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
  },
);

async function runClaim(
  fields: Pick<ClaimedRun, "ownSite" | "origin" | "packages" | "migrationWitness">,
  options: Pick<SlotRunnerOptions, "releaseIdentity" | "proveMigrations"> & {
    slot?: ClaimedRun["slot"];
    receipt?: () => Promise<number>;
  } = {},
) {
  const slotFolder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  const run: ClaimedRun = {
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
  let claim: ClaimedRun | null = run;
  const fetchBytes = vi.fn(() => Promise.resolve({ status: 200, bytes }));
  const handOver = vi.fn(() => Promise.resolve());
  const start = vi.fn(() => ({
    pid: 1,
    exited: Promise.resolve({ code: 1, signal: null }),
    stdout: Readable.from([]),
    stderr: Readable.from([]),
  }));
  const runner = await startSlotRunner({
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
      send: (request) => {
        requests.push(request);
        if (request.path === "/v1/claim") {
          const body = { run: claim };
          claim = null;
          return Promise.resolve({ status: 200, body });
        }
        if (request.path === "/v1/run/migration-witness" && options.receipt) {
          return options.receipt().then((status) => ({ status, body: {} }));
        }
        const body = request.path === "/v1/run/secrets" ? { databaseUrl, sandboxKey: "key" } : {};
        return Promise.resolve({ status: 200, body });
      },
      fetchBytes,
    },
  });
  onTestFinished(() => runner.stop());
  return {
    requests,
    fetchBytes,
    handOver,
    start,
    retired: runner.retired,
    folder: join(slotFolder, "runs", runId),
  };
}
