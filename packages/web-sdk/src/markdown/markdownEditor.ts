import {
  defaultValueCtx,
  Editor,
  EditorStatus,
  remarkStringifyOptionsCtx,
  rootCtx,
} from "@milkdown/core";
import { clipboard } from "@milkdown/plugin-clipboard";
import { history } from "@milkdown/plugin-history";
import { listener, listenerConfigCtx, listenerCtx } from "@milkdown/plugin-listener";
import { dropCursor } from "@milkdown/prose/dropcursor";
import {
  commonmark,
  htmlSchema,
  imageSchema,
  linkSchema,
  paragraphSchema,
  remarkPreserveEmptyLinePlugin,
} from "@milkdown/preset-commonmark";
import { extendListItemSchemaForTask, gfm, taskCheckboxPlugin } from "@milkdown/preset-gfm";
import { $prose } from "@milkdown/utils";

import { t } from "../copy";
import { createMarkdownImagePreviews } from "./markdownImagePreviews";
import {
  cancelImageUploads,
  type MarkdownImageOptions,
  markdownImageUpload,
} from "./markdownImageUpload";
import { markdownUrl } from "./markdownUrl";

type MarkdownEditorOptions = {
  root: HTMLElement;
  text: string;
  onText: (text: string) => void;
  images?: MarkdownImageOptions;
  previews?: ReturnType<typeof createMarkdownImagePreviews>;
};

/** Creates the Markdown editor on `root`, calling `onText` with the Markdown after each edit. */
export async function createMarkdownEditor({
  root,
  text,
  onText,
  images,
  previews = createMarkdownImagePreviews(),
}: MarkdownEditorOptions): Promise<Editor> {
  const editor = Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, text);
      ctx.set(listenerConfigCtx, { debounce: 0 });
      // A list a command makes has no marker of its own; write it as the fixture lists are written.
      ctx.update(remarkStringifyOptionsCtx, (options) => ({
        ...options,
        bullet: "-" as const,
      }));
      ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => onText(markdown));
    })
    .use(commonmark)
    .use(gfm)
    .use(taskCheckboxPlugin)
    .use(listener)
    .use(history)
    .use(clipboard)
    .use(dropLine)
    .use(imageChip)
    .use(previews.plugin)
    .use(htmlAsText)
    .use(safeLink)
    .use(emptyParagraphChildren)
    .use(emptyTaskItemAsPlain);

  if (images) {
    editor.use(markdownImageUpload(images)).onStatusChange((status) => {
      if (status === EditorStatus.OnDestroy) cancelImageUploads(editor);
    });
  }
  await editor.remove(remarkPreserveEmptyLinePlugin);
  return editor.create();
}

/** The text to save: `original` when the editor still holds what it loaded, else `current`. */
export function textToSave(original: string, loaded: string, current: string): string {
  return current === loaded ? original : current;
}

/** Draws the line where a dragged file or image will land, in the accent colour. */
const dropLine = $prose(() => dropCursor({ color: "var(--brand)", width: 2 }));

/** The image's HTML form is inert, including when copied out of the editor. */
const imageChip = imageSchema.extendSchema((previous) => (ctx) => ({
  ...previous(ctx),
  parseDOM: [],
  toDOM: (node) => {
    const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
    return ["span", { "data-type": "image" }, alt || t("markdown.image")];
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

/**
 * An empty paragraph writes with no children of its own, which the task-list writer cannot read:
 * it asks for their length. Give such a paragraph an empty child list, so the writer reads it.
 */
const emptyParagraphChildren = paragraphSchema.extendSchema((previous) => (ctx) => {
  const paragraph = previous(ctx);
  const { toMarkdown } = paragraph;

  return {
    ...paragraph,
    toMarkdown: toMarkdown && {
      ...toMarkdown,
      runner: (state, node) => {
        if (node.content.size === 0) state.addNode("paragraph", []);
        else toMarkdown.runner(state, node);
      },
    },
  };
});

/**
 * A task item with no text writes as an empty bullet item: Markdown reads no task check without
 * text after it, so a check written here would load back as the literal text `[ ]`. Only an item
 * that is exactly one empty paragraph counts, so an item holding an image keeps its check.
 */
const emptyTaskItemAsPlain = extendListItemSchemaForTask.extendSchema((previous) => (ctx) => {
  const item = previous(ctx);
  const { toMarkdown } = item;

  return {
    ...item,
    toMarkdown: toMarkdown && {
      ...toMarkdown,
      runner: (state, node) => {
        const attrs = node.attrs as { checked?: unknown; spread?: boolean };
        const only = node.childCount === 1 ? node.firstChild : null;
        const empty = only?.type.name === "paragraph" && only.content.size === 0;
        if (attrs.checked != null && empty) {
          const spread = attrs.spread === true;
          state
            .openNode("listItem", void 0, { spread })
            .next(node.content)
            .closeNode();
          return;
        }
        toMarkdown.runner(state, node);
      },
    },
  };
});
