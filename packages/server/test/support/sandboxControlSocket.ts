import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { onTestFinished, vi } from "vitest";
import {
  createSlotControlService,
  startSlotControl,
  unixSocketControlTransport,
  type ClaimedRun,
  type SandboxLive,
} from "@getbroccoli/api/testing";
import { tempSandboxFolder } from "./sandboxHost";

export async function sandboxControlSocket(
  live: SandboxLive,
  folder?: string,
  dedicated = false,
  slot: "AGENT" | "PEOPLE" = "AGENT",
) {
  const slotFolder = folder ?? (await tempSandboxFolder());
  const socketPath = join(slotFolder, "control.sock");
  const keyFile = join(slotFolder, "slot-credential");
  const transport = unixSocketControlTransport(socketPath);
  const control = dedicated
    ? createSlotControlService({
        ...live.dependencies,
        runHosts: {
          liveUrl: "https://live.test",
          runUrl: "https://*.runs.test",
          sharedSite: false,
          sites: {
            parse: (host) => ({
              domain: host,
              publicSuffix: host.endsWith(".runs.test") ? "runs.test" : "test",
              isPrivate: host.endsWith(".runs.test"),
            }),
          },
        },
      })
    : live.control;
  const onContact: () => void = vi.fn();
  const serve = () =>
    startSlotControl({
      transport,
      control,
      slot,
      onContact,
      readSlotCredential: async () =>
        readFile(keyFile, "utf8")
          .then((key) => key.trim())
          .catch((err: NodeJS.ErrnoException) => {
            if (err.code === "ENOENT") return null;
            throw err;
          }),
    });
  let server: Awaited<ReturnType<typeof serve>> | undefined = await serve();
  async function close() {
    const open = server;
    server = undefined;
    await open?.close();
  }
  onTestFinished(close);
  return {
    transport,
    onContact,
    socketPath,
    slotFolder,
    close,
    restart: async () => {
      server = await serve();
    },
    createSlotCredential: async () => {
      const key = randomBytes(32).toString("base64url");
      await writeFile(keyFile, key, { mode: 0o640 });
      return key;
    },
    claim: async (credential: string) => {
      const response = await transport.send({ path: "/v1/claim", method: "POST", credential });
      if (response.status !== 200) throw new Error(`Claim returned ${response.status}`);
      return (response.body as { run: ClaimedRun | null }).run;
    },
  };
}
