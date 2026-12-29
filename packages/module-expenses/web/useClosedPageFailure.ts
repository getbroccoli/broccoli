import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { caughtFailureText } from "./failureText";
import { t } from "./i18n";

/** Tells the person a save failed after they left its page, where the form can no longer show it. */
export function useClosedPageFailure(): (error: unknown) => void {
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);
  return (error) => {
    if (closed.current) toast(t("expense.saveFailed", { message: caughtFailureText(error) }));
  };
}
