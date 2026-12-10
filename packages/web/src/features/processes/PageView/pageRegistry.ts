import type { ComponentRegistry } from "@json-render/react";

import { AttachmentsPart } from "./AttachmentsPart";
import { ButtonPart } from "./ButtonPart";
import { DialogPart } from "./DialogPart";
import { FieldPart } from "./FieldPart";
import { HistoryPart } from "./HistoryPart";
import { InputFormPart } from "./InputFormPart";
import { MarkdownPart } from "./MarkdownPart";
import { PagePart } from "./PagePart";
import { ProgressPart } from "./ProgressPart";
import { RecordDetailPart } from "./RecordDetailPart";
import { RecordFormPart } from "./RecordFormPart";
import { RecordListPart } from "./RecordListPart";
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
  RecordList: RecordListPart,
  Progress: ProgressPart,
  RecordDetail: RecordDetailPart,
  Field: FieldPart,
  Status: StatusPart,
  Markdown: MarkdownPart,
  RecordForm: RecordFormPart,
  InputForm: InputFormPart,
  TaskList: TaskListPart,
  Button: ButtonPart,
  Dialog: DialogPart,
  Attachments: AttachmentsPart,
  History: HistoryPart,
};
