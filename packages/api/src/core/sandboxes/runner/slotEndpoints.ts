import { chmod, chown, mkdir, readdir, rm } from "node:fs/promises";
import { isIP } from "node:net";
import { join } from "node:path";
import type { TLSSocket } from "node:tls";

import {
  listenForSlotSessions,
  runnerSessionControlTransport,
  SLOT_BROWSER_PORT,
  SLOT_CONTROL_ALPN,
} from "../http";
import { startChildIngress } from "./childIngress";
import {
  MANAGED_RUNNER_FOLDER,
  MANAGED_RUNS_FOLDER,
  ManagedCleanupFailed,
  sweepManagedResidue,
} from "./managedResidue";
import { startRunReadout } from "./runReadout";
import { ensureSlotCredential, readSlotCredential, writeStatus } from "./slotFiles";
import type { SlotRunnerOptions } from "./slotRunner";

/** No listener starts until the slot can safely accept a run. */
export async function startSlotEndpoints(options: SlotRunnerOptions) {
  const { managed, slotFolder, childPort, socketGroup, logger } = options;
  await prepareSlot(options);
  const endedLogsFolder = endedLogsFolderOf(options);
  const ingress = await startChildIngress({
    ...(managed ? { port: SLOT_BROWSER_PORT } : { socketPath: join(slotFolder, "ingress.sock") }),
    childPort,
    socketGroup,
  });
  const readout = await startRunReadout({
    socketPath: managed ? undefined : join(slotFolder, "readout.sock"),
    archiveFolder: endedLogsFolder,
    readSlotCredential: (signal) => readSlotCredential(slotFolder, signal),
    socketGroup,
    logger,
  }).catch(async (error: unknown) => {
    await ingress.stop();
    throw error;
  });
  try {
    const managedControl = managed && (await startManagedControl(options, readout.accept));
    let stopping: Promise<void> | undefined;
    return {
      control: managedControl?.control ?? options.control!,
      ingress,
      readout,
      endedLogsFolder,
      stop: () =>
        (stopping ??= Promise.all([
          managedControl?.sessions.close(),
          ingress.stop(),
          readout.stop(),
        ]).then(() => {})),
    };
  } catch (error) {
    await Promise.all([ingress.stop(), readout.stop()]);
    throw error;
  }
}

/**
 * Where the runner keeps each ended run's log page, on a mount it retains: the slot's own folder,
 * whose volume survives a restart, or the managed runner's folder, which its sweep leaves alone.
 */
function endedLogsFolderOf({ managed, slotFolder }: SlotRunnerOptions): string {
  return managed ? join(MANAGED_RUNNER_FOLDER, "ended-logs") : join(slotFolder, "ended-logs");
}

async function prepareSlot({
  managed,
  slot,
  slotFolder,
  runsFolder,
  statusFile,
  socketGroup,
  logger,
}: SlotRunnerOptions) {
  if (!managed) {
    await mkdir(runsFolder, { recursive: true, mode: 0o711 });
    const leftovers = await readdir(runsFolder);
    for (const name of leftovers)
      await rm(join(runsFolder, name), { recursive: true, force: true });
    logger.info({ count: leftovers.length }, "Sandbox leftovers swept");
    await ensureSlotCredential(slotFolder, socketGroup);
    return;
  }
  if (!isIP(managed.databaseHost) || managed.databaseHost.includes("%")) {
    throw new Error("Invalid managed sandbox runner configuration");
  }
  try {
    await ownManagedRunnerFolders();
    await sweepManagedResidue(managed.cleanupCommand);
  } catch (error) {
    const root = error instanceof ManagedCleanupFailed ? error.root : "runner";
    logger.error({ slot, outcome: "CLEANUP_FAILED", root }, "Sandbox residue cleanup failed");
    await writeStatus(statusFile, new Date(0)).catch(() => {
      logger.error(
        { slot, outcome: "UNHEALTHY_STATUS_FAILED", root: "runner" },
        "Sandbox health could not be written",
      );
    });
    throw error;
  }
  await writeStatus(statusFile, new Date(0));
  if (!(await readSlotCredential(slotFolder))) throw new Error("The slot has no credential");
}

/** Root owns the runner's folders, 0711: a sandbox uid traverses them but writes only its own run. */
async function ownManagedRunnerFolders(): Promise<void> {
  for (const folder of [MANAGED_RUNNER_FOLDER, MANAGED_RUNS_FOLDER]) {
    await chown(folder, 0, 0);
    await chmod(folder, 0o711);
  }
}

const MAX_ACTIVE_READOUTS = 16;

async function startManagedControl(
  { slot, slotFolder, logger }: SlotRunnerOptions,
  acceptReadout: (socket: TLSSocket) => void,
) {
  const control = runnerSessionControlTransport();
  const readouts = new Set<TLSSocket>();
  const sessions = await listenForSlotSessions({
    slot,
    tlsFolder: slotFolder,
    logger,
    accept(purpose, socket) {
      if (purpose === SLOT_CONTROL_ALPN) {
        if (control.accept(socket)) return;
      } else if (readouts.size < MAX_ACTIVE_READOUTS) {
        readouts.add(socket);
        socket.once("close", () => readouts.delete(socket));
        acceptReadout(socket);
        return;
      }
      logger.warn({ slot, outcome: "SESSION_LIMIT" }, "Sandbox session refused");
      socket.destroy();
    },
  });
  return { control, sessions };
}
