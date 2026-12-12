import { useQuery } from "@apollo/client/react";
import type { EmploymentTermsPart, TermsTabEdit } from "@getbroccoli/web-sdk/terms";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { EmploymentTermsTabDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TermsCard } from "./TermsCard";
import type { OwnWeekEdit } from "./useOwnWeekEdit";
import type { TermsChange } from "./useTermsChange";

type Props = {
  employeeId: string;
  firstName: string;
  /** The person reads about themselves: "your terms", "Your own". */
  viewerIsPerson: boolean;
  /** Admins see each terms' name as a link to its settings. */
  linksToSettings: boolean;
  /** Admins move the person to other terms on the tab; null for everyone else. */
  change: TermsChange | null;
  /** Admins edit the person's own week on the tab; null for everyone else. */
  weekEdit: OwnWeekEdit | null;
  /** Admins edit what modules keep on the person's terms on the tab, by its part; null for everyone else. */
  partEdits: Map<EmploymentTermsPart, TermsTabEdit> | null;
};

/**
 * A person's terms, working week and what modules keep on them, today and planned, and earlier
 * terms.
 */
export function EmploymentTermsTab({ employeeId, ...props }: Props) {
  // Terms published in Settings in this tab send it no nudge, so it reads again each time the panel opens.
  const { data, error, refetch } = useQuery(EmploymentTermsTabDocument, {
    variables: { id: employeeId },
    fetchPolicy: "cache-and-network",
  });
  const employmentTerms = data?.employee?.employmentTerms;
  if (error) {
    return (
      <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
        {t("people.panel.terms.loadError")}
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t("people.error.retry")}
        </Button>
      </div>
    );
  }
  return employmentTerms ? (
    <TermsCard employeeId={employeeId} employmentTerms={employmentTerms} {...props} />
  ) : (
    <Skeleton className="h-64 w-full" />
  );
}
