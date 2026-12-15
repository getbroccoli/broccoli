import { sql } from "drizzle-orm";
import { expect } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

/** Waits until another connection is waiting for a lock the backend `blockingPid` holds. */
export async function expectBlockedBy(orm: Orm, blockingPid: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const { rows } = await orm.execute<{ waiting: boolean }>(sql`
          select exists (select from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'
              and ${blockingPid} = any(pg_blocking_pids(pid))) as waiting
        `);
        return rows[0]!.waiting;
      },
      { timeout: LOCK_WAIT_TIMEOUT_MS },
    )
    .toBe(true);
}

/** A tool call's result, as the MCP server answers it on the JSON-RPC `result` path. */
export interface McpToolResult {
  isError?: boolean;
  content?: { type: string; text?: string }[];
  structuredContent?: unknown;
}

export async function toolResultOf(response: Response): Promise<McpToolResult> {
  const { result } = (await response.json()) as { result: McpToolResult };
  return result;
}

/**
 * Asserts a tool call failed as invalid arguments: names the tool and each unsupported key,
 * points at `tools/list`, and echoes none of the submitted values.
 */
export function expectUnsupportedArguments(
  result: McpToolResult,
  tool: string,
  unsupported: readonly string[],
  submitted: readonly unknown[] = [],
): void {
  expect(result).toMatchObject({ isError: true, content: [{ type: "text" }] });
  expect(result.structuredContent).toBeUndefined();
  const text = result.content?.[0]?.text ?? "";
  expect(text).toContain(tool);
  for (const key of unsupported) expect(text).toContain(key);
  expect(text).toContain("tools/list");
  for (const value of submitted) expect(text).not.toContain(String(value));
}

/** The waiter may do slow work first, such as unpacking an upload, on a loaded CI host. */
const LOCK_WAIT_TIMEOUT_MS = 10_000;
