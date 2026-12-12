import { editorViewCtx, parserCtx, type Editor } from "@milkdown/core";
import { Plugin, PluginKey } from "@milkdown/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import { t } from "../copy";
import { imageMarkdownOf, IMAGE_MIME_TYPES } from "./markdownImage";

export type UploadMarkdownImage = (
  file: File,
  signal: AbortSignal,
) => Promise<{ id: string } | { refusal: string }>;

type Options = {
  uploadOf: () => UploadMarkdownImage | undefined;
  showRefusal: (refusal: string | undefined) => void;
};

/** Keeps an upload's place mapped through edits without putting a placeholder in the saved text. */
export function markdownImageUpload({ uploadOf, showRefusal }: Options) {
  return $prose((ctx) => {
    const receive = (view: EditorView, files: readonly File[], pos: number) =>
      receiveImages(view, files, pos, { uploadOf, showRefusal }, ctx.get(parserCtx));
    return new Plugin<DecorationSet>({
      key: uploads,
      view(view) {
        const controller = new AbortController();
        uploadControllers.set(view, controller);
        return {
          destroy() {
            controller.abort();
            uploadControllers.delete(view);
          },
        };
      },
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, previous) {
          const change = transaction.getMeta(uploads) as UploadChange | undefined;
          let widgets = previous.map(transaction.mapping, transaction.doc);
          if (change && "add" in change) widgets = widgets.add(transaction.doc, [change.add]);
          if (change && "remove" in change)
            widgets = widgets.remove(
              widgets.find(
                undefined,
                undefined,
                (spec: { uploadId?: symbol }) => spec.uploadId === change.remove,
              ),
            );
          return widgets;
        },
      },
      props: {
        decorations: (state) => uploads.getState(state),
        handlePaste(view, event) {
          const files = Array.from(event.clipboardData?.files ?? []);
          return receive(
            view,
            files.filter(({ type }) => type.startsWith("image/")),
            view.state.selection.from,
          );
        },
        handleDrop(view, event) {
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (files.length === 0 || !uploadOf() || !view.editable) return false;
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
          return receive(view, files, target?.pos ?? view.state.selection.from);
        },
      },
    });
  });
}

/** Stops uploads before the editor starts tearing down its plugins. */
export function cancelImageUploads(editor: Editor) {
  editor.action((ctx) => {
    if (ctx.isInjected(editorViewCtx)) uploadControllers.get(ctx.get(editorViewCtx))?.abort();
  });
}

/** Tries a file chosen in the toolbar at the selection the editor still holds. */
export function uploadImageAtCursor(
  editor: Editor,
  file: File,
  { uploadOf, showRefusal }: Options,
) {
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    receiveImages(
      view,
      [file],
      view.state.selection.from,
      { uploadOf, showRefusal },
      ctx.get(parserCtx),
    );
  });
}

type ParseMarkdown = (markdown: string) => EditorView["state"]["doc"];

function receiveImages(
  view: EditorView,
  files: readonly File[],
  pos: number,
  { uploadOf, showRefusal }: Options,
  parse: ParseMarkdown,
): boolean {
  const upload = uploadOf();
  const signal = uploadControllers.get(view)?.signal;
  if (!upload || !signal || signal.aborted || !view.editable || files.length === 0) return false;
  showRefusal(undefined);
  for (const file of files) {
    if (!IMAGE_MIME_TYPES.includes(file.type)) {
      showRefusal(t("attachments.unsupportedFile"));
      continue;
    }
    void uploadAt(view, file, pos, upload, signal, parse, showRefusal);
  }
  return true;
}

type UploadChange = { add: Decoration } | { remove: symbol };
const uploads = new PluginKey<DecorationSet>("markdownImages");
const uploadControllers = new WeakMap<EditorView, AbortController>();

async function uploadAt(
  view: EditorView,
  file: File,
  pos: number,
  upload: UploadMarkdownImage,
  signal: AbortSignal,
  parse: ParseMarkdown,
  showRefusal: Options["showRefusal"],
) {
  const uploadId = Symbol();
  const widget = Decoration.widget(
    pos,
    () => {
      const chip = document.createElement("span");
      chip.dataset.type = "image";
      chip.setAttribute("role", "status");
      chip.textContent = t("attachments.uploading", { name: file.name });
      return chip;
    },
    { uploadId },
  );
  view.dispatch(view.state.tr.setMeta(uploads, { add: widget } satisfies UploadChange));

  const result = await Promise.resolve()
    .then(() => (signal.aborted ? undefined : upload(file, signal)))
    .catch(() => ({ refusal: t("attachments.uploadFailed") }));
  if (!result || signal.aborted || view.isDestroyed) return;
  if ("refusal" in result) showRefusal(result.refusal);

  const place = uploads
    .getState(view.state)
    ?.find(undefined, undefined, (spec: { uploadId?: symbol }) => spec.uploadId === uploadId)[0];
  if (!place) return;
  const transaction = view.state.tr.setMeta(uploads, { remove: uploadId } satisfies UploadChange);
  if ("id" in result) {
    const image = parse(imageMarkdownOf(file.name, result.id)).firstChild?.firstChild;
    if (image?.type.name === "image") transaction.replaceRangeWith(place.from, place.from, image);
  }
  view.dispatch(transaction);
}
