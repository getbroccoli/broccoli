/** Whether the host is this computer itself, which no other device can open. */
export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

/** The guide to setting up a self-hosted instance. */
export const SETUP_GUIDE_URL =
  "https://github.com/getbroccoli/broccoli/blob/main/docs/guides/setup-guide.md";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
