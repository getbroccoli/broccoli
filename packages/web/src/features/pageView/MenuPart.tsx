import type { ComponentRenderProps } from "@json-render/react";
import { DotsThree } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { use, useCallback, useState } from "react";

import { t } from "@/i18n";

import { InMenu } from "./inMenu";
import { OptionIcon } from "./OptionIcon";

/**
 * An overflow menu whose trigger shows once at least one child can be shown. Inside another menu
 * it is a sub-menu: its label is the item, with a ›, and its buttons open beside it.
 */
export function MenuPart({
  element,
  children,
}: ComponentRenderProps<{ label?: string; icon?: string }>) {
  const inMenu = use(InMenu);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  if (count === 0 && open) setOpen(false);
  const register = useCallback((item: HTMLElement | null) => {
    if (!item) return;
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, []);
  const label = element.props.label ?? t("processes.page.moreActions");
  const items = <InMenu value={register}>{children}</InMenu>;
  if (inMenu) {
    return (
      <DropdownMenuSub>
        {count > 0 && (
          <DropdownMenuSubTrigger ref={inMenu}>
            {element.props.icon && <OptionIcon name={element.props.icon} />}
            {label}
          </DropdownMenuSubTrigger>
        )}
        <DropdownMenuSubContent keepMounted className="w-auto max-w-80">
          {items}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  }
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {count > 0 && (
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={label} />}>
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent keepMounted align="end" className="w-auto max-w-80">
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
