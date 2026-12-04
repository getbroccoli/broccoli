import type { ComponentRegistry } from "@json-render/react";

import { PagePart } from "./PagePart";
import { RecordListPart } from "./RecordListPart";
import { SectionPart } from "./SectionPart";
import { TextPart } from "./TextPart";

/** The page catalog's components, each drawn by its part. */
export const PAGE_REGISTRY: ComponentRegistry = {
  Page: PagePart,
  Section: SectionPart,
  Text: TextPart,
  RecordList: RecordListPart,
};
