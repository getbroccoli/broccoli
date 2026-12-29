import { imageSchema } from "@milkdown/preset-commonmark";
import type { Node as ProseMirrorNode } from "@milkdown/prose/model";
import type { EditorView } from "@milkdown/prose/view";
import { $view } from "@milkdown/utils";
import { z } from "zod";

import { t } from "../copy";
import { buttonVariants } from "../ui";
import {
  attachmentImageId,
  imageOf,
  type MarkdownAttachment,
  type MarkdownImage,
} from "./markdownImage";

const attachmentId = z.guid();

/** The attachment ids that the editor's parsed image nodes can preview. */
export function attachmentImageIdsOf(doc: ProseMirrorNode): string[] {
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
  const plugin = $view(imageSchema.node, () => (node, view, getPos) => {
    const dom = document.createElement("span");
    dom.dataset.type = "image";
    dom.className = IMAGE_WRAPPER;
    const content = element("span", "block max-w-full");
    const bar = imageBar(node, view, getPos);
    dom.append(content, bar);
    const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
    const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
    let drawn: string | undefined;
    const refresh = () => {
      const image = imageOf(src, attachments);
      const next = `${image.kind}:${image.kind === "TEXT" ? "" : image.url}:${
        attachments === undefined ? "waiting" : "arrived"
      }`;
      if (drawn === next) return;
      drawn = next;
      if (image.kind === "IMAGE") {
        const img = element("img", "block h-auto max-w-full rounded-lg");
        img.alt = alt;
        img.loading = "lazy";
        img.src = image.url;
        content.replaceChildren(img);
        return;
      }
      content.replaceChildren(element("span", IMAGE_CHIP, imageChipLabel(image, alt, attachments)));
    };
    refresh();
    views.add(refresh);
    return {
      dom,
      ignoreMutation: () => true,
      stopEvent: (event) => bar.contains(event.target as Node | null),
      destroy: () => views.delete(refresh),
    };
  });
  return {
    plugin,
    setAttachments(next: readonly MarkdownAttachment[] | undefined) {
      attachments = next;
      for (const refresh of views) refresh();
    },
  };
}

/** What a chip says, when the image cannot be drawn: its name, or that the attachment is gone. */
function imageChipLabel(
  image: MarkdownImage,
  alt: string,
  attachments: readonly MarkdownAttachment[] | undefined,
) {
  // A missing attachment is only known once the record's attachments are read.
  if (image.kind === "TEXT" && attachments !== undefined) return t("markdown.image.unavailable");
  return alt || t("markdown.image");
}

/** The bar on the selected image, whose one button removes the image from the text. */
function imageBar(node: ProseMirrorNode, view: EditorView, getPos: () => number | undefined) {
  const bar = element("span", IMAGE_BAR);
  const button = element("button", buttonVariants({ variant: "ghost", size: "icon-xs" }));
  button.type = "button";
  button.setAttribute("aria-label", t("markdown.image.removeImage"));
  button.append(trashIcon());
  button.addEventListener("click", () => {
    const pos = getPos();
    if (pos === undefined) return;
    view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize));
    view.focus();
  });
  // Keep the image selected while the bar is pressed, so its place does not move.
  bar.addEventListener("mousedown", (event) => event.preventDefault());
  bar.append(button);
  return bar;
}

function trashIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "size-3.5 fill-current");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", TRASH_PATH);
  svg.append(path);
  return svg;
}

function element<K extends "span" | "button" | "img">(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const IMAGE_WRAPPER = [
  "relative inline-block max-w-full rounded-lg align-middle",
  "hover:ring-1 hover:ring-border",
  "[&.ProseMirror-selectednode]:ring-2 [&.ProseMirror-selectednode]:ring-ring",
  "[&.ProseMirror-selectednode]:hover:ring-2 [&.ProseMirror-selectednode]:hover:ring-ring",
].join(" ");

const IMAGE_BAR = [
  "absolute top-1 right-1 hidden items-center rounded-md border border-border",
  "bg-background/95 p-0.5 shadow-sm",
  "[.ProseMirror-selectednode_&]:flex",
].join(" ");

const IMAGE_CHIP = [
  "inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground",
  "before:size-3 before:shrink-0 before:bg-current before:content-['']",
  "before:[mask:url(\"data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='black'%20stroke-width='2'%3E%3Crect%20x='3'%20y='3'%20width='18'%20height='18'%20rx='2'/%3E%3Ccircle%20cx='8.5'%20cy='8.5'%20r='1.5'/%3E%3Cpath%20d='m21%2015-5-5L5%2021'/%3E%3C/svg%3E\")_center/contain_no-repeat]",
].join(" ");

const TRASH_PATH =
  "M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z";
