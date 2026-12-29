/** Whether the host is this computer itself, which no other device can open. */
export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

/** How to give a self-hosted instance an address other people and services can open. */
export const SETUP_GUIDE_URL =
  "https://github.com/getbroccoli/broccoli/blob/main/docs/guides/setup-guide.md#an-address-others-can-open";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
