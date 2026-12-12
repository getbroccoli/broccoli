import { expect, it } from "vitest";

import { hasUnloadedMarkdownImages } from "./hasUnloadedMarkdownImages";

it.each(["proof.png", String.raw`proof \[1\]\\copy.png`])(
  "finds a missing attachment for the image labelled %s after a loaded image",
  (label) => {
    const text = `![Map](attachment:${mapId})\n![${label}](attachment:${proofId.toUpperCase()})`;

    expect(hasUnloadedMarkdownImages(text, [{ id: mapId }])).toBe(true);
  },
);

it("stops looking once every image attachment has loaded", () => {
  const text = `![Map](attachment:${mapId})\n![Proof](attachment:${proofId})`;

  expect(hasUnloadedMarkdownImages(text, [{ id: proofId }, { id: mapId }])).toBe(false);
});

it("matches an image attachment regardless of ID case", () => {
  const text = `![Proof](attachment:${proofId.toUpperCase()})`;

  expect(hasUnloadedMarkdownImages(text, [{ id: proofId }])).toBe(false);
});

it("ignores links to attachments and ordinary web images", () => {
  const text = `[Download](attachment:${proofId})\n![Map](https://example.com/map.png)`;

  expect(hasUnloadedMarkdownImages(text, [])).toBe(false);
});

const mapId = "01234567-abcd-4567-8901-234567890abc";
const proofId = "abcdef01-2345-4678-9012-3456789abcde";
