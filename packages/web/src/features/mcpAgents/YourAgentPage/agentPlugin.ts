import { strToU8, zipSync } from "fflate";

import type { AgentPluginClient } from "@/__generated__/graphql";
import { t } from "@/i18n";
import logo from "/favicon.svg?raw";
import setup from "./connectBroccoli.md?raw";

/** A shareable archive for this instance. Sign-in happens in the client after installation. */
export function agentPlugin(client: AgentPluginClient, workspace: URL) {
  if (workspace.protocol !== "https:") throw new Error("Plugin downloads require HTTPS");
  const url = `${workspace.origin}/api/mcp`;
  const plugin = {
    name: "broccoli",
    version: "0.3.0",
    description: t("mcpAgents.plugin.description", { host: workspace.host }),
    author: { name: "Broccoli", url: "https://getbroccoli.com" },
  };
  const skill = "skills/connect-broccoli/SKILL.md";
  const files = { [skill]: strToU8(setup.replace("{address}", url)) };

  if (client === "CLAUDE") {
    return zipSync({
      ...files,
      ".claude-plugin/plugin.json": json(plugin),
      ".mcp.json": json({ mcpServers: { broccoli: { type: "http", url } } }),
    });
  }

  const icon = "assets/broccoli.svg";
  return zipSync({
    ...files,
    [icon]: strToU8(logo),
    "plugin.json": json({
      $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
      ...plugin,
      extensions: {
        "com.openai": {
          onboardingSkill: `./${skill}`,
          interface: {
            displayName: "Broccoli",
            shortDescription: plugin.description,
            developerName: "Broccoli",
            category: "Productivity",
            capabilities: ["Read"],
            defaultPrompt: [t("mcpAgents.plugin.prompt")],
            composerIcon: `./${icon}`,
            logo: `./${icon}`,
          },
        },
      },
    }),
    "mcp.json": json(chatGPTServer(workspace.origin, url)),
  });
}

function chatGPTServer(origin: string, url: string) {
  const auth = {
    type: "oauth",
    client: { mode: "cimd" },
    defaultScopes: ["broccoli:read", "offline_access"],
    resource: url,
    authorizationUrl: `${origin}/api/auth/oauth2/authorize`,
    tokenUrl: `${origin}/api/auth/oauth2/token`,
  };
  return {
    $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
    mcpServers: {
      broccoli: { type: "streamable-http", url, extensions: { "com.openai": { auth } } },
    },
  };
}

function json(value: object) {
  return strToU8(JSON.stringify(value, null, 2));
}
