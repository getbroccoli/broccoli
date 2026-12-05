import { expect, it } from "vitest";
import { mailCursor, mailPageAfter, readMailCursor } from "../domain";

const id = "691af964-4146-4cee-8b5a-d41c7c28b6aa";

it.each([
  "0000-01-01T00:00:00Z",
  "2026-02-30T00:00:00.000000Z",
  "2025-02-29T00:00:00Z",
  "2026-01-15T25:00:00Z",
  "2026-01-15T24:00:00Z",
])("rejects a mail cursor with the impossible timestamp %s", (timestamp) => {
  expect(readMailCursor(`${timestamp}_${id}`)).toBeNull();
});

it("keeps all six fractional digits in a leap-day mail cursor", () => {
  const capturedAt = "2024-02-29T10:00:00.123456Z";
  expect(readMailCursor(`${capturedAt}_${id}`)).toEqual({ capturedAt, id });
});

const first = {
  id,
  capturedAt: "2026-01-15T10:00:00.5Z",
  template: "task_done",
  to: "manager@example.com",
  fromName: "Broccoli",
  subject: "Task",
  text: "Done",
  truncated: false,
};
const last = {
  ...first,
  id: "691af964-4146-4cee-8b5a-d41c7c28b6a9",
  capturedAt: "2026-01-15T10:00:00.500000Z",
};

it("accepts a descending mail page one microsecond older than its cursor", () => {
  const before = mailCursor({ ...last, capturedAt: "2026-01-15T10:00:00.500001Z" });
  const page = { mail: [first, last], nextBefore: mailCursor(last) };
  expect(mailPageAfter(before).parse(page)).toEqual(page);
});

it("refuses a page that repeats the cursor row at equivalent precision", () => {
  const before = mailCursor(first);
  const same = { ...first, capturedAt: "2026-01-15T10:00:00.500000Z" };
  expect(mailPageAfter(before).safeParse({ mail: [same], nextBefore: null }).success).toBe(false);
});

it.each([
  { order: "newer timestamp", mail: [last, { ...first, capturedAt: "2026-01-15T10:00:01Z" }] },
  { order: "higher id at the same instant", mail: [last, first] },
  { order: "duplicate row", mail: [first, first] },
])("refuses a $order after the first mail", ({ mail }) => {
  expect(mailPageAfter(null).safeParse({ mail, nextBefore: null }).success).toBe(false);
});

it("refuses a continuation on an empty mail page", () => {
  expect(mailPageAfter(null).safeParse({ mail: [], nextBefore: mailCursor(first) }).success).toBe(
    false,
  );
});

it("refuses a continuation pointing to a mail before the last row", () => {
  const page = { mail: [first, last], nextBefore: mailCursor(first) };
  expect(mailPageAfter(null).safeParse(page).success).toBe(false);
});
