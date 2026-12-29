import { ClockCounterClockwise, Export } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { RecordExportFormatsDocument } from "../../__generated__/graphql";
import { t } from "../../copy";
import { useQuery } from "../../data";
import { DropdownMenuItem } from "../../ui";
import { ExportPanel } from "./ExportPanel";
import type { RecordsToExport } from "./exportSelection";
import type { RecordWords } from "./exportText";
import { PastExportsPanel } from "./PastExportsPanel";

type Props = {
  /** As GraphQL names it, such as "EMPLOYEE"; undefined while the viewer may not export. */
  recordType: string | undefined;
  /** What the records are called in the middle of a sentence. */
  words: RecordWords;
  /**
   * The records the list shows, read once each time the panel opens; null closes it again, when the
   * list has said why they can't be exported.
   */
  readRecords: () => RecordsToExport | Promise<RecordsToExport | null>;
};

type RecordExports = {
  /** "Export in another format…" and "Past exports", for a "…" menu; null when there is no format. */
  menuItems: ReactNode;
  /** Opens the panel for these records, such as the ticked ones; undefined when there is no format. */
  exportRecords: ((records: RecordsToExport) => void) | undefined;
  /** The panel that is open. Render it outside the menu, which unmounts its items as it closes. */
  panel: ReactNode;
};

/**
 * A record list's exports in the formats modules register for its record type, beside its plain
 * CSVs, which need no panel.
 */
export function useRecordExports({ recordType, words, readRecords }: Props): RecordExports {
  const { data } = useQuery(RecordExportFormatsDocument, {
    variables: { recordType: recordType ?? "" },
    skip: !recordType,
  });
  const [opened, setOpened] = useState<OpenedPanel | null>(null);
  const formats = data?.recordExportFormats.filter(({ plain }) => !plain) ?? [];
  if (!recordType || formats.length === 0) {
    return { menuItems: null, exportRecords: undefined, panel: null };
  }

  const close = () => setOpened(null);
  const exportListed = async () => {
    const opening: OpenedPanel = { kind: "NEW_EXPORT", records: null };
    setOpened(opening);
    // The viewer may have closed the panel, or opened another, while the records were read.
    const settle = (next: OpenedPanel | null) =>
      setOpened((current) => (current === opening ? next : current));
    try {
      const records = await readRecords();
      settle(records && { kind: "NEW_EXPORT", records });
    } catch {
      toast.error(t("exports.readFailed"));
      settle(null);
    }
  };

  return {
    menuItems: (
      <>
        <DropdownMenuItem onClick={() => void exportListed()}>
          <Export aria-hidden />
          {t("exports.menuExport")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setOpened({ kind: "PAST_EXPORTS" })}>
          <ClockCounterClockwise aria-hidden />
          {t("exports.menuPast")}
        </DropdownMenuItem>
      </>
    ),
    exportRecords: (records) => setOpened({ kind: "NEW_EXPORT", records }),
    panel:
      opened?.kind === "NEW_EXPORT" ? (
        <ExportPanel formats={formats} records={opened.records} words={words} onClose={close} />
      ) : opened?.kind === "PAST_EXPORTS" ? (
        <PastExportsPanel recordType={recordType} words={words} onClose={close} />
      ) : null,
  };
}

/** The open panel; a new export's records are null while they are read. */
type OpenedPanel =
  { kind: "NEW_EXPORT"; records: RecordsToExport | null } | { kind: "PAST_EXPORTS" };
