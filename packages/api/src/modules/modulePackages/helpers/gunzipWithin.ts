import { gunzipSync } from "node:zlib";

/** The gunzipped bytes; throws, without holding more, once they pass `maxBytes`. */
export function gunzipWithin(bytes: Buffer, maxBytes: number): Buffer {
  try {
    return gunzipSync(bytes, { maxOutputLength: maxBytes });
  } catch (error) {
    if ((error as { code?: unknown }).code !== "ERR_BUFFER_TOO_LARGE") throw error;
    throw new Error(`The package unpacks to more than ${maxBytes} bytes.`, { cause: error });
  }
}
