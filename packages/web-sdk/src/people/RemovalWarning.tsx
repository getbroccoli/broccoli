import { Warning } from "@phosphor-icons/react";

import { Notice } from "../ui";

type Props = {
  /** What is being checked; shown until `loading` ends. */
  checking: string;
  loading: boolean;
  /** What the removal leaves behind, or that it could not be checked; null shows nothing. */
  warning: string | null;
};

/** What a module's `PersonRemovalPart` shows: that it is checking, then its warning if it has one. */
export function RemovalWarning({ checking, loading, warning }: Props) {
  if (loading) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {checking}
      </p>
    );
  }
  return warning && <Notice icon={Warning}>{warning}</Notice>;
}
