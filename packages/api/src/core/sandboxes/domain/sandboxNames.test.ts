import { expect, it } from "vitest";
import { runOrigin } from "../domain";

it("gives each run its own configured host", () => {
  const origins = ["first", "second"].map((id) =>
    runOrigin({ id, slot: "AGENT" }, "https://live.example", {
      AGENT: { runUrl: "https://*.pages.dev:8443" },
    }),
  );
  expect(origins).toEqual(["https://first.pages.dev:8443", "https://second.pages.dev:8443"]);
});
it("uses the slot port on live's host without a run URL", () => {
  expect(runOrigin({ id: "current", slot: "AGENT" }, "http://live.test:8080", {})).toBe(
    "http://live.test:8082",
  );
});

const peopleRun = { id: "current", slot: "PEOPLE" } as const;
const fixedOrigin = "https://people.example.com:8443";

it("uses the configured fixed origin unchanged for the selected slot", () => {
  expect(
    runOrigin(peopleRun, "https://live.example.com", {
      AGENT: { fixedOrigin: "https://agent.example.com" },
      PEOPLE: { fixedOrigin },
    }),
  ).toBe(fixedOrigin);
});

it("refuses a fixed slot origin shared with live", () => {
  expect(() => runOrigin(peopleRun, fixedOrigin, { PEOPLE: { fixedOrigin } })).toThrow(
    expect.objectContaining({ code: "UNAVAILABLE" }),
  );
});

it("refuses a fixed slot origin shared with a sibling slot", () => {
  expect(() =>
    runOrigin(peopleRun, "https://live.example.com", {
      PEOPLE: { fixedOrigin },
      AGENT: { fixedOrigin },
    }),
  ).toThrow(expect.objectContaining({ code: "UNAVAILABLE" }));
});
