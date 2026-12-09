import { expect, it } from "vitest";
import type {
  NotificationEmailBlock,
  NotificationEmailContent,
  NotificationEmailContext,
} from "@getbroccoli/sdk/notifications";

import { moduleEmailContent, ModuleEmailRefusedError } from "./moduleEmailContent";

const context: NotificationEmailContext = {
  recipientEmail: "ben@example.com",
  linkOrigin: "https://hr.example.com",
  companyName: "Acme Corp",
};

const content: NotificationEmailContent = {
  subject: "Sam Lee reported a problem with I-2",
  blocks: [
    { type: "heading", text: "A problem with I-2" },
    { type: "paragraph", text: "I-2 on 4 December 2026" },
    { type: "note", text: "The lid is cracked.", author: "Sam Lee" },
  ],
  action: { label: "Open the item", path: "/items/I-2", hint: "See what Sam reported." },
  reason: "you coordinate this item",
};

it("shows the company, the module's blocks, the button and its paste link, then the footer", () => {
  expect(moduleEmailContent(content, context)).toEqual({
    subject: "Sam Lee reported a problem with I-2",
    blocks: [
      { type: "company", name: "Acme Corp" },
      { type: "heading", text: "A problem with I-2" },
      { type: "paragraph", text: "I-2 on 4 December 2026" },
      { type: "note", text: "The lid is cracked.", author: "Sam Lee" },
      {
        type: "button",
        label: "Open the item",
        link: "https://hr.example.com/items/I-2",
        hint: "See what Sam reported.",
      },
      { type: "pasteLink", link: "https://hr.example.com/items/I-2" },
    ],
    footer: "Sent to ben@example.com because you coordinate this item.",
  });
});

it("collapses whitespace and newlines in the subject to one line", () => {
  expect(moduleEmailContent({ ...content, subject: "A\nB\t C" }, context).subject).toBe("A B C");
});

it.for([
  "//evil.example/x",
  "https://evil.example/x",
  "/\\evil.example",
  "javascript:alert(1)",
  "items",
])("refuses the action path %s", (path) => {
  const action = { ...content.action!, path };

  expect(() => moduleEmailContent({ ...content, action }, context)).toThrow(
    refused("link_off_instance"),
  );
});

it.for([
  { type: "button", label: "Pay now", link: "https://evil.example", hint: "" },
  { type: "pasteLink", link: "https://evil.example" },
  { type: "company", name: "Evil Corp" },
])("refuses a module block of type $type", (block) => {
  const blocks = [block as unknown as NotificationEmailBlock];

  expect(() => moduleEmailContent({ ...content, blocks }, context)).toThrow(
    refused("block_not_allowed"),
  );
});

it("shows only the declared fields of a module's block", () => {
  const blocks = [
    { type: "heading", text: "A problem", link: "https://evil.example" },
    { type: "note", text: "Cracked.", author: "Sam Lee", name: "Evil Corp" },
  ] as unknown as NotificationEmailBlock[];

  const email = moduleEmailContent({ ...content, blocks, action: null }, context);

  expect(email.blocks).toEqual([
    { type: "company", name: "Acme Corp" },
    { type: "heading", text: "A problem" },
    { type: "note", text: "Cracked.", author: "Sam Lee" },
  ]);
});

it.for([
  { linkOrigin: "https://hr.example.com", link: "https://hr.example.com/items/I-2?x=1" },
  { linkOrigin: "", link: "/items/I-2?x=1" },
])("links /items/I-2?x=1 to $link on the origin '$linkOrigin'", ({ linkOrigin, link }) => {
  const action = { ...content.action!, path: "/items/I-2?x=1" };

  const { blocks } = moduleEmailContent({ ...content, action }, { ...context, linkOrigin });

  expect(blocks).toContainEqual(expect.objectContaining({ type: "button", link }));
  expect(blocks).toContainEqual({ type: "pasteLink", link });
});

it("shows no button or paste link without an action", () => {
  const { blocks } = moduleEmailContent({ ...content, action: null }, context);

  expect(blocks.map(({ type }) => type)).toEqual(["company", "heading", "paragraph", "note"]);
});

function refused(why: string) {
  return expect.objectContaining({ name: ModuleEmailRefusedError.name, why }) as unknown;
}
