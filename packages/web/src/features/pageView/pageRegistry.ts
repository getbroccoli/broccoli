import type { ComponentRegistry, ComponentRenderProps } from "@json-render/react";
import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";
import { createElement, type ComponentType, use } from "react";

import { AttachmentsPart } from "./AttachmentsPart";
import { ButtonPart } from "./ButtonPart";
import { DialogPart } from "./DialogPart";
import { draftActionBlocked, DraftUploads } from "./draftUploads";
import { FieldPart } from "./FieldPart";
import { HistoryPart } from "./HistoryPart";
import { LabelsPart } from "./LabelsPart";
import { InputFormPart } from "./InputFormPart";
import { MarkdownPart } from "./MarkdownPart";
import { MenuPart } from "./MenuPart";
import { NotePart } from "./NotePart";
import { PagePart } from "./PagePart";
import { ProgressPart } from "./ProgressPart";
import { RecordColourPart } from "./RecordColourPart";
import { RecordDetailPart } from "./RecordDetailPart";
import { RecordFormPart } from "./RecordFormPart";
import { RecordListPart } from "./RecordList";
import { SectionPart } from "./SectionPart";
import { StatusPart } from "./StatusPart";
import { TabPart } from "./TabPart";
import { TabsPart } from "./TabsPart";
import { TaskListPart } from "./TaskListPart";
import { TextPart } from "./TextPart";

/** The page catalog's components, each drawn by its part. */
export const PAGE_REGISTRY: ComponentRegistry = {
  Page: PagePart,
  Section: SectionPart,
  Tabs: TabsPart,
  Tab: TabPart,
  Text: TextPart,
  RecordList: withDraftGuard(RecordListPart),
  Progress: ProgressPart,
  RecordDetail: RecordDetailPart,
  Field: FieldPart,
  Status: StatusPart,
  Markdown: MarkdownPart,
  RecordForm: withDraftGuard(RecordFormPart),
  InputForm: InputFormPart,
  TaskList: TaskListPart,
  Button: withDraftGuard(ButtonPart),
  Note: NotePart,
  Menu: MenuPart,
  RecordColour: RecordColourPart,
  Dialog: DialogPart,
  Attachments: AttachmentsPart,
  Labels: LabelsPart,
  History: HistoryPart,
};

/** Checks a binding before json-render resolves its state references or sends a process result. */
function withDraftGuard<P>(Part: ComponentType<ComponentRenderProps<P>>) {
  return function DraftGuardedPart(props: ComponentRenderProps<P>) {
    const uploads = use(DraftUploads);
    const emit = (event: string) => {
      const action = props.element.on?.[event] as PageActionBinding | undefined;
      if (!draftActionBlocked(action, uploads.getSnapshot().values())) props.emit(event);
    };
    const on = (event: string) => ({ ...props.on(event), emit: () => emit(event) });
    return createElement(Part, { ...props, emit, on });
  };
}
