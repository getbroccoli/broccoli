import { expect, it } from "vitest";

import { PrincipalSecurityContext } from "../security";
import { authorOf } from "./recordHistory";

it("names the visitor as the author of a history line", () => {
  const visitor = { visitorId: "visitor-1", processId: "acme.fleet/service-request" };
  expect(authorOf(PrincipalSecurityContext.publicVisitor(visitor))).toEqual({
    kind: "PUBLIC_VISITOR",
    id: visitor.visitorId,
  });
});
