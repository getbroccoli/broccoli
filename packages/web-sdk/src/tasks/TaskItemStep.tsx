import { CaretLeft, CaretRight } from "@phosphor-icons/react";

import { t } from "../copy";
import { Button } from "../ui";

type Props = {
  /** The shown item's place in the list, from 0. */
  index: number;
  total: number;
  onStep: (index: number) => void;
};

/** "Item 1 of 3" with arrows, in place of the list on a phone. */
export function TaskItemStep({ index, total, onStep }: Props) {
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-1.5 md:hidden">
      <span aria-live="polite" className="text-[13px] text-muted-foreground tabular-nums">
        {t("tasks.decision.itemOf", { position: String(index + 1), total: String(total) })}
      </span>
      <div className="flex">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("tasks.decision.previous")}
          disabled={index === 0}
          onClick={() => onStep(index - 1)}
        >
          <CaretLeft />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("tasks.decision.next")}
          disabled={index === total - 1}
          onClick={() => onStep(index + 1)}
        >
          <CaretRight />
        </Button>
      </div>
    </div>
  );
}
