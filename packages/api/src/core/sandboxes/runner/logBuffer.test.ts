import { expect, it } from "vitest";
import { logPageSchema } from "../domain";
import { createLogBuffer } from "./logBuffer";

const query = { minLevel: null, since: null, before: null, limit: 200 };
const at = new Date("2026-01-15T10:00:00Z");

it("joins UTF-8 chunks on their own stream and drops a final carriage return", () => {
  const logs = createLogBuffer(() => at);
  const line = Buffer.from('{"level":40,"msg":"café"}\r\n');
  const split = line.indexOf("é") + 1;
  logs.write("stdout", line.subarray(0, split));
  logs.write("stderr", Buffer.from("status\n"));
  logs.write("stdout", line.subarray(split));

  expect(logs.read(query)).toEqual({
    entries: [
      {
        seq: 1,
        at: at.toISOString(),
        level: null,
        stream: "stderr",
        text: "status",
        truncated: false,
      },
      {
        seq: 2,
        at: at.toISOString(),
        level: "warn",
        stream: "stdout",
        text: '{"level":40,"msg":"café"}',
        truncated: false,
      },
    ],
    evicted: 0,
    nextBefore: null,
  });
});

it("keeps the first 16 KiB of a long line and resumes after its newline", () => {
  const logs = createLogBuffer();
  logs.write("stdout", Buffer.from("x".repeat(17 * 1024)));
  logs.write("stdout", Buffer.from("y".repeat(3 * 1024) + "\nnext\n"));
  expect(logs.read(query).entries).toMatchObject([
    { seq: 1, text: "x".repeat(16 * 1024), truncated: true },
    { seq: 2, text: "next", truncated: false },
  ]);
});

it.each([16 * 1024, 6000])(
  "keeps the page readable when %i bytes expand past the decoded line limit",
  (size) => {
    const logs = createLogBuffer(() => at);
    logs.write("stdout", Buffer.from("é".repeat(size) + "\nnext\n", "latin1"));

    const page = logs.read(query);
    expect(logPageSchema.safeParse(page).success).toBe(true);
    expect(page.entries).toMatchObject([{ truncated: true }, { text: "next", truncated: false }]);
  },
);

it("keeps a truncated Pino debug record out of an error-level read", () => {
  const logs = createLogBuffer(() => at);
  const record = { level: 20, time: at.getTime(), msg: "x".repeat(20 * 1024) };
  logs.write("stdout", Buffer.from(JSON.stringify(record) + "\n"));

  expect(logs.read(query).entries.map(({ level, truncated }) => ({ level, truncated }))).toEqual([
    { level: "debug", truncated: true },
  ]);
  expect(logs.read({ ...query, minLevel: "error" }).entries).toEqual([]);
});

it("drops empty lines without consuming sequence numbers or capacity", () => {
  const logs = createLogBuffer();
  logs.write("stderr", Buffer.from("\n".repeat(100_000) + "last\n"));
  expect(logs.read(query)).toMatchObject({
    entries: [{ seq: 1, text: "last" }],
    evicted: 0,
    nextBefore: null,
  });
});

it("pages only exact module matches and keeps all lines in the unfiltered readout", () => {
  const logs = createLogBuffer(() => at);
  logs.write(
    "stdout",
    Buffer.from(
      '{"moduleId":"Calendar"}\n{"moduleId":"calendar"}\ncalendar\n{"moduleId":"calendar"}\n{"msg":"calendar"}\n',
    ),
  );
  expect(logs.read(query).entries.map(({ seq }) => seq)).toEqual([1, 2, 3, 4, 5]);

  const filter = { ...query, module: "calendar", limit: 1 };
  const page = logs.read(filter);
  expect(page).toMatchObject({ entries: [{ seq: 4 }], nextBefore: 4 });
  expect(logs.read({ ...filter, before: page.nextBefore })).toMatchObject({
    entries: [{ seq: 2 }],
    nextBefore: null,
  });
});

it("retains the newest 50,000 short lines", () => {
  const logs = createLogBuffer();
  logs.write("stdout", Buffer.from("x\n".repeat(60_000)));
  expect(logs.read({ ...query, before: 10_002 })).toMatchObject({
    entries: [{ seq: 10_001 }],
    evicted: 10_000,
    nextBefore: null,
  });
  expect(logs.read({ ...query, limit: 1 }).entries[0]?.seq).toBe(60_000);
});

it("charges UTF-8 bytes and entry overhead against the 16 MiB buffer", () => {
  const logs = createLogBuffer();
  const line = Buffer.from("é".repeat(8192) + "\n");
  const capacity = Math.floor((16 * 1024 * 1024) / (16 * 1024 + 128));
  for (let i = 0; i <= capacity; i++) logs.write("stdout", line);
  expect(logs.read({ ...query, before: 3 })).toMatchObject({
    entries: [{ seq: 2 }],
    nextBefore: null,
    evicted: 1,
  });
});

it("pages matching entries oldest first and includes unlevelled lines at any minimum level", () => {
  let now = at;
  const logs = createLogBuffer(() => now);
  logs.write("stdout", Buffer.from('{"level":60}\n'));
  now = new Date(at.getTime() + 1);
  logs.write("stdout", Buffer.from('{"level":50}\n{"level":20}\nplain\n{"level":40}\n'));
  const filters = { ...query, minLevel: "warn" as const, since: now, limit: 2 };
  const page = logs.read(filters);
  expect(page.entries.map((e) => e.seq)).toEqual([4, 5]);
  expect(page.nextBefore).toBe(4);
  expect(logs.read({ ...filters, before: page.nextBefore })).toMatchObject({
    entries: [{ seq: 2, level: "error" }],
    nextBefore: null,
  });
});
