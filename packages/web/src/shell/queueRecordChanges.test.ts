import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChangedRecord } from "@/apollo";

import { queueRecordChanges } from "./queueRecordChanges";

type Read = (records: readonly ChangedRecord[]) => Promise<void>;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("reads the records of a burst of messages together", async () => {
  const read = vi.fn<Read>(() => Promise.resolve());
  const changes = queueRecordChanges(read, 100);

  changes.add([{ type: "task", id: "1" }]);
  changes.add([{ type: "employee", id: "2" }]);
  await vi.advanceTimersByTimeAsync(100);

  expect(read.mock.calls).toEqual([
    [
      [
        { type: "task", id: "1" },
        { type: "employee", id: "2" },
      ],
    ],
  ]);
});

it("reads by type when a burst changes over a hundred records", async () => {
  const read = vi.fn<Read>(() => Promise.resolve());
  const changes = queueRecordChanges(read, 100);

  for (let id = 0; id <= 100; id++) changes.add([{ type: "task", id: String(id) }]);
  await vi.advanceTimersByTimeAsync(100);

  expect(read.mock.calls).toEqual([[[{ type: "task" }]]]);
});
