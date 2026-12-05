import { expect, it } from "vitest";
import { earlierRunCookieExpiries } from "../domain";

it("expires only legacy and earlier agent-run cookies", () => {
  const old = "00000000-0000-4000-8000-000000000001";
  const current = "00000000-0000-4000-8000-000000000002";
  const earlier = `broccoli-sandbox-agent-${old}.session_token`;
  const header = [
    "broccoli-sandbox.x",
    earlier,
    "__Host-" + earlier,
    `broccoli-sandbox-agent-${current}.session_token`,
    `broccoli-sandbox-people-${old}.session_token`,
    "better-auth.session_token",
    "__Host-better-auth.session_token",
    "theme",
  ]
    .map((name) => name + "=fixture")
    .join("; ");
  expect(earlierRunCookieExpiries(header, "AGENT", current).sort()).toEqual(
    [
      "broccoli-sandbox.x=; Max-Age=0; Path=/",
      earlier + "=; Max-Age=0; Path=/",
      "__Host-" + earlier + "=; Max-Age=0; Path=/; Secure",
    ].sort(),
  );
});
