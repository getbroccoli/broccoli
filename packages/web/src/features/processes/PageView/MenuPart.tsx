import type { ComponentRenderProps } from "@json-render/react";
import { DotsThree } from "@phosphor-icons/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";
import { useCallback, useState } from "react";

import { t } from "@/i18n";

import { InMenu } from "./inMenu";

/** An overflow menu whose trigger shows once at least one child Button can be shown. */
export function MenuPart({ element, children }: ComponentRenderProps<{ label?: string }>) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  if (count === 0 && open) setOpen(false);
  const register = useCallback((item: HTMLElement | null) => {
    if (!item) return;
    setCount((n) => n + 1);
    return () => setCount((n) => n - 1);
  }, []);
  const label = element.props.label ?? t("processes.page.moreActions");
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {count > 0 && (
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={label} />}>
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent keepMounted align="end" className="w-auto max-w-80">
        <InMenu value={register}>{children}</InMenu>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
