import { versionOn } from "@/features/termsDisplay";
import type { TermsMove } from "@/lib/modules";

import { useMovePreview } from "./useMovePreview";

/**
 * What a move does to the person's time off from its date, for its save line: the types they keep
 * their own rules for, by name, and whether any type is offered to them then.
 */
export function useTimeOffMoveFacts(move: TermsMove | null) {
  const after = useMovePreview(move)?.employmentTerms?.timeOff ?? [];
  const date = move?.startDate ?? "";
  return {
    keepsOwn: after.flatMap(({ timeOffType, versions }) => {
      const version = versionOn(versions, date);
      return version?.source === "THEIR_OWN" && version.rules ? [timeOffType.name] : [];
    }),
    applies: after.some(({ versions }) => Boolean(versionOn(versions, date)?.rules)),
  };
}
