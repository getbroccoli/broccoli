// @vitest-environment happy-dom
import { editorViewCtx } from "@milkdown/core";
import { selectTextNearPosCommand } from "@milkdown/preset-commonmark";
import { callCommand, getMarkdown } from "@milkdown/utils";
import { expect, it, onTestFinished } from "vitest";

import { createMarkdownEditor } from "./markdownEditor";
import { linkTargetOf, removeLinkAt, setLinkAt } from "./markdownLink";

const TWO_LINKS = "[Alpha](https://a.test) and [Beta](https://b.test)\n";

it("sets the address of the link the form was opened on, not the one selected since", async () => {
  const editor = await editorOf(TWO_LINKS);
  putCaretIn(editor, "Alpha");
  const target = linkTargetOf(editor);
  putCaretIn(editor, "Beta");

  setLinkAt(editor, target, "https://new.test");

  expect(editor.action(getMarkdown())).toBe(
    "[Alpha](https://new.test) and [Beta](https://b.test)\n",
  );
});

it("removes the link the form was opened on, not the one selected since", async () => {
  const editor = await editorOf(TWO_LINKS);
  putCaretIn(editor, "Alpha");
  const target = linkTargetOf(editor);
  putCaretIn(editor, "Beta");

  removeLinkAt(editor, target);

  expect(editor.action(getMarkdown())).toBe("Alpha and [Beta](https://b.test)\n");
});

it("keeps a link's title when its address changes", async () => {
  const editor = await editorOf('[Guide](https://example.com "Operator guide")\n');
  putCaretIn(editor, "Guide");

  setLinkAt(editor, linkTargetOf(editor), "https://new.test");

  expect(editor.action(getMarkdown())).toBe('[Guide](https://new.test "Operator guide")\n');
});

async function editorOf(text: string) {
  const editor = await createMarkdownEditor({
    root: document.createElement("div"),
    text,
    onText: () => {},
  });
  onTestFinished(async () => {
    await editor.destroy();
  });
  return editor;
}

/** Puts the caret inside `word` of the first paragraph, as a click there does. */
function putCaretIn(editor: Awaited<ReturnType<typeof editorOf>>, word: string) {
  const { doc } = editor.ctx.get(editorViewCtx).state;
  const pos = 1 + doc.textContent.indexOf(word) + 2;
  editor.action(callCommand(selectTextNearPosCommand.key, { pos }));
}
