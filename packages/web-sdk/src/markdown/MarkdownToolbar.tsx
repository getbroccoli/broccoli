import { editorViewCtx, type Editor } from "@milkdown/core";
import {
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from "@milkdown/preset-commonmark";
import { type getGfmFormat, toggleTaskListCommand } from "@milkdown/preset-gfm";
import { callCommand } from "@milkdown/utils";
import {
  Code as CodeIcon,
  Image as ImageIcon,
  Link as LinkIcon,
  ListBullets as BulletListIcon,
  ListChecks as ChecklistIcon,
  ListNumbers as NumberedListIcon,
  TextB as BoldIcon,
  TextHTwo as HeadingIcon,
  TextItalic as ItalicIcon,
} from "@phosphor-icons/react";
import { useRef, useState, type ReactNode } from "react";

import { t } from "../copy";
import { Button, FieldError, Input, Label } from "../ui";
import { IMAGE_MIME_TYPES } from "./markdownImage";
import { linkTargetOf, removeLinkAt, setLinkAt, type LinkTarget } from "./markdownLink";
import { markdownUrl } from "./markdownUrl";

/** What the editor's Markdown format commands report about the text at the cursor. */
type MarkdownFormat = ReturnType<typeof getGfmFormat>;

type Props = {
  /** The editor root's id, which the toolbar's controls describe. */
  id: string;
  editor: Editor;
  format: MarkdownFormat;
  label: string;
  onImage?: (file: File) => void;
};

/** The Markdown field's formatting buttons, and the link address form its link button opens. */
export function MarkdownToolbar({ id, editor, format, label, onImage }: Props) {
  const [isLinkFormOpen, setLinkFormOpen] = useState(false);
  const [target, setTarget] = useState<LinkTarget | null>(null);
  const [address, setAddress] = useState("");
  const [linkError, setLinkError] = useState<string | undefined>(undefined);
  const imageInput = useRef<HTMLInputElement>(null);
  const linkButton = useRef<HTMLButtonElement>(null);
  const addressId = `${id}-link-address`;
  const errorId = `${id}-link-error`;

  const bold = t("markdown.toolbar.bold");
  const italic = t("markdown.toolbar.italic");
  const heading = t("markdown.toolbar.heading");
  const bulletList = t("markdown.toolbar.bulletList");
  const numberedList = t("markdown.toolbar.numberedList");
  const checklist = t("markdown.toolbar.checklist");
  const link = t("markdown.toolbar.link");
  const image = t("markdown.toolbar.image");
  const code = t("markdown.toolbar.code");

  function run(command: Parameters<Editor["action"]>[0]) {
    editor.action(command);
    focusEditor(editor);
  }

  function closeLinkForm() {
    setLinkFormOpen(false);
    setLinkError(undefined);
    linkButton.current?.focus();
  }

  function applyLink(event?: { preventDefault(): void }) {
    event?.preventDefault();
    const href = markdownUrl(address, "href");
    if (!href) {
      setLinkError(t("markdown.link.unsafe"));
      return;
    }

    if (!target) return;
    setLinkAt(editor, target, href);
    setLinkFormOpen(false);
  }

  function removeLink() {
    if (!target || target.href === null) return;
    removeLinkAt(editor, target);
    setLinkFormOpen(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <div role="toolbar" aria-label={label} className="flex flex-wrap items-center gap-1">
        <ToolButton
          label={bold}
          isActive={format.strong}
          onClick={() => run(callCommand(toggleStrongCommand.key))}
        >
          <BoldIcon aria-hidden />
        </ToolButton>
        <ToolButton
          label={italic}
          isActive={format.emphasis}
          onClick={() => run(callCommand(toggleEmphasisCommand.key))}
        >
          <ItalicIcon aria-hidden />
        </ToolButton>
        <ToolButton
          label={heading}
          isActive={format.headingLevel !== null}
          onClick={() => {
            if (format.headingLevel === null) run(callCommand(wrapInHeadingCommand.key, 2));
            else run(callCommand(turnIntoTextCommand.key));
          }}
        >
          <HeadingIcon aria-hidden />
        </ToolButton>
        <ToolButton
          label={bulletList}
          isActive={format.list === "bullet"}
          onClick={() => run(callCommand(wrapInBulletListCommand.key))}
        >
          <BulletListIcon aria-hidden />
        </ToolButton>
        <ToolButton
          label={numberedList}
          isActive={format.list === "ordered"}
          onClick={() => run(callCommand(wrapInOrderedListCommand.key))}
        >
          <NumberedListIcon aria-hidden />
        </ToolButton>
        <ToolButton
          label={checklist}
          isActive={format.list === "task"}
          onClick={() => run(callCommand(toggleTaskListCommand.key))}
        >
          <ChecklistIcon aria-hidden />
        </ToolButton>
        <Button
          ref={linkButton}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={link}
          title={link}
          aria-pressed={format.link !== null}
          aria-expanded={isLinkFormOpen}
          aria-controls={isLinkFormOpen ? addressId : undefined}
          onClick={() => {
            setTarget(linkTargetOf(editor));
            setAddress(format.link?.href ?? "");
            setLinkError(undefined);
            setLinkFormOpen(true);
          }}
        >
          <LinkIcon aria-hidden />
        </Button>
        {onImage && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={image}
              title={image}
              onClick={() => imageInput.current?.click()}
            >
              <ImageIcon aria-hidden />
            </Button>
            <input
              ref={imageInput}
              type="file"
              accept={IMAGE_MIME_TYPES.join(",")}
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) onImage(file);
              }}
            />
          </>
        )}
        <ToolButton
          label={code}
          isActive={format.inlineCode}
          onClick={() => run(callCommand(toggleInlineCodeCommand.key))}
        >
          <CodeIcon aria-hidden />
        </ToolButton>
      </div>
      {isLinkFormOpen && (
        <div
          className="flex flex-col gap-2 rounded-lg border border-border p-2"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeLinkForm();
            }
          }}
        >
          <Label htmlFor={addressId}>{t("markdown.link.address")}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={addressId}
              autoFocus
              value={address}
              className="h-8 min-w-0 flex-1"
              aria-invalid={linkError !== undefined}
              aria-describedby={linkError ? errorId : undefined}
              onChange={(event) => {
                setAddress(event.target.value);
                setLinkError(undefined);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyLink(event);
              }}
            />
            <Button type="button" size="sm" onClick={() => applyLink()}>
              {t("markdown.link.apply")}
            </Button>
            {target?.href != null && (
              <Button type="button" variant="outline" size="sm" onClick={removeLink}>
                {t("markdown.link.remove")}
              </Button>
            )}
          </div>
          <FieldError id={errorId} message={linkError} />
        </div>
      )}
    </div>
  );
}

/** One toolbar icon button, pressed while its mark or block is active at the cursor. */
function ToolButton({
  label,
  isActive,
  onClick,
  children,
}: {
  label: string;
  isActive: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      aria-pressed={isActive}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** Puts the cursor back in the editor after a toolbar command, where typing should go. */
function focusEditor(editor: Editor) {
  editor.action((ctx) => ctx.get(editorViewCtx).focus());
}
