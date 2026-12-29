import { expect, test } from "vitest";

import { agentCanBuild } from "./agentCanBuild";

const NOW = new Date("2026-12-01T12:00:00Z");
const builder = {
  id: "token",
  access: "READ_AND_WRITE" as const,
  modules: ["employees", "sandboxes"],
  expiresAt: "2026-12-02T12:00:00Z",
};

test.each([
  ["a token that may change sandboxes", {}, true],
  ["a read-only token", { access: "READ_ONLY" as const }, false],
  ["a token without sandboxes", { modules: ["employees"] }, false],
  ["an expired token", { expiresAt: "2026-12-01T11:59:59Z" }, false],
])("%s", (_name, change, canBuild) => {
  const myAgentTokens = { edges: [{ node: { ...builder, ...change } }] };
  expect(agentCanBuild({ myAgentConnection: null, myAgentTokens }, NOW)).toBe(canBuild);
});

test("a connected agent needs no token", () => {
  const signedIn = { myAgentConnection: { id: "connection" }, myAgentTokens: { edges: [] } };
  expect(agentCanBuild(signedIn, NOW)).toBe(true);
});
