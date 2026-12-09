import type { TLSSocket } from "node:tls";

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
  readSlotCredential: (signal: AbortSignal) => Promise<string | null>,
): ReadoutTransport {
  return slotReadoutTransport({ socketPath }, readSlotCredential);
}

/** The readout protocol is identical over a Unix socket or an authenticated slot session. */
export function slotReadoutTransport(
  endpoint:
    { socketPath: string } | { createConnection: (signal: AbortSignal) => Promise<TLSSocket> },
  readSlotCredential: (signal: AbortSignal) => Promise<string | null>,
): ReadoutTransport {
  const request = async (
    path: string,
    signal: AbortSignal,
    payload?: string,
    deadline?: GraphqlDeadline,
  ) => {
    if (deadline) requireRelayTime(deadline);
    signal.throwIfAborted();
    const credential = await readSlotCredential(signal);
    if (!credential) throw new Error("The slot has no credential yet");
    if (deadline) requireRelayTime(deadline);
    return getJson({
      ...endpoint,
      path,
      bearer: credential,
      maxBytes: MAX_READOUT_RESPONSE_BYTES,
      payload,
      signal,
    });
  };
  return {
    get(path, callerSignal) {
      const timeout = AbortSignal.timeout(READOUT_TIMEOUT_MS);
      return request(path, callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout);
    },
    async postGraphql(runId, payload, deadline) {
      if (Buffer.byteLength(payload) > MAX_GRAPHQL_RELAY_REQUEST_BYTES) {
        throw new Error("The sandbox API request is too large");
      }
      return request(`/v1/runs/${runId}/graphql`, deadline.signal, payload, deadline);
    },
  };
}
