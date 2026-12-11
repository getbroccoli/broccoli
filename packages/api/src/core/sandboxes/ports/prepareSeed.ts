import { z } from "zod";

/** The entire private stdin message, measured in UTF-8 bytes before it is sent or parsed. */
export const MAX_PREPARE_SEED_BYTES = 8 * 1024 * 1024;

const settingsPart = z.record(z.string(), z.unknown());
const prepareSeed = z.discriminatedUnion("startingData", [
  z.strictObject({ startingData: z.literal("DEMO_DATA") }),
  z.strictObject({ startingData: z.literal("FULL_SNAPSHOT") }),
  z.strictObject({
    startingData: z.literal("LIVE_SETTINGS_WITH_DEMO_PEOPLE"),
    employees: settingsPart,
    timeOff: settingsPart.optional(),
  }),
]);

/** The transport knows the two parts by name; each owning module parses its own rows. */
export type PrepareSeed = z.infer<typeof prepareSeed>;
export type LiveSettingsSeed = Extract<
  PrepareSeed,
  { startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE" }
>;

export function encodePrepareSeed(seed: PrepareSeed): string {
  const message = JSON.stringify(seed);
  if (Buffer.byteLength(message) > MAX_PREPARE_SEED_BYTES) {
    throw prepareSeedError("SEED_TOO_LARGE");
  }
  return message;
}

export async function readPrepareSeed(input: AsyncIterable<Buffer>): Promise<PrepareSeed> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    if (size > MAX_PREPARE_SEED_BYTES) throw prepareSeedError("SEED_TOO_LARGE");
    chunks.push(chunk);
  }
  try {
    const message = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size));
    return prepareSeed.parse(JSON.parse(message));
  } catch {
    throw prepareSeedError("INVALID_SEED");
  }
}

export function prepareSeedError(
  code:
    | "SEED_TOO_LARGE"
    | "INVALID_SEED"
    | "SEED_SOURCE_FAILED"
    | "UNSUPPORTED_STARTING_DATA"
    | "UNSUPPORTED_STARTING_BUILD"
    | "PREPARE_FAILED",
) {
  return Object.assign(new Error(code), { code });
}
