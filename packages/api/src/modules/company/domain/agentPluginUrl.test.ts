import { expect, it } from "vitest";

import { parseAgentPluginUrl } from ".";

it.each([
  ["CHATGPT", "https://chatgpt.com/plugins/plugin_example"],
  ["CLAUDE", "https://claude.ai/customize/plugins/id/abc%40team"],
] as const)("keeps a %s plugin link", (client, link) => {
  expect(parseAgentPluginUrl(client, ` ${link} `)).toBe(link);
});

it.each([
  "https://claude.ai/customize/plugins/id/abc",
  "https://chatgpt.com.example.org/plugins/example",
  "https://chatgpt.com@outside.example/plugins/example",
  "https://user@chatgpt.com/plugins/example",
  "http://chatgpt.com/plugins/example",
  "https://chatgpt.com/auth/callback",
  "https://chatgpt.com/plugins/../auth",
  "https://chatgpt.com/plugins/example?token=private",
  "https://chatgpt.com/plugins/example#private",
  "https://chatgpt.com/plugins/",
  "javascript:alert(1)",
  `https://chatgpt.com/plugins/${"a".repeat(2048)}`,
])("refuses a link outside the ChatGPT plugin directory (%s)", (url) => {
  expect(parseAgentPluginUrl("CHATGPT", url)).toBeNull();
});

it.each(["id", "shared/"])("refuses a Claude link missing the plugin after %s", (path) => {
  expect(parseAgentPluginUrl("CLAUDE", `https://claude.ai/customize/plugins/${path}`)).toBeNull();
});
