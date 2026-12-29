import { Eye, Pencil, type Icon, Prohibit, WarningCircle, XCircle } from "@phosphor-icons/react";

import type { AgentActivityOutcome } from "@/__generated__/graphql";

/** How each kind of agent activity row looks: its icon and tile colours. */
const ACTIVITY_LOOKS = {
  read: {
    Icon: Eye,
    tile: "bg-[oklch(0.965_0.004_90)] text-[oklch(0.5_0.012_80)]",
  },
  change: {
    Icon: Pencil,
    tile: "bg-brand-soft text-brand-deep",
  },
  refused: {
    Icon: Prohibit,
    tile: "bg-muted text-foreground",
  },
  mistake: {
    Icon: XCircle,
    tile: "bg-muted text-foreground",
  },
  failed: {
    Icon: WarningCircle,
    tile: "bg-amber-50 text-amber-800",
  },
} satisfies Record<string, Look>;

type Look = { Icon: Icon; tile: string };

/** The look of one row: answered reads stay quiet, answered changes and problems have their own. */
export function activityRowLook({
  outcome,
  readOnly,
}: {
  outcome: AgentActivityOutcome;
  readOnly: boolean;
}): Look {
  if (outcome === "REFUSED_BY_BROCCOLI") return ACTIVITY_LOOKS.refused;
  if (outcome === "MISTAKE_IN_AGENT_CALL") return ACTIVITY_LOOKS.mistake;
  if (outcome === "FAILED_IN_BROCCOLI") return ACTIVITY_LOOKS.failed;
  return readOnly ? ACTIVITY_LOOKS.read : ACTIVITY_LOOKS.change;
}
