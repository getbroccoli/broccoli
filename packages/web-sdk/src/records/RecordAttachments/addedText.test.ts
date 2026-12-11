import { expect, it } from "vitest";

import { addedText } from "./addedText";

it("names the person who added a file by name", () => {
  const addedBy = { kind: "SIGNED_IN_USER", email: "avery@example.com", name: "Avery Lee" };

  expect(addedText(addedBy, "2026-12-08T10:00:00Z")).toBe("Added by Avery Lee on 8 Dec 2026");
});

it("falls back to the email without a name", () => {
  const addedBy = { kind: "SIGNED_IN_USER", email: "avery@example.com", name: null };

  expect(addedText(addedBy, "2026-12-08T10:00:00Z")).toBe(
    "Added by avery@example.com on 8 Dec 2026",
  );
});
