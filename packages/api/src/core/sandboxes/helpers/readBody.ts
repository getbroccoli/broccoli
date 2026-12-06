import { addAbortListener } from "node:events";
import type { IncomingMessage } from "node:http";

/** Counts body bytes as they arrive and closes the stream as soon as it exceeds the budget. */
export async function readBody(
  message: IncomingMessage,
  maxBytes: number,
  { signal, discard = false }: { signal?: AbortSignal; discard?: boolean } = {},
): Promise<{ body: Buffer; bytes: number }> {
  signal?.throwIfAborted();
  const chunks: Buffer[] = [];
  let bytes = 0;
  const abort = signal && addAbortListener(signal, () => message.destroy());
  try {
    for await (const chunk of message as AsyncIterable<Buffer>) {
      bytes += chunk.length;
      if (bytes > maxBytes) throw new Error("Sandbox HTTP body exceeds its limit");
      if (!discard) chunks.push(chunk);
    }
    signal?.throwIfAborted();
    return { body: Buffer.concat(chunks), bytes };
  } finally {
    abort?.[Symbol.dispose]();
  }
}
