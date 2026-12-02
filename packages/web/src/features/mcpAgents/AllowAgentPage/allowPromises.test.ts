import { expect, it } from "vitest";

import { allowPromises } from "./allowPromises";

it("shows the promises for read-only access", () => {
  expect(allowPromises(new Set(["broccoli:read"]), ["It asks for leave for you."])).toEqual([
    "It reads what you can read in Broccoli, as you.",
    "It never approves anything.",
    "You can disconnect it at any time on Your agent.",
  ]);
});

it("promises what modules let the agent change, and that the person decides, with write access", () => {
  expect(
    allowPromises(new Set(["broccoli:read", "broccoli:write"]), ["It asks for leave for you."]),
  ).toEqual([
    "It reads what you can read in Broccoli, as you.",
    "It asks for leave for you.",
    "In chats that show cards, it shows you approvals with Approve and Reject buttons; elsewhere it gives you the link. You decide, not it.",
    "You can disconnect it at any time on Your agent.",
  ]);
});
