import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CopySimple,
  DotsThree,
  EyeSlash,
  PencilSimple,
  Trash,
} from "@phosphor-icons/react";
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ResolvedListView } from "../personalListViews";
import type { usePersonalListViews } from "../usePersonalListViews";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  view: ResolvedListView;
  /** Whether the views are listed top to bottom, as on a phone, so moves go up and down. */
  vertical?: boolean;
  className: string;
};

/** The open view's "…" menu: rename, duplicate, reset, move, and delete or hide. */
export function ListViewMenu({ personal, view, vertical = false, className }: Props) {
  const { moveState, moveOwnView, canDelete, resetView } = personal;
  const changedBuiltIn = view.own ? undefined : view.row;
  const moves = vertical ? VERTICAL_MOVES : HORIZONTAL_MOVES;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn("text-muted-foreground", className)}
            aria-label={t("processes.list.viewMenu", { name: view.name })}
          />
        }
      >
        <DotsThree weight="bold" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" sideOffset={vertical ? 4 : 8}>
        <DropdownMenuItem className={TOUCH_TARGET} onClick={personal.openRenameView}>
          <PencilSimple aria-hidden />
          {t("processes.list.renameView")}
        </DropdownMenuItem>
        <DropdownMenuItem className={TOUCH_TARGET} onClick={() => void personal.duplicateView()}>
          <CopySimple aria-hidden />
          {t("processes.list.duplicateView")}
        </DropdownMenuItem>
        {changedBuiltIn && (
          <DropdownMenuItem
            className={TOUCH_TARGET}
            onClick={() => void resetView(changedBuiltIn.id)}
          >
            <ArrowCounterClockwise aria-hidden />
            {t("processes.list.resetView")}
          </DropdownMenuItem>
        )}
        {view.own && moveState.ownCount > 1 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={TOUCH_TARGET}
              disabled={!moveState.canMoveLeft}
              onClick={() => moveOwnView(view.slug, -1)}
            >
              <moves.back.icon aria-hidden />
              {t(moves.back.label)}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={TOUCH_TARGET}
              disabled={!moveState.canMoveRight}
              onClick={() => moveOwnView(view.slug, 1)}
            >
              <moves.on.icon aria-hidden />
              {t(moves.on.label)}
            </DropdownMenuItem>
          </>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={TOUCH_TARGET}
              variant={view.own ? "destructive" : "default"}
              onClick={personal.removeView}
            >
              {view.own ? <Trash aria-hidden /> : <EyeSlash aria-hidden />}
              {t(view.own ? "processes.list.deleteViewEllipsis" : "processes.list.hideView")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TOUCH_TARGET = "min-h-11 gap-2 md:min-h-8";

const HORIZONTAL_MOVES = {
  back: { icon: ArrowLeft, label: "processes.list.moveViewLeft" },
  on: { icon: ArrowRight, label: "processes.list.moveViewRight" },
} as const;

const VERTICAL_MOVES = {
  back: { icon: ArrowUp, label: "processes.list.moveViewUp" },
  on: { icon: ArrowDown, label: "processes.list.moveViewDown" },
} as const;
