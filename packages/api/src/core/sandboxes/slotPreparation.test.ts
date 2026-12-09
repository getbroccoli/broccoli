import { describe, expect, it, vi } from "vitest";
import { ApplicationError } from "@getbroccoli/sdk";
import { createLogger } from "#test/support";

import { createSlotPreparation } from "./slotPreparation";

const logger = createLogger("silent");

function preparation(status: number, composed: ("AGENT" | "PEOPLE" | "SECOND_PEOPLE")[] = []) {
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

    await slots.prepare("PEOPLE");
    await slots.prepare("PEOPLE");

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      "https://accounts.example/instances/c-1/sandbox-slots",
      expect.objectContaining({
        method: "POST",
        headers: { authorization: "Bearer ib_secret", "content-type": "application/json" },
        body: JSON.stringify({ slot: "people" }),
      }),
    );
    expect(slots.isBeingPrepared("PEOPLE")).toBe(true);
  });

  it("offers only slots this installation lacks", () => {
    const { slots } = preparation(202, ["AGENT"]);

    expect(slots.canPrepare("AGENT")).toBe(false);
    expect(slots.canPrepare("SECOND_PEOPLE")).toBe(false);
    expect(slots.canPrepare("PEOPLE")).toBe(true);
    expect(preparation(202, ["PEOPLE"]).slots.canPrepare("PEOPLE")).toBe(false);
    expect(preparation(202).slots.canPrepare("AGENT")).toBe(true);
  });

  it("asks for the agent slot and tells the agent to retry", async () => {
    const { slots, send } = preparation(202);

    await expect(slots.prepareThenAskToRetry("AGENT")).rejects.toThrow("Try again shortly");
    expect(send).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ body: JSON.stringify({ slot: "agent" }) }),
    );
  });

  it("says the limit was reached and does not mark the slot as asked", async () => {
    const { slots } = preparation(409);

    await expect(slots.prepare("PEOPLE")).rejects.toThrow(ApplicationError);
    expect(slots.isBeingPrepared("PEOPLE")).toBe(false);
  });

  it("refuses when the accounts service fails", async () => {
    const { slots } = preparation(500);

    await expect(slots.prepare("PEOPLE")).rejects.toThrow("could not be prepared");
  });
});
