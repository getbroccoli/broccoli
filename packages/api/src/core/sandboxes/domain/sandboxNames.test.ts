import { expect, it } from "vitest";
import { runOrigin } from "../domain";

it("gives each run its own configured host", () => {
  const origins = ["first", "second"].map((id) =>
    runOrigin({ id, slot: "AGENT" }, "https://live.example", "https://*.pages.dev:8443"),
  );
  expect(origins).toEqual(["https://first.pages.dev:8443", "https://second.pages.dev:8443"]);
});
it("uses the slot port on live's host without a run URL", () => {
  expect(runOrigin({ id: "current", slot: "AGENT" }, "http://live.test:8080", undefined)).toBe(
    "http://live.test:8082",
  );
});
