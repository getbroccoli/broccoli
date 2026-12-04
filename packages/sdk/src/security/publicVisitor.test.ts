import { expect, it } from "vitest";

import { OPERATIONS, PrincipalSecurityContext } from "./index";

it("identifies the visitor and process without giving the visitor a system or setup identity", () => {
  expect(PrincipalSecurityContext.publicVisitor(visitor)).toMatchObject({
    publicVisitor: visitor,
    user: null,
    isSystem: false,
    isSetupHolder: false,
  });
});

it("gives a public visitor no operation", () => {
  const ctx = PrincipalSecurityContext.publicVisitor(visitor);
  expect(OPERATIONS.filter((operation) => ctx.can(operation))).toEqual([]);
});

it("gives a public visitor no employee records to read", async () => {
  const ctx = PrincipalSecurityContext.publicVisitor(visitor);
  await expect(ctx.recordScope("employee", "read")).resolves.toBe("none");
});

it("refuses a public visitor access to every employee record", () => {
  const ctx = PrincipalSecurityContext.publicVisitor(visitor);
  expect(() => ctx.requireEveryRecord("employee", "read")).toThrowError(
    expect.objectContaining({ name: "ApplicationError", code: "FORBIDDEN" }),
  );
});

const visitor = { visitorId: "visitor-1", processId: "acme.fleet/service-request" };
