import { expect, it } from "vitest";

import { imageMarkdownOf, imageOf } from "./markdownImage";
import { markdownUrl } from "./markdownUrl";

it("writes Markdown for an inline attachment image", () => {
  expect(imageMarkdownOf("shot.png", "a1")).toBe("![shot.png](attachment:a1)");
});

it("escapes brackets and backslashes in the image name", () => {
  expect(imageMarkdownOf(String.raw`a [1]\b.png`, "a1")).toBe(
    String.raw`![a \[1\]\\b.png](attachment:a1)`,
  );
});

it("resolves the written image's address to an inline attachment", () => {
  const attachments = [{ id: ID, mimeType: "image/png", url: "/files/1" }];
  const markdown = imageMarkdownOf("shot.png", ID);
  const src = markdown.match(/\]\(([^)]+)\)$/)?.[1] ?? "";

  expect(imageOf(markdownUrl(src, "src"), attachments)).toStrictEqual({
    kind: "IMAGE",
    url: "/files/1",
  });
});

it.for([
  { mimeType: "image/png", url: "/files/1" },
  { mimeType: "image/jpeg", url: "/files/1" },
])("shows a listed $mimeType attachment as an image", ({ mimeType, url }) => {
  expect(imageOf(`attachment:${ID}`, [{ id: ID, mimeType, url }])).toStrictEqual({
    kind: "IMAGE",
    url,
  });
});

it("matches an attachment id written in capitals", () => {
  const attachments = [{ id: ID, mimeType: "image/png", url: "/files/1" }];

  expect(imageOf(`attachment:${ID.toUpperCase()}`, attachments)).toStrictEqual({
    kind: "IMAGE",
    url: "/files/1",
  });
});

it("shows a listed PDF attachment as a link", () => {
  const attachments = [{ id: ID, mimeType: "application/pdf", url: "/files/1" }];

  expect(imageOf(`attachment:${ID}`, attachments)).toStrictEqual({
    kind: "LINK",
    url: "/files/1",
  });
});

it("shows an attachment missing from the list as text", () => {
  const attachments = [{ id: OTHER_ID, mimeType: "image/png", url: "/files/2" }];

  expect(imageOf(`attachment:${ID}`, attachments)).toStrictEqual({ kind: "TEXT" });
});

it("shows an attachment as text when no list is given", () => {
  expect(imageOf(`attachment:${ID}`, undefined)).toStrictEqual({ kind: "TEXT" });
});

it.for(["//evil.test/x", "https://evil.test/x"])(
  "shows a listed image whose url is %s as text",
  (url) => {
    expect(imageOf(`attachment:${ID}`, [{ id: ID, mimeType: "image/png", url }])).toStrictEqual({
      kind: "TEXT",
    });
  },
);

it("shows an external image as a link to its address", () => {
  expect(imageOf("https://x.test/a.png", undefined)).toStrictEqual({
    kind: "LINK",
    url: "https://x.test/a.png",
  });
});

it("shows an image with another scheme as text", () => {
  expect(imageOf("javascript:alert(1)", undefined)).toStrictEqual({ kind: "TEXT" });
});

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
