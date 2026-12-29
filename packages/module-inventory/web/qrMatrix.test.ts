import decodeQR from "@paulmillr/qr/decode.js";
import { expect, it } from "vitest";

import { assetAddress } from "./labels";
import { qrMatrix } from "./qrMatrix";

it("decodes the QR code of an asset address back to that address", () => {
  const address = assetAddress("http://localhost:3000", "00000000-0000-4000-8000-000000000071");
  const matrix = qrMatrix(address);

  expect(decodeMatrix(matrix)).toBe(address);
});

/** The matrix as an RGBA image the decoder reads, each module drawn as a 4×4 block. */
function decodeMatrix(matrix: readonly (readonly boolean[])[]): string {
  const scale = 4;
  const modules = matrix.length;
  const width = modules * scale;
  const data = new Uint8Array(width * width * 4);
  for (let y = 0; y < modules; y += 1) {
    for (let x = 0; x < modules; x += 1) {
      const channel = matrix[y]?.[x] ? 0 : 255;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const pixel = ((y * scale + dy) * width + (x * scale + dx)) * 4;
          data[pixel] = channel;
          data[pixel + 1] = channel;
          data[pixel + 2] = channel;
          data[pixel + 3] = 255;
        }
      }
    }
  }
  return decodeQR({ width, height: width, data });
}
