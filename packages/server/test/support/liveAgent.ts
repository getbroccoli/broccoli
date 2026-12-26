import { type Browser, callMcpMethod, callMcpTool, type TestEnv } from "@getbroccoli/api/testing";
import { onTestFinished } from "vitest";

import { connectReadAndWriteAgent } from "./agentFiles";

export interface LiveAgent {
  /** The person's next message; answers with what the agent says once it stops calling tools. */
  say(message: string): Promise<string>;
  /** The operations it ran so far, such as `timeOff.setOpeningBalance`, in order. */
  operations(kind: "run_read" | "run_write"): string[];
}

/** A real model connected to the server's MCP tools as the browser's person; costs money. */
export async function startLiveAgent(
  env: Pick<TestEnv, "url">,
  browser: Browser,
): Promise<LiveAgent> {
  const accessToken = await connectReadAndWriteAgent(env, browser);
  const { instructions } = await mcpResult<{ instructions: string }>(
    env,
    accessToken,
    "initialize",
    {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "Eval agent", version: "1" },
    },
  );
  const { tools } = await mcpResult<{ tools: McpTool[] }>(env, accessToken, "tools/list");
  const messages: Message[] = [{ role: "system", content: instructions }];
  const calls: { tool: string; input: Record<string, unknown> }[] = [];
  let cost = 0;
  onTestFinished(() => {
    console.info(JSON.stringify(messages.slice(1), null, 2));
    console.info(`Model cost: $${cost.toFixed(4)}`);
  });

  return {
    say: async (message) => {
      messages.push({ role: "user", content: message });
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        const answer = await askModel(messages, tools);
        cost += answer.cost;
        messages.push(answer.message);
        if (!answer.message.tool_calls?.length) {
          return answer.message.content ?? "";
        }
        for (const call of answer.message.tool_calls) {
          const input = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
          calls.push({ tool: call.function.name, input });
          const response = await callMcpTool(env, accessToken, call.function.name, input);
          messages.push({ role: "tool", tool_call_id: call.id, content: await response.text() });
        }
      }
      throw new Error(`The agent was still calling tools after ${MAX_TURNS} turns`);
    },
    operations: (kind) =>
      calls.filter(({ tool }) => tool === kind).map(({ input }) => String(input.operation)),
  };
}

/** What people connect today; a cheaper model would test the model, not Broccoli's instructions. */
const MODEL = "anthropic/claude-sonnet-5.6";
const MAX_TURNS = 40;

interface McpTool {
  name: string;
  description: string;
  inputSchema: unknown;
}

interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: { id: string; function: { name: string; arguments: string } }[];
}

async function mcpResult<Result>(
  env: Pick<TestEnv, "url">,
  accessToken: string,
  method: string,
  params?: Record<string, unknown>,
): Promise<Result> {
  const response = await callMcpMethod(env, accessToken, method, params);
  return ((await response.json()) as { result: Result }).result;
}

async function askModel(
  messages: readonly Message[],
  tools: readonly McpTool[],
): Promise<{ message: Message; cost: number }> {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.EVAL_OPEN_ROUTER_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      tools: tools.map(({ name, description, inputSchema }) => ({
        type: "function",
        function: { name, description, parameters: inputSchema },
      })),
    }),
  });
  if (!response.ok) {
    throw new Error(`The model answered ${response.status}: ${await response.text()}`);
  }
  const { choices, usage } = (await response.json()) as {
    choices: { message: Message }[];
    usage?: { cost?: number };
  };
  return { message: choices[0]!.message, cost: usage?.cost ?? 0 };
}
