import { expect, it } from "vitest";

import { authorInitials } from "./historyLines";

it("shows the initials of an author's own name", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "avery",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorInitials(author, "reader")).toBe("AL");
});

it("shows the reader's own initials for their change", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "reader",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorInitials(author, "reader")).toBe("AL");
});

it("falls back to the email's first two letters without a name", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "avery",
    email: "avery@example.com",
    name: null,
  } as const;

  expect(authorInitials(author, "reader")).toBe("AV");
});

it("shows one letter for Broccoli's own changes", () => {
  const author = { kind: "BROCCOLI_ITSELF", userId: null, email: null, name: null } as const;

  expect(authorInitials(author, "reader")).toBe("B");
});
