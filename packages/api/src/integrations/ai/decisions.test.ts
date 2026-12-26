import { expect, it } from "vitest";
import { DecisionsError } from "@getbroccoli/sdk/ai";

import { MAX_ANSWER_BYTES, readBody, refusal } from "./decisions";

it("keeps a refusal retryable when its body stream breaks", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error("Connection reset"));
    },
  });
  const response = new Response(body, { status: 403 });

  const error = await refusal(response);

  expect(error).toBeInstanceOf(DecisionsError);
  expect(error.retryable).toBe(true);
});

it("gives up on an answer over the byte limit", async () => {
  const response = new Response(Buffer.alloc(MAX_ANSWER_BYTES + 1));

  await expect(readBody(response)).rejects.toMatchObject({ retryable: false });
});
