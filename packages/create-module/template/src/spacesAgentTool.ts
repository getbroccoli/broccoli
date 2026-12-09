import { asc, type Orm } from "@getbroccoli/sdk/db";
import type { AgentToolPart } from "@getbroccoli/sdk/agents";
import { isInRecordScope } from "@getbroccoli/sdk/security";
import { z } from "zod";

import { PARKING_SPACE } from "./parkingRecordType";
import { parkingSpaces } from "./parkingSpaces";

const LIST_SPACES = {
  title: "List parking spaces",
  description: "Every parking space with its holder's employee id, or null when it is free.",
  inputSchema: {},
  outputSchema: {
    spaces: z.array(
      z.object({ id: z.string(), label: z.string(), holderId: z.string().nullable() }),
    ),
  },
  annotations: { readOnlyHint: true },
};

/** A tool for people's agents: the spaces, read as the agent's person. */
export function spacesAgentTool(orm: Orm): AgentToolPart {
  return {
    scopes: { acme_parking_list_spaces: { scope: "broccoli:read" } },
    register(server, ctx, run) {
      server.registerTool("acme_parking_list_spaces", LIST_SPACES, () =>
        run({
          tool: "acme_parking_list_spaces",
          answer: async () => {
            if (!isInRecordScope(await ctx.recordScope(PARKING_SPACE, "read"), "public")) {
              return { spaces: [] };
            }
            const spaces = await orm
              .select({
                id: parkingSpaces.id,
                label: parkingSpaces.label,
                holderId: parkingSpaces.holderId,
              })
              .from(parkingSpaces)
              .orderBy(asc(parkingSpaces.label));
            return { spaces };
          },
          countOf: ({ spaces }) => spaces.length,
        }),
      );
    },
  };
}
