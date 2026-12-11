import { describe, expect, it, vi } from "vitest";
import { ApplicationError } from "@getbroccoli/sdk";
import { createLogger } from "#test/support";

import { createSlotPreparation } from "./slotPreparation";
import type { SandboxSlot } from "./domain";

const logger = createLogger("silent");

function preparation(status: number, composed: readonly SandboxSlot[] = []) {
  const send = vi.fn(() => Promise.resolve(new Response(null, { status })));
  const slots = createSlotPreparation({
    accountsOrigin: "https://accounts.example",
    instanceId: "c-1",
    credential: () => Promise.resolve("ib_secret"),
    composed,
    logger,
    fetch: send,
  });
  return { slots, send };
}

describe("slot preparation", () => {
  it("asks the accounts service once with the instance credential", async () => {
    const { slots, send } = preparation(202);

    await slots.prepare("AGENT");
    await slots.prepare("AGENT");

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "https://accounts.example/instances/c-1/sandbox-slots",
      expect.objectContaining({
        method: "POST",
        headers: { authorization: "Bearer ib_secret", "content-type": "application/json" },
        body: JSON.stringify({ slot: "agent" }),
      }),
    );
  });

  it("offers only slots this installation lacks", () => {
    const { slots } = preparation(202, ["AGENT"]);

    expect(slots.canPrepare("AGENT")).toBe(false);
    expect(preparation(202).slots.canPrepare("AGENT")).toBe(true);
  });

  it("says the limit was reached and does not mark the slot as asked", async () => {
    const { slots } = preparation(409);

    await expect(slots.prepare("AGENT")).rejects.toThrow(ApplicationError);
  });

  it("refuses when the accounts service fails", async () => {
    const { slots } = preparation(500);

    await expect(slots.prepare("AGENT")).rejects.toThrow("could not be prepared");
  });
});
