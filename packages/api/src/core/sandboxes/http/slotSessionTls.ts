import { constants, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer as createTcpServer, type Server as TcpServer, type Socket } from "node:net";
import { join } from "node:path";
import { connect, createServer, type PeerCertificate, type TLSSocket } from "node:tls";
import type { Logger } from "@getbroccoli/sdk";

import { SLOT_NAMES, type SandboxSlot } from "../domain";
import { listenOnSlot } from "../helpers";

export const SLOT_SESSION_PORT = 3400;
export const SLOT_BROWSER_PORT = 3300;
export const SLOT_CONTROL_SESSIONS = 3;
export const SLOT_CONTROL_ALPN = "broccoli-slot-control/1";
export const SLOT_READOUT_ALPN = "broccoli-slot-readout/1";

export type SlotSessionPurpose = typeof SLOT_CONTROL_ALPN | typeof SLOT_READOUT_ALPN;
export type SlotSessionDial = (
  purpose: SlotSessionPurpose,
  signal: AbortSignal,
) => Promise<TLSSocket>;

interface SessionIdentity {
  slot: SandboxSlot;
  tlsFolder: string;
}

const HANDSHAKE_MS = 2_000;
const MAX_PENDING_HANDSHAKES = 4;
const tlsPolicy = {
  minVersion: "TLSv1.3",
  rejectUnauthorized: true,
  secureOptions: constants.SSL_OP_NO_TICKET,
} as const;

/** Live opens a fresh mutual-TLS connection bound to the slot and the requested purpose. */
export function slotSessionDialer({
  slot,
  tlsFolder,
  host,
  port = SLOT_SESSION_PORT,
}: SessionIdentity & { host: string; port?: number }): SlotSessionDial {
  return async (purpose, signal) => {
    signal.throwIfAborted();
    const handshake = AbortSignal.any([signal, AbortSignal.timeout(HANDSHAKE_MS)]);
    const { credentials, matchesPeer } = await slotIdentity(tlsFolder, slot, "runner", handshake);
    handshake.throwIfAborted();
    const socket = connect({
      ...tlsPolicy,
      ...credentials,
      host,
      port,
      ALPNProtocols: [purpose],
      checkServerIdentity: (_hostname, peer) =>
        matchesPeer(peer) ? undefined : new Error("Sandbox runner identity refused"),
    });
    try {
      await once(socket, "secureConnect", { signal: handshake });
      handshake.throwIfAborted();
      if (!socket.authorized || socket.isSessionReused() || socket.alpnProtocol !== purpose) {
        throw new Error("Sandbox runner session refused");
      }
      // The HTTP owner observes errors once attached, including errors between TLS and HTTP setup.
      socket.on("error", () => socket.destroy());
      return socket;
    } catch (error) {
      socket.destroy();
      throw error;
    }
  };
}

/** The runner accepts a bounded handshake before it gives a peer's socket to HTTP. */
export async function listenForSlotSessions({
  slot,
  tlsFolder,
  accept,
  logger,
  port = SLOT_SESSION_PORT,
  host,
}: SessionIdentity & {
  accept: (purpose: SlotSessionPurpose, socket: TLSSocket) => void;
  logger: Logger;
  port?: number;
  host?: string;
}): Promise<{ port: number; close(): Promise<void> }> {
  const { credentials, matchesPeer } = await slotIdentity(tlsFolder, slot, "live");
  const pending = new Map<string, () => void>();
  const refuse = sessionRefusalLogger(slot, logger);
  const tls = createServer(
    {
      ...tlsPolicy,
      ...credentials,
      requestCert: true,
      handshakeTimeout: HANDSHAKE_MS,
      ALPNCallback: ({ protocols }) => {
        const [purpose] = protocols;
        return protocols.length === 1 && isPurpose(purpose) ? purpose : undefined;
      },
    },
    (socket) => {
      pending.get(peerAddress(socket))?.();
      const purpose = socket.alpnProtocol;
      if (
        !socket.authorized ||
        socket.isSessionReused() ||
        !matchesPeer(socket.getPeerCertificate()) ||
        !isPurpose(purpose)
      ) {
        refuse();
        socket.destroy();
        return;
      }
      socket.on("error", () => socket.destroy());
      accept(purpose, socket);
    },
  );
  tls.on("tlsClientError", (_error, socket) => {
    refuse();
    socket.destroy();
  });
  return boundedListener(tls, pending, refuse, { port, host });
}

async function boundedListener(
  tls: TcpServer,
  pending: Map<string, () => void>,
  refuse: () => void,
  address: { port: number; host?: string },
): Promise<{ port: number; close(): Promise<void> }> {
  const sockets = new Set<Socket>();
  // Count raw connections before Node attaches its TLS handshake.
  const server = createTcpServer((socket) => {
    if (pending.size >= MAX_PENDING_HANDSHAKES) {
      refuse();
      socket.destroy();
      return;
    }
    const peer = peerAddress(socket);
    sockets.add(socket);
    const clear = () => {
      clearTimeout(timer);
      pending.delete(peer);
    };
    const timer = setTimeout(() => socket.destroy(), HANDSHAKE_MS);
    pending.set(peer, clear);
    socket.once("close", () => {
      clear();
      sockets.delete(socket);
    });
    socket.on("error", () => socket.destroy());
    tls.emit("connection", socket);
  });
  await listenOnSlot(server, address);
  const listening = server.address();
  return {
    port: typeof listening === "object" && listening ? listening.port : address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        for (const socket of sockets) socket.destroy();
      }),
  };
}

async function slotIdentity(
  folder: string,
  slot: SandboxSlot,
  peerRole: "runner" | "live",
  signal?: AbortSignal,
) {
  const [key, cert, ca] = (await Promise.all(
    ["tls.key", "tls.crt", "peer.crt"].map((file) =>
      readFile(join(folder, file), { encoding: "utf8", signal }),
    ),
  )) as [string, string, string];
  const anchors = ca.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) ?? [];
  if (
    anchors.length < 1 ||
    anchors.length > 2 ||
    ca.replaceAll(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g, "").trim()
  ) {
    throw new Error("Invalid sandbox session trust file");
  }
  const fingerprints = new Set(anchors.map((anchor) => new X509Certificate(anchor).fingerprint256));
  const expected = `URI:urn:broccoli:sandbox-slot:${SLOT_NAMES[slot]}:${peerRole}`;
  return {
    credentials: { key, cert, ca },
    matchesPeer: (peer: PeerCertificate) =>
      fingerprints.has(peer.fingerprint256) && peer.subjectaltname === expected,
  };
}

function isPurpose(value: unknown): value is SlotSessionPurpose {
  return value === SLOT_CONTROL_ALPN || value === SLOT_READOUT_ALPN;
}

function sessionRefusalLogger(slot: SandboxSlot, logger: Logger): () => void {
  let lastRefusal = -Infinity;
  return () => {
    const now = Date.now();
    if (now - lastRefusal < 1_000) return;
    lastRefusal = now;
    logger.warn({ slot, outcome: "SESSION_REFUSED" }, "Sandbox session refused");
  };
}

function peerAddress(socket: Socket): string {
  return `${socket.remoteAddress}:${socket.remotePort}`;
}
