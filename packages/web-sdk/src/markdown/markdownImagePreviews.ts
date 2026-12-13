import { imageSchema } from "@milkdown/preset-commonmark";
import type { Node } from "@milkdown/prose/model";
import { $view } from "@milkdown/utils";
import { z } from "zod";

import { t } from "../copy";
import { attachmentImageId, imageOf, type MarkdownAttachment } from "./markdownImage";

const attachmentId = z.guid();

/** The attachment ids that the editor's parsed image nodes can preview. */
export function attachmentImageIdsOf(doc: Node): string[] {
  const ids = new Set<string>();
  doc.descendants((node) => {
    if (node.type.name !== "image" || typeof node.attrs.src !== "string") return;
    const id = attachmentImageId(node.attrs.src);
    if (id !== undefined && attachmentId.safeParse(id).success) ids.add(id);
  });
  return [...ids].sort();
}

/** Keeps the image views in an editor current as the record's attachments arrive. */
export function createMarkdownImagePreviews() {
  let attachments: readonly MarkdownAttachment[] | undefined;
  const views = new Set<() => void>();
  const plugin = $view(imageSchema.node, () => (node) => {
    const dom = document.createElement("span");
    const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
    const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
    let shown: string | null | undefined;
    const refresh = () => {
      const image = imageOf(src, attachments);
      const url = image.kind === "IMAGE" ? image.url : null;
      if (shown === url) return;
      shown = url;
      dom.dataset.type = "image";
      if (url === null) {
        dom.className = IMAGE_CHIP;
        dom.textContent = alt || t("markdown.image");
      } else {
        const img = document.createElement("img");
        img.alt = alt;
        img.loading = "lazy";
        img.src = url;
        dom.className = "inline-block max-w-full align-middle [&_img]:h-auto";
        dom.replaceChildren(img);
      }
    };
    refresh();
    views.add(refresh);
    return { dom, ignoreMutation: () => true, destroy: () => views.delete(refresh) };
  });
  return {
    plugin,
    setAttachments(next: readonly MarkdownAttachment[] | undefined) {
      attachments = next;
      for (const refresh of views) refresh();
    },
  };
}

const IMAGE_CHIP = [
  "inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground",
  "before:size-3 before:shrink-0 before:bg-current before:content-['']",
  "before:[mask:url(\"data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='black'%20stroke-width='2'%3E%3Crect%20x='3'%20y='3'%20width='18'%20height='18'%20rx='2'/%3E%3Ccircle%20cx='8.5'%20cy='8.5'%20r='1.5'/%3E%3Cpath%20d='m21%2015-5-5L5%2021'/%3E%3C/svg%3E\")_center/contain_no-repeat]",
].join(" ");
