import { CombinedGraphQLErrors } from "@apollo/client";
import { describe, expect, it } from "vitest";

import { publishOutcomeOf } from "./useStudioPublish";

describe("publishOutcomeOf", () => {
  it("fails a publish Broccoli refused, so the owner can try again", () => {
    const refused = new CombinedGraphQLErrors({
      errors: [{ message: "Publishing is unavailable.", extensions: { code: "BAD_REQUEST" } }],
    });
    expect(publishOutcomeOf(refused)).toBe("failed");
  });

  it("looks for the attempt when the reply was lost in the restart", () => {
    expect(publishOutcomeOf(new TypeError("Failed to fetch"))).toBe("published");
  });
});
