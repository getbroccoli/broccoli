import { isIP } from "node:net";
import type express from "express";
import { ipKeyGenerator } from "express-rate-limit";

/** The deployment mode decides whether the address is the socket's or the managed ingress's. */
export type ClientAddressMode = "self_hosted" | "managed" | "sandbox";

/** The header the managed ingress sets to the client's address, replacing any value sent. */
export const MANAGED_CLIENT_ADDRESS = "X-Broccoli-Client-Addr";

/** A count key for a client address, IPv6 counted per /64; null when there is no usable address. */
export function addressKey(address: string | undefined): string | null {
  return address && isIP(address) ? ipKeyGenerator(address, 64) : null;
}

/** The managed ingress's client address key, or null when it names no usable address. */
export function managedClientAddressKey(request: express.Request): string | null {
  return addressKey(request.get(MANAGED_CLIENT_ADDRESS));
}
