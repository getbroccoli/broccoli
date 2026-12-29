import { editorViewCtx, parserCtx, type Editor } from "@milkdown/core";
import { Plugin, PluginKey } from "@milkdown/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import { t } from "../copy";
import { imageMarkdownOf, IMAGE_MIME_TYPES } from "./markdownImage";
import { createUploadBlock } from "./markdownImageUploadBlock";

export type UploadMarkdownImage = (
  file: File,
  signal: AbortSignal,
) => Promise<{ id: string } | { refusal: string }>;

export type MarkdownImageOptions = {
  uploadOf: () => UploadMarkdownImage | undefined;
  showRefusal: (refusal: string | undefined) => void;
  onPendingChange?: (pending: boolean) => void;
};

/** An image upload's result, or nothing when the editor closed before it finished. */
type UploadResult = Awaited<ReturnType<UploadMarkdownImage>> | undefined;

/** Keeps an upload's place mapped through edits without putting a placeholder in the saved text. */
export function markdownImageUpload(options: MarkdownImageOptions) {
  return $prose((ctx) => {
    const receive = (view: EditorView, files: readonly File[], pos: number) =>
      receiveImages(view, files, pos, ctx.get(parserCtx));
    return new Plugin<DecorationSet>({
      key: uploads,
      view(view) {
        uploadSessions.set(view, {
          controller: new AbortController(),
          pending: 0,
          options,
        });
        return { destroy: () => closeUploads(view) };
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
          if (files.length === 0 || !options.uploadOf() || !view.editable) return false;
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
    if (ctx.isInjected(editorViewCtx)) closeUploads(ctx.get(editorViewCtx));
  });
}

function closeUploads(view: EditorView) {
  const session = uploadSessions.get(view);
  if (!session) return;
  uploadSessions.delete(view);
  session.controller.abort();
  if (session.pending > 0) session.options.onPendingChange?.(false);
}

/** Tries a file chosen in the toolbar at the selection the editor still holds. */
export function uploadImageAtCursor(editor: Editor, file: File) {
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    receiveImages(view, [file], view.state.selection.from, ctx.get(parserCtx));
  });
}

type ParseMarkdown = (markdown: string) => EditorView["state"]["doc"];

function receiveImages(
  view: EditorView,
  files: readonly File[],
  pos: number,
  parse: ParseMarkdown,
): boolean {
  const session = uploadSessions.get(view);
  if (!session || !view.editable || files.length === 0) return false;
  if (!session.options.uploadOf()) return false;
  session.options.showRefusal(undefined);
  for (const file of files) {
    if (!IMAGE_MIME_TYPES.includes(file.type)) {
      session.options.showRefusal(t("attachments.unsupportedFile"));
      continue;
    }
    void uploadAt(view, file, pos, session, parse);
  }
  return true;
}

type UploadChange = { add: Decoration } | { remove: symbol };
const uploads = new PluginKey<DecorationSet>("markdownImages");
type UploadSession = {
  controller: AbortController;
  pending: number;
  options: MarkdownImageOptions;
};
const uploadSessions = new WeakMap<EditorView, UploadSession>();

/**
 * Shows a block where the image will land, and keeps it there through the upload until it becomes
 * the image, is refused, or the person removes it.
 */
async function uploadAt(
  view: EditorView,
  file: File,
  pos: number,
  session: UploadSession,
  parse: ParseMarkdown,
) {
  const uploadId = Symbol();
  const block = createUploadBlock(file, view.dom.clientWidth);
  const widget = Decoration.widget(pos, () => block.dom, { uploadId });
  view.dispatch(view.state.tr.setMeta(uploads, { add: widget }));

  const placeOf = () =>
    uploads
      .getState(view.state)
      ?.find(undefined, undefined, (spec: { uploadId?: symbol }) => spec.uploadId === uploadId)[0];
  const removeBlock = () => {
    if (!placeOf()) return;
    view.dispatch(view.state.tr.setMeta(uploads, { remove: uploadId }));
  };

  const upload = async (): Promise<void> => {
    const uploadFile = session.options.uploadOf();
    if (!uploadFile || session.controller.signal.aborted || view.isDestroyed) return;
    block.showUploading();
    startPending(session);
    try {
      const result = await attemptUpload(file, uploadFile, session);
      if (!result || session.controller.signal.aborted || view.isDestroyed) return;
      if ("refusal" in result) {
        block.showFailure(result.refusal, { retry: () => void upload(), remove: removeBlock });
        return;
      }

      const place = placeOf();
      if (!place) return;
      const transaction = view.state.tr.setMeta(uploads, { remove: uploadId });
      const image = parse(imageMarkdownOf(file.name, result.id)).firstChild?.firstChild;
      if (image?.type.name === "image") transaction.replaceRangeWith(place.from, place.from, image);
      view.dispatch(transaction);
    } finally {
      settlePending(session);
    }
  };

  await upload();
}

/** Counts a file's upload as pending, so the form knows a save is not final yet. */
function startPending(session: UploadSession) {
  session.pending += 1;
  if (session.pending === 1) session.options.onPendingChange?.(true);
}

/** Ends an upload's wait only once its result is in the text, or once it is refused. */
function settlePending(session: UploadSession) {
  if (session.controller.signal.aborted) return;
  session.pending -= 1;
  if (session.pending === 0) session.options.onPendingChange?.(false);
}

/** Uploads the file once, reporting a refusal in place of an error so the block can offer Retry. */
async function attemptUpload(
  file: File,
  upload: UploadMarkdownImage,
  session: UploadSession,
): Promise<UploadResult> {
  const { controller } = session;
  try {
    // Let a teardown that starts in the same tick abort the upload before it is sent.
    return await Promise.resolve().then(() =>
      controller.signal.aborted ? undefined : upload(file, controller.signal),
    );
  } catch {
    if (controller.signal.aborted) return undefined;
    return { refusal: t("attachments.uploadFailed") };
  }
}
