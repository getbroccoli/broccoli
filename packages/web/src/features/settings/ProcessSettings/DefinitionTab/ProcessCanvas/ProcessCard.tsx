import { Plus } from "@phosphor-icons/react";
import { cn } from "@getbroccoli/web-sdk/ui";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";

import { t } from "@/i18n";

import { CARD_HEIGHT, CARD_WIDTH } from "./processLayout";

/** Leaves the bottom handle to the ordinary lines. */
export const AGAIN_HANDLE = "again";

export type CardData = {
  title: string;
  /** Who, when, or how the card works, a line each. */
  lines: string[];
  isSelected: boolean;
  hasProblem: boolean;
  onSelect: () => void;
  /** Left out for a card no step can follow. */
  onAddAfter?: () => void;
};
export type ProcessCardNode = Node<CardData, "processCard">;

type Props = NodeProps<ProcessCardNode>;

export function ProcessCard({ data }: Props) {
  const { title, lines, isSelected, hasProblem, onSelect, onAddAfter } = data;
  return (
    <div
      style={{ width: CARD_WIDTH, height: CARD_HEIGHT }}
      className={cn(
        "relative flex flex-col justify-center gap-0.5 rounded-xl border border-border bg-card px-3 py-2 shadow-sm",
        hasProblem && "border-amber-500",
        isSelected && "outline-2 -outline-offset-2 outline-foreground",
      )}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0" />
      <Handle
        id={AGAIN_HANDLE}
        type="target"
        position={Position.Right}
        isConnectable={false}
        className="opacity-0"
      />
      <button
        type="button"
        aria-label={[title, ...lines].join(", ")}
        aria-pressed={isSelected}
        title={[title, ...lines].join("\n")}
        onClick={onSelect}
        className="nodrag absolute inset-0 cursor-pointer rounded-xl border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      />
      <p className="line-clamp-2 text-sm leading-[18px] font-semibold">{title}</p>
      {lines.map((line, index) => (
        <p
          key={line}
          className={cn(
            "text-[12.5px] leading-4 text-muted-foreground",
            index === 0 ? "line-clamp-2" : "truncate",
          )}
        >
          {line}
        </p>
      ))}
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="opacity-0"
      />
      <Handle
        id={AGAIN_HANDLE}
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="opacity-0"
      />
      {onAddAfter && (
        <button
          type="button"
          aria-label={t("processBuilder.canvas.addAfter", { step: title })}
          onClick={onAddAfter}
          className="nodrag absolute -bottom-3 left-1/2 z-10 flex size-6 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus aria-hidden size={12} weight="bold" />
        </button>
      )}
    </div>
  );
}
