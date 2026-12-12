import { useLazyQuery } from "@apollo/client/react";
import { toast } from "sonner";
import {
  evictRecord,
  PayloadFailure,
  useCache,
  usePayloadMutation,
} from "@getbroccoli/web-sdk/data";
import { type PublishPart, shortDate } from "@getbroccoli/web-sdk/terms";

import { PublishTermsDocument, TermsPublishSuggestionsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TERMS_REFETCH, type Terms } from "./termsQueries";

/** What Publish sends besides the terms: from when, and who gets their drafts. */
export interface PublishChoice {
  startDate: string;
  owners: { termsId?: string | null; employeeId?: string | null }[];
}

/**
 * Publishing the terms' drafts as the screen shows them, so drafts saved again elsewhere are
 * refused rather than published unseen. Terms nobody was ever on, whose drafts reach nobody else,
 * publish from their earliest date without asking; the rest open the dialog.
 */
export function usePublishTerms(
  terms: Terms,
  /** Modules' parts of Publish, such as time off rules: their drafts and what to read again. */
  moduleParts: readonly PublishPart[],
  openDialog: () => void,
) {
  const cache = useCache();
  const [readSuggestions] = useLazyQuery(TermsPublishSuggestionsDocument, {
    // A preview the server computes for this moment, never kept.
    fetchPolicy: "no-cache",
  });
  const [publishTerms, state] = usePayloadMutation(PublishTermsDocument, {
    refetch: [
      ...TERMS_REFETCH,
      ...moduleParts.flatMap(({ refetchAfterPublish }) => refetchAfterPublish),
    ],
  });

  /** Publishes and says so; resolves with whether it published. */
  const publish = async (choice: PublishChoice): Promise<boolean> => {
    try {
      const versions = draftsOf(terms, moduleParts);
      await publishTerms({ variables: { input: { termsId: terms.id, versions, ...choice } } });
      toast(t("terms.publish.done", { terms: terms.name }));
      return true;
    } catch (error) {
      return refused(error, terms, cache);
    }
  };

  const start = async () => {
    // Until every module's drafts are read, the dialog waits for them rather than publishing some.
    if (terms.hadPeople || moduleParts.some(({ pending }) => pending)) {
      openDialog();
      return;
    }
    const owners = await readSuggestions({
      variables: { id: terms.id, from: terms.earliestChange },
    }).then(
      ({ data }) => data?.terms?.publishSuggestions.owners,
      () => null,
    );
    if (owners === null) {
      toast.error(t("terms.publish.failed"));
      return;
    }
    if (!owners || owners.length > 1) {
      openDialog();
      return;
    }
    await publish({ startDate: terms.earliestChange, owners: [{ termsId: terms.id }] });
  };

  return { start: () => void start(), publish, publishing: state.loading };
}

/**
 * Says why a publish was refused; when the drafts changed since they were read, reads the terms
 * again before publishing and closes the dialog, resolving true.
 */
function refused(error: unknown, terms: Terms, cache: ReturnType<typeof useCache>): boolean {
  const failure = error instanceof PayloadFailure ? (error.payloadError as Failure) : null;
  toast.error(failureMessage(failure, terms.earliestChange));
  if (failure?.__typename !== "ConflictError") return false;
  evictRecord(cache, "Terms", terms.id);
  return true;
}

type Failure = {
  __typename: string;
  message: string;
  fields?: { field: string; code: string }[];
};

/** The terms' drafts as Publish names them: each with the revision the screen shows. */
function draftsOf(
  terms: Terms,
  moduleParts: readonly PublishPart[],
): { id: string; revision: number }[] {
  const week = terms.unpublishedWorkingWeek;
  return [
    ...(week ? [{ id: week.id, revision: week.revision }] : []),
    ...moduleParts.flatMap(({ drafts }) => drafts),
  ];
}

/** What a refused publish says: the conflict as the server words it, or what to change. */
function failureMessage(failure: Failure | null, earliest: string): string {
  if (failure?.__typename === "ConflictError") return failure.message;
  const code = failure?.fields?.[0]?.code;
  if (code === "not_leave_year_start") return t("terms.publish.countsDate");
  if (code === "too_early") return t("terms.edit.tooEarly", { date: shortDate(earliest) });
  if (code === "overlaps") return t("terms.publish.overlaps");
  if (code === "not_offered") return t("terms.publish.notOffered");
  return t("terms.publish.failed");
}
