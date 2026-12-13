import { editorViewCtx, type Editor } from "@milkdown/core";
import { listenerCtx } from "@milkdown/plugin-listener";
import { getGfmFormat } from "@milkdown/preset-gfm";
import { getMarkdown } from "@milkdown/utils";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { t } from "../copy";
import { FieldError, Label } from "../ui";
import { MARKDOWN_STYLES } from "./Markdown";
import { createMarkdownEditor, textToSave } from "./markdownEditor";
import type { MarkdownAttachment } from "./markdownImage";
import { attachmentImageIdsOf, createMarkdownImagePreviews } from "./markdownImagePreviews";
import { type UploadMarkdownImage, uploadImageAtCursor } from "./markdownImageUpload";
import { MarkdownToolbar } from "./MarkdownToolbar";
import { tooComplexToFormat } from "./tooComplexToFormat";

type Props = {
  id: string;
  label: string;
  /** A line under the label saying what to put in the editor. */
  hint?: string;
  /** The text the editor starts from; read once, as a WYSIWYG editor owns its document. */
  defaultValue: string;
  /** Called with the Markdown only after a deliberate change, and with the original text on undo. */
  onChange: (text: string) => void;
  /** Existing record attachments the editor may show as images. */
  attachments?: readonly MarkdownAttachment[];
  /** Reports the attachment ids referenced by the editor's current images. */
  onAttachmentImagesChange?: (ids: readonly string[]) => void;
  /** Uploads a PNG or JPEG to the record and returns its id or a refusal to show. */
  onImage?: UploadMarkdownImage;
  /** Reports when image uploads start and when the editor has applied their results or closed. */
  onImagePendingChange?: (pending: boolean) => void;
  error?: string;
  maxLength?: number;
};

/** A WYSIWYG editor for a record's Markdown, which writes Markdown and never trims what it saves. */
export function MarkdownField({
  id,
  label,
  hint,
  defaultValue,
  onChange,
  attachments,
  onAttachmentImagesChange,
  onImage,
  onImagePendingChange,
  error,
  maxLength,
}: Props) {
  const [initialText] = useState(defaultValue);
  const complex = tooComplexToFormat(initialText);
  const root = useRef<HTMLDivElement>(null);
  const loaded = useRef<string | null>(null);
  const lastSent = useRef(initialText);
  const onChangeRef = useRef(onChange);
  const onImageRef = useRef(onImage);
  const onImagePendingChangeRef = useRef(onImagePendingChange);
  const onAttachmentImagesChangeRef = useRef(onAttachmentImagesChange);
  const [imageRefusal, setImageRefusal] = useState<string>();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [previews] = useState(createMarkdownImagePreviews);
  const [length, setLength] = useState(initialText.length);
  const [, setRevision] = useState(0);

  useEffect(() => {
    onChangeRef.current = onChange;
    onImageRef.current = onImage;
    onImagePendingChangeRef.current = onImagePendingChange;
    onAttachmentImagesChangeRef.current = onAttachmentImagesChange;
  }, [onChange, onImage, onImagePendingChange, onAttachmentImagesChange]);

  useLayoutEffect(() => previews.setAttachments(attachments), [attachments, previews]);

  useLayoutEffect(() => {
    // Too complex to edit: no editor, so a save can never write over the text.
    if (complex) return;
    const element = root.current;
    if (!element) return;

    let cancelled = false;
    let created: Editor | null = null;

    void createMarkdownEditor({
      root: element,
      text: initialText,
      previews,
      images: {
        uploadOf: () => onImageRef.current,
        showRefusal: setImageRefusal,
        onPendingChange: (pending) => onImagePendingChangeRef.current?.(pending),
      },
      onText: (text) => {
        setLength(text.length);
        const normal = loaded.current;
        if (normal === null) return;

        const next = textToSave(initialText, normal, text);
        if (next === lastSent.current) return;

        lastSent.current = next;
        onChangeRef.current(next);
      },
    }).then((made) => {
      if (cancelled) {
        void made.destroy();
        return;
      }

      created = made;
      loaded.current = made.action(getMarkdown());
      setLength(loaded.current.length);
      made.action((ctx) => {
        const listeners = ctx.get(listenerCtx);
        listeners.stateUpdated(() => setRevision((it) => it + 1));
        if (!onAttachmentImagesChangeRef.current) return;
        const doc = ctx.get(editorViewCtx).state.doc;
        let reported = attachmentImageIdsOf(doc);
        onAttachmentImagesChangeRef.current(reported);
        listeners.updated((_ctx, updated) => {
          const ids = attachmentImageIdsOf(updated);
          if (ids.length === reported.length && ids.every((id, i) => id === reported[i])) return;
          reported = ids;
          onAttachmentImagesChangeRef.current?.(ids);
        });
      });
      setEditor(made);
    });

    return () => {
      // Stop uploads during unmount, before a response can change the form after Cancel.
      cancelled = true;
      loaded.current = null;
      void created?.destroy();
    };
    // Mounted once per record: the record form keys the field, so a new record mounts a new editor.
  }, [initialText, complex, previews]);

  const lengthError =
    maxLength !== undefined && length > maxLength
      ? t("markdown.tooLong", { count: String(length), max: String(maxLength) })
      : undefined;
  const shownError = imageRefusal ?? error ?? lengthError;
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const format = editor?.action((ctx) => getGfmFormat(ctx)) ?? null;

  useEffect(() => {
    const view = editor?.ctx.get(editorViewCtx);
    if (!view) return;

    view.dom.setAttribute("role", "textbox");
    view.dom.setAttribute("aria-multiline", "true");
    view.dom.setAttribute("aria-labelledby", labelId);
    const described = [hint && hintId, shownError && errorId].filter(Boolean).join(" ");
    if (described) view.dom.setAttribute("aria-describedby", described);
    else view.dom.removeAttribute("aria-describedby");
    if (shownError) view.dom.setAttribute("aria-invalid", "true");
    else view.dom.removeAttribute("aria-invalid");
  }, [editor, hint, hintId, shownError, labelId, errorId]);

  useEffect(() => {
    const view = editor?.ctx.get(editorViewCtx);
    if (!view) return;

    // A contenteditable surface needs its own lock when an enclosing fieldset disables the form.
    const sync = () => {
      const disabled = view.dom.closest("fieldset[disabled]") !== null;
      view.dom.toggleAttribute("inert", disabled);
      view.setProps({ editable: () => !disabled });
    };
    sync();
    const observer = new MutationObserver(sync);
    for (
      let fieldset = view.dom.closest("fieldset");
      fieldset;
      fieldset = fieldset.parentElement?.closest("fieldset") ?? null
    ) {
      observer.observe(fieldset, { attributeFilter: ["disabled"] });
    }
    return () => observer.disconnect();
  }, [editor]);

  if (complex) {
    return (
      <div className="flex flex-col gap-2">
        <Label id={labelId}>{label}</Label>
        {hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{t("markdown.tooComplex")}</p>
        <div
          className={`${EDITOR_BOX} px-3 py-2 ${MARKDOWN_STYLES} whitespace-pre-wrap break-words`}
        >
          {initialText}
        </div>
        <FieldError id={errorId} message={shownError} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Label id={labelId}>{label}</Label>
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {editor && format && (
        <MarkdownToolbar
          id={id}
          editor={editor}
          format={format}
          label={label}
          onImage={onImage && ((file) => uploadImageAtCursor(editor, file))}
        />
      )}
      <div id={id} ref={root} className={`${EDITOR_BOX} ${EDITOR_FILLS_BOX} ${MARKDOWN_STYLES}`} />
      <FieldError id={errorId} message={shownError} />
    </div>
  );
}

/** The editor's box: the text box's border and ring, tall enough to type a description in. */
const EDITOR_BOX = [
  "flex min-h-40 flex-col rounded-lg border border-input bg-transparent text-sm outline-none",
  "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
].join(" ");

/**
 * The editable fills the box, its padding included, so a click anywhere inside the border lands in
 * it and puts the cursor where it was clicked. Milkdown wraps the editable in its own container,
 * which fills the box too.
 */
const EDITOR_FILLS_BOX = [
  "[&_.milkdown]:flex [&_.milkdown]:flex-1 [&_.milkdown]:flex-col",
  "[&_.ProseMirror]:relative [&_.ProseMirror]:flex-1 [&_.ProseMirror]:px-3 [&_.ProseMirror]:py-2",
  "[&_.ProseMirror]:break-words [&_.ProseMirror]:whitespace-pre-wrap [&_.ProseMirror]:outline-none",
].join(" ");
