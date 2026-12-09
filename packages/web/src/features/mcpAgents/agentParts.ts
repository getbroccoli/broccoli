import type { AgentPart } from "@getbroccoli/web-sdk/agents";

import { extensionPoint } from "@/lib/modules";

/** Modules' parts of what a person's connected agent does. */
export const agentParts = extensionPoint<AgentPart>("Your agent");
