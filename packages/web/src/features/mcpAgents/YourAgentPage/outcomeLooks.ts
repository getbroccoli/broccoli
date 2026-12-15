import { Check, type Icon, Prohibit, WarningCircle } from "@phosphor-icons/react";

import type { AgentActivityOutcome } from "@/__generated__/graphql";

/** How each outcome of an agent call looks: its icon and tile colours. */
export const OUTCOME_LOOKS = {
  ANSWERED_BY_BROCCOLI: {
    Icon: Check,
    tile: "bg-brand-soft text-brand-deep",
  },
  REFUSED_BY_BROCCOLI: {
    Icon: Prohibit,
    tile: "bg-muted text-foreground",
  },
  FAILED_IN_BROCCOLI: {
    Icon: WarningCircle,
    tile: "bg-amber-50 text-amber-800",
  },
} satisfies Record<AgentActivityOutcome, Look>;

type Look = { Icon: Icon; tile: string };
