import { ApplicationError } from "@getbroccoli/sdk";
import { expect, it } from "vitest";

import { imageDownloadOf } from "./fileOperation";

it("refuses an image a preview holds without its bytes, as the web route does", () => {
  const image = { content: Buffer.alloc(0), mimeType: "image/png" };

  expect(() => imageDownloadOf("logo", image)).toThrow(
    new ApplicationError("NOT_FOUND", "Not copied to the preview."),
  );
});
