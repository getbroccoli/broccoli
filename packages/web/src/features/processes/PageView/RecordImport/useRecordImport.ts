import { useState } from "react";
import { toast } from "sonner";

import { recordListsRevision } from "@/apollo";
import { t } from "@/i18n";

import { countText } from "./countText";
import {
  type Answer,
  createImport,
  type ImportFile,
  type ImportMapping,
  type ImportRowReview,
  type NewLinkedRecord,
  readImportFile,
  reviewImport,
} from "./recordImportApi";

export type ImportStep = "file" | "columns" | "review";

/**
 * One import's steps: read a file and take its suggested mapping, change the mapping, review every
 * row, then create the ready ones; a refusal shows as `error` and keeps the step.
 */
export interface RecordImport {
  step: ImportStep;
  /** The file read, with its name. */
  read: { name: string; file: ImportFile } | null;
  mapping: ImportMapping;
  reviews: ImportRowReview[];
  /** The linked records creating adds first; none once created. */
  newRecords: NewLinkedRecord[];
  /** How many records the create made, once it left rows with problems; null before. */
  created: number | null;
  /** What is happening now, such as checking the rows; null when idle. */
  busy: string | null;
  error: string | null;
  choose: (file: File) => Promise<void>;
  /** Puts `field` on `column`, or leaves the column out when `field` is null. */
  mapColumn: (column: number, field: string | null) => void;
  review: () => Promise<void>;
  create: () => Promise<void>;
  back: () => void;
}

export function useRecordImport(
  recordType: string,
  names: { label: string; labelPlural: string },
  onClose: () => void,
): RecordImport {
  const [step, setStep] = useState<ImportStep>("file");
  const [read, setRead] = useState<RecordImport["read"]>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [reviews, setReviews] = useState<ImportRowReview[]>([]);
  const [newRecords, setNewRecords] = useState<NewLinkedRecord[]>([]);
  const [created, setCreated] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async <T>(label: string, request: () => Promise<Answer<T>>) => {
    setBusy(label);
    setError(null);
    const answer = await request();
    setBusy(null);
    if (answer.ok) return answer.value;
    setError(t(`records.import.refusal.${answer.refusal}` as const));
    return null;
  };

  return {
    step,
    read,
    mapping,
    reviews,
    newRecords,
    created,
    busy,
    error,
    async choose(chosen) {
      const reading = t("records.import.reading", { name: chosen.name });
      const file = await run(reading, () => readImportFile(recordType, chosen));
      if (!file) return;
      setRead({ name: chosen.name, file });
      setMapping(file.mapping);
      setStep("columns");
    },
    mapColumn(column, field) {
      const others = Object.entries(mapping).filter(([, each]) => each !== column);
      setMapping(Object.fromEntries(field ? [...others, [field, column]] : others));
    },
    async review() {
      if (!read) return;
      const review = await run(t("records.import.checking"), () =>
        reviewImport(recordType, mapping, read.file.rows),
      );
      if (!review) return;
      setReviews(review.rows);
      setNewRecords(review.newRecords);
      setStep("review");
    },
    async create() {
      if (!read) return;
      const result = await run(t("records.import.creating"), () =>
        createImport(recordType, mapping, read.file.rows),
      );
      recordListsRevision(recordListsRevision() + 1);
      // Rows may have been created before the answer was lost, so a second Create could repeat them.
      if (!result) {
        toast.error(t("records.import.createFailed"));
        return onClose();
      }
      toast.success(countText(result.created, "records.import.created", names));
      if (result.problems.length === 0) return onClose();
      setCreated(result.created);
      setReviews(result.problems);
      setNewRecords([]);
    },
    back() {
      setError(null);
      setStep(step === "review" ? "columns" : "file");
    },
  };
}
