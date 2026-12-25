import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";

import { agentPlugin } from "./agentPlugin";

it("binds ChatGPT sign-in and read access to the same workspace as its tools", () => {
  const files = unzipSync(agentPlugin("CHATGPT", new URL("https://acme.example.org/agent")));
  const address = "https://acme.example.org/api/mcp";

  expect(JSON.parse(strFromU8(files["mcp.json"]!))).toMatchObject({
    mcpServers: {
      broccoli: {
        url: address,
        extensions: {
          "com.openai": {
            auth: {
              type: "oauth",
              client: { mode: "cimd" },
              defaultScopes: ["broccoli:read", "offline_access"],
              resource: address,
              authorizationUrl: "https://acme.example.org/api/auth/oauth2/authorize",
              tokenUrl: "https://acme.example.org/api/auth/oauth2/token",
            },
          },
        },
      },
    },
  });
});

it("gives Claude only the workspace endpoint, without a person's credentials or page details", () => {
  const workspace = new URL("https://team.example.com/agent?code=private#token");
  workspace.username = "user";
  workspace.password = "pass";
  const files = unzipSync(agentPlugin("CLAUDE", workspace));

  expect(JSON.parse(strFromU8(files[".mcp.json"]!))).toEqual({
    mcpServers: { broccoli: { type: "http", url: "https://team.example.com/api/mcp" } },
  });
});

it("refuses to package a workspace served over HTTP", () => {
  expect(() => agentPlugin("CHATGPT", new URL("http://acme.example.org"))).toThrow();
});
