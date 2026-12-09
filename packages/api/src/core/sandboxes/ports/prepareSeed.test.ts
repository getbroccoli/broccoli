import { Readable } from "node:stream";
import { expect, it } from "vitest";
import { readPrepareSeed } from "./prepareSeed";

const demo = Buffer.from('{"startingData":"DEMO_DATA"}');

it("accepts exactly eight MiB and rejects one additional byte across chunks", async () => {
  const whitespace = Buffer.alloc(8 * 1024 * 1024 - demo.length, " ");
  await expect(readPrepareSeed(chunks(whitespace, demo))).resolves.toEqual({
    startingData: "DEMO_DATA",
  });
  await expect(readPrepareSeed(chunks(whitespace, demo, Buffer.from(" ")))).rejects.toThrow();
});

it("decodes a multi-byte settings name split across pipe writes", async () => {
  const seed = {
    startingData: "LIVE_SETTINGS_WITH_DEMO_PEOPLE",
    employees: { terms: [{ name: "Åland" }] },
  };
  const frame = Buffer.from(JSON.stringify(seed));
  const split = frame.indexOf(Buffer.from("Å")) + 1;
  await expect(
    readPrepareSeed(chunks(frame.subarray(0, split), frame.subarray(split))),
  ).resolves.toEqual(seed);
  const corrupted = Buffer.from(frame);
  corrupted[split] = 0xff;
  await expect(readPrepareSeed(chunks(corrupted))).rejects.toThrow();
});

function chunks(...parts: Buffer[]) {
  return Readable.from(parts);
}
