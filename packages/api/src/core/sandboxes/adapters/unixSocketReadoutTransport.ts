import {
  MAX_GRAPHQL_RELAY_REQUEST_BYTES,
  MAX_READOUT_RESPONSE_BYTES,
  READOUT_TIMEOUT_MS,
  requireRelayTime,
  type GraphqlDeadline,
} from "../domain";
import { getJson } from "../helpers";
import type { ReadoutTransport } from "../ports";

/** Reads `socketPath` with the slot credential, which shows the runner that live is calling. */
export function unixSocketReadoutTransport(
  socketPath: string,
  readSlotCredential: () => Promise<string | null>,
): ReadoutTransport {
  const request = async (
    path: string,
    {
      payload,
      deadline,
      signal,
    }: { payload?: string; deadline?: GraphqlDeadline; signal?: AbortSignal },
  ) => {
    const credential = await readSlotCredential();
    if (!credential) throw new Error("The slot has no credential yet");
    if (deadline) requireRelayTime(deadline);
    return getJson({
      socketPath,
      path,
      bearer: credential,
      timeoutMs: READOUT_TIMEOUT_MS,
      maxBytes: MAX_READOUT_RESPONSE_BYTES,
      payload,
      signal: deadline?.signal ?? signal,
    });
  };
  return {
    get: (path, signal) => request(path, { signal }),
    async postGraphql(runId, payload, deadline) {
      if (Buffer.byteLength(payload) > MAX_GRAPHQL_RELAY_REQUEST_BYTES) {
        throw new Error("The sandbox API request is too large");
      }
      return request(`/v1/runs/${runId}/graphql`, { payload, deadline });
    },
  };
}
