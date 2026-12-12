import { EXAMPLE_PAYLOAD } from "#test/support";
import { expect, it } from "vitest";
import type { EventHandlers } from "@getbroccoli/sdk/events";

import { createLogger } from "../logger";
import { createEventBus, fromTab } from ".";

it("delivers the payload to a subscribed handler", async () => {
  const eventBus = createEventBus(createLogger("silent"));
  const received: unknown[] = [];
  eventBus.subscribe({
    "example.happened": (payload) => {
      received.push(payload);
      return Promise.resolve();
    },
  });

  await eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]);

  expect(received).toEqual([EXAMPLE_PAYLOAD]);
});

it("logs a failing handler and still awaits the next handler", async () => {
  const logs: string[] = [];
  const logger = createLogger("warn", {
    write: (line) => {
      logs.push(line);
    },
  });
  const eventBus = createEventBus(logger);
  const received: unknown[] = [];
  eventBus.subscribe({
    "example.happened": () => {
      throw new Error("Handler failed");
    },
  });
  eventBus.subscribe({
    "example.happened": async (payload) => {
      await Promise.resolve();
      received.push(payload);
    },
  });

  await expect(
    eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]),
  ).resolves.toBeUndefined();

  expect(received).toEqual([EXAMPLE_PAYLOAD]);
  expect(logs.join("")).toContain("example.happened");
});

it("delivers one dispatch to the module handlers it read when the dispatch began", async () => {
  const received: string[] = [];
  const second: EventHandlers[] = [{ "example.happened": () => record(received, "second") }];
  let moduleHandlers: EventHandlers[] = [
    {
      "example.happened": () => {
        moduleHandlers = second;
        return record(received, "first");
      },
    },
  ];
  const eventBus = createEventBus(createLogger("silent"), () => moduleHandlers);

  await eventBus.dispatch([
    { type: "example.happened", payload: EXAMPLE_PAYLOAD },
    { type: "example.happened", payload: EXAMPLE_PAYLOAD },
  ]);

  expect(received).toEqual(["first", "first"]);
});

it("delivers the next dispatch to the module handlers the getter returns then", async () => {
  const received: string[] = [];
  let moduleHandlers: EventHandlers[] = [{ "example.happened": () => record(received, "first") }];
  const eventBus = createEventBus(createLogger("silent"), () => moduleHandlers);
  await eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]);

  moduleHandlers = [{ "example.happened": () => record(received, "second") }];
  await eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]);

  expect(received).toEqual(["first", "second"]);
});

function record(received: string[], name: string) {
  received.push(name);
  return Promise.resolve();
}

it("tells a listener the tab whose request published the dispatch, and no tab for the handlers' own", async () => {
  const eventBus = createEventBus(createLogger("silent"));
  const heard: (string | null)[] = [];
  let reacted = false;
  eventBus.subscribe({
    // Reacts once with its own dispatch, as a handler that writes in turn does.
    "example.happened": async () => {
      if (reacted) return;
      reacted = true;
      await eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]);
    },
  });
  eventBus.listen((_events, originTab) => {
    heard.push(originTab);
    return Promise.resolve();
  });

  await fromTab("tab-1", () =>
    eventBus.dispatch([{ type: "example.happened", payload: EXAMPLE_PAYLOAD }]),
  );

  expect(heard).toEqual([null, "tab-1"]);
});
