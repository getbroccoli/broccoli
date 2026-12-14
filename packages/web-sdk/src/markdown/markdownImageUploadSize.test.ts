import { expect, it } from "vitest";

import { uploadBlockSize } from "./markdownImageUploadSize";

it("keeps the size of an image narrower than the editor", () => {
  expect(uploadBlockSize({ width: 120, height: 80 }, 600)).toStrictEqual({
    width: 120,
    height: 80,
  });
});

it("fits a wide image to the editor's width and keeps its shape", () => {
  expect(uploadBlockSize({ width: 1200, height: 600 }, 600)).toStrictEqual({
    width: 600,
    height: 300,
  });
});

it("shows an image whose size cannot be read as 160 by 96", () => {
  expect(uploadBlockSize(undefined, 600)).toStrictEqual({ width: 160, height: 96 });
});

it("fits the default size in a narrow editor", () => {
  expect(uploadBlockSize(undefined, 120)).toStrictEqual({ width: 120, height: 72 });
});

it("leaves the size uncapped when the editor has not measured itself yet", () => {
  expect(uploadBlockSize(undefined, 0)).toStrictEqual({ width: 160, height: 96 });
});
