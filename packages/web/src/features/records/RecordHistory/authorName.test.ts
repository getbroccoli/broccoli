import { expect, it } from "vitest";

import { authorName } from "./historyLines";

it("names the reader's own change You", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "reader",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorName(author, "reader")).toBe("You");
});

it("names another signed-in author by their name", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "avery",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorName(author, "reader")).toBe("Avery Lee");
});

it("falls back to the email without a name", () => {
  const author = {
    kind: "SIGNED_IN_USER",
    userId: "avery",
    email: "avery@example.com",
    name: null,
  } as const;

  expect(authorName(author, "reader")).toBe("avery@example.com");
});

it("names a deleted user Someone", () => {
  const author = { kind: "SIGNED_IN_USER", userId: "gone", email: null, name: null } as const;

  expect(authorName(author, "reader")).toBe("Someone");
});

it("names the reader's own change through their connected agent", () => {
  const author = {
    kind: "CONNECTED_AGENT",
    userId: "reader",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorName(author, "reader")).toBe("You, through your agent");
});

it("names another person's change through their connected agent by their name", () => {
  const author = {
    kind: "CONNECTED_AGENT",
    userId: "avery",
    email: "avery@example.com",
    name: "Avery Lee",
  } as const;

  expect(authorName(author, "reader")).toBe("Avery Lee through their agent");
});

it("names Broccoli's own changes Broccoli", () => {
  const author = { kind: "BROCCOLI_ITSELF", userId: null, email: null, name: null } as const;

  expect(authorName(author, "reader")).toBe("Broccoli");
});

it("names the setup holder Setup holder", () => {
  const author = { kind: "SETUP_HOLDER", userId: null, email: null, name: null } as const;

  expect(authorName(author, "reader")).toBe("Setup holder");
});

it("names an external agent External agent", () => {
  const author = { kind: "EXTERNAL_AGENT", userId: null, email: null, name: null } as const;

  expect(authorName(author, "reader")).toBe("External agent");
});

it("names a public visitor Public visitor", () => {
  const author = { kind: "PUBLIC_VISITOR", userId: null, email: null, name: null } as const;

  expect(authorName(author, "reader")).toBe("Public visitor");
});
