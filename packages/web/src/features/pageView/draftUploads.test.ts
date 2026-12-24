import { expect, it } from "vitest";

import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";

import { draftActionBlocked } from "./draftUploads";

it.each([
  { path: "/notes/text", blocked: true },
  { path: "/notes", blocked: true },
  { path: "/notes/title", blocked: false },
])("blocks a call reading $path only if it includes the pending upload", ({ path, blocked }) => {
  const action: PageActionBinding = {
    action: "call",
    params: { name: "acme.fleet.save", values: { job: { notes: { $state: path } } } },
  };

  expect(draftActionBlocked(action, ["/notes/text"])).toBe(blocked);
});

it.each([
  { code: "save", blocked: true },
  { code: "back", blocked: false },
  { code: "cancel", blocked: false },
])("handles the $code result while an upload is pending", ({ code, blocked }) => {
  expect(draftActionBlocked({ action: "result", params: { code } }, ["/notes/text"])).toBe(blocked);
});

it.for<PageActionBinding>([
  { action: "navigate", params: { page: "/jobs" } },
  { action: "setState", params: { statePath: "/open", value: true } },
])("keeps $action available while an upload is pending", (action) => {
  expect(draftActionBlocked(action, ["/notes/text"])).toBe(false);
});
