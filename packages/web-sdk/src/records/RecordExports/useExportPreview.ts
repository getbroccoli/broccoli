import { CombinedGraphQLErrors } from "@apollo/client";
import { useState } from "react";

import {
  RecordExportPreviewDocument,
  type RecordExportPreviewQuery,
  type RecordExportSelection,
} from "../../__generated__/graphql";
import { t } from "../../copy";
import { useQuery } from "../../data";

export type ExportPreview = RecordExportPreviewQuery["recordExportPreview"];

/** What the file would hold. A format's last preview stays while a changed choice loads. */
export function useExportPreview(selection: RecordExportSelection | null) {
  const { data, loading, error, refetch } = useQuery(RecordExportPreviewDocument, {
    variables: { selection: selection! },
    skip: !selection,
    // The file is made from the records as they are now, so neither is the preview an older one.
    fetchPolicy: "no-cache",
    notifyOnNetworkStatusChange: true,
  });
  const loaded = data?.recordExportPreview;
  const [kept, setKept] = useState({ format: selection?.format, preview: loaded });
  if (loaded && kept.preview !== loaded) {
    setKept({ format: selection?.format, preview: loaded });
  }
  const last = selection && kept.format === selection.format ? kept.preview : undefined;
  return {
    preview: error ? undefined : (loaded ?? last),
    loading,
    failure: error && !loading ? previewFailureOf(error) : null,
    retry: () => void refetch(),
  };
}

/** The server's own sentence when the viewer can do something about it. */
function previewFailureOf(error: unknown): string {
  const refused = CombinedGraphQLErrors.is(error) ? error.errors[0] : undefined;
  const says =
    refused?.extensions?.code === "CONFLICT" || refused?.extensions?.code === "NOT_FOUND";
  return says ? refused.message : t("exports.previewFailed");
}
