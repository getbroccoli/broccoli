import { expect, it } from "vitest";

import {
  type AgentTokenArea,
  isAgentTokenSecret,
  newAgentTokenSecret,
  type NewAgentTokenInput,
  parseNewAgentToken,
  scopesIn,
} from "./agentToken";

const AREAS: AgentTokenArea[] = [
  { id: "acme.example", name: "Example", accessChoices: ["READ_ONLY", "READ_AND_WRITE"] },
  { id: "employees", name: "People", accessChoices: ["READ_ONLY"] },
];
const input: NewAgentTokenInput = {
  name: "Factory",
  areas: [{ id: "acme.example", access: "READ_AND_WRITE" }],
};

it.each([
  ["an area it writes in", "acme.example", ["broccoli:read", "broccoli:write"]],
  ["an area it only reads in", "employees", ["broccoli:read"]],
  ["the sandboxes", "sandboxes", ["broccoli:read", "broccoli:write", "broccoli:publish"]],
])("gives a call to %s its own scopes", (_case, area, scopes) => {
  const token = {
    writeModules: ["acme.example", "sandboxes"],
    permissions: ["PUBLISH" as const],
  };

  expect(scopesIn(area, token)).toEqual(scopes);
});

it("lets a tools list see a permission the token holds", () => {
  const token = { writeModules: ["sandboxes"], permissions: ["PUBLISH" as const] };

  expect(scopesIn(undefined, token)).toContain("broccoli:publish");
});

it("keeps which areas the token writes in", () => {
  const areas: NewAgentTokenInput["areas"] = [
    { id: "acme.example", access: "READ_AND_WRITE" },
    { id: "employees", access: "READ_ONLY" },
  ];

  expect(parseNewAgentToken({ ...input, areas }, AREAS)).toMatchObject({
    modules: ["acme.example", "employees"],
    writeModules: ["acme.example"],
  });
});

it.each<[string, NewAgentTokenInput["areas"]]>([
  ["without the sandboxes area", input.areas],
  ["when it only reads the sandboxes", [{ id: "sandboxes", access: "READ_ONLY" }]],
])("refuses PUBLISH %s", (_case, areas) => {
  const offered: AgentTokenArea[] = [
    ...AREAS,
    { id: "sandboxes", name: "Sandboxes", accessChoices: ["READ_ONLY", "READ_AND_WRITE"] },
  ];

  expect(() =>
    parseNewAgentToken({ ...input, areas, permissions: ["PUBLISH"] }, offered),
  ).toThrowError(
    expect.objectContaining({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "permissions", code: "needs_sandboxes" }],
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
  expect(() => parseNewAgentToken({ ...input, areas: [] }, AREAS)).toThrowError(
    expect.objectContaining({ fieldErrors: [{ field: "areas", code: "required" }] }),
  );
});

it.each<[string, NewAgentTokenInput["areas"]]>([
  ["the server does not offer", [{ id: "payroll", access: "READ_ONLY" }]],
  ["with an access it does not offer", [{ id: "employees", access: "READ_AND_WRITE" }]],
  [
    "named twice",
    [
      { id: "acme.example", access: "READ_ONLY" },
      { id: "acme.example", access: "READ_AND_WRITE" },
    ],
  ],
])("refuses an area %s", (_case, areas) => {
  expect(() => parseNewAgentToken({ ...input, areas }, AREAS)).toThrowError(
    expect.objectContaining({ fieldErrors: [{ field: "areas", code: "invalid" }] }),
  );
});

it("knows a new secret as a token by its prefix", () => {
  const secret = newAgentTokenSecret();

  expect(secret).toMatch(/^broccoli_agent_[A-Za-z0-9_-]{43}$/);
  expect(isAgentTokenSecret(secret)).toBe(true);
});

it("knows a bearer without the prefix as no token", () => {
  expect(isAgentTokenSecret(newAgentTokenSecret().replace("broccoli_agent_", ""))).toBe(false);
});
