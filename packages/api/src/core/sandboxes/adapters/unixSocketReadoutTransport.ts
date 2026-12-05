import { getJson } from "../helpers";
import type { ReadoutTransport } from "../ports";

/** A 1 MiB page plus room, so a valid page always fits and anything larger is refused unread. */
const MAX_READOUT_RESPONSE_BYTES = 2 * 1024 * 1024;
/** The runner's 5 s child call plus its 10 s control call, with room. */
const READOUT_TIMEOUT_MS = 20_000;

/** Reads `socketPath` with the slot credential, which shows the runner that live is calling. */
export function unixSocketReadoutTransport(
  socketPath: string,
  readSlotCredential: () => Promise<string | null>,
): ReadoutTransport {
  return {
    async get(path) {
      const credential = await readSlotCredential();
      if (!credential) throw new Error("The slot has no credential yet");
      return getJson({
        socketPath,
        path,
        bearer: credential,
        timeoutMs: READOUT_TIMEOUT_MS,
        maxBytes: MAX_READOUT_RESPONSE_BYTES,
      });
    },
  };
}
