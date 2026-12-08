import { defaultValueCtx, Editor, rootCtx } from "@milkdown/core";
import { clipboard } from "@milkdown/plugin-clipboard";
import { history } from "@milkdown/plugin-history";
import { listener, listenerConfigCtx, listenerCtx } from "@milkdown/plugin-listener";
import {
  commonmark,
  htmlSchema,
  imageSchema,
  linkSchema,
  remarkPreserveEmptyLinePlugin,
} from "@milkdown/preset-commonmark";
import { gfm, taskCheckboxPlugin } from "@milkdown/preset-gfm";

import { markdownUrl } from "./markdownUrl";

type MarkdownEditorOptions = {
  root: HTMLElement;
  text: string;
  onText: (text: string) => void;
};

/** Creates the Markdown editor on `root`, calling `onText` with the Markdown after each edit. */
export async function createMarkdownEditor({
  root,
  text,
  onText,
}: MarkdownEditorOptions): Promise<Editor> {
  const editor = Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, text);
      ctx.set(listenerConfigCtx, { debounce: 0 });
      ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => onText(markdown));
    })
    .use(commonmark)
    .use(gfm)
    .use(taskCheckboxPlugin)
    .use(listener)
    .use(history)
    .use(clipboard)
    .use(imageChip)
    .use(htmlAsText)
    .use(safeLink);

  await editor.remove(remarkPreserveEmptyLinePlugin);
  return editor.create();
}

/** The text to save: `original` when the editor still holds what it loaded, else `current`. */
export function textToSave(original: string, loaded: string, current: string): string {
  return current === loaded ? original : current;
}

/** Shown when an image in the text has no alt text. */
const EMPTY_ALT_TEXT = "Image";

/** An image is a chip with its alt text, so the editor never loads one and paste adds none. */
const imageChip = imageSchema.extendSchema((previous) => (ctx) => ({
  ...previous(ctx),
  parseDOM: [],
  toDOM: (node) => {
    const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
    return ["span", { "data-type": "image" }, alt || EMPTY_ALT_TEXT];
  },
}));

/** Raw HTML in the text stays as an atom; without a `parseDOM` rule pasted HTML can never make one. */
const htmlAsText = htmlSchema.extendSchema((previous) => (ctx) => ({
  ...previous(ctx),
  parseDOM: [],
}));

/** A link keeps its address only when `markdownUrl` does; a pasted unsafe one stays its text. */
const safeLink = linkSchema.extendSchema((previous) => (ctx) => {
  const link = previous(ctx);

  return {
    ...link,
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs: (dom) => {
          if (!(dom instanceof HTMLElement)) return false;
          const href = dom.getAttribute("href") ?? "";
          if (!markdownUrl(href, "href")) return false;

          return { href, title: dom.getAttribute("title") };
        },
      },
    ],
    toDOM: (mark) => {
      const href = typeof mark.attrs.href === "string" ? mark.attrs.href : "";
      return markdownUrl(href, "href") ? ["a", { href }] : ["a", {}];
    },
  };
});
