import type { AgentScope, AgentToolPart } from "@getbroccoli/sdk/agents";
import type { ModuleContribution, ModuleDependencies } from "@getbroccoli/sdk/module";

import {
  createAgentConnectionService,
  createAgentTokenService,
  SANDBOXES_AREA,
} from "../core/agentAccess";
import type {
  AgentConnectionService,
  AgentTokenAccess,
  AgentTokenArea,
  AgentTokenService,
} from "../core/agentAccess";
import { moduleAreaName } from "./moduleAreaName";
import type { OptionalModule } from "./optionalModule";

/** Broccoli's own agent areas, beside the modules that contribute agent tools. */
const CORE_AREAS: readonly AgentTokenArea[] = [
  { id: "employees", name: "People", accessChoices: ["READ_ONLY"] },
  { id: "tasks", name: "Tasks", accessChoices: ["READ_ONLY"] },
  {
    id: "moduleOptions",
    name: "Module options",
    accessChoices: ["READ_ONLY", "READ_AND_WRITE"],
  },
  { id: SANDBOXES_AREA, name: "Sandboxes", accessChoices: ["READ_AND_WRITE"] },
];

/** The services that resolve a person's agent call, and the agent tools the build's modules offer. */
export interface AgentAccess {
  connections: AgentConnectionService;
  tokens: AgentTokenService;
  /** The tools of the modules the build runs, each with its module id. */
  toolParts: readonly { module: string; part: AgentToolPart }[];
}

/**
 * Builds the agent access of a call once the optional modules are created: a token's areas follow
 * the modules that contribute agent tools, beside Broccoli's own.
 */
export function createAgentAccess(
  core: ModuleDependencies,
  ordered: readonly OptionalModule[],
  created: ReadonlyMap<string, ModuleContribution>,
): AgentAccess {
  const toolParts = ordered.flatMap(({ definition: { id } }) => {
    const part = created.get(id)?.parts?.agentTools;
    return part ? [{ module: id, part }] : [];
  });
  const areas = [
    ...toolParts.map(({ module, part }) => ({
      id: module,
      name: moduleAreaName(
        module,
        created.get(module)?.options?.label ?? created.get(module)?.name,
      ),
      accessChoices: accessChoicesOf(part),
    })),
    ...CORE_AREAS,
  ];
  return {
    connections: createAgentConnectionService(core),
    tokens: createAgentTokenService({
      orm: core.orm,
      transact: core.transact,
      logger: core.logger,
      areas,
    }),
    toolParts,
  };
}

/** An area whose tools all read, or all write, offers that one access. */
function accessChoicesOf({ scopes }: AgentToolPart): AgentTokenAccess[] {
  const has = (scope: AgentScope) => Object.values(scopes).some((tool) => tool.scope === scope);
  if (!has("broccoli:write")) return ["READ_ONLY"];
  return has("broccoli:read") ? ["READ_ONLY", "READ_AND_WRITE"] : ["READ_AND_WRITE"];
}
