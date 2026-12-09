import { EventEmitter, once } from "node:events";
import { Agent, type RequestOptions } from "node:http";
import type { TLSSocket } from "node:tls";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@getbroccoli/sdk";

import type { SandboxSlot } from "../domain";
import { controlRequests, type ControlTransport, SEND_TIMEOUT_MS } from "./controlTransport";
import { sessionHttpServer } from "./sessionHttpServer";
import { SLOT_CONTROL_ALPN, SLOT_CONTROL_SESSIONS, type SlotSessionDial } from "./slotSessionTls";

/** Live keeps independent control sessions open to the slot over which the runner calls it. */
export function liveSessionControlTransport({
  dial,
  slot,
  logger,
}: {
  dial: SlotSessionDial;
  slot: SandboxSlot;
  logger: Logger;
}): Pick<ControlTransport, "serve"> {
  return {
    serve(handler) {
      const { server, close } = sessionHttpServer(handler);
      const stop = new AbortController();
      const keepers = Array.from({ length: SLOT_CONTROL_SESSIONS }, () =>
        keepControlSession({ dial, slot, logger, stop: stop.signal }, (socket) =>
          server.emit("connection", socket),
        ),
      );
      return Promise.resolve({
        async close() {
          stop.abort();
          await Promise.all(keepers);
          await close();
        },
      });
    },
  };
}

/** The runner sends control requests only through sockets already authenticated by its listener. */
export function runnerSessionControlTransport(): Pick<ControlTransport, "send" | "fetchBytes"> & {
  accept(socket: TLSSocket): boolean;
} {
  const agent = new Agent({ keepAlive: true, maxSockets: SLOT_CONTROL_SESSIONS });
  const sessions = new Map<number, { socket: TLSSocket; available: boolean }>();
  const availability = new EventEmitter().setMaxListeners(32);
  // Each key lets the agent reuse only the socket that was reserved for this request.
  agent.createConnection = (options) => {
    const socket = sessions.get(Number(options.port))?.socket;
    if (!socket || socket.destroyed) throw new Error("Sandbox control session closed");
    return socket;
  };
  agent.on("free", (socket: TLSSocket) => {
    const session = [...sessions.values()].find((session) => session.socket === socket);
    if (session && !socket.destroyed) {
      session.available = true;
      availability.emit("available");
    }
  });
  const connection = async (given?: AbortSignal): Promise<RequestOptions> => {
    const signal = given ?? AbortSignal.timeout(SEND_TIMEOUT_MS);
    while (true) {
      signal.throwIfAborted();
      for (const [port, session] of sessions) {
        if (session.available && !session.socket.destroyed) {
          session.available = false;
          return { port, agent, signal };
        }
      }
      await once(availability, "available", { signal });
    }
  };
  return {
    ...controlRequests(connection),
    accept(socket) {
      for (let port = 1; port <= SLOT_CONTROL_SESSIONS; port++) {
        if (sessions.has(port)) continue;
        sessions.set(port, { socket, available: true });
        socket.once("close", () => sessions.delete(port));
        // Read the session while it waits, so live's end frees it and nothing it sent then is
        // taken for the answer to a later request.
        socket.resume();
        availability.emit("available");
        return true;
      }
      return false;
    },
  };
}

const INITIAL_BACKOFF_MS = 200;
const MAX_BACKOFF_MS = 5_000;

async function keepControlSession(
  {
    dial,
    slot,
    logger,
    stop,
  }: { dial: SlotSessionDial; slot: SandboxSlot; logger: Logger; stop: AbortSignal },
  accept: (socket: TLSSocket) => void,
): Promise<void> {
  let backoff = INITIAL_BACKOFF_MS;
  while (!stop.aborted) {
    let socket: TLSSocket | undefined;
    let opened = 0;
    try {
      socket = await dial(SLOT_CONTROL_ALPN, stop);
      stop.throwIfAborted();
      opened = Date.now();
      accept(socket);
      await once(socket, "close", { signal: stop });
    } catch (error) {
      // Live ending an idle session itself is no disconnect; only a failed dial is.
      if (!stop.aborted && socket === undefined && backoff === INITIAL_BACKOFF_MS) {
        const { code, name } = error as NodeJS.ErrnoException;
        logger.warn(
          { slot, outcome: "CONTROL_DISCONNECTED", code: code ?? name },
          "Sandbox control session disconnected",
        );
      }
    } finally {
      socket?.destroy();
    }
    // A session that closes at once, such as one the runner refuses, counts as a failed dial.
    const lasted = socket !== undefined && Date.now() - opened >= MAX_BACKOFF_MS;
    backoff = lasted ? INITIAL_BACKOFF_MS : Math.min(backoff * 2, MAX_BACKOFF_MS);
    await delay(backoff, undefined, { signal: stop, ref: false }).catch(() => {});
  }
}
