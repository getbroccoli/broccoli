import { expect, it } from "vitest";
import type { BeforeCommitHandler, Tx } from "@getbroccoli/sdk/db";

import { createBeforeCommitBus } from "./beforeCommitBus";

it("runs one delivery with the handlers it read when the delivery began", async () => {
  const received: string[] = [];
  const second: BeforeCommitHandler[] = [() => record(received, "second")];
  let moduleHandlers: BeforeCommitHandler[] = [
    () => {
      moduleHandlers = second;
      return record(received, "first");
    },
    () => record(received, "first again"),
  ];
  const bus = createBeforeCommitBus(() => moduleHandlers);

  await bus.deliver({} as Tx, []);

  expect(received).toEqual(["first", "first again"]);
});

function record(received: string[], name: string) {
  received.push(name);
  return Promise.resolve();
}
