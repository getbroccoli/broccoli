import type { Response } from "express";
import { expect, test, vi } from "vitest";
import { sendFile } from "./sendFile";

test("an empty file returns a non-cacheable preview placeholder", () => {
  const headers = new Headers();
  const response = {
    status: vi.fn().mockReturnThis(),
    type: vi.fn().mockReturnThis(),
    set(name: string | Record<string, string>, value?: string) {
      if (typeof name === "string") headers.set(name, value!);
      else for (const [field, content] of Object.entries(name)) headers.set(field, content);
      return this;
    },
    send: vi.fn(),
  };

  sendFile({ content: Buffer.alloc(0), mimeType: "image/png" }, response as unknown as Response);

  expect(response.status).toHaveBeenCalledWith(404);
  expect(response.type).toHaveBeenCalledWith(expect.stringMatching(/^(text\/plain|text|txt)$/));
  expect(headers.get("Cache-Control")).toBe("no-store");
  expect(response.send).toHaveBeenCalledWith("Not copied to the preview.");
});
