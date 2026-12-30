import { parseJson, readText } from "../../utils";
import { DrivingDistanceError } from "./drivingDistanceError";

const TIMEOUT_MS = 5_000;
const MAX_ANSWER_BYTES = 256 * 1024;

/** Posts a lookup and returns its status and JSON; without an answer throws `DrivingDistanceError`. */
export async function postLookup(
  url: URL,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = parseJson(await readText(response, MAX_ANSWER_BYTES));
    return { ok: response.ok, status: response.status, body: answer };
  } catch {
    throw new DrivingDistanceError(null);
  }
}
