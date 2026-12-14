import { expect, it } from "vitest";

import {
  isAgentTokenSecret,
  newAgentTokenSecret,
  parseNewAgentToken,
  scopesOf,
} from "./agentToken";

const AREAS = ["acme.example", "employees"];
const input = { name: "Factory", modules: ["acme.example"], access: "READ_AND_WRITE" as const };

it("grants the publish scope to a read and write token with PUBLISH", () => {
  expect(scopesOf({ access: "READ_AND_WRITE", permissions: ["PUBLISH"] })).toEqual([
    "broccoli:read",
    "broccoli:write",
    "broccoli:publish",
  ]);
});

it("refuses PUBLISH without the sandboxes area", () => {
  expect(() =>
    parseNewAgentToken({ ...input, permissions: ["PUBLISH"] }, [...AREAS, "sandboxes"]),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "permissions", code: "needs_sandboxes" }],
    }),
  );
});

it("refuses PUBLISH on a read-only token", () => {
  expect(() =>
    parseNewAgentToken(
      { ...input, modules: ["sandboxes"], access: "READ_ONLY", permissions: ["PUBLISH"] },
      ["sandboxes"],
    ),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "permissions", code: "needs_write" }],
    }),
  );
});

it("trims the name", () => {
  expect(parseNewAgentToken({ ...input, name: "  Factory  " }, AREAS).name).toBe("Factory");
});

it("refuses a blank name as required", () => {
  expect(() => parseNewAgentToken({ ...input, name: "   " }, AREAS)).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "name", code: "required" }],
    }),
  );
});

it("accepts a 60-character name and refuses a 61-character one as too long", () => {
  expect(parseNewAgentToken({ ...input, name: "a".repeat(60) }, AREAS).name).toHaveLength(60);
  expect(() => parseNewAgentToken({ ...input, name: "a".repeat(61) }, AREAS)).toThrowError(
    expect.objectContaining({ fieldErrors: [{ field: "name", code: "too_long" }] }),
  );
});

it("gives 90 days when no lifetime is picked", () => {
  expect(parseNewAgentToken(input, AREAS).expiresInDays).toBe(90);
});

it("accepts a lifetime of one year", () => {
  expect(parseNewAgentToken({ ...input, expiresInDays: 365 }, AREAS).expiresInDays).toBe(365);
});

it.each([0, 366, 1.5])("refuses a lifetime of %s days", (expiresInDays) => {
  expect(() => parseNewAgentToken({ ...input, expiresInDays }, AREAS)).toThrowError(
    expect.objectContaining({ fieldErrors: [{ field: "expiresInDays", code: "invalid" }] }),
  );
});

it("refuses a token without areas as required", () => {
  expect(() => parseNewAgentToken({ ...input, modules: [] }, AREAS)).toThrowError(
    expect.objectContaining({ fieldErrors: [{ field: "modules", code: "required" }] }),
  );
});

it("refuses an area the server does not offer", () => {
  expect(() =>
    parseNewAgentToken({ ...input, modules: ["acme.example", "payroll"] }, AREAS),
  ).toThrowError(expect.objectContaining({ fieldErrors: [{ field: "modules", code: "invalid" }] }));
});

it("collapses an area named twice", () => {
  expect(
    parseNewAgentToken({ ...input, modules: ["acme.example", "employees", "acme.example"] }, AREAS)
      .modules,
  ).toEqual(["acme.example", "employees"]);
});

it("knows a new secret as a token by its prefix", () => {
  const secret = newAgentTokenSecret();

  expect(secret).toMatch(/^broccoli_agent_[A-Za-z0-9_-]{43}$/);
  expect(isAgentTokenSecret(secret)).toBe(true);
});

it("knows a bearer without the prefix as no token", () => {
  expect(isAgentTokenSecret(newAgentTokenSecret().replace("broccoli_agent_", ""))).toBe(false);
});
