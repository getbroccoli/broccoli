import { expect, it } from "vitest";

import { attachmentIdsInMarkdown, mergeMarkdownAttachments } from "./attachmentMarkdown";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

it("lists each attachment id named in Markdown once, in lowercase", () => {
  const text = [
    `![Plan](attachment:${ID.toUpperCase()})`,
    `![Plan again](attachment:${ID})`,
    `[Download](attachment:${OTHER_ID})`,
    "attachment:not-a-guid",
  ].join("\n");

  expect(attachmentIdsInMarkdown(text)).toEqual([ID, OTHER_ID].sort());
});

it("merges a lookup result over the loaded attachments by lowercase id", () => {
  const loaded = [{ id: ID, mimeType: "image/png", url: "/files/old" }];
  const found = [
    { id: ID.toUpperCase(), mimeType: "image/png", url: "/files/new" },
    { id: OTHER_ID, mimeType: "image/jpeg", url: "/files/other" },
  ];

  expect(mergeMarkdownAttachments(loaded, found)).toEqual([
    { id: ID.toUpperCase(), mimeType: "image/png", url: "/files/new" },
    { id: OTHER_ID, mimeType: "image/jpeg", url: "/files/other" },
  ]);
});
