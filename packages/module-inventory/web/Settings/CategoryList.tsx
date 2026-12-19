import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  StatusPill,
} from "@getbroccoli/web-sdk/ui";
import { DotsThree, Tag } from "@phosphor-icons/react";
import { toast } from "sonner";

import {
  CallInventoryPageActionDocument,
  InventoryCategoriesDocument,
} from "../__generated__/graphql";
import { t } from "../i18n";

import { actionMessage } from "./actionMessage";
import { assetCountText, type CategoryRow, fieldSubtitle } from "./categoryFields";

type Direction = "UP" | "DOWN";

type Props = {
  rows: readonly CategoryRow[];
  onOpen: (row: CategoryRow) => void;
};

/** The categories in their order, each with its fields, its asset count and a move menu. */
export function CategoryList({ rows, onOpen }: Props) {
  const [move, moving] = usePayloadMutation(CallInventoryPageActionDocument, {
    refetch: [InventoryCategoriesDocument],
  });
  const shift = async (categoryId: string, direction: Direction) => {
    try {
      await move({
        variables: {
          input: { action: "inventory.moveCategory", valuesJson: { categoryId, direction } },
        },
      });
    } catch (error) {
      toast(actionMessage(error, t("settings.inventory.saveFailed")));
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="bg-muted/60 px-4 py-2 text-xs font-medium tracking-wide text-muted-foreground">
        {t("settings.inventory.column")}
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row, index) => (
          <CategoryLine
            key={row.id}
            row={row}
            first={index === 0}
            last={index === rows.length - 1}
            busy={moving.loading}
            onOpen={() => onOpen(row)}
            onMove={(direction) => void shift(row.id, direction)}
          />
        ))}
      </ul>
    </div>
  );
}

function CategoryLine({
  row,
  first,
  last,
  busy,
  onOpen,
  onMove,
}: {
  row: CategoryRow;
  first: boolean;
  last: boolean;
  busy: boolean;
  onOpen: () => void;
  onMove: (direction: Direction) => void;
}) {
  const labels = row.fields.map((field) => field.label);
  return (
    <li className="flex items-center gap-1 pr-2">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Tag aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{row.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {fieldSubtitle(labels)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {row.assets !== null && (
            <span className="text-muted-foreground tabular-nums">{assetCountText(row.assets)}</span>
          )}
          {!row.active && (
            <StatusPill tone="NEUTRAL">{t("settings.inventory.inactive")}</StatusPill>
          )}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("settings.inventory.more", { name: row.name })}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={first || busy} onClick={() => onMove("UP")}>
            {t("settings.inventory.moveUp")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last || busy} onClick={() => onMove("DOWN")}>
            {t("settings.inventory.moveDown")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
