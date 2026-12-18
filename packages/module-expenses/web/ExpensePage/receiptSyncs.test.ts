import { expect, it } from "vitest";

import { attachmentSyncs } from "./receiptSyncs";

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
