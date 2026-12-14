// @vitest-environment happy-dom
import { readFileSync } from "node:fs";

import { editorViewCtx } from "@milkdown/core";
import { toggleTaskListCommand } from "@milkdown/preset-gfm";
import { callCommand, getMarkdown } from "@milkdown/utils";
import { expect, it, onTestFinished, vi } from "vitest";

import { createMarkdownEditor, textToSave } from "./markdownEditor";
import { attachmentImageIdsOf, createMarkdownImagePreviews } from "./markdownImagePreviews";
import { uploadImageAtCursor } from "./markdownImageUpload";

it("writes agent-written Markdown in normal form back byte-identical", async () => {
  const agentText = fixture("markdownEditor.fixture.md");

  expect(await writtenBy(agentText)).toBe(agentText);
});

it("writes Markdown in other styles in the normal form", async () => {
  expect(await writtenBy(fixture("markdownEditorStyles.fixture.md"))).toBe(
    fixture("markdownEditorStyles.expected.md"),
  );
});

it("writes the normal form of other styles back byte-identical", async () => {
  const normal = fixture("markdownEditorStyles.expected.md");

  expect(await writtenBy(normal)).toBe(normal);
});

it("writes empty text as empty text", async () => {
  expect(await writtenBy("")).toBe("");
});

it("saves the original text when the editor holds the form it loaded", () => {
  const original = fixture("markdownEditorStyles.fixture.md");
  const loaded = fixture("markdownEditorStyles.expected.md");

  expect(textToSave(original, loaded, loaded)).toBe(original);
});

it("saves the editor's text after a change", () => {
  const original = fixture("markdownEditorStyles.fixture.md");
  const loaded = fixture("markdownEditorStyles.expected.md");
  const current = `${loaded}\nOne more line.\n`;

  expect(textToSave(original, loaded, current)).toBe(current);
});

it("keeps only what the schema knows from pasted HTML", async () => {
  const { editor, view } = await editorOf("");

  paste(view.dom, "text/html", HOSTILE_HTML);

  expect(editor.action(getMarkdown())).toBe(
    "Hi **bold** click [ok](https://ok.test)\n\nx\n\n| A  | B  |\n| :- | :- |\n| 1  | 2  |\n",
  );
});

it("turns a pasted Markdown link with an unsafe address into its text", async () => {
  const { editor, view } = await editorOf("");

  paste(view.dom, "text/plain", "**b** [x](javascript:alert(1))");

  expect(editor.action(getMarkdown())).toBe("**b** x\n");
});

it("turns raw HTML in pasted Markdown text into plain text", async () => {
  const { editor, view } = await editorOf("");

  paste(view.dom, "text/plain", "line <br> end");

  expect(editor.action(getMarkdown())).toBe("line \\<br> end\n");
});

it("draws an image as a chip with its alt text and loads nothing", async () => {
  const { root } = await editorOf("![a](https://evil.test/p.png)");

  expect(root.querySelector("img[src]")).toBeNull();
  expect(root.querySelector('span[data-type="image"]')?.textContent).toBe("a");
});

it("returns each attachment ID used by an image in the editor once, in lowercase", async () => {
  const imageId = "abcd1234-0000-4000-8000-000000000001";
  const otherId = "abcd1234-0000-4000-8000-000000000002";
  const { view } = await editorOf(
    [
      `![Plan [front]](attachment:${imageId.toUpperCase()})`,
      `![Plan [copy]](attachment:${imageId})`,
      `[Download](attachment:${otherId})`,
      `~~~markdown\n![Example](attachment:${otherId})\n~~~`,
    ].join("\n\n"),
  );

  expect(attachmentImageIdsOf(view.state.doc)).toEqual([imageId]);
});

it("shows an image when its attachment arrives without changing the Markdown", async () => {
  const previews = createMarkdownImagePreviews();
  const markdown = "![Screenshot](attachment:screenshot)";
  const onText = vi.fn();
  const { root, editor } = await editorOf(markdown, onText, undefined, previews);
  expect(root.querySelector("img[src]")).toBeNull();

  previews.setAttachments([{ id: "screenshot", mimeType: "image/png", url: "/files/screen.png" }]);
  const preview = root.querySelector("img[alt=Screenshot]");
  expect(preview?.getAttribute("src")).toBe("/files/screen.png");
  expect(preview?.getAttribute("loading")).toBe("lazy");

  previews.setAttachments([
    { id: "screenshot", mimeType: "image/png", url: "/\\elsewhere.test/img" },
  ]);
  expect(root.querySelector("img[src]")).toBeNull();
  expect(editor.action(getMarkdown()).trim()).toBe(markdown);
  expect(onText).not.toHaveBeenCalled();
});

it("keeps uploads pending until onText receives the final attachment", async () => {
  const first = Promise.withResolvers<{ id: string }>();
  const second = Promise.withResolvers<{ id: string }>();
  const firstId = "00000000-0000-4000-8000-000000000001";
  const secondId = "00000000-0000-4000-8000-000000000002";
  let text = "";
  const pendingAtText = vi.fn<(pending: boolean, text: string) => void>();
  const images = {
    uploadOf: () => (file: File) => (file.name === "first.png" ? first.promise : second.promise),
    showRefusal: () => {},
    onPendingChange: (pending: boolean) => pendingAtText(pending, text),
  };
  const { editor } = await editorOf(
    "Notes",
    (value) => {
      text = value;
    },
    images,
  );
  for (const name of ["first.png", "second.png"]) {
    uploadImageAtCursor(editor, new File(["image"], name, { type: "image/png" }));
  }
  await vi.waitFor(() => expect(pendingAtText).toHaveBeenLastCalledWith(true, expect.any(String)));
  first.resolve({ id: firstId });
  await vi.waitFor(() => expect(text).toContain(`attachment:${firstId}`));
  expect(pendingAtText).toHaveBeenCalledTimes(1);

  second.resolve({ id: secondId });
  await vi.waitFor(() =>
    expect(pendingAtText).toHaveBeenLastCalledWith(
      false,
      expect.stringContaining(`attachment:${secondId}`),
    ),
  );
  expect(pendingAtText).toHaveBeenCalledTimes(2);
});

it("replaces the upload chip with an attachment at the original place after an edit", async () => {
  const pending = Promise.withResolvers<{ id: string }>();
  const images = { uploadOf: () => () => pending.promise, showRefusal: () => {} };
  const { editor, root, view } = await editorOf("Notes", undefined, images);
  const id = "00000000-0000-4000-8000-000000000001";

  uploadImageAtCursor(editor, new File(["image"], "proof.png", { type: "image/png" }));
  expect(root.querySelector("[role=status]")?.textContent).toContain("proof.png");
  expect(editor.action(getMarkdown())).toBe("Notes\n");
  view.dispatch(view.state.tr.insertText("!", 6));
  pending.resolve({ id });

  await vi.waitFor(() =>
    expect(editor.action(getMarkdown())).toBe(`![proof.png](attachment:${id})Notes!\n`),
  );
  expect(root.querySelector("[role=status]")).toBeNull();
});

it("aborts an in-flight image upload when the editor is destroyed", async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const pending = Promise.withResolvers<{ refusal: string }>();
  const showRefusal = vi.fn();
  const images = {
    uploadOf: () => (_file: File, signal: AbortSignal) => {
      started.resolve(signal);
      return pending.promise;
    },
    showRefusal,
  };
  const { editor } = await editorOf("Notes", undefined, images);
  uploadImageAtCursor(editor, new File(["image"], "proof.png", { type: "image/png" }));
  const signal = await started.promise;
  expect(signal.aborted).toBe(false);

  const destroyed = editor.destroy();
  expect(signal.aborted).toBe(true);
  pending.resolve({ refusal: "Upload cancelled." });
  await destroyed;

  expect(showRefusal).toHaveBeenCalledExactlyOnceWith(undefined);
});

it("drops an image queued before the editor is destroyed", async () => {
  const upload = vi.fn(() => Promise.resolve({ id: "image-id" }));
  const images = { uploadOf: () => upload, showRefusal: () => {} };
  const { editor } = await editorOf("Notes", undefined, images);
  uploadImageAtCursor(editor, new File(["image"], "proof.png", { type: "image/png" }));
  await editor.destroy();

  expect(upload).not.toHaveBeenCalled();
});

it("keeps a refused upload in place with its reason without changing the text", async () => {
  const images = {
    uploadOf: () => () => Promise.resolve({ refusal: "Upload refused." }),
    showRefusal: () => {},
  };
  const { editor, root } = await editorOf("Notes", undefined, images);

  uploadImageAtCursor(editor, new File(["image"], "proof.png", { type: "image/png" }));

  await vi.waitFor(() =>
    expect(root.querySelector("[role=alert]")?.textContent).toBe("Upload refused."),
  );
  expect(root.querySelector("[role=status]")).toBeNull();
  expect(editor.action(getMarkdown())).toBe("Notes\n");
});

it("draws a link with an unsafe address without href", async () => {
  const { root } = await editorOf("[x](javascript:alert(1)) and [ok](https://ok.test)");

  const hrefs = [...root.querySelectorAll("a")].map((link) => link.getAttribute("href"));

  expect(hrefs).toEqual([null, "https://ok.test"]);
});

it("writes no line break tag for empty paragraphs a person leaves", async () => {
  const { editor, view } = await editorOf("a\n\nb\n");
  const { paragraph } = view.state.schema.nodes;
  const afterFirst = view.state.doc.child(0).nodeSize;

  view.dispatch(view.state.tr.insert(afterFirst, [paragraph!.create(), paragraph!.create()]));

  expect(editor.action(getMarkdown())).toBe("a\n\n\n\n\n\nb\n");
});

it("ticks an open task when its box is clicked", async () => {
  const { editor, root } = await editorOf("- [ ] open\n- [x] done\n");
  const box = root.querySelector<HTMLInputElement>(
    'li[data-item-type="task"] input[type="checkbox"]',
  );
  expect(box?.checked).toBe(false);

  box?.click();

  expect(editor.action(getMarkdown())).toBe("- [x] open\n- [x] done\n");
});

it("writes a task item left empty as text that loads back the same", async () => {
  const { editor, view } = await editorOf("");
  editor.action(callCommand(toggleTaskListCommand.key));
  view.dispatch(view.state.tr.insertText("temp"));

  pressEnter(view.dom);
  const written = editor.action(getMarkdown());

  expect(written).toMatch(/^- \[ \] temp\n/);
  expect(await writtenBy(written)).toBe(written);
});

it("keeps sending the text after a task item is left empty", async () => {
  const texts: string[] = [];
  const { editor, view } = await editorOf("", (text) => texts.push(text));
  editor.action(callCommand(toggleTaskListCommand.key));
  view.dispatch(view.state.tr.insertText("temp"));

  pressEnter(view.dom);
  pressEnter(view.dom);
  view.dispatch(view.state.tr.insertText("Y"));

  await vi.waitFor(() => expect(texts.at(-1)).toBe("- [ ] temp\n\nY\n"));
});

it("keeps the check of a task holding only an image after another paragraph changes", async () => {
  const task = "- [x] ![Proof](attachment:00000000-0000-4000-8000-000000000001)\n";
  const { editor, view } = await editorOf(`${task}\nNotes\n`);

  view.dispatch(view.state.tr.insertText("!", view.state.doc.content.size - 1));

  expect(editor.action(getMarkdown())).toBe(`${task}\nNotes!\n`);
});

it.for(["-\n", "1.\n", "#\n"])("writes the empty block %j back byte-identical", async (text) => {
  expect(await writtenBy(text)).toBe(text);
});

const HOSTILE_HTML =
  '<p>Hi <b>bold</b> <a href="javascript:alert(1)">click</a> <a href="https://ok.test">ok</a></p>' +
  "<script>alert(1)</script>" +
  '<img src="https://evil.test/p.png">' +
  '<iframe src="https://evil.test"></iframe>' +
  '<span data-type="html" data-value="&lt;img src=x onerror=alert(1)&gt;">x</span>' +
  "<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>";

function fixture(name: string) {
  return readFileSync(new URL(name, import.meta.url), "utf8");
}

async function editorOf(
  text: string,
  onText: (text: string) => void = () => {},
  images?: Parameters<typeof createMarkdownEditor>[0]["images"],
  previews?: Parameters<typeof createMarkdownEditor>[0]["previews"],
) {
  const root = document.createElement("div");
  const editor = await createMarkdownEditor({ root, text, onText, images, previews });
  onTestFinished(async () => {
    await editor.destroy();
  });
  return { root, editor, view: editor.ctx.get(editorViewCtx) };
}

async function writtenBy(text: string) {
  const { editor } = await editorOf(text);
  return editor.action(getMarkdown());
}

/** Pastes as a browser does: a paste event whose clipboard holds the data. */
function paste(target: HTMLElement, type: "text/html" | "text/plain", data: string) {
  const clipboardData = new DataTransfer();
  clipboardData.setData(type, data);
  target.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
}

/** Presses Enter as a person does, through the editor's key handling. */
function pressEnter(target: HTMLElement) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}
