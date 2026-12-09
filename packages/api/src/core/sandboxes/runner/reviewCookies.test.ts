import { expect, it } from "vitest";

import { sandboxCookiePrefix } from "../domain";
import { reviewCookies } from "./reviewCookies";

const origin = "https://agent.sandboxes.example.org";
const runId = "6f1c2a3b-0d4e-4f5a-8b6c-7d8e9f0a1b2c";
const earlier = `${sandboxCookiePrefix("AGENT", "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d", true)}.session_token`;

it("expires an earlier run's secure cookie on a review sign-in at a fixed origin", () => {
  const cookies = reviewCookies({ slot: "AGENT", runId, origin, ownSite: true, importMapHash: "" });

  const issued = cookies.issue(
    [`${sandboxCookiePrefix("AGENT", runId, true)}.session_token=token; Path=/`],
    `${earlier}=old`,
    new Date(Date.now() + 60_000).toISOString(),
    origin,
  );

  expect(issued?.cookies).toContain(`${earlier}=; Max-Age=0; Path=/; Secure`);
});
