import { expect, it } from "vitest";

import { allowPromises } from "./allowPromises";

it("shows the promises for read-only access", () => {
  expect(allowPromises(new Set(["broccoli:read"]), ["It asks for leave for you."], false)).toEqual([
    "Your agent sees your company’s data that you can read in Broccoli, including in previews.",
    "It never approves anything.",
    "You can disconnect it at any time on Your agent.",
  ]);
});

it("promises what modules let the agent change, and that the person decides, with write access", () => {
  expect(
    allowPromises(
      new Set(["broccoli:read", "broccoli:write"]),
      ["It asks for leave for you."],
      false,
    ),
  ).toEqual([
    "Your agent sees your company’s data that you can read in Broccoli, including in previews.",
    "It asks for leave for you.",
    "In chats that show cards, it shows you approvals with Approve and Reject buttons; elsewhere it gives you the link. You decide, not it.",
    "You can disconnect it at any time on Your agent.",
  ]);
});

it("promises an owner's agent may build new parts of Broccoli, after the module promises", () => {
  expect(
    allowPromises(
      new Set(["broccoli:read", "broccoli:write"]),
      ["It asks for leave for you."],
      true,
    ),
  ).toEqual([
    "Your agent sees your company’s data that you can read in Broccoli, including in previews.",
    "It asks for leave for you.",
    "As the owner, you can also ask it to build new parts of Broccoli. You try them in a private preview and choose what your team gets.",
    "In chats that show cards, it shows you approvals with Approve and Reject buttons; elsewhere it gives you the link. You decide, not it.",
    "You can disconnect it at any time on Your agent.",
  ]);
});

it("says nothing about building for a person who may not build modules", () => {
  expect(
    allowPromises(new Set(["broccoli:read", "broccoli:write"]), [], false).join(" "),
  ).not.toContain("build new parts");
});
