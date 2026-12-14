import { t } from "../copy";
import { buttonVariants } from "../ui";
import { type ImageSize, uploadBlockSize } from "./markdownImageUploadSize";

/** What the failed block's two buttons do. */
export type UploadBlockActions = { retry: () => void; remove: () => void };

/** The place an uploading image holds in the editor, which turns into the image or a refusal. */
export type UploadBlock = {
  dom: HTMLElement;
  /** Puts the spinner and the name back, as a retry starts. */
  showUploading: () => void;
  /** Shows why the image was refused, with buttons to upload it again or drop it. */
  showFailure: (reason: string, actions: UploadBlockActions) => void;
};

/**
 * The block shown in place of an image that is uploading: a spinner and the file's name, at the
 * image's own size when the browser can read it, and then its refusal with Retry and Remove.
 */
export function createUploadBlock(file: File, availableWidth: number): UploadBlock {
  let size = uploadBlockSize(undefined, availableWidth);
  let showingFailure = false;
  const dom = document.createElement("span");
  const spinner = element("span", SPINNER);
  spinner.setAttribute("aria-hidden", "true");
  const name = element("span", "w-full truncate px-1 text-center", file.name);
  name.title = file.name;

  const showUploading = () => {
    showingFailure = false;
    dom.className = UPLOADING_BLOCK;
    dom.setAttribute("role", "status");
    dom.setAttribute("aria-label", t("attachments.uploading", { name: file.name }));
    dom.style.width = `${size.width}px`;
    dom.style.aspectRatio = `${size.width} / ${size.height}`;
    dom.replaceChildren(spinner, name);
  };
  showUploading();

  void measuredSizeOf(file).then((natural) => {
    if (natural === undefined) return;
    size = uploadBlockSize(natural, availableWidth);
    if (!showingFailure) showUploading();
  });

  return {
    dom,
    showUploading,
    showFailure(reason, actions) {
      showingFailure = true;
      dom.className = FAILED_BLOCK;
      dom.removeAttribute("role");
      dom.removeAttribute("aria-label");
      dom.style.removeProperty("width");
      dom.style.removeProperty("aspect-ratio");
      const message = element("span", "max-w-full text-center break-words text-destructive");
      message.setAttribute("role", "alert");
      message.textContent = reason;
      const buttons = element("span", "flex items-center gap-1");
      buttons.append(
        actionButton(t("attachments.retry"), actions.retry),
        actionButton(t("markdown.image.remove"), actions.remove),
      );
      dom.replaceChildren(message, buttons);
    },
  };
}

/** The file's own size, which the browser decodes cheaply and which never leaves the page. */
async function measuredSizeOf(file: File): Promise<ImageSize | undefined> {
  if (typeof createImageBitmap !== "function") return undefined;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    return { width: bitmap.width, height: bitmap.height };
  } catch {
    return undefined;
  } finally {
    bitmap?.close();
  }
}

function actionButton(label: string, onClick: () => void) {
  const button = element("button", buttonVariants({ variant: "ghost", size: "xs" }), label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function element<K extends "span" | "button">(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const UPLOADING_BLOCK = [
  "inline-flex max-w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg",
  "border border-border bg-muted/50 p-2 align-bottom text-xs text-muted-foreground",
].join(" ");

const FAILED_BLOCK = [
  "inline-flex max-w-full flex-col items-center gap-1.5 rounded-lg border border-border",
  "bg-muted/50 px-2 py-1.5 align-bottom text-xs text-muted-foreground",
].join(" ");

const SPINNER = [
  "size-4 shrink-0 rounded-full border-2 border-border border-t-foreground",
  "motion-safe:animate-spin",
].join(" ");
