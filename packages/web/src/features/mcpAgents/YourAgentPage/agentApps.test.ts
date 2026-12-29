import { expect, it } from "vitest";

import { agentAppOf } from "./agentApps";

it.each([
  ["ChatGPT", "CHATGPT"],
  ["Claude", "CLAUDE"],
  ["Claude Code", null],
  ["Codex", null],
])("finds the chat app of %s", (clientName, app) => {
  expect(agentAppOf(clientName)).toBe(app);
});
