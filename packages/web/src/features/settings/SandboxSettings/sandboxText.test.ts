import { expect, it } from "vitest";

import { slotHost } from "./sandboxText";

it("shows the wildcard and port of a run site", () => {
  expect(slotHost("https://*.pages.dev:8443")).toBe("*.pages.dev:8443");
});

it("shows the host and port of a local slot", () => {
  expect(slotHost("http://localhost:8081")).toBe("localhost:8081");
});
