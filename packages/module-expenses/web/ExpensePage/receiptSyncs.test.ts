import { expect, it } from "vitest";

import { attachmentSyncs, runReceiptSyncs } from "./receiptSyncs";

it("records the first attachment list without syncing", () => {
  const result = attachmentSyncs(null, ["a", "b"]);

  expect(result.calls).toEqual([]);
  expect(result.seen).toEqual(["a", "b"]);
});

it("queues an added attachment", () => {
  const result = attachmentSyncs(["a"], ["a", "b"]);

  expect(result.calls).toEqual([{ attachmentId: "b", removed: false }]);
  expect(result.seen).toEqual(["a", "b"]);
});

it("removes a deleted attachment", () => {
  const result = attachmentSyncs(["a", "b"], ["b"]);

  expect(result.calls).toEqual([{ attachmentId: "a", removed: true }]);
});

it("removes an old attachment before queueing its replacement", () => {
  const result = attachmentSyncs(["a"], ["c"]);

  expect(result.calls).toEqual([
    { attachmentId: "a", removed: true },
    { attachmentId: "c", removed: false },
  ]);
});

it("makes no calls when the attachments are unchanged", () => {
  const result = attachmentSyncs(["a"], ["a"]);

  expect(result.calls).toEqual([]);
});

it("waits for a removal to finish before starting a replacement's addition", async () => {
  const calls = [
    { attachmentId: "a", removed: true },
    { attachmentId: "b", removed: false },
  ];
  const recorded: string[] = [];
  let release: () => void = () => {};
  const removal = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sync = (call: { attachmentId: string; removed: boolean }) => {
    recorded.push(call.removed ? "remove-start" : "add-start");
    return call.removed ? removal : Promise.resolve();
  };

  const runner = runReceiptSyncs(calls, sync);
  await Promise.resolve();
  expect(recorded).toEqual(["remove-start"]);

  release();
  await runner;
  expect(recorded).toEqual(["remove-start", "add-start"]);
});
