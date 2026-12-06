import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, it, onTestFinished, vi } from "vitest";
import { createLogger, type ClaimedRun } from "#test/support";
import type { ControlRequest } from "../http";
import { startSlotRunner } from "./slotRunner";

const fleet = { moduleId: "acme.fleet", version: "0.1.0", digest: "sha256:" + "a".repeat(64) };
const credential = "run-credential";

it.each([
  { ownSite: false, origin: null },
  { ownSite: true, origin: null },
  { ownSite: false, origin: "https://demo.runs.test" },
])(
  "refuses a package claim with ownSite=$ownSite and origin=$origin before requesting secrets",
  async (site) => {
    const { requests, fetchBytes, handOver, start } = await runClaim({
      ...site,
      packages: [fleet],
    });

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
  const { requests, start } = await runClaim({ ownSite: false, origin: null, packages: [] });

  expect(requests).toContainEqual({ method: "GET", path: "/v1/run/secrets", credential });
  expect(start).toHaveBeenCalledTimes(1);
});

it("refuses a claim for the other slot before launch", async () => {
  const { requests, start } = await runClaim(
    { ownSite: false, origin: null, packages: [] },
    "PEOPLE",
  );

  expect(requests).toContainEqual({
    method: "POST",
    path: "/v1/run/state",
    credential,
    body: { state: "FAILED", failure: "START_FAILED" },
  });
  expect(start).not.toHaveBeenCalled();
});

async function runClaim(
  fields: Pick<ClaimedRun, "ownSite" | "origin" | "packages">,
  slot: ClaimedRun["slot"] = "AGENT",
) {
  const slotFolder = await mkdtemp(join(tmpdir(), "broccoli-runner-"));
  onTestFinished(() => rm(slotFolder, { recursive: true, force: true }));
  await writeFile(join(slotFolder, "slot-credential"), "slot-credential", { mode: 0o600 });
  const run: ClaimedRun = {
    slot,
    ...fields,
    id: "run",
    sandboxId: "sandbox",
    name: "Demo",
    credential,
    build: { release: "1.0", packages: fields.packages.map((pkg) => pkg.digest) },
  };
  const requests: ControlRequest[] = [];
  let claim: ClaimedRun | null = run;
  const fetchBytes = vi.fn(() => Promise.reject(new Error("No package bytes available")));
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
    control: {
      serve: () => Promise.reject(new Error("Runner is a control client")),
      send: (request) => {
        requests.push(request);
        if (request.path === "/v1/claim") {
          const body = { run: claim };
          claim = null;
          return Promise.resolve({ status: 200, body });
        }
        const body =
          request.path === "/v1/run/secrets"
            ? { databaseUrl: "postgres://sandbox@127.0.0.1/none", sandboxKey: "key" }
            : {};
        return Promise.resolve({ status: 200, body });
      },
      fetchBytes,
    },
  });
  onTestFinished(() => runner.stop());
  await runner.retired;
  return { requests, fetchBytes, handOver, start };
}
