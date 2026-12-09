import fc from "fast-check";
import { ApplicationError } from "@getbroccoli/sdk";

import { expect, hostileText, storedTextProbe, storedTextSnapshot, test } from "#test/support";

test.for(
  ["type.create", "type.change"].flatMap((entry) =>
    (["nul", "unicode", "limits"] as const).map((family) => ({ entry, limit: 60, family })),
  ),
)(
  "property: $entry stores or refuses $family text atomically",
  async ({ entry, family, limit }, { orm, seed }) => {
    await fc.assert(
      fc.asyncProperty(hostileText(family, limit), async (value) => {
        // Arrange
        const probe = await storedTextProbe(orm, seed, entry, value);
        const before = await storedTextSnapshot(orm);

        // Act
        const [result] = await Promise.allSettled([probe.act()]);

        // Assert
        if (result.status === "rejected") {
          expect(await storedTextSnapshot(orm)).toEqual(before);
          expect(result.reason).toBeInstanceOf(ApplicationError);
          expect(["INVALID_INPUT", "NOT_FOUND", "CONFLICT", "FORBIDDEN"]).toContain(
            (result.reason as ApplicationError).code,
          );
        } else expect(await probe.read()).toBe(probe.expected?.toWellFormed() ?? null);
      }),
      { numRuns: 12 },
    );
  },
);
